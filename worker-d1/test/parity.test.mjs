import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {randomBytes,createHash,createHmac,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
// Backend-semantics parity: recipient safety, admin overview/summary, privacy
// separation, deletion cleanup, rate-limit classification and validation order.
// Synthetic fixtures only; mirrors backend/safety_contract_tests.py and
// backend/admin_overview_contract_tests.py where the Worker suite had no cover.
const key=randomBytes(32).toString('hex');
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01',d1Databases:{DB:'parity-synthetic'},bindings:{QNA_LOCAL_KEY:key,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'}}));
const db=await mf.getD1Database('DB');
const schema=(await readFile('migrations/0001-core.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
await db.batch(schema.map(s=>db.prepare(s)));await db.prepare(await readFile('migrations/0002-usage-guard.sql','utf8')).run();
await db.batch((await readFile('migrations/0003-recipient-safety.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
await db.prepare(await readFile('migrations/0004-admin-overview-index.sql','utf8')).run();
let tokens={},ids={};
for(let name of ['creator','sender','other','admin','export','delete','victim','reporter']){
 let id='fixture-'+name;ids[name]=id;tokens[name]=randomBytes(32).toString('base64url');
 await db.batch([db.prepare('INSERT INTO accounts VALUES(?,?,?,?,1)').bind(id,name==='admin'?'admin':'user',1,1),
  db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')").bind(id,name,'Synthetic '+name),
  db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(tokens[name]).digest('hex'),id,Math.floor(Date.now()/1000)+3600)]);
}
let counter=0;
async function call(who,path,method='GET',body,idem,extra={}){
 let headers={...extra};if(who)headers.Authorization='Bearer '+(tokens[who]||who);
 if(method!=='GET'){if(idem!==null)headers['Idempotency-Key']=idem||'parity-'+(++counter);headers['Content-Type']='application/json'}
 let res=await mf.dispatchFetch('http://local.test'+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(body??{})});
 return {status:res.status,body:await res.json()};
}
async function ok(...args){let r=await call(...args);assert.equal(r.status,200,JSON.stringify(r));return r.body}
const get=(who,path,extra)=>ok(who,path,'GET',undefined,undefined,extra);
const question=(recipientUsername,text='synthetic text',kind='question',visibility='public',anonymous=true)=>({recipientUsername,text,kind,visibility,anonymous,consentToPublic:visibility==='public'});
function proof(handle='synthetic-adult-'+randomUUID(),adult=true){
 const capKey=createHmac('sha256',Buffer.from(key,'hex')).update('qna-d1-cap-v1').digest();
 const body=Buffer.from(JSON.stringify({purpose:'adult_guest',adult,terms:true,handle,jti:randomUUID(),exp:Math.floor(Date.now()/1000)+300})).toString('base64url');
 return body+'.'+createHmac('sha256',capKey).update(body).digest('base64url');
}
function guestPrincipal(handle){
 const macKey=createHmac('sha256',Buffer.from(key,'hex')).update('qna-d1-digest-v1').digest();
 return 'g:'+createHmac('sha256',macKey).update(JSON.stringify(['guest-abuse',handle])).digest('hex');
}
const day=()=>Math.floor(Date.now()/86400000);
// Unauthenticated profile budget actor: per-source HMAC digest of the
// CF-Connecting-IP source, never one shared 'public_profile' bucket.
const publicProfileActor=(source='203.0.113.9')=>{const macKey=createHmac('sha256',Buffer.from(key,'hex')).update('qna-d1-digest-v1').digest();return 'public_profile:'+createHmac('sha256',macKey).update(JSON.stringify(['public_profile',source])).digest('hex').slice(0,16)};
async function usage(actor,bucket){let r=await db.prepare('SELECT amount FROM usage WHERE day=? AND actor=? AND bucket=?').bind(day(),actor,bucket).first();return r?.amount??0}
const hidden=(words,who='creator')=>ok(who,'/v1/me/safety','PATCH',{hiddenWords:words});
try{
await test('admin overview defaults, snapshot before own safety charge',async()=>{
 assert.equal((await call(null,'/v1/admin/overview')).status,401);
 assert.equal((await call('creator','/v1/admin/overview')).status,403);
 let o=await get('admin','/v1/admin/overview');
 assert.equal(o.schemaVersion,2);assert.equal(o.dataMode,'synthetic_local');
 assert.deepEqual(o.queue,{byKind:{screen:0,publication:0,event_publication:0,report:0,profile:0},byPriority:{high:0,normal:0},oldestOpenCreatedAt:null,closedTotal:0});
 assert.deepEqual([o.openCases,o.highPriority,o.normalUsed,o.safetyUsed],[0,0,0,0]);
 assert.equal(o.quota.countsAsOf,'before_overview_read');
 assert.equal(o.quota.resetAt,(Math.floor(o.asOf/86400)+1)*86400);
 assert.deepEqual(o.controls,{intakePaused:false,guestsPaused:false,publicationPaused:false});
 assert.equal((await get('admin','/v1/admin/overview')).safetyUsed,1);
});
await test('safety shape, validation, owner-only and encrypted at rest',async()=>{
 assert.deepEqual(await get('creator','/v1/me/safety'),{hiddenWords:[],matchingMode:'normalized_word_or_phrase',appliesTo:'future_incoming',advancedFilterAvailable:false,allowAnonymous:true,allowGuest:false,acceptQuestions:true});
 let out=await hidden(['  سَيّء  ','Café','Bad phrase','١٢٣']);
 assert.deepEqual(out.hiddenWords,['سَيّء','Café','Bad phrase','١٢٣']);
 assert.deepEqual((await get('other','/v1/me/safety')).hiddenWords,[]);
 assert.ok(!('hiddenWords' in await get('creator','/v1/me')));
 assert.ok(!JSON.stringify(await get('other','/v1/profiles/creator')).includes('hiddenWords'));
 assert.equal((await call(null,'/v1/me/safety')).status,401);
 assert.equal((await call('other','/v1/me/safety','PATCH',{hiddenWords:['x'],uid:ids.creator})).status,400);
 for(let invalid of [Array.from({length:21},(_,i)=>String(i)),['x'.repeat(41)],['bad\u202e'],[''],['!!!'],['Café','CAFE'],['سَيّء','سيء'],['a\nb'],'not-list',[1]])
  assert.equal((await call('creator','/v1/me/safety','PATCH',{hiddenWords:invalid})).status,400,JSON.stringify(invalid));
 let raw=await mf.dispatchFetch('http://local.test/v1/me/safety',{method:'PATCH',headers:{Authorization:'Bearer '+tokens.creator,'Content-Type':'application/json','Idempotency-Key':'surrogate-parity-01'},body:'{"hiddenWords":["\\ud800"]}'});
 assert.equal(raw.status,400);
 assert.deepEqual((await get('creator','/v1/me/safety')).hiddenWords,out.hiddenWords);
 let stored=await db.prepare('SELECT hidden_words FROM recipient_safety WHERE uid=?').bind(ids.creator).first();
 assert.ok(!Buffer.from(stored.hidden_words).includes(Buffer.from('Café')));
});
let filteredPublic,filteredConfession,eventId;
await test('normalized whole-word filtering; filtered content never exposed or resurrected',async()=>{
 await hidden(['سَيّء','Café','Bad phrase','١٢٣','cat']);
 let a=await ok('sender','/v1/questions','POST',question('creator','تعليق سـيء','question','private'));
 let b=await ok('other','/v1/questions','POST',question('creator','CAFE today','question','private'));
 let c=await ok('export','/v1/questions','POST',question('creator','bad—phrase today','question','private'));
 let d=await ok('delete','/v1/questions','POST',question('creator','رقم 123','question','private'));
 let e=await ok('admin','/v1/questions','POST',question('creator','catalog entry only','question','private'));
 assert.ok([a,b,c,d,e].every(x=>x.status==='pending'));
 assert.deepEqual((await get('creator','/v1/inbox')).items.map(q=>q.id),[e.id]);
 await hidden(['orange']);
 await ok('other','/v1/profiles/creator/follow','POST',{follow:true});
 filteredPublic=await ok('sender','/v1/questions','POST',question('creator','orange fictional'));
 filteredConfession=await ok('other','/v1/questions','POST',question('creator','ORANGE confidential','confession','private'));
 assert.equal(filteredPublic.status,'pending');assert.equal(filteredConfession.status,'pending');
 assert.deepEqual((await get('creator','/v1/inbox')).items.map(q=>q.id),[e.id]);
 assert.equal((await get('other','/v1/feed')).items.length,0);
 assert.equal((await get('other','/v1/profiles/creator/answers')).items.length,0);
 assert.deepEqual((await get('creator','/v1/me/export')).items.map(q=>q.id),[e.id]);
 let sent=(await get('sender','/v1/me/export')).items.find(q=>q.id===filteredPublic.id);
 assert.deepEqual([sent.status,sent.moderation,sent.sender],['pending','screened',null]);
 assert.ok(!JSON.stringify(sent).includes('filtered'));
 assert.equal((await call('creator','/v1/questions/'+filteredPublic.id+'/publish','POST',{answer:'رد',confirmPublic:true})).status,409);
 await hidden([]);
 assert.deepEqual((await get('creator','/v1/inbox')).items.map(q=>q.id),[e.id]);
 assert.deepEqual((await get('creator','/v1/me/export')).items.map(q=>q.id),[e.id]);
});
await test('filtered guest receipt pending and delete; filtered event not queue or OBS',async()=>{
 await hidden(['orange']);
 await ok('creator','/v1/me/settings','PATCH',{allowGuest:true});
 let token=(await ok(null,'/v1/guest/creator/challenge','POST',{adultProof:proof()})).guestToken;
 let g=await ok(null,'/v1/guest/creator','POST',{guestToken:token,text:'orange fixture',kind:'question',visibility:'private',anonymous:true,consentToPublic:false});
 assert.equal(g.status,'pending');
 assert.deepEqual(await get(null,'/v1/receipts/'+g.receiptToken),{status:'pending',published:null});
 assert.ok(!(await get('creator','/v1/inbox')).items.some(q=>q.id===g.id));
 await ok(null,'/v1/receipts/'+g.receiptToken+'/delete','POST',{confirmation:'DELETE_MESSAGE'});
 assert.equal((await db.prepare('SELECT count(*) n FROM questions WHERE id=?').bind(g.id).first()).n,0);
 let ev=await ok('creator','/v1/creator/events','POST',{title:'Synthetic session'});eventId=ev.id;
 let q=await ok('export','/v1/questions','POST',{...question('creator','orange question'),eventId:ev.id});
 assert.equal(q.status,'pending');
 assert.equal((await get('creator','/v1/creator/events/'+ev.id+'/queue')).items.length,0);
 assert.equal((await call('creator','/v1/creator/events/'+ev.id+'/questions/'+q.id+'/decision','POST',{decision:'approve'})).status,404);
 assert.deepEqual(await get(null,'/v1/obs/'+ev.publicSlug),{question:null});
});
await test('filtered high-safety still reviewed without filter leak',async()=>{
 await hidden(['doxx']);
 let q=await ok('delete','/v1/questions','POST',question('creator','doxx synthetic fixture','question','private'));
 assert.equal(q.status,'pending');
 let cases=(await get('admin','/v1/admin/reports')).items.filter(x=>x.kind==='screen'&&x.targetId===q.id);
 assert.equal(cases.length,1);assert.equal(cases[0].priority,'high');
 assert.equal(cases[0].preview.text,'doxx synthetic fixture');
 assert.ok(!JSON.stringify(cases).includes('hiddenWords'));assert.ok(!JSON.stringify(cases).includes(ids.delete));
 assert.equal((await call('admin','/v1/admin/reports/'+cases[0].id+'/decision','POST',{decision:'approve'})).status,409);
 await ok('admin','/v1/admin/reports/'+cases[0].id+'/decision','POST',{decision:'reject'});
 await hidden([]);
 assert.ok(!(await get('creator','/v1/inbox')).items.some(x=>x.id===q.id));
});
await test('opaque block owner pagination, stale handle, guest block handle only',async()=>{
 let q=await ok('victim','/v1/questions','POST',question('creator','block fixture','question','private'));
 await ok('creator','/v1/questions/'+q.id+'/block-sender','POST',{});
 let row=(await get('creator','/v1/me/blocks')).items[0];
 assert.deepEqual(Object.keys(row).sort(),['blockToken','labelKey']);
 assert.match(row.blockToken,/^[0-9a-f]{64}$/);assert.ok(!JSON.stringify(row).includes(ids.victim));
 assert.equal((await get('other','/v1/me/blocks')).items.length,0);
 let path='/v1/me/blocks/'+row.blockToken+'/unblock';
 assert.equal((await call('other',path,'POST',{})).status,404);
 assert.equal((await call('admin',path,'POST',{})).status,404);
 assert.equal((await call('creator','/v1/me/blocks/not-a-token/unblock','POST',{})).status,404);
 await ok('creator','/v1/profiles/other/block','POST',{blocked:true});
 let page=await get('creator','/v1/me/blocks?limit=1');
 assert.equal(page.items.length,1);assert.ok(page.nextCursor);
 assert.equal((await call('other','/v1/me/blocks?cursor='+encodeURIComponent(page.nextCursor))).status,400);
 assert.equal((await get('creator','/v1/me/blocks?limit=1&cursor='+encodeURIComponent(page.nextCursor))).items.length,1);
 assert.deepEqual(await ok('creator',path,'POST',{},'unblock-parity-01'),{blocked:false});
 assert.deepEqual(await ok('creator',path,'POST',{},'unblock-parity-01'),{blocked:false});
 assert.equal((await call('creator',path,'POST',{})).status,404);
 assert.ok(!(await get('creator','/v1/inbox')).items.some(x=>x.id===q.id));
 // guest sender block: handle only, rotated proof same principal still blocked
 let handle='guest-block-handle-'+randomUUID();
 let token=(await ok(null,'/v1/guest/creator/challenge','POST',{adultProof:proof(handle)})).guestToken;
 let g=await ok(null,'/v1/guest/creator','POST',{guestToken:token,text:'guest block fixture',kind:'question',visibility:'private',anonymous:true,consentToPublic:false});
 await ok('creator','/v1/questions/'+g.id+'/block-sender','POST',{});
 let grow=(await get('creator','/v1/me/blocks')).items.find(x=>x.blockToken!==row.blockToken);
 assert.ok(grow);assert.ok(!JSON.stringify(grow).includes(handle));
 assert.equal((await call(null,'/v1/guest/creator/challenge','POST',{adultProof:proof(handle)})).status,403);
 await ok('creator','/v1/me/blocks/'+grow.blockToken+'/unblock','POST',{});
 assert.ok((await ok(null,'/v1/guest/creator/challenge','POST',{adultProof:proof(handle)})).guestToken);
 assert.ok(!(await get('creator','/v1/inbox')).items.some(x=>x.id===g.id));
});
let publicationCase,eventCase,event2;
await test('admin summary privacy and overview aggregate without private content',async()=>{
 let p=await ok('victim','/v1/questions','POST',question('creator','Synthetic public question'));
 publicationCase=(await ok('creator','/v1/questions/'+p.id+'/publish','POST',{answer:'Synthetic public answer',confirmPublic:true})).caseId;
 let priv=await ok('reporter','/v1/questions','POST',question('creator','synthetic private confession nonexposure','confession','private'));
 await ok('creator','/v1/reports','POST',{targetId:priv.id,reason:'harassment'});
 await ok('other','/v1/questions','POST',question('victim','doxx hidden danger fixture','question','private'));
 await ok('creator','/v1/me/profile','PATCH',{username:'proposed_creator',displayName:'Synthetic proposed name',avatar:'teal',bio:'Synthetic private draft'});
 event2=await ok('creator','/v1/creator/events','POST',{title:'Synthetic event title'});
 let eq=await ok('reporter','/v1/questions','POST',{...question('creator','Synthetic event public question'),eventId:event2.id});
 await ok('creator','/v1/creator/events/'+event2.id+'/questions/'+eq.id+'/decision','POST',{decision:'approve'});
 await ok('creator','/v1/creator/events/'+event2.id+'/questions/'+eq.id+'/decision','POST',{decision:'publish',confirmPublic:true});
 eventCase=(await get('admin','/v1/admin/reports')).items.find(x=>x.kind==='event_publication'&&x.targetId===eq.id).id;
 let o=await get('admin','/v1/admin/overview');
 assert.ok(o.openCases>=5);assert.ok(o.quota.publicSubmissions.used>=2);
 let raw=JSON.stringify(o);
 for(let forbidden of [ids.creator,ids.sender,priv.id,p.id,eq.id,'Synthetic public answer','private confession','private draft','doxx hidden','proposed_creator'])
  assert.ok(!raw.includes(forbidden),forbidden);
 assert.equal((await call('creator','/v1/admin/reports?summary=1')).status,403);
 let rows=(await get('admin','/v1/admin/reports?summary=1&limit=20')).items;
 let byKind=Object.fromEntries(rows.map(r=>[r.kind,r]));
 for(let r of rows)assert.deepEqual(Object.keys(r).sort(),['createdAt','id','kind','preview','previewMode','priority','reason','status']);
 for(let kind of ['screen','report','profile']){assert.equal(byKind[kind].preview,null);assert.equal(byKind[kind].previewMode,'metadata_only')}
 assert.equal(byKind.publication.previewMode,'consented_public');
 assert.equal(byKind.publication.preview.text,'Synthetic public question');
 assert.equal(byKind.publication.preview.answer,'Synthetic public answer');
 assert.equal(byKind.event_publication.preview.eventTitle,'Synthetic event title');
 raw=JSON.stringify(rows);
 for(let forbidden of [ids.creator,ids.sender,'private confession','private draft','doxx hidden','proposed_creator'])
  assert.ok(!raw.includes(forbidden),forbidden);
 let page=await get('admin','/v1/admin/reports?summary=1&limit=1');
 assert.ok(page.nextCursor);
 assert.equal((await call('admin','/v1/admin/reports?cursor='+encodeURIComponent(page.nextCursor))).status,400);
 assert.equal((await call('admin','/v1/admin/reports?summary=2')).status,400);
 assert.equal((await call('admin','/v1/admin/reports?summary=')).status,400);
});
await test('repeat report after quarantine is 404 for non-recipient, prior for recipient',async()=>{
 await ok('admin','/v1/admin/reports/'+publicationCase+'/decision','POST',{decision:'approve'});
 let pub=(await get('reporter','/v1/profiles/creator/answers')).items[0];
 let first=await ok('reporter','/v1/reports','POST',{targetId:pub.id,reason:'spam'});
 let recipientFirst=await ok('creator','/v1/reports','POST',{targetId:pub.id,reason:'spam'});
 await ok('export','/v1/reports','POST',{targetId:pub.id,reason:'threat'});
 let repeat=await call('reporter','/v1/reports','POST',{targetId:pub.id,reason:'spam'});
 assert.equal(repeat.status,404);assert.equal(repeat.body.error,'question_not_found');
 assert.equal((await ok('creator','/v1/reports','POST',{targetId:pub.id,reason:'spam'})).caseId,recipientFirst.caseId);
 assert.ok(first.caseId);
});
await test('validation types and decision order match backend errors',async()=>{
 let r=await call('reporter','/v1/reports','POST',{targetId:[],reason:'spam'});
 assert.deepEqual([r.status,r.body.error],[404,'question_not_found']);
 r=await call('reporter','/v1/questions','POST',question([],'synthetic'));
 assert.deepEqual([r.status,r.body.error],[404,'profile_not_found']);
 r=await call('reporter','/v1/questions','POST',{...question('other','synthetic event type'),eventId:[]});
 assert.deepEqual([r.status,r.body.error],[404,'event_unavailable']);
 let screen=(await get('admin','/v1/admin/reports')).items.find(x=>x.kind==='screen');
 r=await call('admin','/v1/admin/reports/'+screen.id+'/decision','POST',{decision:'bogus',note:123});
 assert.deepEqual([r.status,r.body.error],[400,'invalid_decision']);
 // inactive event publication approval: backend 409 event_unavailable, not 404
 await ok('creator','/v1/creator/events/'+event2.id+'/close','POST',{});
 r=await call('admin','/v1/admin/reports/'+eventCase+'/decision','POST',{decision:'approve'});
 assert.deepEqual([r.status,r.body.error],[409,'event_unavailable']);
});
await test('safety-word usernames do not burn safety reserve on public or guest routes',async()=>{
 let normal=await usage('global','normal'),safety=await usage('global','safety'),ops=await usage(publicProfileActor(),'ops'),publicRead=await usage('global','public_read');
 assert.equal((await get(null,'/v1/profiles/export',{'CF-Connecting-IP':'203.0.113.9'})).profile.username,'export');
 // Unauthenticated profile read charges isolated public_read, not normal.
 assert.equal(await usage('global','normal'),normal);
 assert.equal(await usage('global','public_read'),publicRead+1);
 assert.equal(await usage('global','safety'),safety);
 assert.equal(await usage(publicProfileActor(),'ops'),ops+1);
 await ok('delete','/v1/me/settings','PATCH',{allowGuest:true});
 let handle='guest-budget-handle-'+randomUUID();
 let token=(await ok(null,'/v1/guest/delete/challenge','POST',{adultProof:proof(handle)})).guestToken;
 normal=await usage('global','normal');safety=await usage('global','safety');
 await ok(null,'/v1/guest/delete','POST',{guestToken:token,text:'guest budget fixture',kind:'confession',visibility:'private',anonymous:true,consentToPublic:false});
 assert.equal(await usage('global','normal'),normal+1);
 assert.equal(await usage('global','safety'),safety);
 assert.equal(await usage(guestPrincipal(handle),'ops'),2); // challenge + send, both normal-budget ops
});
await test('invalid public identifiers are specific 404s, blank limit defaults',async()=>{
 for(let [path,error] of [['/v1/profiles/INVALID!','profile_not_found'],['/v1/obs/bad.slug','obs_not_found'],['/v1/receipts/bad.token','receipt_not_found']]){
  let r=await call(null,path);assert.deepEqual([r.status,r.body.error],[404,error],path);
 }
 let r=await call(null,'/v1/guest/INVALID!/challenge','POST',{adultProof:proof()});
 assert.deepEqual([r.status,r.body.error],[404,'profile_not_found']);
 r=await call('creator','/v1/questions/bad.id/publish','POST',{answer:'x',confirmPublic:true});
 assert.deepEqual([r.status,r.body.error],[404,'question_not_found']);
 r=await call(null,'/v1/profiles/nonexistent_user/answers','GET',undefined,undefined,{'X-Adult-Guest-Proof':'forge'});
 assert.equal(r.status,401);
 assert.equal((await call('creator','/v1/inbox?limit=')).status,200);
 r=await call(null,'/v1/receipts/bad-token/delete','POST',{confirmation:'NO'},null);
 assert.deepEqual([r.status,r.body.error],[400,'explicit_delete_required']);
});
await test('suspended account and guest semantics match backend errors',async()=>{
 await db.prepare('INSERT INTO blocked_principals VALUES(?)').bind('u:'+ids.victim).run();
 let r=await call('victim','/v1/me');
 assert.deepEqual([r.status,r.body.error],[403,'account_suspended']);
 await db.prepare('DELETE FROM blocked_principals WHERE principal=?').bind('u:'+ids.victim).run();
 assert.equal((await call('victim','/v1/me')).status,200);
 let handle='guest-suspended-handle-'+randomUUID(),principal=guestPrincipal(handle);
 await db.prepare('INSERT INTO blocked_principals VALUES(?)').bind(principal).run();
 r=await call(null,'/v1/profiles/creator/answers','GET',undefined,undefined,{'X-Adult-Guest-Proof':proof(handle)});
 assert.deepEqual([r.status,r.body.error],[404,'profile_not_found']);
 r=await call(null,'/v1/guest/creator/challenge','POST',{adultProof:proof(handle)});
 assert.deepEqual([r.status,r.body.error],[403,'recipient_unavailable']);
 await db.prepare('DELETE FROM blocked_principals WHERE principal=?').bind(principal).run();
 assert.ok((await ok(null,'/v1/guest/creator/challenge','POST',{adultProof:proof(handle)})).guestToken);
});
await test('guest hourly limit precedes global guest-submit quota',async()=>{
 let handle='guest-hourly-handle-'+randomUUID(),principal=guestPrincipal(handle),nowS=Math.floor(Date.now()/1000);
 for(let recipient of [ids.creator,ids.other,ids.victim])
  await db.prepare("INSERT INTO questions(id,recipient,sender,body,kind,visibility,anonymous,public_consent,status,moderation,created) VALUES(?,?,?,?,'question','private',1,0,'hidden','rejected',?)")
   .bind(randomUUID(),recipient,principal,new Uint8Array([1]).buffer,nowS).run();
 await db.prepare("INSERT INTO usage VALUES(?,'global','guest_submit',200) ON CONFLICT(day,actor,bucket) DO UPDATE SET amount=200").bind(day()).run();
 try{
  let token=(await ok(null,'/v1/guest/creator/challenge','POST',{adultProof:proof(handle)})).guestToken;
  let r=await call(null,'/v1/guest/creator','POST',{guestToken:token,text:'hourly fixture',kind:'question',visibility:'private',anonymous:true,consentToPublic:false});
  assert.deepEqual([r.status,r.body.error],[429,'hourly_send_limit']);
 }finally{
  await db.prepare("UPDATE usage SET amount=0 WHERE day=? AND actor='global' AND bucket='guest_submit'").bind(day()).run();
 }
});
await test('safety reserve at normal exhaustion and account deletion cleanup',async()=>{
 await hidden(['banana'],'victim');
 await ok('victim','/v1/profiles/other/block','POST',{blocked:true});
 let q=await ok('sender','/v1/questions','POST',question('victim','banana fixture','question','private'));
 assert.equal(q.status,'pending');
 assert.ok(!(await get('victim','/v1/inbox')).items.some(x=>x.id===q.id));
 let normalBefore=await usage('global','normal');
 await db.prepare("INSERT INTO usage VALUES(?,'global','normal',6000) ON CONFLICT(day,actor,bucket) DO UPDATE SET amount=6000").bind(day()).run();
 try{
  assert.equal((await call('other','/v1/feed')).status,429);
  assert.deepEqual((await get('victim','/v1/me/safety')).hiddenWords,['banana']);
  let blocks=await get('victim','/v1/me/blocks');assert.equal(blocks.items.length,1);
  await ok('victim','/v1/me/blocks/'+blocks.items[0].blockToken+'/unblock','POST',{});
  let deleted=await ok('victim','/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'});
  assert.equal(deleted.deleted,true);assert.ok(deleted.messagesDeleted>=1);
 }finally{
  await db.prepare("UPDATE usage SET amount=? WHERE day=? AND actor='global' AND bucket='normal'").bind(normalBefore,day()).run();
 }
 assert.equal((await db.prepare('SELECT count(*) n FROM recipient_safety WHERE uid=?').bind(ids.victim).first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) n FROM questions WHERE recipient=? OR sender=?').bind(ids.victim,'u:'+ids.victim).first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) n FROM blocks WHERE src=? OR dst=?').bind('u:'+ids.victim,'u:'+ids.victim).first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) n FROM profiles WHERE uid=?').bind(ids.victim).first()).n,0);
 assert.equal((await call('victim','/v1/me')).status,401);
 assert.equal((await call('victim','/v1/me/safety')).status,401);
 assert.equal((await call(null,'/v1/profiles/victim')).status,404);
});
await test('attempt limiter counts malformed safety requests',async()=>{
 // Fresh isolate: backend attempt() runs before query/limit validation.
 let remain=60000-(Date.now()%60000);
 if(remain<15000)await new Promise(r=>setTimeout(r,remain+100));
 const mf2=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01',d1Databases:{DB:'parity-attempt'},bindings:{QNA_LOCAL_KEY:key,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'}}));
 try{
  for(let i=0;i<500;i++){
   let r=await mf2.dispatchFetch('http://local.test/v1/admin/reports?limit=99');
   assert.equal(r.status,400);await r.text();
  }
  let r=await mf2.dispatchFetch('http://local.test/v1/admin/reports?limit=99');
  assert.equal(r.status,429);assert.equal((await r.json()).error,'request_attempt_capacity');
 }finally{await mf2.dispose()}
});
}finally{await mf.dispose()}
