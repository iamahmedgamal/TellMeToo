import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createHash,createHmac,randomBytes} from 'node:crypto';
import {deflateSync,inflateSync} from 'node:zlib';
import {readFile} from 'node:fs/promises';
import {canonicalAvatarPng,PHOTO_SIZE,PHOTO_MAX_BYTES} from '../media-lab/png.mjs';
import {sweepExpired} from '../media-lab/entry.mjs';
const key='01'.repeat(32),MAGIC=Buffer.from([137,80,78,71,13,10,26,10]);
function chunk(type,data){const body=Buffer.concat([Buffer.from(type),data]);let crc=0xffffffff;for(const n of body){crc^=n;for(let j=0;j<8;j++)crc=(crc>>>1)^(0xedb88320&-(crc&1));}const a=Buffer.alloc(4),b=Buffer.alloc(4);a.writeUInt32BE(data.length);b.writeUInt32BE((crc^0xffffffff)>>>0);return Buffer.concat([a,body,b]);}
function picture({size=PHOTO_SIZE,color=23,filter=0,metadata=null,rawLength=null,badDeflate=false}={}){
 const h=Buffer.alloc(13);h.writeUInt32BE(size,0);h.writeUInt32BE(size,4);h[8]=8;h[9]=6;
 const stride=1+4*size,raw=Buffer.alloc(rawLength??size*stride,color);for(let i=0;i<raw.length;i+=stride)raw[i]=filter;
 return Buffer.concat([MAGIC,chunk('IHDR',h),...(metadata?[chunk(metadata.type,metadata.data)]:[]),chunk('IDAT',badDeflate?Buffer.from('broken'):deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const white=picture(),changed=picture({color:42});
function chunkTypes(a){const b=Buffer.from(a),types=[];for(let p=8;p+12<=b.length;){const len=b.readUInt32BE(p);types.push(b.subarray(p+4,p+8).toString());p+=len+12;}return types;}
test('canonical PNG validates actual decompression, strips allowed encoder metadata, rejects unsafe chunks/dimensions/filter/CRC',async()=>{
 const b=await canonicalAvatarPng(picture({metadata:{type:'sRGB',data:Buffer.from([0])}}));
 assert.deepEqual(chunkTypes(b),['IHDR','IDAT','IEND']);
 const d=await canonicalAvatarPng(picture({metadata:{type:'pHYs',data:Buffer.from([0,0,14,196,0,0,14,196,1])}}));assert.deepEqual(Buffer.from(d),Buffer.from(b));
 for(const [data,error] of [[picture({size:512}),'invalid_photo_dimensions'],[picture({metadata:{type:'tEXt',data:Buffer.from('secret') }}),'unsupported_photo_chunk'],[picture({metadata:{type:'acTL',data:Buffer.alloc(8)}}),'unsupported_photo_chunk'],[picture({filter:5}),'invalid_photo_filter'],[picture({rawLength:100}),'invalid_photo_scanlines'],[picture({rawLength:700000}),'invalid_photo_scanlines'],[picture({badDeflate:true}),'invalid_photo_deflate']]) await assert.rejects(canonicalAvatarPng(data),e=>e.error===error,error);
 const damaged=Buffer.from(white);damaged[41]^=1;await assert.rejects(canonicalAvatarPng(damaged),e=>e.error==='invalid_photo_crc');
 await assert.rejects(canonicalAvatarPng(Buffer.concat([white,Buffer.from('trailing')])));
});
const modules=await Promise.all(['media-lab/entry.mjs','media-lab/png.mjs','worker.mjs'].map(async path=>({type:'ESModule',path,contents:await readFile(path,'utf8')})));
function environment(bindings={}){
 return new Miniflare(convertV4MiniflareOptions({modules,compatibilityDate:'2025-08-01',d1Databases:{DB:'core-fixture',MEDIA_DB:'private-media-fixture'},r2Buckets:{MEDIA_OBJECTS:'private-media-objects'},bindings:{QNA_LOCAL_KEY:key,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test',...bindings}}));
}
const mf=environment({QNA_LOCAL_MEDIA_LAB:'explicit-local-media-test'}),core=await mf.getD1Database('DB'),db=await mf.getD1Database('MEDIA_DB'),bucket=await mf.getR2Bucket('MEDIA_OBJECTS');
const tokens={};
for(const file of ['0001-core.sql','0002-usage-guard.sql','0003-recipient-safety.sql','0004-admin-overview-index.sql','0005-retention-indexes.sql','0006-revocation-cutoff.sql','0007-polls-event-window.sql','0008-production-identity.sql','0009-profile-social-counts.sql']){
 const sql=(await readFile('migrations/'+file,'utf8')).replace(/^--.*$/gm,'');
 if(sql.includes('CREATE TRIGGER'))await core.prepare(sql).run();
 else await core.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>core.prepare(s)));
}
// D1 executes each schema statement; trigger is a single statement despite inner semicolons.
const schema=(await readFile('media-lab/schema.sql','utf8')).replace(/^--.*$/gm,'');
const at=schema.indexOf('CREATE TRIGGER');await db.batch(schema.slice(0,at).split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));await db.prepare(schema.slice(at).trim()).run();
for(const [n,role,adult] of [['alice','user',1],['bob','user',1],['minor','user',0],['admin','admin',1],['carol','user',1],['david','user',1],['eve','user',1],['frank','user',1]]){
 const uid='fixture-'+n;tokens[n]=randomBytes(32).toString('base64url');
 await core.batch([core.prepare('INSERT INTO accounts VALUES(?,?,?,?,1)').bind(uid,role,adult,1),core.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')").bind(uid,n,'Synthetic '+n),core.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(tokens[n]).digest('hex'),uid,Math.floor(Date.now()/1000)+3600)]);
}
const PATH='/local-media/v1/me/profile-photo',consent='profile-photo-review-v1';
const api=async(who,method='GET',body,options={})=>{
 const headers=who?{Authorization:'Bearer '+(tokens[who]||who)}:{};
 if(method==='POST'&&options.remove!==true){headers['Content-Type']='image/png';headers['X-Profile-Photo-Consent']=consent;headers['Idempotency-Key']='fixture-key-00000001';}
 if(options.remove){headers['X-Profile-Photo-Confirmation']='DELETE_PENDING_PHOTO';headers['X-Profile-Photo-Id']=options.mediaId||(await api(who)).body.mediaId||'00000000-0000-4000-8000-000000000000';}
 Object.assign(headers,options.headers||{});
 const response=await mf.dispatchFetch('https://local.example.test'+PATH+(options.remove?'/remove':''),{method,headers,...(body===undefined?{}:{body})});
 assert.equal(response.headers.get('Cache-Control'),'no-store');return {status:response.status,body:await response.json()};
};
const count=async()=>Number((await db.prepare('SELECT count(*) n FROM profile_media').first()).n);
const objects=async()=> (await bucket.list()).objects;
try{
 await test('media lab explicitly disabled by default or mixed production config',async()=>{
  for(const bindings of [{},{QNA_LOCAL_MEDIA_LAB:'explicit-local-media-test',QNA_ENVIRONMENT:'production'}]){
   const other=environment(bindings);try{const r=await other.dispatchFetch('https://local.example.test'+PATH);assert.equal(r.status,404);}finally{await other.dispose();}
  }
 });
 await test('actual local auth, adult/role, explicit consent and strict binary envelope before persistence',async()=>{
  assert.equal((await api(null)).status,401);assert.equal((await api('forged')).status,401);assert.equal((await api('minor')).status,403);assert.equal((await api('admin')).status,403);
  assert.deepEqual(await api('alice'),{status:200,body:{status:'none'}});
  assert.equal((await api('alice','POST',white,{headers:{'X-Profile-Photo-Consent':'no'}})).body.error,'explicit_photo_consent_required');
  assert.equal((await api('alice','POST',white,{headers:{'Content-Type':'image/jpeg'}})).status,415);
  assert.equal((await api('alice','POST',Buffer.alloc(PHOTO_MAX_BYTES+1))).status,413);
  assert.equal((await api('alice','POST',picture({metadata:{type:'tEXt',data:Buffer.from('secret')}}))).status,400);
  assert.equal(await count(),0);assert.equal((await objects()).length,0);
 });
 let first;
 await test('encrypted private pending object; D1 only metadata and owner sees only handle/status/expiry; public projection absent',async()=>{
  const r=await api('alice','POST',white);assert.deepEqual([r.status,r.body.status],[200,'pending_review']);first=r.body;
  assert.deepEqual(Object.keys(r.body).sort(),['expiresAt','mediaId','status']);
  assert.deepEqual((await api('alice')).body,r.body);assert.deepEqual((await api('bob')).body,{status:'none'});
  assert.equal(await count(),1);const record=await db.prepare('SELECT * FROM profile_media').first();
  assert.equal(record.owner_uid,'fixture-alice');assert.equal(record.consent_version,consent);assert.equal(record.media_id,first.mediaId);
  assert.notEqual(record.content_digest,createHash('sha256').update(Buffer.from(await canonicalAvatarPng(white))).digest('hex'));
  assert.equal((await objects()).length,1);const encrypted=Buffer.from(await (await bucket.get(record.object_key)).arrayBuffer());assert.ok(!encrypted.subarray(0,8).equals(MAGIC));assert.equal(encrypted.length,record.content_bytes+28);
  const material=createHmac('sha256',Buffer.from(key,'hex')).update('tellmetoo-private-photo-lab-v1').digest();
  const decryption=await crypto.subtle.importKey('raw',material,'AES-GCM',false,['decrypt']);
  const aad=new TextEncoder().encode(JSON.stringify([record.owner_uid,record.media_id,consent]));
  const plain=Buffer.from(await crypto.subtle.decrypt({name:'AES-GCM',iv:encrypted.subarray(0,12),additionalData:aad},decryption,encrypted.subarray(12)));
  assert.deepEqual(plain,Buffer.from(await canonicalAvatarPng(white)));
  await assert.rejects(crypto.subtle.decrypt({name:'AES-GCM',iv:encrypted.subarray(0,12),additionalData:new TextEncoder().encode('other-user')},decryption,encrypted.subarray(12)));
  const profile=await core.prepare("SELECT * FROM profiles WHERE uid='fixture-alice'").first();assert.equal(profile.avatar,'initials');assert.ok(!JSON.stringify(profile).includes(first.mediaId));
  const noPublic=await mf.dispatchFetch('https://local.example.test/public/media/'+first.mediaId);assert.equal(noPublic.status,404);
 });
 await test('idempotency, duplicate review, no cross-owner removal, explicit delete and per-owner daily quota',async()=>{
  assert.deepEqual((await api('alice','POST',white)).body,first);
  assert.equal((await api('alice','POST',changed)).body.error,'media_idempotency_conflict');
  assert.equal((await api('alice','POST',white,{headers:{'Idempotency-Key':'fixture-key-00000002'}})).body.error,'media_review_pending');
  assert.equal((await api('bob','POST',undefined,{remove:true,mediaId:first.mediaId})).status,200);assert.equal(await count(),1);
  assert.equal((await api('alice','POST',undefined,{remove:true,headers:{'X-Profile-Photo-Confirmation':'no'}})).status,400);
  assert.deepEqual(await api('alice','POST',undefined,{remove:true}),{status:200,body:{status:'none'}});assert.equal((await objects()).length,0);
  assert.equal((await api('alice','POST',white)).status,410);assert.equal((await api('alice','POST',changed)).status,409);assert.equal(await count(),0);
  for(let i=2;i<=3;i++){assert.equal((await api('alice','POST',white,{headers:{'Idempotency-Key':'fixture-key-0000000'+i}})).status,200);assert.equal((await api('alice','POST',undefined,{remove:true,mediaId:first.mediaId})).body.error,'stale_photo_delete');assert.equal(await count(),1);assert.equal((await api('alice','POST',undefined,{remove:true})).status,200);}
  assert.equal((await api('alice','POST',white,{headers:{'Idempotency-Key':'fixture-key-00000004'}})).status,429);assert.equal(await count(),0);
 });
 await test('concurrent submissions atomically reserve one candidate and one object; owner can cancel after completion',async()=>{
  const x=await Promise.all([api('carol','POST',white),api('carol','POST',changed,{headers:{'Idempotency-Key':'fixture-key-00000002'}})]);
  assert.equal(x.filter(r=>r.status===200).length,1);assert.equal(x.filter(r=>r.status===409).length,1);
  assert.equal(await count(),1);assert.equal((await objects()).length,1);
  assert.equal((await api('carol','POST',undefined,{remove:true})).status,200);assert.equal(await count(),0);
 });
 await test('expired photo status stays private and explicit owner erase removes encrypted bytes',async()=>{
  const r=await api('david','POST',white);assert.equal(r.status,200);
  const digests=(await db.prepare("SELECT owner_uid,content_digest FROM profile_media_receipts WHERE owner_uid IN('fixture-alice','fixture-david') AND upload_key='fixture-key-00000001'").all()).results;assert.equal(digests.length,2);assert.notEqual(digests[0].content_digest,digests[1].content_digest);
  await db.prepare("UPDATE profile_media SET created_at=1,expires_at=2 WHERE owner_uid='fixture-david'").run();
  assert.deepEqual((await api('david')).body,{status:'expired',mediaId:r.body.mediaId});
  assert.equal((await api('david','POST',undefined,{remove:true})).status,200);assert.equal(await count(),0);assert.equal((await objects()).length,0);
 });
 await test('internal expiry sweep clears abandoned encrypted object and keeps retired key; no public cleanup route',async()=>{
  const r=await api('eve','POST',white);assert.equal(r.status,200);
  await db.prepare("UPDATE profile_media SET created_at=1,expires_at=2 WHERE owner_uid='fixture-eve'").run();
  const env={DB:core,MEDIA_DB:db,MEDIA_OBJECTS:bucket,QNA_LOCAL_KEY:key,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test',QNA_LOCAL_MEDIA_LAB:'explicit-local-media-test'};
  assert.deepEqual(await sweepExpired({...env,QNA_ENVIRONMENT:'production'}),{skipped:true});
  assert.equal(await count(),1);
  assert.deepEqual(await sweepExpired(env),{removed:1,remaining:0});assert.equal(await count(),0);assert.equal((await objects()).length,0);
  assert.equal((await api('eve','POST',white)).status,410);
  const remote=await mf.dispatchFetch('https://local.example.test'+PATH+'/sweep',{method:'POST'});assert.equal(remote.status,404);
 });
 await test('global quota enforced atomically without orphan media or receipts',async()=>{
  const day=Math.floor(Date.now()/86400000);
  await db.prepare("INSERT INTO profile_media_daily VALUES(?,'global','',20) ON CONFLICT(day,scope,actor) DO UPDATE SET amount=20").bind(day).run();
  assert.equal((await api('frank','POST',white)).status,429);
  assert.equal(await count(),0);assert.equal((await objects()).length,0);
  assert.equal((await db.prepare("SELECT count(*) n FROM profile_media_receipts WHERE owner_uid='fixture-frank'").first()).n,0);
 });
}finally{await mf.dispose();}
