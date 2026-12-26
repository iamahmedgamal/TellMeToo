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
let schema=(await readFile('migrations/0001-core.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);await db.batch(schema.map(s=>db.prepare(s)));await db.prepare(await readFile("migrations/0002-usage-guard.sql","utf8")).run();await db.batch((await readFile('migrations/0003-recipient-safety.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));await db.prepare(await readFile('migrations/0004-admin-overview-index.sql','utf8')).run();
await db.batch([db.prepare("INSERT INTO accounts VALUES('internal-fixture','user',1,1,1)"),db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES('internal-fixture','fixture','Synthetic firebase person','initials')"),db.prepare("INSERT INTO firebase_fixture_identities VALUES('synthetic-uid','internal-fixture')")]);
async function call(t,path='/v1/me'){let r=await mf.dispatchFetch('http://local.test'+path,{headers:{Authorization:'Bearer '+t}});return {status:r.status,body:await r.json()}}
try{
await test('actual Worker verifies injected RSA test JWK and maps UID to internal account',async()=>{let r=await call(await token());assert.equal(r.status,200);assert.equal(r.body.profile.id,'internal-fixture');assert.equal(r.body.role,'user');assert.ok(!Object.hasOwn(r.body,'uid'));assert.equal((await call(await token(),'/v1/admin/reports')).status,403)});
await test('wrong project, signature, UID and provider fail closed',async()=>{for(let t of [await token({aud:'another-project'}),await token({},1),await token({sub:'unknown'}),await token({firebase:{sign_in_provider:'password'}})])assert.equal((await call(t)).status,401)});
await test('hardened verifier copy rejects over-long token lifetime through Worker',async()=>{assert.equal((await call(await token({exp:Math.floor(Date.now()/1000)+7200}))).status,401)});
await test('valid signed external-style JWT still denied without local account age/terms/active',async()=>{let t=await token();await db.prepare("UPDATE accounts SET adult_verified=0 WHERE id='internal-fixture'").run();assert.equal((await call(t)).status,403);await db.prepare("UPDATE accounts SET adult_verified=1,terms_accepted=0 WHERE id='internal-fixture'").run();assert.equal((await call(t)).status,403);await db.prepare("UPDATE accounts SET terms_accepted=1,active=0 WHERE id='internal-fixture'").run();assert.equal((await call(t)).status,401)});
}finally{await mf.dispose()}
