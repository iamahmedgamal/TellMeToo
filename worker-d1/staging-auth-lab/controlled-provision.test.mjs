import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createFirebaseVerifier } from '../src/firebase-id-token.mjs';
import { createControlledProvisioner } from './controlled-provision.mjs';
import { scopedApi } from '../../web/src/staging-auth.mjs';
const project='tellmetoo-controlled-test',key=randomBytes(32).toString('hex');
const pair = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'prod-test-key', alg: 'RS256', use: 'sig' };
const encode = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
async function token(sub = 'fb-user-1', claims = {}) {
  const t = Math.floor(Date.now() / 1000);
  const body = encode({ alg: 'RS256', kid: 'prod-test-key', typ: 'JWT' }) + '.' + encode({
    iss: 'https://securetoken.google.com/' + project, aud: project, sub,
    iat: t, auth_time: t - 1, exp: t + 600, firebase: { sign_in_provider: 'google.com' }, ...claims,
  });
  return body + '.' + Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(body))).toString('base64url');
}

const [productionSrc, verifierSrc, workerSrc] = await Promise.all([
  readFile('src/production.mjs', 'utf8'), readFile('src/firebase-id-token.mjs', 'utf8'), readFile('worker.mjs', 'utf8'),
]);
const entry = `import {createProductionHandler} from './src/production.mjs';
export default createProductionHandler({fetcher: async (url, init) => {
  if (url !== 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com' || init.redirect !== 'error') throw new Error('fixture blocked');
  return Response.json({keys: [${JSON.stringify(jwk)}]}, {headers: {'Cache-Control': 'max-age=60'}});
}});`;
const mf = new Miniflare(convertV4MiniflareOptions({
  modules: [
    { type: 'ESModule', path: 'entry.mjs', contents: entry },
    { type: 'ESModule', path: 'src/production.mjs', contents: productionSrc },
    { type: 'ESModule', path: 'src/firebase-id-token.mjs', contents: verifierSrc },
    { type: 'ESModule', path: 'worker.mjs', contents: workerSrc },
  ],
  compatibilityDate: '2025-08-01',
  d1Databases: { DB: 'tellmetoo-prod-entry-test' },
  bindings: {
    QNA_ENVIRONMENT: 'production', TELLMETOO_AUTH_MODE: 'firebase-staging',
    QNA_KEY: key, FIREBASE_PROJECT_ID: project,
    QNA_CORS_ORIGINS: 'https://app.example.test,https://obs.example.test', QNA_VERSION: 'test',
  },
}));
const db = await mf.getD1Database('DB');
for (const file of ['0001-core.sql', '0002-usage-guard.sql', '0003-recipient-safety.sql',
  '0004-admin-overview-index.sql', '0005-retention-indexes.sql', '0006-revocation-cutoff.sql',
  '0007-polls-event-window.sql', '0008-production-identity.sql','0009-profile-social-counts.sql']) {
  const sql = (await readFile('migrations/' + file, 'utf8')).replace(/^--.*$/gm, '');
  if (sql.includes('CREATE TRIGGER')) await db.prepare(sql).run();
  else await db.batch(sql.split(';').map((s) => s.trim()).filter(Boolean).map((s) => db.prepare(s)));
}

const verifyToken=createFirebaseVerifier({projectId:project,fetcher:async(url,init)=>{
 assert.equal(url,'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');assert.equal(init.redirect,'error');
 return Response.json({keys:[jwk]},{headers:{'Cache-Control':'max-age=60'}});
}});
const make=(overrides={})=>createControlledProvisioner({
 db,secret:key,mode:'explicit-local-test',projectId:project,verifyToken,
 approvals:[
 {uid:'synthetic-qa-one',username:'qa_one',adultFixture:true,termsFixture:true},
 {uid:'synthetic-qa-two',username:'qa_two',adultFixture:true,termsFixture:true},
 {uid:'synthetic-qa-three',username:'qa_collision',adultFixture:true,termsFixture:true},
 {uid:'synthetic-qa-four',username:'qa_collision',adultFixture:true,termsFixture:true},
 ],...overrides});
const p=make();
let seq=0;
async function call(t,path='/v1/me',method='GET',body){
 const headers={Authorization:'Bearer '+t};
 if(method!=='GET'){headers['Content-Type']='application/json';headers['Idempotency-Key']='controlled-'+(++seq);}
 const r=await mf.dispatchFetch('http://local.test'+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(body??{})});
 return [r.status,await r.json()];
}
const t1=await token('synthetic-qa-one'),t2=await token('synthetic-qa-two');
try{
 await test('local-only explicit approvals, malformed or wrong-provider identity cannot provision',async()=>{
  assert.throws(()=>make({mode:'production'}),/local_only/);
  assert.throws(()=>make({projectId:'real-project'}),/local_only/);
  assert.throws(()=>make({approvals:[{uid:'synthetic-qa-x',username:'qa_xxx',adultFixture:false,termsFixture:true}]}),/invalid_approval/);
  await assert.rejects(p('invalid'),/identity_invalid/);
  await assert.rejects(p(await token('synthetic-qa-one',{firebase:{sign_in_provider:'password'}})),/identity_invalid/);
  await assert.rejects(p(await token('synthetic-qa-one',{aud:'wrong-project'})),/identity_invalid/);
  await assert.rejects(p(await token('synthetic-qa-one',{auth_time:Math.floor(Date.now()/1000)-350})),/identity_invalid/);
  await assert.rejects(p(await token('synthetic-qa-other')),/approval_required/);
  assert.equal((await call(t1))[0],401);
  assert.equal((await db.prepare('SELECT count(*) n FROM accounts').first()).n,0);
 });
 await test('same signed UID concurrent provisioning idempotently maps one account; no email merge or claims elevation',async()=>{
  const claims=await token('synthetic-qa-one',{email:'synthetic@example.invalid',admin:true,role:'admin'});
  const results=await Promise.all([p(t1),p(claims),make()(t1)]);
  assert.equal(new Set(results.map(r=>r.accountId)).size,1);
  assert.equal(results.filter(r=>r.status==='created').length,1);
  const other=await p(await token('synthetic-qa-two',{email:'synthetic@example.invalid'}));
  assert.notEqual(other.accountId,results[0].accountId);
  assert.equal((await db.prepare('SELECT count(*) n FROM accounts').first()).n,2);
  assert.equal((await db.prepare('SELECT count(*) n FROM firebase_identities').first()).n,2);
  assert.equal((await db.prepare('SELECT count(*) n FROM firebase_fixture_identities').first()).n,0);
  const [status,me]=await call(claims);assert.equal(status,200);assert.equal(me.role,'user');
  assert.equal(me.profile.username,'qa_one');assert.equal(me.settings.allowGuest,false);
  assert.ok(!JSON.stringify(me).includes('synthetic-qa-one')&&!JSON.stringify(me).includes('example.invalid'));
  assert.equal((await call(claims,'/v1/admin/reports'))[0],403);
 });
 await test('concurrent conflicting approved handles fail atomically with no orphan rows',async()=>{
  const result=await Promise.allSettled([p(await token('synthetic-qa-three')),p(await token('synthetic-qa-four'))]);
  assert.equal(result.filter(x=>x.status==='fulfilled').length,1);
  assert.match(result.find(x=>x.status==='rejected').reason.message,/username_unavailable/);
  for(const table of ['accounts','profiles','firebase_identities','username_history'])assert.equal((await db.prepare('SELECT count(*) n FROM '+table).first()).n,3,table);
 });
 await test('actual production worker Q&A from independently signed controlled accounts respects private anonymity',async()=>{
  const created=await call(t1,'/v1/questions','POST',{recipientUsername:'qa_two',text:'رسالة تجريبية خاصة',kind:'confession',visibility:'private',anonymous:true,consentToPublic:false});
  assert.equal(created[0],200);const id=created[1].id;
  const inbox=await call(t2,'/v1/inbox');assert.equal(inbox[0],200);assert.equal(inbox[1].items[0].id,id);
  assert.equal(inbox[1].items[0].sender,null);assert.equal(inbox[1].items[0].text,'رسالة تجريبية خاصة');
  assert.equal((await call(t1,'/v1/inbox'))[1].items.length,0);
  assert.notEqual((await call(t2,'/v1/questions/'+id+'/publish','POST',{answer:'جواب',confirmPublic:true}))[0],200);
 });
 await test('actual Web staged scoped transport uses signed account tokens against local D1 core',async()=>{
  const user1={uid:'synthetic-qa-one',getIdToken:async()=>t1},user2={uid:'synthetic-qa-two',getIdToken:async()=>t2};
  const a1={currentUser:user1},a2={currentUser:user2};
  const conf={apiOrigin:'https://tellmetoo-staging.example-account.workers.dev'};
  const bridge=(url,options)=>mf.dispatchFetch('http://local.test'+url.pathname+url.search,options);
  const web1=scopedApi(conf,a1,user1,bridge),web2=scopedApi(conf,a2,user2,bridge);
  assert.equal((await web1.request('GET','/v1/me')).profile.username,'qa_one');
  assert.equal((await web2.request('GET','/v1/me')).profile.username,'qa_two');
  const question=await web1.request('POST','/v1/questions',{recipientUsername:'qa_two',text:'Synthetic browser private question',kind:'question',visibility:'private',anonymous:true,consentToPublic:false},'web-stage-qa-1');
  const inbox=await web2.request('GET','/v1/inbox');
  const q=inbox.items.find(x=>x.id===question.id);assert.ok(q);assert.equal(q.sender,null);
  assert.ok(!(await web1.request('GET','/v1/inbox')).items.some(x=>x.id===question.id));
  web1.close();await assert.rejects(web1.request('GET','/v1/inbox'),/session_ended/);
 });
 await test('local suspension and revocation prevent reprovision; deletion cannot revive immutable approval',async()=>{
  const mapping=await db.prepare("SELECT uid FROM firebase_identities WHERE firebase_uid='synthetic-qa-one'").first();
  await db.batch([db.prepare("UPDATE revision SET rev=rev+1 WHERE id=1"),db.prepare('UPDATE accounts SET active=0 WHERE id=?').bind(mapping.uid)]);
  await assert.rejects(p(t1),/mapping_ineligible/);assert.equal((await call(t1))[0],401);
  await db.batch([db.prepare("UPDATE revision SET rev=rev+1 WHERE id=1"),db.prepare('UPDATE accounts SET active=1 WHERE id=?').bind(mapping.uid),db.prepare('UPDATE firebase_identities SET tokens_valid_after_ms=? WHERE uid=?').bind(Date.now()+10000,mapping.uid)]);
  await assert.rejects(p(t1),/mapping_ineligible/);assert.equal((await call(t1))[0],401);
  await db.batch([db.prepare("UPDATE revision SET rev=rev+1 WHERE id=1"),db.prepare('UPDATE firebase_identities SET tokens_valid_after_ms=0 WHERE uid=?').bind(mapping.uid)]);
  const deleted=await call(t1,'/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'});assert.equal(deleted[0],200);
  assert.equal((await call(t1))[0],401);await assert.rejects(p(t1),/username_unavailable/);
  assert.equal((await db.prepare("SELECT count(*) n FROM firebase_identities WHERE firebase_uid='synthetic-qa-one'").first()).n,0);
 });
}finally{await mf.dispose()}
