import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
let token=randomBytes(32).toString('base64url');
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01',d1Databases:{DB:'http-edge-synthetic'},bindings:{QNA_LOCAL_KEY:randomBytes(32).toString('hex'),QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'}}));
const db=await mf.getD1Database('DB');
let schema=(await readFile('migrations/0001-core.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);await db.batch(schema.map(s=>db.prepare(s)));await db.prepare(await readFile('migrations/0002-usage-guard.sql','utf8')).run();await db.batch((await readFile('migrations/0003-recipient-safety.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));await db.prepare(await readFile('migrations/0004-admin-overview-index.sql','utf8')).run();
await db.batch([db.prepare("INSERT INTO accounts VALUES('synthetic','user',1,1,1)"),db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES('synthetic','synthetic','Synthetic','initials')"),db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(token).digest('hex'),'synthetic',Math.floor(Date.now()/1000)+600)]);
async function request(path,method='GET',body,contentType='application/json'){
 let headers={Authorization:'Bearer '+token,'Idempotency-Key':'edge-fixture-key'};if(contentType)headers['Content-Type']=contentType;
 let r=await mf.dispatchFetch('http://local.test'+path,{method,headers,body});return {status:r.status,body:await r.json(),cache:r.headers.get('Cache-Control')};
}
try{
await test('reject invalid JSON, wrong MIME, empty, overlimit and invalid UTF-8 without writes',async()=>{
 const rev=(await db.prepare('SELECT rev FROM revision WHERE id=1').first()).rev;
 for(let [body,mime,status,error] of [['{}','text/plain',415,'json_required'],['','application/json',413,'request_size'],['{','application/json',400,'invalid_body'],['[]','application/json',400,'invalid_body'],[new Uint8Array([123,34,120,34,58,34,0xff,34,125]),'application/json',400,'invalid_body'],['A'.repeat(8193),'application/json',413,'request_size']]){
  let res=await request('/v1/me/settings','PATCH',body,mime);assert.deepEqual(res,{status,body:{error},cache:'no-store'})
 }
 assert.equal((await db.prepare('SELECT rev FROM revision WHERE id=1').first()).rev,rev)
});
await test('unrecognized routes and global duplicate/invalid page query match contract',async()=>{for(let p of ['/v1/me?limit=99','/v1/me?limit=1e1','/v1/me?x=1&x=2'])assert.equal((await request(p)).status,400);assert.equal((await request('/v1/does-not-exist')).status,404)});
}finally{await mf.dispose()}
