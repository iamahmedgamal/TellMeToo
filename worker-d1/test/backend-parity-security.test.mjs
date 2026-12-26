import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {randomBytes,createHash,createHmac,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
// Parity with the backend security fixes integrated in e94a25a
// (backend/test_server.py): export masking of inbox-hidden received content,
// per-actor safety budget cap, per-source unauthenticated read budgets, and
// the 7-day retention sweep. Synthetic fixtures only, no network/accounts.
const key=randomBytes(32).toString('hex');
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01',d1Databases:{DB:'backend-parity-security'},bindings:{QNA_LOCAL_KEY:key,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'}}));
const db=await mf.getD1Database('DB');
const apply=async path=>db.batch((await readFile(path,'utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
await apply('migrations/0001-core.sql');
await db.prepare(await readFile('migrations/0002-usage-guard.sql','utf8')).run();
await apply('migrations/0003-recipient-safety.sql');
await apply('migrations/0004-admin-overview-index.sql');
await apply('migrations/0005-retention-indexes.sql');
let tokens={},ids={};
for(let name of ['creator','sender','other','admin','extra']){
 let id='fixture-'+name;ids[name]=id;tokens[name]=randomBytes(32).toString('base64url');
 await db.batch([db.prepare('INSERT INTO accounts VALUES(?,?,?,?,1)').bind(id,name==='admin'?'admin':'user',1,1),
  db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')").bind(id,name,'Synthetic '+name),
  db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(tokens[name]).digest('hex'),id,Math.floor(Date.now()/1000)+3600)]);
}
let counter=0;
async function call(who,path,method='GET',body,idem,extra={}){
 let headers={...extra};if(who)headers.Authorization='Bearer '+(tokens[who]||who);
 if(method!=='GET'){headers['Idempotency-Key']=idem||'bpsec-key-'+(++counter);headers['Content-Type']='application/json'}
 let res=await mf.dispatchFetch('http://local.test'+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(body??{})});
 return {status:res.status,body:await res.json()};
}
async function ok(...args){let r=await call(...args);assert.equal(r.status,200,JSON.stringify(r));return r.body}
const get=(who,path,extra)=>ok(who,path,'GET',undefined,undefined,extra);
const confession=text=>({recipientUsername:'creator',text,kind:'confession',visibility:'private',anonymous:false,consentToPublic:false});
const day=()=>Math.floor(Date.now()/86400000);
const nowS=()=>Math.floor(Date.now()/1000);
// Usage actor for an unauthenticated read: HMAC digest of [kind,object?,source]
// truncated to 16 hex chars, exactly as backend budget() keys it. The raw
// source address itself is never stored.
function unauthActor(kind,object,source){
 const macKey=createHmac('sha256',Buffer.from(key,'hex')).update('qna-d1-digest-v1').digest();
 const parts=object===null?[kind,source]:[kind,object,source];
 return kind+':'+createHmac('sha256',macKey).update(JSON.stringify(parts)).digest('hex').slice(0,16);
}
async function seedUsage(actor,bucket,amount){
 await db.prepare('INSERT INTO usage VALUES(?,?,?,?) ON CONFLICT(day,actor,bucket) DO UPDATE SET amount=excluded.amount')
  .bind(day(),actor,bucket,amount).run();
}
function proof(handle='synthetic-adult-'+randomUUID()){
 const capKey=createHmac('sha256',Buffer.from(key,'hex')).update('qna-d1-cap-v1').digest();
 const body=Buffer.from(JSON.stringify({purpose:'adult_guest',adult:true,terms:true,handle,jti:randomUUID(),exp:nowS()+300})).toString('base64url');
 return body+'.'+createHmac('sha256',capKey).update(body).digest('base64url');
}
try{
await test('0005 retention indexes exist',async()=>{
 let rows=(await db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name IN ('idem_created_idx','receipts_expires_idx','used_guest_tokens_expires_idx')").all()).results;
 assert.equal(rows.length,3);
});
await test('export masks received content hidden from inbox; author copy readable',async()=>{
 let blocked=(await ok('sender','/v1/questions','POST',confession('مصارحة محظورة للتجربة'))).id;
 await ok('creator','/v1/questions/'+blocked+'/block-sender','POST',{});
 let reported=(await ok('other','/v1/questions','POST',confession('مصارحة مبلغ عنها للتجربة'))).id;
 await ok('creator','/v1/reports','POST',{targetId:reported,reason:'spam'});
 let rejected=(await ok('admin','/v1/questions','POST',confession('مصارحة مرفوضة للتجربة'))).id;
 await ok('creator','/v1/questions/'+rejected+'/reject','POST',{});
 let suspended=(await ok('extra','/v1/questions','POST',confession('مصارحة موقوفة للتجربة'))).id;
 await db.prepare('INSERT INTO blocked_principals VALUES(?)').bind('u:'+ids.extra).run();
 assert.deepEqual((await get('creator','/v1/inbox')).items,[]);
 let items=Object.fromEntries((await get('creator','/v1/me/export')).items.map(x=>[x.id,x]));
 assert.deepEqual(Object.keys(items).sort(),[blocked,reported,rejected,suspended].sort());
 for(let x of Object.values(items)){
  assert.equal(x.direction,'received');assert.equal(x.text,null);
  assert.equal(x.answer,null);assert.equal(x.sender,null);
 }
 let raw=JSON.stringify(items);
 for(let secret of ['مصارحة محظورة','مصارحة مبلغ','مصارحة مرفوضة','مصارحة موقوفة',ids.sender,ids.other,ids.extra])
  assert.ok(!raw.includes(secret),secret);
 // The author's own sent copy stays readable.
 let sent=(await get('sender','/v1/me/export')).items;
 assert.deepEqual(sent.map(x=>x.text),['مصارحة محظورة للتجربة']);
 await db.prepare('DELETE FROM blocked_principals WHERE principal=?').bind('u:'+ids.extra).run();
});
await test('unauthenticated read budget is per source+object, never shared',async()=>{
 const srcA={'CF-Connecting-IP':'203.0.113.1'},srcB={'CF-Connecting-IP':'203.0.113.2'};
 // Profile: per-source bucket (all profiles share the source's allowance).
 await seedUsage(unauthActor('public_profile',null,'203.0.113.1'),'ops',160);
 let r=await call(null,'/v1/profiles/creator','GET',undefined,undefined,srcA);
 assert.deepEqual([r.status,r.body.error],[429,'quota_ops']);
 assert.equal((await get(null,'/v1/profiles/creator',srcB)).profile.username,'creator');
 assert.equal((await get('other','/v1/profiles/creator')).profile.username,'creator');
 // OBS: per source+object bucket.
 let ev=await ok('creator','/v1/creator/events','POST',{title:'جلسة تجريبية'});
 await seedUsage(unauthActor('obs',ev.publicSlug,'203.0.113.1'),'ops',160);
 r=await call(null,'/v1/obs/'+ev.publicSlug,'GET',undefined,undefined,srcA);
 assert.deepEqual([r.status,r.body.error],[429,'quota_ops']);
 assert.deepEqual(await get(null,'/v1/obs/'+ev.publicSlug,srcB),{question:null});
 // Receipt: per source+object bucket.
 await ok('creator','/v1/me/settings','PATCH',{allowGuest:true});
 let guestToken=(await ok(null,'/v1/guest/creator/challenge','POST',{adultProof:proof()})).guestToken;
 let g=await ok(null,'/v1/guest/creator','POST',{guestToken,text:'guest parity fixture',kind:'question',visibility:'private',anonymous:true,consentToPublic:false});
 await seedUsage(unauthActor('receipt',g.receiptToken,'203.0.113.1'),'ops',160);
 r=await call(null,'/v1/receipts/'+g.receiptToken,'GET',undefined,undefined,srcA);
 assert.deepEqual([r.status,r.body.error],[429,'quota_ops']);
 assert.equal((await get(null,'/v1/receipts/'+g.receiptToken,srcB)).status,'pending');
 // Raw source addresses are never stored as usage actors.
 assert.equal((await db.prepare("SELECT count(*) n FROM usage WHERE actor LIKE '%203.0.113%'").first()).n,0);
});
await test('retention sweep expires idem, receipts, guest tokens and old usage',async()=>{
 await ok('creator','/v1/me/safety','PATCH',{hiddenWords:['banana']},'retention-old-01');
 await ok('creator','/v1/me/safety','PATCH',{hiddenWords:[]},'retention-new-01');
 let old=nowS()-8*86400;
 await db.prepare("UPDATE idem SET created=? WHERE key='retention-old-01'").bind(old).run();
 let qid=(await db.prepare('SELECT id FROM questions LIMIT 1').first()).id;
 await db.batch([
  db.prepare('INSERT INTO receipts VALUES(?,?,?)').bind('expired-fixture',qid,old),
  db.prepare('INSERT INTO receipts VALUES(?,?,?)').bind('fresh-fixture',qid,nowS()+3600),
  db.prepare('INSERT INTO used_guest_tokens VALUES(?,?)').bind('expired-jti',old),
  db.prepare('INSERT INTO used_guest_tokens VALUES(?,?)').bind('fresh-jti',nowS()+3600),
  db.prepare('INSERT INTO usage VALUES(?,?,?,?)').bind(day()-8,'global','normal',1),
  db.prepare('INSERT INTO usage VALUES(?,?,?,?)').bind(day()-7,'retention-boundary','ops',1),
 ]);
 await get('other','/v1/feed');
 assert.equal(await db.prepare("SELECT key FROM idem WHERE key='retention-old-01'").first(),null);
 assert.ok(await db.prepare("SELECT key FROM idem WHERE key='retention-new-01'").first());
 assert.equal(await db.prepare("SELECT token_hash FROM receipts WHERE token_hash='expired-fixture'").first(),null);
 assert.ok(await db.prepare("SELECT token_hash FROM receipts WHERE token_hash='fresh-fixture'").first());
 assert.equal(await db.prepare("SELECT jti FROM used_guest_tokens WHERE jti='expired-jti'").first(),null);
 assert.ok(await db.prepare("SELECT jti FROM used_guest_tokens WHERE jti='fresh-jti'").first());
 assert.equal((await db.prepare('SELECT count(*) n FROM usage WHERE day<?').bind(day()-7).first()).n,0);
 assert.ok(await db.prepare("SELECT amount FROM usage WHERE day=? AND actor='retention-boundary'").bind(day()-7).first());
 // Safety records are not swept: cases/audit/block tombstones remain.
 assert.ok((await db.prepare('SELECT count(*) n FROM cases').first()).n>0);
 assert.ok((await db.prepare('SELECT count(*) n FROM audit').first()).n>0);
 assert.ok((await db.prepare('SELECT count(*) n FROM blocks').first()).n>0);
});
await test('expired idem receipt re-executes instead of replaying',async()=>{
 await ok('creator','/v1/me/safety','PATCH',{hiddenWords:['banana']},'retention-replay-01');
 await ok('creator','/v1/me/safety','PATCH',{hiddenWords:[]},'retention-replay-02');
 await db.prepare("UPDATE idem SET created=? WHERE key='retention-replay-01'").bind(nowS()-8*86400).run();
 // Same key+body after expiry: backend purges before lookup, so the mutation
 // runs again (hidden words return) rather than replaying the stored response.
 let out=await ok('creator','/v1/me/safety','PATCH',{hiddenWords:['banana']},'retention-replay-01');
 assert.deepEqual(out.hiddenWords,['banana']);
 assert.deepEqual((await get('creator','/v1/me/safety')).hiddenWords,['banana']);
 let row=await db.prepare("SELECT created FROM idem WHERE key='retention-replay-01'").first();
 assert.ok(row.created>nowS()-3600);
 await ok('creator','/v1/me/safety','PATCH',{hiddenWords:[]});
});
await test('safety budget per-actor cap protects the shared reserve',async()=>{
 let target=(await ok('creator','/v1/questions','POST',{recipientUsername:'other',text:'safety cap fixture',kind:'question',visibility:'private',anonymous:true,consentToPublic:false})).id;
 await seedUsage('u:'+ids.creator,'safety_ops',500);
 let r=await call('creator','/v1/reports','POST',{targetId:target,reason:'harassment'});
 assert.deepEqual([r.status,r.body.error],[429,'quota_safety_ops']);
 // Another actor's safety action still works; the reserve is not drained.
 await ok('other','/v1/reports','POST',{targetId:target,reason:'spam'});
 let used=(await db.prepare("SELECT amount FROM usage WHERE day=? AND actor='global' AND bucket='safety'").bind(day()).first()).amount;
 assert.ok(used<1500);
 // Safety reads are capped per actor too (admin overview).
 await seedUsage('u:'+ids.admin,'safety_ops',500);
 r=await call('admin','/v1/admin/overview');
 assert.deepEqual([r.status,r.body.error],[429,'quota_safety_ops']);
 await db.prepare("DELETE FROM usage WHERE day=? AND actor=? AND bucket='safety_ops'").bind(day(),'u:'+ids.admin).run();
 assert.equal((await call('admin','/v1/admin/overview')).status,200);
});
}finally{await mf.dispose()}
