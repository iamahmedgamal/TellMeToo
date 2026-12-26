// Competitor round 6 (worker-d1 mirror): creator polls, one changeable
// account vote, aggregate suppression until >=5 votes or closed, safety
// screen, scheduled event window enforcement, creator stats counts only.
// Same Miniflare harness as core.test.mjs; applies migrations 0001-0007.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
const local=opts=>new Miniflare(convertV4MiniflareOptions(opts));
import {randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const key=randomBytes(32).toString('hex');
const mf=local({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01',d1Databases:{DB:'local-synthetic-qna-r6'},bindings:{QNA_LOCAL_KEY:key,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'}});
const db=await mf.getD1Database('DB');
async function apply(file){let sql=(await readFile(file,'utf8')).replace(/^--.*$/gm,'');await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)))}
await apply('migrations/0001-core.sql');
await db.prepare(await readFile('migrations/0002-usage-guard.sql','utf8')).run(); // trigger body contains ';'
for(let f of ['0003-recipient-safety','0004-admin-overview-index','0005-retention-indexes','0006-revocation-cutoff','0007-polls-event-window'])await apply('migrations/'+f+'.sql');
let tokens={},ids={};
for(let [name,role] of [['alice','user'],['bob','user'],['carol','user'],['david','user'],['evan','user'],['frank','user'],['gail','user'],['helen','user'],['mallory','user'],['ian','user'],['admin','admin']]) {
 let id='fixture-'+name;ids[name]=id;tokens[name]=randomBytes(32).toString('base64url');
 await db.batch([db.prepare('INSERT INTO accounts VALUES(?,?,1,1,1)').bind(id,role),db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')").bind(id,name,'Synthetic '+name),db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(tokens[name]).digest('hex'),id,Math.floor(Date.now()/1000)+3600)]);
}
let counter=0;
async function call(who,path,method='GET',body,idem){
 let headers={};if(who)headers.Authorization='Bearer '+(tokens[who]||who);
 if(method!=='GET'){headers['Idempotency-Key']=idem||'fixture-r6-'+(++counter);headers['Content-Type']='application/json'}
 let res=await mf.dispatchFetch('http://local.test'+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(body??{})});
 return {status:res.status,body:await res.json()};
}
async function ok(...args){let r=await call(...args);assert.equal(r.status,200,JSON.stringify(r));return r.body}
const now=()=>Math.floor(Date.now()/1000);
const question=(recipientUsername,text,eventId)=>({recipientUsername,text,kind:'question',visibility:'public',anonymous:true,consentToPublic:true,...(eventId?{eventId}:{})});
const vote=(who,pollId,optionIndex,idem)=>call(who,'/v1/polls/'+pollId+'/vote','POST',{optionIndex},idem);
const counts=p=>p.options.map(o=>o.votes);
try{
await test('migration 0007 installs polls tables and event window columns',async()=>{
 let tables=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN('polls','poll_options','poll_votes')").all()).results.map(r=>r.name).sort();
 assert.deepEqual(tables,['poll_options','poll_votes','polls']);
 let cols=(await db.prepare("SELECT name FROM pragma_table_info('events')").all()).results.map(r=>r.name);
 assert.ok(cols.includes('opens_at')&&cols.includes('closes_at'));
});
let poll1;
await test('poll create validation and safety screen reject without writing',async()=>{
 assert.equal((await call('alice','/v1/creator/polls','POST',{question:'One?',options:['Only']})).body.error,'invalid_poll_options');
 assert.equal((await call('alice','/v1/creator/polls','POST',{question:'Five?',options:['a','b','c','d','e']})).status,400);
 assert.equal((await call('alice','/v1/creator/polls','POST',{question:'Dup?',options:['Yes',' yes ']})).body.error,'duplicate_poll_option');
 assert.equal((await call('alice','/v1/creator/polls','POST',{question:'See www.example.invalid',options:['a','b']})).body.error,'unsafe_poll_content');
 assert.equal((await call('alice','/v1/creator/polls','POST',{question:'Pick one',options:['fine','kill yourself']})).body.error,'unsafe_poll_content');
 assert.equal((await call('alice','/v1/creator/polls','POST',{question:'Extra?',options:['a','b'],surprise:1})).status,400);
 assert.equal((await db.prepare('SELECT count(*) n FROM polls').first()).n,0);
});
await test('creator creates poll; DTO hides aggregates; lists are scoped',async()=>{
 await ok('bob','/v1/profiles/alice/follow','POST',{follow:true});
 poll1=await ok('alice','/v1/creator/polls','POST',{question:'Stream tonight?',options:['Yes','No','Maybe']});
 assert.equal(poll1.status,'open');assert.equal(poll1.closedAt,null);assert.equal(poll1.myVote,null);
 assert.deepEqual(poll1.creator,{username:'alice',displayName:'Synthetic alice'});
 assert.deepEqual(counts(poll1),[null,null,null]);assert.equal(poll1.totalVotes,null);assert.equal(poll1.resultsVisible,false);
 assert.deepEqual(poll1.options.map(o=>[o.index,o.label]),[[0,'Yes'],[1,'No'],[2,'Maybe']]);
 assert.equal((await ok('alice','/v1/creator/polls')).items[0].id,poll1.id);
 assert.equal((await ok('helen','/v1/creator/polls')).items.length,0);
 assert.equal((await ok('bob','/v1/profiles/alice/polls')).items[0].id,poll1.id);
 assert.equal((await ok('bob','/v1/polls/'+poll1.id)).id,poll1.id);
 assert.equal((await call(null,'/v1/polls/'+poll1.id)).status,401);
 assert.equal((await call(null,'/v1/profiles/alice/polls')).status,401);
 assert.equal((await call('bob','/v1/polls/does-not-exist')).status,404);
});
await test('one changeable vote per account; aggregates suppressed below 5, visible at 5',async()=>{
 assert.equal((await vote('alice',poll1.id,0)).body.error,'poll_owner_cannot_vote');
 assert.equal((await vote('bob',poll1.id,3)).body.error,'invalid_option');
 assert.equal((await vote('bob',poll1.id,'0')).status,400);
 let first=await ok('bob','/v1/polls/'+poll1.id+'/vote','POST',{optionIndex:0},'vote-replay-one');
 assert.equal(first.myVote,0);assert.equal(first.resultsVisible,false);assert.equal(first.totalVotes,null);
 assert.deepEqual(await ok('bob','/v1/polls/'+poll1.id+'/vote','POST',{optionIndex:0},'vote-replay-one'),first);
 await ok('carol','/v1/polls/'+poll1.id+'/vote','POST',{optionIndex:0});
 await ok('david','/v1/polls/'+poll1.id+'/vote','POST',{optionIndex:1});
 let four=await ok('evan','/v1/polls/'+poll1.id+'/vote','POST',{optionIndex:1});
 assert.equal(four.resultsVisible,false);assert.deepEqual(counts(four),[null,null,null]);
 let changed=await ok('bob','/v1/polls/'+poll1.id+'/vote','POST',{optionIndex:1});
 assert.equal(changed.myVote,1);assert.equal(changed.resultsVisible,false);
 assert.equal((await db.prepare('SELECT count(*) n FROM poll_votes WHERE poll_id=? AND voter=?').bind(poll1.id,ids.bob).first()).n,1);
 let five=await ok('frank','/v1/polls/'+poll1.id+'/vote','POST',{optionIndex:2});
 assert.equal(five.resultsVisible,true);assert.equal(five.totalVotes,5);assert.deepEqual(counts(five),[1,3,1]);
 // Creator sees the same aggregate, never voter identities.
 let creatorView=await ok('alice','/v1/polls/'+poll1.id);
 assert.deepEqual(counts(creatorView),[1,3,1]);assert.equal(creatorView.myVote,null);
 assert.ok(!JSON.stringify(creatorView).includes('fixture-')&&!JSON.stringify(creatorView).includes('bob'));
 await ok('gail','/v1/polls/'+poll1.id+'/vote','POST',{optionIndex:0});
 let moved=await ok('frank','/v1/polls/'+poll1.id+'/vote','POST',{optionIndex:0});
 assert.equal(moved.totalVotes,6);assert.deepEqual(counts(moved),[3,3,0]);
});
let poll2,poll3;
await test('closing a small poll reveals results; votes after close rejected; close idempotent',async()=>{
 poll2=await ok('alice','/v1/creator/polls','POST',{question:'Small poll?',options:['A','B']});
 await ok('bob','/v1/polls/'+poll2.id+'/vote','POST',{optionIndex:0});
 let hidden=await ok('carol','/v1/polls/'+poll2.id+'/vote','POST',{optionIndex:0});
 assert.equal(hidden.resultsVisible,false);assert.equal(hidden.totalVotes,null);
 assert.equal((await call('helen','/v1/creator/polls/'+poll2.id+'/close','POST',{})).status,404);
 let closed=await ok('alice','/v1/creator/polls/'+poll2.id+'/close','POST',{});
 assert.equal(closed.status,'closed');assert.ok(Number.isInteger(closed.closedAt));
 assert.equal(closed.resultsVisible,true);assert.equal(closed.totalVotes,2);assert.deepEqual(counts(closed),[2,0]);
 assert.equal((await vote('david',poll2.id,1)).body.error,'poll_closed');
 let again=await ok('alice','/v1/creator/polls/'+poll2.id+'/close','POST',{});
 assert.equal(again.closedAt,closed.closedAt);assert.deepEqual(counts(again),[2,0]);
});
await test('blocked account cannot see or vote on creator polls; vote row survives unblock',async()=>{
 poll3=await ok('alice','/v1/creator/polls','POST',{question:'Blocked check?',options:['X','Y']});
 await ok('mallory','/v1/polls/'+poll3.id+'/vote','POST',{optionIndex:0});
 await ok('alice','/v1/profiles/mallory/block','POST',{blocked:true});
 assert.equal((await call('mallory','/v1/polls/'+poll3.id)).status,404);
 assert.equal((await vote('mallory',poll3.id,1)).status,404);
 assert.equal((await call('mallory','/v1/profiles/alice/polls')).status,404);
 await ok('alice','/v1/profiles/mallory/block','POST',{blocked:false});
 assert.equal((await ok('mallory','/v1/polls/'+poll3.id)).myVote,0);
});
let scheduled,legacy;
await test('event window validation, DTO states and submission enforcement',async()=>{
 assert.equal((await call('alice','/v1/creator/events','POST',{title:'Bad',opensAt:now()+7200,closesAt:now()+3600})).body.error,'invalid_event_window');
 assert.equal((await call('alice','/v1/creator/events','POST',{title:'Bad',closesAt:now()-5})).status,400);
 assert.equal((await call('alice','/v1/creator/events','POST',{title:'Bad',opensAt:'soon'})).status,400);
 assert.equal((await call('alice','/v1/creator/events','POST',{title:'Bad',opensAt:now()+400*86400})).status,400);
 let opens=now()+3600,closes=now()+7200;
 scheduled=await ok('alice','/v1/creator/events','POST',{title:'Scheduled session',opensAt:opens,closesAt:closes});
 assert.equal(scheduled.opensAt,opens);assert.equal(scheduled.closesAt,closes);assert.equal(scheduled.windowState,'scheduled');
 assert.equal((await call('bob','/v1/questions','POST',question('alice','too early',scheduled.id))).body.error,'event_unavailable');
 await db.prepare('UPDATE events SET opens_at=? WHERE id=?').bind(now()-60,scheduled.id).run();
 let inside=await ok('bob','/v1/questions','POST',question('alice','inside the window',scheduled.id));
 assert.equal(inside.status,'pending');
 await db.prepare('UPDATE events SET closes_at=? WHERE id=?').bind(now()-1,scheduled.id).run();
 assert.equal((await call('carol','/v1/questions','POST',question('alice','too late',scheduled.id))).body.error,'event_unavailable');
 let listed=(await ok('alice','/v1/creator/events')).items.find(e=>e.id===scheduled.id);
 assert.equal(listed.windowState,'closed');
 legacy=await ok('alice','/v1/creator/events','POST',{title:'Legacy session'});
 assert.equal(legacy.opensAt,null);assert.equal(legacy.closesAt,null);assert.equal(legacy.windowState,'open');
});
await test('OBS projection and creator publish decision respect the window',async()=>{
 let ev=await ok('helen','/v1/creator/events','POST',{title:'Live session',opensAt:now()-60,closesAt:now()+3600});
 assert.equal(ev.windowState,'open');
 let q1=await ok('david','/v1/questions','POST',question('helen','first live question',ev.id));
 let q2=await ok('frank','/v1/questions','POST',question('helen','second live question',ev.id));
 let decide=(qid,decision,confirmPublic)=>call('helen','/v1/creator/events/'+ev.id+'/questions/'+qid+'/decision','POST',{decision,...(confirmPublic===undefined?{}:{confirmPublic})});
 assert.equal((await decide(q1.id,'approve')).body.eventState,'approved');
 assert.equal((await decide(q2.id,'approve')).body.eventState,'approved');
 assert.equal((await decide(q1.id,'publish',true)).body.eventState,'review');
 let c=(await ok('admin','/v1/admin/reports')).items.find(r=>r.kind==='event_publication'&&r.targetId===q1.id);
 await ok('admin','/v1/admin/reports/'+c.id+'/decision','POST',{decision:'approve'});
 assert.deepEqual(await ok(null,'/v1/obs/'+ev.publicSlug),{question:{text:'first live question'},eventTitle:'Live session'});
 await db.prepare('UPDATE events SET closes_at=? WHERE id=?').bind(now()-1,ev.id).run();
 assert.deepEqual(await ok(null,'/v1/obs/'+ev.publicSlug),{question:null});
 assert.equal((await decide(q2.id,'publish',true)).body.error,'event_not_open');
});
await test('creator stats are counts only and cannot bypass suppression',async()=>{
 let stats=await ok('alice','/v1/creator/stats');
 // poll3 has 1 hidden vote: visibleVotes counts poll1 (6) + closed poll2 (2) only.
 assert.deepEqual(stats,{events:{total:2,active:2},polls:{total:3,open:2,closed:1,visibleVotes:8},questions:{received:1,pending:1,published:0},followers:1,messagesWithYou:1,publishableQuestions:1,publishedAnswers:0,heartsReceived:0,sessionsCreated:2,pollsCreated:3,openPolls:2,pollVotes:8});
 let raw=JSON.stringify(stats);
 assert.ok(!raw.includes('fixture-')&&!raw.includes('bob')&&!raw.includes('Stream tonight'));
});
await test('open poll capacity and publication pause gate creation',async()=>{
 for(let i=0;i<5;i++)await ok('helen','/v1/creator/polls','POST',{question:'Helen poll '+(i+1)+'?',options:['a','b']});
 assert.equal((await call('helen','/v1/creator/polls','POST',{question:'One too many?',options:['a','b']})).body.error,'poll_capacity');
 await ok('admin','/v1/admin/config','PATCH',{publicationPaused:true});
 assert.equal((await call('alice','/v1/creator/polls','POST',{question:'Paused?',options:['a','b']})).status,503);
 await ok('admin','/v1/admin/config','PATCH',{publicationPaused:false});
});
await test('account deletion purges cast votes and owned polls',async()=>{
 await ok('ian','/v1/polls/'+poll3.id+'/vote','POST',{optionIndex:1});
 assert.equal((await db.prepare('SELECT count(*) n FROM poll_votes WHERE poll_id=?').bind(poll3.id).first()).n,2);
 await ok('ian','/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'});
 assert.equal((await db.prepare('SELECT count(*) n FROM poll_votes WHERE voter=?').bind(ids.ian).first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) n FROM poll_votes WHERE poll_id=?').bind(poll3.id).first()).n,1);
 let poll4=await ok('gail','/v1/creator/polls','POST',{question:'Gail poll?',options:['a','b']});
 await ok('bob','/v1/polls/'+poll4.id+'/vote','POST',{optionIndex:0});
 await ok('gail','/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'});
 assert.equal((await db.prepare('SELECT count(*) n FROM polls WHERE owner=?').bind(ids.gail).first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) n FROM poll_votes WHERE poll_id=?').bind(poll4.id).first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) n FROM poll_votes WHERE voter=?').bind(ids.gail).first()).n,0);
 assert.equal((await call('bob','/v1/polls/'+poll4.id)).status,404);
});
}finally{await mf.dispose()}
