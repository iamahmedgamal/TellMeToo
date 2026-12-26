import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {randomBytes,createHash,createHmac,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fetchHandler} from '../worker.mjs';
// HTTP edge parity with the Python backend reference (round 4 lane C):
// unsupported methods are 405 JSON + Allow (HEAD bodyless), a slow or
// stalled request body is 408 at a total read deadline, and type-confused
// body ids mask exactly like unknown ids. Synthetic fixtures only; the
// body deadline binding only shortens the production 10s for these tests.
let token=randomBytes(32).toString('base64url');
const localKey=randomBytes(32).toString('hex');
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01',d1Databases:{DB:'http-edge-synthetic'},bindings:{QNA_LOCAL_KEY:localKey,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test',QNA_LOCAL_BODY_DEADLINE_MS:'600'}}));
const db=await mf.getD1Database('DB');
let schema=(await readFile('migrations/0001-core.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);await db.batch(schema.map(s=>db.prepare(s)));await db.prepare(await readFile('migrations/0002-usage-guard.sql','utf8')).run();await db.batch((await readFile('migrations/0003-recipient-safety.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));await db.prepare(await readFile('migrations/0004-admin-overview-index.sql','utf8')).run();
await db.batch([db.prepare("INSERT INTO accounts VALUES('synthetic','user',1,1,1)"),db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES('synthetic','synthetic','Synthetic','initials')"),db.prepare("INSERT INTO accounts VALUES('recipient','user',1,1,1)"),db.prepare("INSERT INTO profiles(uid,username,display_name,avatar,allow_guest) VALUES('recipient','recipient','Recipient','initials',1)"),db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(token).digest('hex'),'synthetic',Math.floor(Date.now()/1000)+600)]);
let counter=0;
async function raw(path,method='GET',body,contentType='application/json',opts={}){
 let headers={};if(opts.auth!==false)headers.Authorization='Bearer '+token;
 headers['Idempotency-Key']=opts.idem||'edge-fixture-'+(++counter);if(contentType)headers['Content-Type']=contentType;
 return mf.dispatchFetch('http://local.test'+path,{method,headers,body,...(opts.stream?{duplex:'half'}:{})});
}
async function request(path,method='GET',body,contentType='application/json',opts={}){
 let r=await raw(path,method,body,contentType,opts);
 return {status:r.status,body:await r.json(),cache:r.headers.get('Cache-Control'),allow:r.headers.get('Allow'),contentType:r.headers.get('Content-Type')};
}
const post=(path,body,opts)=>request(path,'POST',JSON.stringify(body),'application/json',opts);
const rev=async()=>(await db.prepare('SELECT rev FROM revision WHERE id=1').first()).rev;
const questionCount=async()=>(await db.prepare('SELECT count(*) n FROM questions').first()).n;
const question=(over={})=>({recipientUsername:'recipient',text:'سؤال تجريبي',kind:'question',visibility:'private',anonymous:true,consentToPublic:false,...over});
try{
await test('reject invalid JSON, wrong MIME, empty, overlimit and invalid UTF-8 without writes',async()=>{
 const before=await rev();
 for(let [body,mime,status,error] of [['{}','text/plain',415,'json_required'],['','application/json',413,'request_size'],['{','application/json',400,'invalid_body'],['[]','application/json',400,'invalid_body'],[new Uint8Array([123,34,120,34,58,34,0xff,34,125]),'application/json',400,'invalid_body'],['A'.repeat(8193),'application/json',413,'request_size']]){
  let res=await request('/v1/me/settings','PATCH',body,mime);assert.deepEqual([res.status,res.body,res.cache],[status,{error},'no-store'])
 }
 assert.equal(await rev(),before)
});
await test('unrecognized routes and global duplicate/invalid page query match contract',async()=>{for(let p of ['/v1/me?limit=99','/v1/me?limit=1e1','/v1/me?x=1&x=2'])assert.equal((await request(p)).status,400);assert.equal((await request('/v1/does-not-exist')).status,404)});

await test('unsupported methods are 405 JSON + Allow before auth, query and body',async()=>{
 for(let method of ['PUT','DELETE','OPTIONS']){
  // No auth, duplicate query, garbage body: method dispatch wins, exactly
  // like the backend handler table (501 mapped to 405 there).
  let res=await request('/v1/me?x=1&x=2',method,'not json','text/plain',{auth:false});
  assert.deepEqual([res.status,res.body,res.allow,res.cache],[405,{error:'method_not_allowed'},'GET, POST, PATCH','no-store'],method);
  assert.match(res.contentType,/application\/json/);
 }
 // Any path, not only /v1 routes.
 let res=await request('/elsewhere','PUT','{}','application/json',{auth:false});
 assert.deepEqual([res.status,res.body,res.allow],[405,{error:'method_not_allowed'},'GET, POST, PATCH']);
 // Supported methods still work.
 assert.equal((await request('/v1/me')).status,200);
});
await test('handler-level TRACE/CONNECT/unknown verbs are also 405',async()=>{
 // Fetch clients refuse to even construct TRACE/CONNECT requests, so this
 // exercises fetchHandler directly; the backend maps every unimplemented
 // verb (501) to the same 405, including invented ones.
 const env={QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test',QNA_LOCAL_KEY:localKey,DB:{}};
 for(let method of ['TRACE','CONNECT','FOO']){
  let r=await fetchHandler({url:'http://local.test/v1/me',method,headers:new Headers(),body:null},env);
  assert.equal(r.status,405,method);
  assert.equal(r.headers.get('Allow'),'GET, POST, PATCH',method);
  assert.deepEqual(await r.json(),{error:'method_not_allowed'},method);
 }
});
await test('HEAD is 405 with Allow, Content-Length and no body',async()=>{
 let r=await raw('/v1/me','HEAD',undefined,null,{auth:false});
 assert.equal(r.status,405);
 assert.equal(r.headers.get('Allow'),'GET, POST, PATCH');
 assert.equal(r.headers.get('Content-Length'),String(JSON.stringify({error:'method_not_allowed'}).length));
 assert.equal(await r.text(),'');
});
await test('synthetic-lab gate still wins over 405 when not enabled',async()=>{
 const other=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01'}));
 try{
  let r=await other.dispatchFetch('http://local.test/v1/me',{method:'PUT'});
  assert.equal(r.status,404);assert.deepEqual(await r.json(),{error:'not_available'});
 }finally{await other.dispose()}
});

await test('report non-string targetId masks like unknown id, before reason check',async()=>{
 const unknown=await post('/v1/reports',{targetId:'no-such-question',reason:'spam'});
 assert.deepEqual([unknown.status,unknown.body],[404,{error:'question_not_found'}]);
 for(let bad of [[],{},123,null,true,'','x'.repeat(129)]){
  let res=await post('/v1/reports',{targetId:bad,reason:'spam'});
  assert.deepEqual([res.status,res.body],[unknown.status,unknown.body],JSON.stringify(bad));
 }
 // Id masking precedes reason validation; a real-shaped id + bad reason is 400.
 let res=await post('/v1/reports',{targetId:[],reason:[]});
 assert.deepEqual([res.status,res.body],[404,{error:'question_not_found'}]);
 res=await post('/v1/reports',{targetId:'x',reason:[]});
 assert.deepEqual([res.status,res.body],[400,{error:'invalid_report_reason'}]);
});
await test('question non-string recipient masks like unknown profile',async()=>{
 const unknown=await post('/v1/questions',question({recipientUsername:'nobody'}));
 assert.deepEqual([unknown.status,unknown.body],[404,{error:'profile_not_found'}]);
 for(let bad of [[],{},123,null,true,'','x'.repeat(65)]){
  let res=await post('/v1/questions',question({recipientUsername:bad}));
  assert.deepEqual([res.status,res.body],[unknown.status,unknown.body],JSON.stringify(bad));
 }
});
await test('present-but-invalid eventId never reads as absent',async()=>{
 const before=await questionCount();
 for(let bad of [[],{},123,null,true,'',0,false,'x'.repeat(129)]){
  let label=JSON.stringify(bad);
  let res=await post('/v1/questions',question({visibility:'public',consentToPublic:true,eventId:bad}));
  assert.deepEqual([res.status,res.body],[404,{error:'event_unavailable'}],'public '+label);
  res=await post('/v1/questions',question({eventId:bad}));
  assert.deepEqual([res.status,res.body],[400,{error:'private_immutable'}],'private '+label);
  res=await post('/v1/questions',question({kind:'confession',eventId:bad}));
  assert.deepEqual([res.status,res.body],[400,{error:'confession_always_private'}],'confession '+label);
 }
 assert.equal(await questionCount(),before);
 // A valid submission without eventId still lands, with no event binding.
 let ok=await post('/v1/questions',question());
 assert.equal(ok.status,200,JSON.stringify(ok));
 let row=await db.prepare('SELECT event_id FROM questions WHERE id=?').bind(ok.body.id).first();
 assert.equal(row.event_id,null);
});
await test('guest confession with present-but-invalid eventId is rejected, token unconsumed',async()=>{
 const capKey=createHmac('sha256',Buffer.from(localKey,'hex')).update('qna-d1-cap-v1').digest();
 const proofBody=Buffer.from(JSON.stringify({purpose:'adult_guest',adult:true,terms:true,handle:'synthetic-edge-'+randomUUID(),jti:randomUUID(),exp:Math.floor(Date.now()/1000)+300})).toString('base64url');
 const adultProof=proofBody+'.'+createHmac('sha256',capKey).update(proofBody).digest('base64url');
 let challenge=await post('/v1/guest/recipient/challenge',{adultProof},{auth:false});
 assert.equal(challenge.status,200,JSON.stringify(challenge));
 const before=await questionCount();
 const guestBody={guestToken:challenge.body.guestToken,text:'اعتراف تجريبي',kind:'confession',visibility:'private',anonymous:true,consentToPublic:false};
 let res=await post('/v1/guest/recipient',{...guestBody,eventId:''},{auth:false});
 assert.deepEqual([res.status,res.body],[400,{error:'confession_always_private'}]);
 assert.equal(await questionCount(),before);
 // The rejected attempt wrote nothing, so the same guest token still works.
 res=await post('/v1/guest/recipient',guestBody,{auth:false});
 assert.equal(res.status,200,JSON.stringify(res));
 assert.equal(res.body.receiptToken.length,43);
});

const enc=new TextEncoder();
function dripStream(first,chunk,intervalMs){
 let timer;
 const stream=new ReadableStream({
  start(c){c.enqueue(enc.encode(first));timer=setInterval(()=>{try{c.enqueue(enc.encode(chunk))}catch{clearInterval(timer)}},intervalMs)},
  cancel(){clearInterval(timer)},
 });
 return {stream,stop:()=>clearInterval(timer)};
}
await test('normal body inside the deadline succeeds; slow drip and idle body get 408',async()=>{
 let ok=await request('/v1/me/settings','PATCH','{"allowAnonymous":true}');
 assert.equal(ok.status,200,JSON.stringify(ok));
 const before=await rev();
 // Drip one byte every 150ms: inside any per-chunk idle window, but the
 // total 600ms deadline still closes it (backend slow-loris parity).
 let drip=dripStream('{"allowAnonymous":tr','u',150);
 let started=Date.now();
 try{
  let res=await request('/v1/me/settings','PATCH',drip.stream,'application/json',{stream:true});
  assert.deepEqual([res.status,res.body,res.cache],[408,{error:'request_timeout'},'no-store']);
 }finally{drip.stop()}
 let elapsed=Date.now()-started;
 assert.ok(elapsed>=450&&elapsed<3000,'drip elapsed '+elapsed);
 // Idle after a partial body: same total deadline, same 408.
 let idle=dripStream('{"allowAnonymous":tr','u',60000);
 started=Date.now();
 try{
  let res=await request('/v1/me/settings','PATCH',idle.stream,'application/json',{stream:true});
  assert.deepEqual([res.status,res.body],[408,{error:'request_timeout'}]);
 }finally{idle.stop()}
 elapsed=Date.now()-started;
 assert.ok(elapsed>=450&&elapsed<3000,'idle elapsed '+elapsed);
 assert.equal(await rev(),before);
});
await test('body stream aborting mid-body is 400 invalid_body, not 503',async()=>{
 // A dispatchFetch client surfaces its own body error before any response
 // can arrive, so this drives fetchHandler with a stub D1 that only has to
 // answer the revision read preceding the body read.
 const stream=new ReadableStream({start(c){c.enqueue(enc.encode('{"allow'));setTimeout(()=>{try{c.error(new Error('synthetic abort'))}catch{}},50)}});
 const env={QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test',QNA_LOCAL_KEY:localKey,QNA_LOCAL_BODY_DEADLINE_MS:'600',
  DB:{prepare:()=>({bind:()=>({first:async()=>({rev:1})})})}};
 const req={url:'http://local.test/v1/me/settings',method:'PATCH',body:stream,
  headers:new Headers({'Content-Type':'application/json','Idempotency-Key':'edge-abort-1',Authorization:'Bearer '+token})};
 let r=await fetchHandler(req,env);
 assert.equal(r.status,400);
 assert.deepEqual(await r.json(),{error:'invalid_body'});
});
await test('405 does not wait for or read a never-ending body',async()=>{
 let drip=dripStream('{"allowAnonymous":tr','u',150);
 let started=Date.now();
 try{
  let res=await request('/v1/me','PUT',drip.stream,'application/json',{stream:true,auth:false});
  assert.deepEqual([res.status,res.body,res.allow],[405,{error:'method_not_allowed'},'GET, POST, PATCH']);
 }finally{drip.stop()}
 assert.ok(Date.now()-started<600,'405 must not wait out the body deadline');
});
}finally{await mf.dispose()}
