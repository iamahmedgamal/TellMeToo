import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {randomBytes} from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';
import {readFile} from 'node:fs/promises';
const project='example-qna-staging';
const pairs=await Promise.all([0,1].map(()=>crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify'])));
const jwk={...await crypto.subtle.exportKey('jwk',pairs[0].publicKey),kid:'fixture-key',alg:'RS256',use:'sig'};
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
async function token(claims={},which=0){let t=Math.floor(Date.now()/1000);let body=encode({alg:'RS256',kid:'fixture-key',typ:'JWT'})+'.'+encode({iss:'https://securetoken.google.com/'+project,aud:project,sub:'synthetic-uid',iat:t,auth_time:t-1,exp:t+600,firebase:{sign_in_provider:'google.com'},admin:true,role:'admin',...claims});return body+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pairs[which].privateKey,new TextEncoder().encode(body))).toString('base64url')}
const worker=await readFile('worker.mjs','utf8'),fixture=await readFile('test/fixtures/firebase-id-token.ts','utf8'),verifier=stripTypeScriptTypes(fixture,{mode:'transform'});
// Drift guard: the fixture is a byte-identical copy of the canonical verifier.
// Re-sync it from auth-verifier/ after any hardening; never hand-edit the copy.
await test('auth fixture copy matches canonical auth-verifier source byte for byte',async()=>{assert.equal(fixture,await readFile('../auth-verifier/auth/firebase-id-token.ts','utf8'))});
const entry=`import {fetchHandler} from './worker.mjs';import {createFirebaseVerifier,extractBearer} from './firebase-id-token.mjs';let verify;
export default {fetch(req,env){verify??=createFirebaseVerifier({projectId:'example-qna-staging',fetcher:async(url,init)=>{if(url!=='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'||init.redirect!=='error')throw Error('fixture blocked');return Response.json({keys:[env.FIXTURE_PUBLIC_JWK]},{headers:{'Cache-Control':'max-age=60'}})}});return fetchHandler(req,env,r=>verify(extractBearer(r.headers)))}}`;
const mf=new Miniflare(convertV4MiniflareOptions({modules:[{type:'ESModule',path:'entry.mjs',contents:entry},{type:'ESModule',path:'worker.mjs',contents:worker},{type:'ESModule',path:'firebase-id-token.mjs',contents:verifier}],compatibilityDate:'2025-08-01',d1Databases:{DB:'fixture-firebase'},bindings:{QNA_LOCAL_KEY:randomBytes(32).toString('hex'),QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test',FIXTURE_PUBLIC_JWK:jwk}}));
let db=await mf.getD1Database('DB');
let schema=(await readFile('migrations/0001-core.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);await db.batch(schema.map(s=>db.prepare(s)));await db.prepare(await readFile("migrations/0002-usage-guard.sql","utf8")).run();await db.batch((await readFile('migrations/0003-recipient-safety.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));await db.prepare(await readFile('migrations/0004-admin-overview-index.sql','utf8')).run();await db.batch((await readFile('migrations/0005-retention-indexes.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));await db.batch((await readFile('migrations/0006-revocation-cutoff.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
await db.batch([db.prepare("INSERT INTO accounts VALUES('internal-fixture','user',1,1,1)"),db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES('internal-fixture','fixture','Synthetic firebase person','initials')"),db.prepare("INSERT INTO firebase_fixture_identities(firebase_uid,uid) VALUES('synthetic-uid','internal-fixture')")]);
async function call(t,path='/v1/me',method='GET',body,idem){let headers={Authorization:'Bearer '+t};if(method!=='GET'){headers['Idempotency-Key']=idem;headers['Content-Type']='application/json'}let r=await mf.dispatchFetch('http://local.test'+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(body??{})});return {status:r.status,body:await r.json()}}
try{
await test('actual Worker verifies injected RSA test JWK and maps UID to internal account',async()=>{let r=await call(await token());assert.equal(r.status,200);assert.equal(r.body.profile.id,'internal-fixture');assert.equal(r.body.role,'user');assert.ok(!Object.hasOwn(r.body,'uid'));assert.equal((await call(await token(),'/v1/admin/reports')).status,403)});
await test('wrong project, signature, UID and provider fail closed',async()=>{for(let t of [await token({aud:'another-project'}),await token({},1),await token({sub:'unknown'}),await token({firebase:{sign_in_provider:'password'}})])assert.equal((await call(t)).status,401)});
await test('hardened verifier copy rejects over-long token lifetime through Worker',async()=>{assert.equal((await call(await token({exp:Math.floor(Date.now()/1000)+7200}))).status,401)});
await test('stale auth_time blocks sensitive actions, ordinary session still works',async()=>{
 const t=Math.floor(Date.now()/1000);
 // Refreshed session: current iat/exp, sign-in an hour ago.
 const stale=await token({iat:t,auth_time:t-3600,exp:t+600});
 assert.equal((await call(stale)).status,200);
 for(const [path,method,body,idem] of [
  ['/v1/me/export','GET'],
  ['/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'},'firebase-fresh-delete-1'],
  ['/v1/me/profile','PATCH',{username:'fixture',displayName:'Synthetic firebase person',avatar:'initials',bio:''},'firebase-fresh-profile-1'],
  ['/v1/me/settings','PATCH',{allowGuest:true},'firebase-fresh-settings-1'],
  ['/v1/me/safety','PATCH',{hiddenWords:[]},'firebase-fresh-safety-1'],
  ['/v1/admin/config','PATCH',{guestsPaused:true},'firebase-fresh-config-1'],
  ['/v1/admin/reports/case-1/decision','POST',{decision:'dismiss'},'firebase-fresh-decision-1'],
 ]){const r=await call(stale,path,method,body,idem);assert.deepEqual([r.status,r.body],[401,{error:'fresh_auth_required'}],path)}
 // Nothing mutated: profile/settings intact, account still active.
 const me=await call(await token());assert.equal(me.status,200);assert.equal(me.body.settings.allowGuest,false);
 // Near-boundary (exact 300s boundary is unit-tested in auth-verifier;
 // 290/310 here so parallel load cannot age the token across the line).
 const inside=await token({iat:t,auth_time:t-290,exp:t+600});
 assert.equal((await call(inside,'/v1/me/export')).status,200);
 const outside=await token({iat:t,auth_time:t-310,exp:t+600});
 assert.deepEqual([(await call(outside,'/v1/me/export')).status], [401]);
});
await test('synthetic token cannot satisfy fresh-auth once a verifier is wired',async()=>{
 const raw='A'.repeat(43);
 const digest=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))).toString('hex');
 await db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(digest,'internal-fixture',Math.floor(Date.now()/1000)+3600).run();
 const r=await call(raw,'/v1/me/export');
 assert.deepEqual([r.status,r.body],[401,{error:'fresh_auth_required'}]);
});
await test('valid signed external-style JWT still denied without local account age/terms/active',async()=>{let t=await token();await db.prepare("UPDATE accounts SET adult_verified=0 WHERE id='internal-fixture'").run();assert.equal((await call(t)).status,403);await db.prepare("UPDATE accounts SET adult_verified=1,terms_accepted=0 WHERE id='internal-fixture'").run();assert.equal((await call(t)).status,403);await db.prepare("UPDATE accounts SET terms_accepted=1,active=0 WHERE id='internal-fixture'").run();assert.equal((await call(t)).status,401)});
await test('revocation cutoff kills pre-cutoff token on me/export/delete; fresh sign-in passes',async()=>{await db.prepare("UPDATE accounts SET active=1,adult_verified=1,terms_accepted=1 WHERE id='internal-fixture'").run();let stale=await token({auth_time:Math.floor(Date.now()/1000)-120});assert.equal((await call(stale)).status,200);let cutoffSec=Math.floor(Date.now()/1000);await db.prepare('UPDATE firebase_fixture_identities SET tokens_valid_after_ms=?').bind(cutoffSec*1000).run();assert.equal((await call(stale)).status,401);assert.equal((await call(stale,'/v1/me/export')).status,401);assert.equal((await call(stale,'/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'},'firebase-revoked-delete-1')).status,401);let fresh=await token({auth_time:cutoffSec,iat:cutoffSec});assert.equal((await call(fresh)).status,200);await db.prepare('UPDATE firebase_fixture_identities SET tokens_valid_after_ms=0').run();assert.equal((await call(stale)).status,200);await db.prepare("UPDATE accounts SET active=0 WHERE id='internal-fixture'").run()});
await test('inactive mapped account keeps export/delete; replay exact, mapping scrubbed',async()=>{let t=await token();assert.equal((await call(t)).status,401);let exported=await call(t,'/v1/me/export');assert.equal(exported.status,200);assert.deepEqual(exported.body.items,[]);let out=await call(t,'/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'},'firebase-delete-001');assert.deepEqual([out.status,out.body],[200,{deleted:true,messagesDeleted:0}]);let replay=await call(await token(),'/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'},'firebase-delete-001');assert.deepEqual([replay.status,replay.body],[200,out.body]);assert.equal((await call(await token(),'/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'},'firebase-delete-002')).status,401);assert.equal((await call(await token(),'/v1/me/export')).status,401);assert.equal((await db.prepare('SELECT count(*) n FROM firebase_fixture_identities').first()).n,0);let actor=(await db.prepare("SELECT actor FROM idem WHERE route='POST /v1/me/delete'").first()).actor;assert.ok(actor.startsWith('account-delete:')&&!actor.includes('internal-fixture')&&!actor.includes('synthetic-uid'))});
}finally{await mf.dispose()}
// Error-mapping readiness: a future injected revocation/fresh-auth boundary
// must keep its distinct signal through the Worker, never flatten to a
// generic 401 (revocation outage is 503, fresh-auth is its own 401 code).
await test('worker maps verifier failure codes fail-closed and distinctly',async()=>{
 const entry2=`import {fetchHandler} from './worker.mjs';
 export default {fetch(req,env){return fetchHandler(req,env,async r=>{
  const code=r.headers.get('Authorization').split(' ')[1].split('.')[0];
  throw Object.assign(new Error(code),{code})})}}`;
 const mf2=new Miniflare(convertV4MiniflareOptions({modules:[{type:'ESModule',path:'entry.mjs',contents:entry2},{type:'ESModule',path:'worker.mjs',contents:worker}],compatibilityDate:'2025-08-01',d1Databases:{DB:'fixture-firebase-errors'},bindings:{QNA_LOCAL_KEY:randomBytes(32).toString('hex'),QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'}}));
 try{
  const db2=await mf2.getD1Database('DB');
  await db2.prepare('CREATE TABLE revision(id INTEGER PRIMARY KEY,rev INTEGER NOT NULL)').run();
  await db2.prepare('INSERT INTO revision VALUES(1,0)').run();
  for(const [code,status,error] of [
   ['keys-unavailable',503,'identity_keys_unavailable'],
   ['revocation-unavailable',503,'auth_unavailable'],
   ['fresh-auth-required',401,'fresh_auth_required'],
   ['invalid-token',401,'sign_in_required'],
   ['something-else',401,'sign_in_required'],
  ]){
   const r=await mf2.dispatchFetch('http://local.test/v1/me',{headers:{Authorization:`Bearer ${code}.bbb.ccc`}});
   assert.deepEqual([r.status,await r.json()],[status,{error}],code);
  }
 }finally{await mf2.dispose()}
});
