// Worker/D1 ports of backend round-5 cross-review hardening
// (backend/test_hardening_r5.py), mirrored test-for-test:
// reported-by-owner content must not resurface on owner/public surfaces
// (event queue/decision, publish, OBS), unauthenticated public reads use
// the isolated public_read quota, other accounts' internal uids are never
// projected (profile/discover, admin excluded from discover),
// recipient-filtered normal-priority rows create no admin-preview screen
// case, and a malformed Authorization header fails closed everywhere.
// Synthetic fixtures only, no network/accounts.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const key=randomBytes(32).toString('hex');
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01',d1Databases:{DB:'hardening-ports'},bindings:{QNA_LOCAL_KEY:key,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'}}));
const db=await mf.getD1Database('DB');
async function apply(file){let sql=(await readFile(file,'utf8')).replace(/^--.*$/gm,'');await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)))}
await apply('migrations/0001-core.sql');
await db.prepare(await readFile('migrations/0002-usage-guard.sql','utf8')).run(); // trigger body contains ';'
for(let f of ['0003-recipient-safety','0004-admin-overview-index','0005-retention-indexes','0006-revocation-cutoff','0007-polls-event-window'])await apply('migrations/'+f+'.sql');
let tokens={},ids={};
for(let [name,role] of [['creator','user'],['sender','user'],['other','user'],['extra','user'],['fifth','user'],['moderator','admin']]){
 let id='fixture-'+name;ids[name]=id;tokens[name]=randomBytes(32).toString('base64url');
 await db.batch([db.prepare('INSERT INTO accounts VALUES(?,?,1,1,1)').bind(id,role),
  db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')").bind(id,name,'Synthetic '+name),
  db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(tokens[name]).digest('hex'),id,Math.floor(Date.now()/1000)+3600)]);
}
let counter=0;
async function call(who,path,method='GET',body,extra={}){
 let headers={...extra};if(who)headers.Authorization='Bearer '+(tokens[who]||who);
 if(method!=='GET'){headers['Idempotency-Key']='hardening-key-'+(++counter);headers['Content-Type']='application/json'}
 let res=await mf.dispatchFetch('http://local.test'+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(body??{})});
 return {status:res.status,body:await res.json()};
}
async function ok(...args){let r=await call(...args);assert.equal(r.status,200,JSON.stringify(r));return r.body}
const get=(who,path,extra)=>ok(who,path,'GET',undefined,extra);
const opaque=()=>randomBytes(32).toString('base64url');
const day=()=>Math.floor(Date.now()/86400000);
async function usage(bucket){
 let r=await db.prepare("SELECT amount FROM usage WHERE day=? AND actor='global' AND bucket=?").bind(day(),bucket).first();
 return r?r.amount:0;
}
async function setUsage(bucket,amount){
 await db.prepare('INSERT INTO usage VALUES(?,?,?,?) ON CONFLICT(day,actor,bucket) DO UPDATE SET amount=excluded.amount')
  .bind(day(),'global',bucket,amount).run();
}
function send(who,text='سؤال تجريبي للبرنامج؟',visibility='public',kind='question',event=null,recipient='creator'){
 let b={recipientUsername:recipient,text,kind,visibility,anonymous:true,consentToPublic:visibility==='public'};
 if(event!==null)b.eventId=event;
 return ok(who,'/v1/questions','POST',b);
}
try{
await test('reported event question hidden from queue, decision and publish',async()=>{
 let ev=await ok('creator','/v1/creator/events','POST',{title:'جلسة'});
 let q=(await send('sender','سؤال جلسة مبلغ عنه','public','question',ev.id)).id;
 await ok('creator','/v1/reports','POST',{targetId:q,reason:'spam'});
 assert.deepEqual((await get('creator','/v1/inbox')).items,[]);
 let queue=await get('creator','/v1/creator/events/'+ev.id+'/queue');
 assert.deepEqual(queue.items,[]);
 let r=await call('creator','/v1/creator/events/'+ev.id+'/questions/'+q+'/decision','POST',{decision:'approve'});
 assert.equal(r.status,404);
 r=await call('creator','/v1/questions/'+q+'/publish','POST',{answer:'رد',confirmPublic:true});
 assert.equal(r.status,404);
 // Safety actions on the reported row remain available to the owner.
 assert.equal((await ok('creator','/v1/questions/'+q+'/delete','POST',{confirmation:'DELETE_MESSAGE'})).deleted,true);
});
await test('owner report removes selected question from OBS',async()=>{
 let ev=await ok('creator','/v1/creator/events','POST',{title:'جلسة'});
 let q=(await send('other','سؤال بث مبلغ عنه','public','question',ev.id)).id;
 let route='/v1/creator/events/'+ev.id+'/questions/'+q+'/decision';
 await ok('creator',route,'POST',{decision:'approve'});
 await ok('creator',route,'POST',{decision:'publish',confirmPublic:true});
 let kase=(await get('moderator','/v1/admin/reports')).items.find(c=>c.kind==='event_publication');
 await ok('moderator','/v1/admin/reports/'+kase.id+'/decision','POST',{decision:'approve',note:'synthetic review'});
 assert.notEqual((await get(null,'/v1/obs/'+ev.publicSlug)).question,null);
 await ok('creator','/v1/reports','POST',{targetId:q,reason:'spam'});
 assert.deepEqual(await get(null,'/v1/obs/'+ev.publicSlug),{question:null});
});
await test('unauthenticated public reads use isolated public_read quota',async()=>{
 let q=(await send('extra','مصارحة خاصة للتجربة','private','confession')).id;
 let normalBefore=await usage('normal'),publicBefore=await usage('public_read');
 await get(null,'/v1/profiles/creator');
 assert.equal((await call(null,'/v1/obs/'+opaque())).status,404);
 assert.equal((await call(null,'/v1/receipts/'+opaque())).status,404);
 assert.equal(await usage('normal'),normalBefore);
 // Only the successful profile read commits a public_read unit; the two
 // 404s commit nothing (per-source attempt limiter bounds failure floods).
 assert.equal(await usage('public_read'),publicBefore+1);
 // Exhausting the authenticated quota does not block public reads, and
 // exhausting public reads does not block safety actions.
 await setUsage('normal',6000);
 try{
  assert.equal((await get(null,'/v1/profiles/creator')).profile.username,'creator');
  assert.equal((await call('other','/v1/feed')).status,429);
  await setUsage('public_read',6000);
  let r=await call(null,'/v1/profiles/creator');
  assert.deepEqual([r.status,r.body.error],[429,'quota_public_read']);
  // Cap is checked before the handler: even an unknown OBS slug is 429,
  // matching backend budget()-before-handler order.
  r=await call(null,'/v1/obs/'+opaque());
  assert.deepEqual([r.status,r.body.error],[429,'quota_public_read']);
  await ok('creator','/v1/reports','POST',{targetId:q,reason:'harassment'});
 }finally{
  await setUsage('normal',normalBefore);
  await setUsage('public_read',publicBefore);
 }
});
await test('other profile and discover never project uid or admin',async()=>{
 let profile=(await get(null,'/v1/profiles/creator')).profile;
 assert.ok(!Object.hasOwn(profile,'id'));
 assert.ok(!JSON.stringify(profile).includes(ids.creator));
 // Authenticated view of another account is equally uid-free.
 profile=(await get('sender','/v1/profiles/creator')).profile;
 assert.ok(!Object.hasOwn(profile,'id'));
 assert.ok(!JSON.stringify(profile).includes(ids.creator));
 let items=(await get('sender','/v1/discover')).items;
 let usernames=items.map(x=>x.username);
 assert.ok(usernames.includes('creator'));
 assert.ok(!usernames.includes('moderator'));
 assert.ok(items.every(x=>!Object.hasOwn(x,'id')));
 assert.ok(!JSON.stringify(items).includes(ids.creator));
 assert.ok(!JSON.stringify(items).includes(ids.moderator));
 // The account holder still sees their own id on /me.
 assert.equal((await get('creator','/v1/me')).profile.id,ids.creator);
});
await test('filtered normal-priority creates no admin-preview screen case',async()=>{
 await ok('other','/v1/me/safety','PATCH',{hiddenWords:['banana']});
 let out=await send('fifth','banana idiot','private','confession',null,'other');
 assert.equal(out.status,'pending'); // filter stays masked
 let cases=(await get('moderator','/v1/admin/reports')).items;
 assert.deepEqual(cases.filter(c=>c.kind==='screen'),[]);
 assert.ok(!JSON.stringify(cases).includes('banana'));
 assert.deepEqual((await get('other','/v1/inbox')).items.filter(x=>x.id===out.id),[]);
 assert.deepEqual((await get('other','/v1/me/export')).items.filter(x=>x.id===out.id),[]);
 // High-priority filtered content still reaches safety review.
 await send('extra','banana doxx fixture','private','confession',null,'other');
 cases=(await get('moderator','/v1/admin/reports')).items;
 let screen=cases.filter(c=>c.kind==='screen');
 assert.equal(screen.length,1);
 assert.equal(screen[0].priority,'high');
});
await test('malformed Authorization fails closed, never anonymous',async()=>{
 assert.equal((await call(null,'/v1/profiles/creator')).status,200);
 for(let value of ['Basic abc','Bearer','Bearer ','Bearer a b','bearer '+tokens.creator]){
  let r=await call(null,'/v1/profiles/creator','GET',undefined,{Authorization:value});
  assert.deepEqual([r.status,r.body], [401,{error:'invalid_token'}],value);
 }
 // Public capability routes fail closed too, not anonymous downgrade.
 for(let path of ['/v1/obs/'+opaque(),'/v1/receipts/'+opaque()]){
  let r=await call(null,path,'GET',undefined,{Authorization:'Basic abc'});
  assert.deepEqual([r.status,r.body],[401,{error:'invalid_token'}],path);
 }
 let r=await call(null,'/v1/guest/creator/challenge','POST',{adultProof:'x'},{Authorization:'Basic abc'});
 assert.deepEqual([r.status,r.body],[401,{error:'invalid_token'}]);
 // Well-formed but unknown bearer on a public profile still 401s via auth.
 r=await call(null,'/v1/profiles/creator','GET',undefined,{Authorization:'Bearer '+opaque()});
 assert.equal(r.status,401);
});
}finally{await mf.dispose()}
