// Parity with the backend round-3 fixes (backend/test_high_risk_gaps.py):
// independent moderation review, suspended/ineligible export+delete data
// rights, and account-delete identifier scrub with exact idempotent replay.
// Synthetic fixtures only, no network/accounts/deployment.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {randomBytes,createHash,createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const key=randomBytes(32).toString('hex');
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01',d1Databases:{DB:'independent-data-rights'},bindings:{QNA_LOCAL_KEY:key,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'}}));
const db=await mf.getD1Database('DB');
const apply=async path=>db.batch((await readFile(path,'utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
await apply('migrations/0001-core.sql');
await db.prepare(await readFile('migrations/0002-usage-guard.sql','utf8')).run();
await apply('migrations/0003-recipient-safety.sql');
await apply('migrations/0004-admin-overview-index.sql');
await apply('migrations/0005-retention-indexes.sql');
// Username-history digest exactly as worker digest(['username',name]), so a
// tombstone row exists to scrub like backend seed() creates.
const macKey=createHmac('sha256',Buffer.from(key,'hex')).update('qna-d1-digest-v1').digest();
const usernameDigest=name=>createHmac('sha256',macKey).update(JSON.stringify(['username',name])).digest('hex');
let tokens={},ids={};
for(let [name,username,role,adult,terms] of [
 ['creator','creator','user',1,1],['sender','sender','user',1,1],
 ['other','other','user',1,1],['admin','moderator','admin',1,1],
 ['admin2','moderator_two','admin',1,1],['childx','childx','user',0,1],
 ['notermsx','notermsx','user',1,0],['racer','racer','user',1,1]]){
 let id='fixture-'+name;ids[name]=id;tokens[name]=randomBytes(32).toString('base64url');
 await db.batch([db.prepare('INSERT INTO accounts VALUES(?,?,?,?,1)').bind(id,role,adult,terms),
  db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')").bind(id,username,'Synthetic '+name),
  db.prepare('INSERT INTO username_history VALUES(?,?)').bind(usernameDigest(username),id),
  db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(tokens[name]).digest('hex'),id,Math.floor(Date.now()/1000)+3600)]);
}
let counter=0;
async function call(who,path,method='GET',body,idem){
 let headers={};if(who)headers.Authorization='Bearer '+(tokens[who]||who);
 if(method!=='GET'){headers['Idempotency-Key']=idem||'idr-key-'+(++counter);headers['Content-Type']='application/json'}
 let res=await mf.dispatchFetch('http://local.test'+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(body??{})});
 return {status:res.status,body:await res.json()};
}
async function ok(...args){let r=await call(...args);assert.equal(r.status,200,JSON.stringify(r));return r.body}
const get=(who,path)=>ok(who,path);
const send=(who,recipient,text,kind='question',visibility='public',extra={})=>
 ok(who,'/v1/questions','POST',{recipientUsername:recipient,text,kind,visibility,anonymous:true,consentToPublic:visibility==='public',...extra});
const decide=(who,caseId,decision)=>call(who,'/v1/admin/reports/'+caseId+'/decision','POST',{decision});
const queueIds=async(who,query='')=>(await get(who,'/v1/admin/reports'+query)).items.map(x=>x.id);
const count=async(sql,...p)=>(await db.prepare(sql).bind(...p).first()).n;
try{
await test('admin cannot self-review own publication; another moderator can',async()=>{
 let openBefore=(await get('admin','/v1/admin/overview')).openCases;
 let qid=(await send('sender','moderator','سؤال عام موجه للمراجع؟')).id;
 let caseId=(await ok('admin','/v1/questions/'+qid+'/publish','POST',{answer:'إجابة المراجع',confirmPublic:true})).caseId;
 // Conflicted moderator sees neither preview nor summary; case stays open
 // and still counts in the aggregate overview (backend parity).
 assert.ok(!(await queueIds('admin')).includes(caseId));
 assert.ok(!(await queueIds('admin','?summary=1')).includes(caseId));
 assert.ok(!(await queueIds('admin','?priority=normal')).includes(caseId));
 assert.equal((await get('admin','/v1/admin/overview')).openCases,openBefore+1);
 let out=await decide('admin',caseId,'approve');
 assert.deepEqual([out.status,out.body.error],[403,'independent_reviewer_required']);
 // Validation order matches backend: bad decision/note beat the conflict.
 assert.deepEqual([(await decide('admin',caseId,'bogus')).status,(await decide('admin',caseId,'bogus')).body.error],[400,'invalid_decision']);
 let badNote=await call('admin','/v1/admin/reports/'+caseId+'/decision','POST',{decision:'approve',note:123});
 assert.deepEqual([badNote.status,badNote.body.error],[400,'invalid_note']);
 assert.deepEqual((await get('other','/v1/profiles/moderator/answers')).items,[]);
 assert.ok((await queueIds('admin2')).includes(caseId));
 assert.equal((await decide('admin2',caseId,'approve')).status,200);
 assert.deepEqual((await get('other','/v1/profiles/moderator/answers')).items.map(q=>q.id),[qid]);
});
await test('admin cannot self-review own event publication; OBS stays empty',async()=>{
 let ev=await ok('admin','/v1/creator/events','POST',{title:'جلسة المراجع'});
 let qid=(await send('sender','moderator','سؤال للبث التجريبي؟','question','public',{eventId:ev.id})).id;
 let route='/v1/creator/events/'+ev.id+'/questions/'+qid+'/decision';
 await ok('admin',route,'POST',{decision:'approve'});
 await ok('admin',route,'POST',{decision:'publish',confirmPublic:true});
 let caseId=(await get('admin2','/v1/admin/reports')).items.find(x=>x.kind==='event_publication').id;
 assert.ok(!(await queueIds('admin')).includes(caseId));
 assert.ok(!(await queueIds('admin','?summary=1')).includes(caseId));
 let out=await decide('admin',caseId,'approve');
 assert.deepEqual([out.status,out.body.error],[403,'independent_reviewer_required']);
 assert.deepEqual(await get(null,'/v1/obs/'+ev.publicSlug),{question:null});
 assert.equal((await decide('admin2',caseId,'approve')).status,200);
 assert.equal((await get(null,'/v1/obs/'+ev.publicSlug)).question.text,'سؤال للبث التجريبي؟');
});
await test('admin conflict as sender, reporter, screen sender and profile owner',async()=>{
 // Sender party: admin's own confession reported by its recipient.
 let qid=(await send('admin','creator','مصارحة من المراجع','confession','private')).id;
 let caseId=(await ok('creator','/v1/reports','POST',{targetId:qid,reason:'spam'})).caseId;
 assert.ok(!(await queueIds('admin')).includes(caseId));
 assert.equal((await decide('admin',caseId,'dismiss')).status,403);
 assert.equal((await decide('admin2',caseId,'dismiss')).status,200);
 // Reporter party: admin cannot dismiss a report they filed.
 let published=(await send('sender','creator','سؤال تجريبي مفيد')).id;
 let pubCase=(await ok('creator','/v1/questions/'+published+'/publish','POST',{answer:'إجابة تجريبية واضحة',confirmPublic:true})).caseId;
 assert.equal((await decide('admin',pubCase,'approve')).status,200);
 caseId=(await ok('admin','/v1/reports','POST',{targetId:published,reason:'spam'})).caseId;
 assert.ok(!(await queueIds('admin')).includes(caseId));
 assert.equal((await decide('admin',caseId,'dismiss')).status,403);
 assert.equal((await decide('admin2',caseId,'dismiss')).status,200);
 // Screen party: admin's own held submission is not theirs to approve.
 await send('admin','creator','راجع www.example.invalid');
 caseId=(await get('admin2','/v1/admin/reports')).items.find(x=>x.kind==='screen').id;
 assert.ok(!(await queueIds('admin')).includes(caseId));
 assert.ok(!(await queueIds('admin','?priority=high')).includes(caseId));
 let out=await decide('admin',caseId,'approve');
 assert.deepEqual([out.status,out.body.error],[403,'independent_reviewer_required']);
 assert.equal((await decide('admin2',caseId,'reject')).status,200);
 // Profile party: admin cannot approve their own profile draft.
 await ok('admin','/v1/me/profile','PATCH',{username:'moderator_new',displayName:'مراجع جديد',avatar:'teal',bio:''});
 caseId=(await get('admin2','/v1/admin/reports')).items.find(x=>x.kind==='profile').id;
 assert.ok(!(await queueIds('admin')).includes(caseId));
 assert.ok(!(await queueIds('admin','?summary=1')).includes(caseId));
 assert.equal((await decide('admin',caseId,'approve')).status,403);
 assert.equal((await decide('admin2',caseId,'approve')).status,200);
 assert.equal((await get('admin','/v1/me')).profile.username,'moderator_new');
});
await test('suspended and ineligible accounts keep export and delete',async()=>{
 let qid=(await send('sender','creator','مصارحة قبل الإيقاف','confession','private')).id;
 let caseId=(await ok('creator','/v1/reports','POST',{targetId:qid,reason:'threat'})).caseId;
 assert.equal((await decide('admin',caseId,'suspend')).status,200);
 assert.equal((await call('sender','/v1/me')).status,401);
 assert.equal((await call('sender','/v1/questions','POST',{recipientUsername:'creator',text:'محاولة بعد الإيقاف',kind:'confession',visibility:'private',anonymous:true,consentToPublic:false})).status,401);
 let exported=await get('sender','/v1/me/export');
 let item=exported.items.find(x=>x.id===qid);
 assert.deepEqual([item.direction,item.text],['sent','مصارحة قبل الإيقاف']);
 assert.equal((await call('sender','/v1/me/delete','POST',{confirmation:'no'})).status,400);
 let expected=await count('SELECT count(*) n FROM questions WHERE recipient=? OR sender=?',ids.sender,'u:'+ids.sender);
 let out=await ok('sender','/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'});
 assert.deepEqual(out,{deleted:true,messagesDeleted:expected});
 assert.ok(!(await get('creator','/v1/inbox')).items.some(x=>x.id===qid));
 assert.equal((await call('sender','/v1/me/export')).status,401);
 // Never-eligible accounts hold only a profile, but can still erase it.
 for(let name of ['childx','notermsx']){
  assert.deepEqual([(await call(name,'/v1/me')).status,(await call(name,'/v1/me')).body.error],[403,'adult_and_rules_required']);
  assert.deepEqual((await get(name,'/v1/me/export')).items,[]);
  assert.equal((await ok(name,'/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'})).deleted,true);
  assert.equal((await call(null,'/v1/profiles/'+name)).status,404);
  assert.equal((await call(name,'/v1/me/export')).status,401);
 }
});
await test('suspended admin keeps export; delete stays the separate path',async()=>{
 await db.prepare('INSERT INTO blocked_principals VALUES(?)').bind('u:'+ids.admin).run();
 try{
  assert.deepEqual([(await call('admin','/v1/me')).status,(await call('admin','/v1/me')).body.error],[403,'account_suspended']);
  assert.equal((await get('admin','/v1/me/export')).account.profile.username,'moderator_new');
  let out=await call('admin','/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'});
  assert.deepEqual([out.status,out.body.error],[409,'admin_account_separate_deletion']);
 }finally{
  await db.prepare('DELETE FROM blocked_principals WHERE principal=?').bind('u:'+ids.admin).run();
 }
});
await test('account delete scrubs identifiers and replay is exact',async()=>{
 await ok('creator','/v1/me/profile','PATCH',{username:'creator_new2',displayName:'اسم مقترح',avatar:'teal',bio:''});
 let profileCase=(await get('admin','/v1/admin/reports')).items.find(x=>x.kind==='profile'&&x.targetId===ids.creator);
 assert.ok(profileCase);
 assert.equal((await decide('admin',profileCase.id,'reject')).status,200);
 let qid=(await send('creator','other','مصارحة ستؤدي للإيقاف','confession','private')).id;
 let caseId=(await ok('other','/v1/reports','POST',{targetId:qid,reason:'threat'})).caseId;
 assert.equal((await decide('admin',caseId,'suspend')).status,200);
 let body={confirmation:'DELETE_ACCOUNT'};
 let expected=await count('SELECT count(*) n FROM questions WHERE recipient=? OR sender=?',ids.creator,'u:'+ids.creator);
 let out=await ok('creator','/v1/me/delete','POST',body,'delete-account-001');
 assert.deepEqual(out,{deleted:true,messagesDeleted:expected});
 // Exact retry returns the original receipt; a fresh key is gone, and the
 // same key with a different body still conflicts instead of re-executing.
 assert.deepEqual(await ok('creator','/v1/me/delete','POST',body,'delete-account-001'),out);
 let fresh=await call('creator','/v1/me/delete','POST',body);
 assert.deepEqual([fresh.status,fresh.body.error],[401,'sign_in_required']);
 let reused=await call('creator','/v1/me/delete','POST',{confirmation:'no'},'delete-account-001');
 assert.deepEqual([reused.status,reused.body.error],[409,'idempotency_key_reused']);
 assert.equal((await call('creator','/v1/me/export')).status,401);
 let uid=ids.creator;
 for(let [sql,...p] of [
  ['SELECT count(*) n FROM idem WHERE actor=?','u:'+uid],
  ['SELECT count(*) n FROM usage WHERE actor=?','u:'+uid],
  ['SELECT count(*) n FROM audit WHERE actor=? OR target=?','u:'+uid,uid],
  ['SELECT count(*) n FROM cases WHERE target_id=?',uid],
  ['SELECT count(*) n FROM blocked_principals WHERE principal=?','u:'+uid],
  ['SELECT count(*) n FROM profiles WHERE uid=?',uid],
  ['SELECT count(*) n FROM profile_drafts WHERE uid=?',uid],
  ['SELECT count(*) n FROM recipient_safety WHERE uid=?',uid],
  ['SELECT count(*) n FROM synthetic_tokens WHERE uid=?',uid],
  ['SELECT count(*) n FROM username_history WHERE uid=?',uid],
  ['SELECT count(*) n FROM idem WHERE actor LIKE ?', '%'+uid+'%'],
  ['SELECT count(*) n FROM usage WHERE actor LIKE ?', '%'+uid+'%']])
  assert.equal(await count(sql,...p),0,sql);
 let actor=(await db.prepare("SELECT actor FROM idem WHERE route='POST /v1/me/delete' AND key='delete-account-001'").first()).actor;
 assert.ok(actor.startsWith('account-delete:'));
 assert.ok(!actor.includes(uid));
 assert.ok(await count("SELECT count(*) n FROM usage WHERE actor=? AND bucket='safety_ops'",actor)>=1);
 // Username tombstone and closed profile case survive without the uid;
 // the accounts tombstone row itself remains inactive (backend parity).
 assert.ok(await count("SELECT count(*) n FROM username_history WHERE uid='deleted_account'")>=1);
 assert.ok(await count("SELECT count(*) n FROM cases WHERE kind='profile' AND target_id='deleted_account' AND status='closed'")>=1);
 assert.equal((await db.prepare('SELECT active FROM accounts WHERE id=?').bind(uid).first()).active,0);
});
await test('concurrent exact account-delete retries return one original receipt',async()=>{
 let body={confirmation:'DELETE_ACCOUNT'};
 let [a,b]=await Promise.all([
  call('racer','/v1/me/delete','POST',body,'delete-race-001'),
  call('racer','/v1/me/delete','POST',body,'delete-race-001')]);
 assert.deepEqual([a.status,b.status],[200,200]);
 assert.deepEqual(a.body,b.body);
 assert.equal(a.body.deleted,true);
 assert.equal(await count('SELECT count(*) n FROM profiles WHERE uid=?',ids.racer),0);
});
}finally{await mf.dispose()}
