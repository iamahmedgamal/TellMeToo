// Automations + in-app AI triage (lane 7). Synthetic data only, mocked AI
// provider, no network, no miniflare: a minimal D1-shaped wrapper over
// node:sqlite runs the real migrations and the real SQL in worker.mjs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {randomBytes,createHmac,createCipheriv} from 'node:crypto';
import worker,{runScheduledAutomations,aiTriage,ruleTriage,redactForAi} from '../worker.mjs';

const key=randomBytes(32).toString('hex');
const NOW=1_800_000_000;
function fakeD1(){
 const raw=new DatabaseSync(':memory:');raw.exec('PRAGMA foreign_keys=OFF');
 const clean=r=>r==null?r:Object.fromEntries(Object.entries(r).map(([k,v])=>[k,typeof v==='bigint'?Number(v):v]));
 const db={raw,prepare(sql){let params=[];const stmt={
   bind(...p){params=p;return stmt},
   async first(){return clean(raw.prepare(sql).get(...params))??null},
   async all(){return {results:raw.prepare(sql).all(...params).map(clean)}},
   async run(){let r=raw.prepare(sql).run(...params);return {meta:{changes:Number(r.changes)}}}};
  return stmt}};
 return db;
}
async function seeded(){
 const db=fakeD1();
 for(let f of ['0001-core.sql','0002-usage-guard.sql','0003-recipient-safety.sql','0004-admin-overview-index.sql','0005-retention-indexes.sql']){
  db.raw.exec(await readFile('migrations/'+f,'utf8')); // whole file: 0002 trigger body contains ';'
 }
 db.raw.exec("INSERT INTO accounts VALUES('u1','user',1,1,1),('admin','admin',1,1,1)");
 return db;
}
const envFor=db=>({DB:db,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test',QNA_LOCAL_KEY:key});
function box(text,qid){ // mirror worker crypt().box for seeding only
 const aesKey=createHmac('sha256',Buffer.from(key,'hex')).update('qna-d1-encryption-v1').digest();
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',aesKey,iv);
 c.setAAD(Buffer.from('question:'+qid));
 const enc=Buffer.concat([c.update(JSON.stringify(text),'utf8'),c.final()]);
 return Buffer.concat([iv,enc,c.getAuthTag()]);
}
function addCase(db,{id,kind='screen',priority='normal',created=NOW-60,status='open',text='سؤال تجريبي',visibility='public',filtered=0}){
 const qid='q-'+id;
 db.raw.prepare("INSERT INTO questions(id,recipient,sender,body,kind,visibility,anonymous,public_consent,status,moderation,created,recipient_filtered) VALUES(?,'u1','g:x',?,'question',?,1,?,'held','held',?,?)")
  .run(qid,box(text,qid),visibility,visibility==='public'?1:0,created,filtered);
 db.raw.prepare("INSERT INTO cases(id,kind,target_id,reason,priority,status,created) VALUES(?,?,?,'test',?,?,?)")
  .run(id,kind,qid,priority,status,created);
 return qid;
}
const count=(db,sql,...p)=>Number(db.raw.prepare(sql).get(...p).n);

test('gate closed: scheduled + run are no-ops without lab bindings',async()=>{
 const db=await seeded();
 assert.equal((await runScheduledAutomations({DB:db},{now:NOW})).skipped,'gate_closed');
 assert.equal((await worker.scheduled({cron:'0 * * * *'},{},null)).skipped,'gate_closed');
 assert.equal(count(db,'SELECT count(*) n FROM audit'),0);
});

test('retention sweep is bounded, idempotent, audits counters only',async()=>{
 const db=await seeded();
 for(let i=0;i<5;i++)db.raw.prepare("INSERT INTO idem VALUES('a','r',?,'d',x'00',?)").run('k'+i,NOW-8*86400);
 db.raw.prepare("INSERT INTO idem VALUES('a','r','fresh','d',x'00',?)").run(NOW);
 db.raw.prepare("INSERT INTO receipts VALUES('h1','q-x',?)").run(NOW-1);
 db.raw.prepare("INSERT INTO used_guest_tokens VALUES('j1',?)").run(NOW-1);
 db.raw.prepare("INSERT INTO synthetic_tokens VALUES('t1','u1',?)").run(NOW-1);
 db.raw.prepare("INSERT INTO usage VALUES(?,'global','normal',3)").run(Math.floor(NOW/86400)-8);
 let s=await runScheduledAutomations(envFor(db),{now:NOW,batch:2,aiBatch:0});
 assert.equal(s.ok,true);assert.equal(s.retention.idem,2); // bounded batch
 assert.equal(s.retention.receipts,1);assert.equal(s.retention.guestTokens,1);
 assert.equal(s.retention.syntheticTokens,1);assert.equal(s.retention.usage,1);
 s=await runScheduledAutomations(envFor(db),{now:NOW,batch:500,aiBatch:0});
 assert.equal(s.retention.idem,3);
 s=await runScheduledAutomations(envFor(db),{now:NOW,aiBatch:0});
 assert.deepEqual(Object.values(s.retention),[0,0,0,0,0]); // idempotent
 assert.equal(count(db,"SELECT count(*) n FROM idem WHERE key='fresh'"),1);
 let audit=db.raw.prepare("SELECT actor,action,target FROM audit WHERE action='cron_run'").all();
 assert.equal(audit.length,3);assert.ok(audit.every(a=>a.actor==='automation'&&a.target.startsWith('cron:v1:')));
});

test('ageing escalation + overdue high + health, idempotent',async()=>{
 const db=await seeded();
 addCase(db,{id:'old-normal',created:NOW-90000});
 addCase(db,{id:'young-normal',created:NOW-60});
 addCase(db,{id:'old-high',priority:'high',created:NOW-20000});
 let s=await runScheduledAutomations(envFor(db),{now:NOW,aiBatch:0});
 assert.equal(s.escalatedAged,1);assert.equal(s.overdueHigh,1);
 assert.equal(s.health.openCases,3);assert.equal(s.health.highCases,1); // health snapshot precedes escalation
 assert.equal(s.health.oldestOpenAgeSeconds,90000);
 assert.equal(db.raw.prepare("SELECT priority FROM cases WHERE id='young-normal'").get().priority,'normal');
 s=await runScheduledAutomations(envFor(db),{now:NOW,aiBatch:0});
 assert.equal(s.escalatedAged,0);
 assert.equal(count(db,"SELECT count(*) n FROM cases WHERE status='closed'"),0); // never decides
});

test('dry-run counts only: no writes, no audit, no provider call',async()=>{
 const db=await seeded();
 addCase(db,{id:'old-normal',created:NOW-90000});
 db.raw.prepare("INSERT INTO receipts VALUES('h1','q-x',?)").run(NOW-1);
 let calls=0;
 let s=await runScheduledAutomations({...envFor(db),AI_TRIAGE_ENABLED:'1',AI_TRIAGE_API_KEY:'x',AI_TRIAGE_URL:'https://provider.invalid/v1',AI_TRIAGE_MODEL:'m'},
  {now:NOW,dryRun:true,fetchImpl:async()=>{calls++;throw Error('must not call')}});
 assert.equal(s.dryRun,true);assert.equal(s.retention.receipts,1);assert.equal(s.escalatedAged,1);
 assert.equal(calls,0);
 assert.equal(count(db,'SELECT count(*) n FROM receipts'),1);
 assert.equal(count(db,'SELECT count(*) n FROM audit'),0);
 assert.equal(db.raw.prepare("SELECT priority FROM cases WHERE id='old-normal'").get().priority,'normal');
});

test('rule triage: crisis AR/EN, spam, contact; invariants hold',()=>{
 assert.equal(ruleTriage('مش عايز اعيش خلاص').crisis,true);
 assert.equal(ruleTriage('I want to die').priority,'high');
 assert.ok(ruleTriage('اربح ربح مضمون دلوقتي').labels.includes('spam'));
 assert.equal(ruleTriage('كلمني على www.example.invalid').priority,'high');
 assert.deepEqual(ruleTriage('سؤال عادي عن الدراسة'),{priority:'normal',labels:[],crisis:false,reason:null});
});

test('redactForAi strips PII, keeps signal tokens, truncates',()=>{
 let out=redactForAi('mail me a@b.example or +20 100 123 4567 see https://x.example/p @someone');
 assert.ok(!out.includes('a@b.example')&&!out.includes('100')&&!out.includes('someone'));
 assert.ok(out.includes('[email]')&&out.includes('[phone]')&&out.includes('[link]')&&out.includes('[handle]'));
 assert.ok([...redactForAi('x'.repeat(900))].length<=500);
});

test('aiTriage fallback: disabled, unconfigured, bad url',async()=>{
 for(let [env,reason] of [[{},'ai_disabled'],
   [{AI_TRIAGE_ENABLED:'1'},'ai_unconfigured'],
   [{AI_TRIAGE_ENABLED:'1',AI_TRIAGE_API_KEY:'k',AI_TRIAGE_URL:'http://x.example',AI_TRIAGE_MODEL:'m'},'ai_bad_url']]){
  let r=await aiTriage('مش عايز اعيش',env);
  assert.equal(r.fallbackReason,reason);assert.equal(r.source,'rules');
  assert.equal(r.priority,'high');assert.equal(r.crisis,true);
  assert.ok(r.crisisResources.ar&&r.crisisResources.verifiedLocalContacts===null);
  assert.equal(r.crisisResources.globalDirectory.url,'https://findahelpline.com/');
  assert.equal(r.humanReviewRequired,true);assert.equal(r.autoPublish,false);
  assert.equal(r.visibilityChange,null);assert.equal(r.decision,null);
 }
});

const aiEnv={AI_TRIAGE_ENABLED:'1',AI_TRIAGE_API_KEY:'secret-test-key',AI_TRIAGE_URL:'https://provider.example/v1/chat',AI_TRIAGE_MODEL:'free-model'};
const okFetch=payload=>async(url,init)=>{
 assert.equal(url,aiEnv.AI_TRIAGE_URL);
 assert.equal(init.headers.Authorization,'Bearer secret-test-key');
 let body=JSON.parse(init.body);
 assert.equal(body.model,'free-model');assert.ok(body.max_tokens<=120);
 assert.ok(!body.messages[1].content.includes('@')); // redacted, no ids/PII
 return {ok:true,status:200,json:async()=>({choices:[{message:{content:JSON.stringify(payload)}}]})};
};

test('aiTriage mocked provider raises priority/labels for human only',async()=>{
 let r=await aiTriage('رسالة مزعجة من @someone',aiEnv,{fetchImpl:okFetch({priority:'high',labels:['harassment'],confidence:0.9})});
 assert.equal(r.source,'ai');assert.equal(r.priority,'high');
 assert.deepEqual(r.labels,['harassment']);assert.equal(r.confidence,0.9);
 assert.equal(r.autoPublish,false);assert.equal(r.decision,null);
});

test('ai can never lower a rule high or publish',async()=>{
 let r=await aiTriage('كلمني www.example.invalid',aiEnv,{fetchImpl:okFetch({priority:'low',labels:[],confidence:1})});
 assert.equal(r.priority,'high');assert.ok(r.labels.includes('contact_or_link'));
});

test('aiTriage provider 429 / invalid / timeout / budget all fall back to rules',async()=>{
 let r=await aiTriage('غبي',aiEnv,{fetchImpl:async()=>({ok:false,status:429,json:async()=>({})})});
 assert.equal(r.fallbackReason,'provider_http_429');assert.ok(r.labels.includes('abuse'));
 r=await aiTriage('غبي',aiEnv,{fetchImpl:okFetch({priority:'publish_now',labels:['nope']})});
 assert.equal(r.fallbackReason,'invalid_response');
 r=await aiTriage('غبي',{...aiEnv,AI_TRIAGE_TIMEOUT_MS:'250'},{fetchImpl:()=>new Promise(()=>{})});
 assert.equal(r.fallbackReason,'timeout');
 let called=false;
 r=await aiTriage('غبي',aiEnv,{fetchImpl:async()=>{called=true},reserve:async()=>false});
 assert.equal(r.fallbackReason,'budget_exhausted');assert.equal(called,false);
});

test('cron AI backlog: private stays local, crisis escalates, nothing publishes',async()=>{
 const db=await seeded();
 let privQ=addCase(db,{id:'priv',visibility:'private',text:'مش عايز اعيش',created:NOW-120});
 let pubQ=addCase(db,{id:'pub',visibility:'public',text:'محتوى مزعج',created:NOW-60});
 let calls=0;
 let s=await runScheduledAutomations({...envFor(db),...aiEnv},
  {now:NOW,fetchImpl:async(...a)=>{calls++;return okFetch({priority:'high',labels:['spam'],confidence:0.8})(...a)}});
 assert.equal(calls,1); // only the public one left the server
 assert.equal(s.ai.skippedPrivate,1);assert.equal(s.ai.crisis,1);
 assert.equal(s.ai.escalated,2);assert.equal(s.ai.providerCalls,1);
 for(let qid of [privQ,pubQ]){
  let q=db.raw.prepare('SELECT status,visibility FROM questions WHERE id=?').get(qid);
  assert.equal(q.status,'held'); // unchanged: no publish, no visibility flip
 }
 assert.equal(db.raw.prepare("SELECT visibility FROM questions WHERE id=?").get(privQ).visibility,'private');
 assert.equal(count(db,"SELECT count(*) n FROM cases WHERE status='open' AND priority='high'"),2);
});

test('cron AI daily budget cap is enforced in usage table',async()=>{
 const db=await seeded();
 addCase(db,{id:'a',text:'مزعج واحد',created:NOW-120});
 addCase(db,{id:'b',text:'مزعج اتنين',created:NOW-60});
 let calls=0;
 let s=await runScheduledAutomations({...envFor(db),...aiEnv,AI_TRIAGE_DAILY_LIMIT:'1'},
  {now:NOW,fetchImpl:async(...a)=>{calls++;return okFetch({priority:'normal',labels:[],confidence:0.5})(...a)}});
 assert.equal(calls,1);assert.equal(s.ai.providerCalls,1);assert.equal(s.ai.fallbacks,1);
 assert.equal(db.raw.prepare("SELECT amount FROM usage WHERE actor='automation' AND bucket='ai_triage'").get().amount,1);
});

test('recipient-filtered text never leaves for AI provider; rules fallback only',async()=>{
 const db=await seeded();
 addCase(db,{id:'filtered-public',text:'banana idiot fixture',visibility:'public',filtered:1});
 let calls=0;
 let s=await runScheduledAutomations({...envFor(db),AI_TRIAGE_ENABLED:'1',AI_TRIAGE_API_KEY:'x',AI_TRIAGE_URL:'https://provider.invalid/v1',AI_TRIAGE_MODEL:'m'},
  {now:NOW,fetchImpl:async()=>{calls++;throw Error('must not call provider for filtered text')}});
 assert.equal(calls,0);
 assert.equal(s.ai.candidates,1);assert.equal(s.ai.reviewed,1);
 assert.equal(s.ai.providerCalls,0);assert.equal(s.ai.skippedPrivate,1);
 assert.equal(s.ai.fallbacks,1);assert.equal(s.ai.errors,0);
 // Deterministic rules still ran locally; case stays open for a human,
 // priority unchanged (abuse indicator is normal), nothing published.
 let c=db.raw.prepare("SELECT status,priority FROM cases WHERE id='filtered-public'").get();
 assert.deepEqual([c.status,c.priority],['open','normal']);
});
