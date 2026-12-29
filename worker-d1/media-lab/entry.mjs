// Dedicated LOCAL fixture entry. Production src/index.mjs never imports this module.
// No public retrieval or approval route exists here; pending bytes stay private and encrypted.
import {fetchHandler} from '../worker.mjs';
import {canonicalAvatarPng,PHOTO_MAX_BYTES} from './png.mjs';
const PATH='/local-media/v1/me/profile-photo',CONSENT='profile-photo-review-v1';
const TTL=86400,READ_MS=10000,TE=new TextEncoder();
const now=()=>Math.floor(Date.now()/1000);
const err=(status,error)=>{throw Object.assign(Error('rejected'),{status,error});};
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const hex=a=>Array.from(new Uint8Array(a),v=>v.toString(16).padStart(2,'0')).join('');
const stmt=(env,sql,...args)=>env.MEDIA_DB.prepare(sql).bind(...args);
const row=(env,sql,...args)=>stmt(env,sql,...args).first();
const readOwner=(env,owner)=>row(env,'SELECT * FROM profile_media WHERE owner_uid=?',owner);
const status=r=>({mediaId:r.media_id,status:'pending_review',expiresAt:r.expires_at});
function gated(env){return env.QNA_LOCAL_MEDIA_LAB==='explicit-local-media-test'&&env.QNA_LOCAL_SYNTHETIC_ONLY==='explicit-local-test'&&/^[0-9a-f]{64}$/.test(env.QNA_LOCAL_KEY||'')&&env.QNA_ENVIRONMENT===undefined&&env.QNA_KEY===undefined&&env.DB&&env.MEDIA_DB&&env.MEDIA_OBJECTS;}
async function authenticate(req,env){
 const auth=req.headers.get('Authorization');
 if(!auth||!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth))err(401,'sign_in_required');
 const response=await fetchHandler(new Request(new URL('/v1/me',req.url),{headers:{Authorization:auth}}),env);
 if(!response.ok)err(response.status,[401,403,429].includes(response.status)?(await response.json()).error:'media_auth_unavailable');
 const account=await response.json(),owner=account?.profile?.id;
 if(account.role!=='user'||typeof owner!=='string'||!owner||owner.length>128)err(403,'media_owner_required');
 return owner;
}
async function intakeBody(req){
 if(req.headers.get('Content-Type')!=='image/png')err(415,'png_required');
 const size=req.headers.get('Content-Length');
 if(size!==null&&(!/^\d+$/.test(size)||+size<1||+size>PHOTO_MAX_BYTES))err(413,'photo_too_large');
 if(!req.body)err(400,'invalid_photo_png');
 const reader=req.body.getReader();let parts=[],count=0,timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('timeout'),{status:408,error:'photo_read_timeout'})),READ_MS);});
 try{
  for(;;){const n=await Promise.race([reader.read(),deadline]);if(n.done)break;const a=new Uint8Array(n.value);count+=a.length;if(count>PHOTO_MAX_BYTES)err(413,'photo_too_large');parts.push(a);}
 }catch(e){void reader.cancel().catch(()=>{});throw e;}
 finally{clearTimeout(timer);reader.releaseLock();}
 if(size!==null&&+size!==count)err(400,'photo_length_mismatch');
 const bytes=new Uint8Array(count);let p=0;for(const a of parts){bytes.set(a,p);p+=a.length;}
 return canonicalAvatarPng(bytes);
}
async function requireEmptyBody(req){
 const size=req.headers.get('Content-Length');
 if(size!==null&&size!=='0')err(400,'explicit_photo_delete_required');
 if(!req.body)return;
 const reader=req.body.getReader();let timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('timeout'),{status:408,error:'photo_read_timeout'})),READ_MS);});
 try{for(;;){const next=await Promise.race([reader.read(),timeout]);if(next.done)break;if(next.value?.byteLength)err(400,'explicit_photo_delete_required');}}
 catch(e){void reader.cancel().catch(()=>{});throw e;}
 finally{clearTimeout(timer);reader.releaseLock();}
}
async function derive(env,purpose){
 const root=await crypto.subtle.importKey('raw',Uint8Array.from(env.QNA_LOCAL_KEY.match(/../g),s=>parseInt(s,16)),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return crypto.subtle.sign('HMAC',root,TE.encode(purpose));
}
async function ownerDigest(env,bytes,owner){
 // A per-owner keyed digest prevents correlation or offline guessing through
 // the stored idempotency metadata. No raw image content hash is published.
 const derived=await derive(env,'tellmetoo-private-photo-lab-digest-v1');
 const mac=await crypto.subtle.importKey('raw',derived,{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const prefix=TE.encode(JSON.stringify([owner,CONSENT])),input=new Uint8Array(prefix.length+bytes.length);
 input.set(prefix);input.set(bytes,prefix.length);
 return hex(await crypto.subtle.sign('HMAC',mac,input));
}
async function seal(env,bytes,owner,id){
 const derived=await derive(env,'tellmetoo-private-photo-lab-v1');
 const key=await crypto.subtle.importKey('raw',derived,{name:'AES-GCM'},false,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12)),aad=TE.encode(JSON.stringify([owner,id,CONSENT]));
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,bytes));
 const out=new Uint8Array(iv.length+cipher.length);out.set(iv);out.set(cipher,12);return out;
}
async function remove(env,r){
 // Claim deletion before object removal. Keep tombstone on failed deletion so
 // a retry can remove the same object safely; never advertise it as pending.
 await stmt(env,"UPDATE profile_media SET state='deleting' WHERE owner_uid=? AND media_id=? AND state IN('pending','deleting','reserved')",r.owner_uid,r.media_id).run();
 await env.MEDIA_OBJECTS.delete(r.object_key);
 await stmt(env,"DELETE FROM profile_media WHERE owner_uid=? AND media_id=? AND state='deleting'",r.owner_uid,r.media_id).run();
}
async function replayOrConflict(r,key,digest){
 if(r.state==='pending'&&r.expires_at>now()&&r.upload_key===key&&r.content_digest===digest)return status(r);
 if(r.upload_key===key&&r.content_digest!==digest)err(409,'media_idempotency_conflict');
 err(409,r.state==='reserved'?'media_upload_in_progress':r.state==='deleting'?'media_cleanup_pending':'media_review_pending');
}
async function rejectRetired(env,owner,key,digest){
 const r=await row(env,'SELECT content_digest FROM profile_media_receipts WHERE owner_uid=? AND upload_key=?',owner,key);
 if(r)err(r.content_digest===digest?410:409,r.content_digest===digest?'photo_request_retired':'media_idempotency_conflict');
}
async function upload(req,env,owner){
 if(req.headers.get('X-Profile-Photo-Consent')!==CONSENT)err(400,'explicit_photo_consent_required');
 const uploadKey=req.headers.get('Idempotency-Key')||'';
 if(!/^[A-Za-z0-9_-]{16,64}$/.test(uploadKey))err(400,'idempotency_required');
 const bytes=await intakeBody(req),digest=await ownerDigest(env,bytes,owner);
 const existing=await readOwner(env,owner);if(existing)return replayOrConflict(existing,uploadKey,digest);
 await rejectRetired(env,owner,uploadKey,digest);
 const id=crypto.randomUUID(),objectKey='profile-photo/'+id,created=now(),expires=created+TTL;
 try{await stmt(env,"INSERT INTO profile_media VALUES(?,?,?,?,?,?,'reserved',?,?,?)",owner,id,objectKey,uploadKey,digest,CONSENT,created,expires,bytes.length).run();}
 catch(e){
  const winner=await readOwner(env,owner);if(winner)return replayOrConflict(winner,uploadKey,digest);
  await rejectRetired(env,owner,uploadKey,digest);
  const day=Math.floor(created/86400),user=await row(env,"SELECT amount FROM profile_media_daily WHERE day=? AND scope='owner' AND actor=?",day,owner),global=await row(env,"SELECT amount FROM profile_media_daily WHERE day=? AND scope='global' AND actor=''",day);
  if((user?.amount??0)>=3||(global?.amount??0)>=20)err(429,'photo_daily_quota');
  err(503,'media_storage_unavailable');
 }
 // Independent object store: no image bytes, filename, signed URL or raw ID token in D1.
 try{
  await env.MEDIA_OBJECTS.put(objectKey,await seal(env,bytes,owner,id),{httpMetadata:{contentType:'application/octet-stream'}});
  const update=await stmt(env,"UPDATE profile_media SET state='pending' WHERE owner_uid=? AND media_id=? AND state='reserved'",owner,id).run();
  if(update.meta?.changes!==1)err(503,'media_storage_unavailable');
 }catch{
  // If cleanup cannot complete, retain the reservation/tombstone for safe
  // retry or the internal expiry sweep. Never reveal key or partially written media.
  try{await remove(env,{owner_uid:owner,media_id:id,object_key:objectKey});}catch{}
  err(503,'media_storage_unavailable');
 }
 return {mediaId:id,status:'pending_review',expiresAt:expires};
}
// No HTTP/admin/public sweep endpoint. Fixture caller may invoke this
// intentionally (or use the local scheduled handler); expires rows and bytes.
export async function sweepExpired(env,stamp=now()){
 if(!gated(env))return {skipped:true};
 const rows=(await stmt(env,'SELECT * FROM profile_media WHERE expires_at<=? ORDER BY expires_at LIMIT 20',stamp).all()).results;
 let removed=0;for(const r of rows)try{await remove(env,r);removed++;}catch{}
 await stmt(env,'DELETE FROM profile_media_daily WHERE day<?',Math.floor(stamp/86400)-7).run();
 await stmt(env,'DELETE FROM profile_media_receipts WHERE retired_after<=? AND NOT EXISTS(SELECT 1 FROM profile_media p WHERE p.media_id=profile_media_receipts.media_id)',stamp).run();
 return {removed,remaining:rows.length-removed};
}
export default {
 async fetch(req,env){
  const path=new URL(req.url).pathname;
  if(!gated(env)||![PATH,PATH+'/remove'].includes(path))return json({error:'not_found'},404);
  if((path===PATH&&!['POST','GET'].includes(req.method))||(path===PATH+'/remove'&&req.method!=='POST'))return json({error:'method_not_allowed'},405);
  try{
   const owner=await authenticate(req,env);
   if(req.method==='GET'){
    const r=await readOwner(env,owner);
    if(!r)return json({status:'none'});
    if(r.expires_at<=now())return json({status:'expired',mediaId:r.media_id});
    return json(r.state==='pending'?status(r):{status:r.state==='reserved'?'uploading':'cleanup_pending',mediaId:r.media_id});
   }
   if(path===PATH+'/remove'){
    if(req.headers.get('X-Profile-Photo-Confirmation')!=='DELETE_PENDING_PHOTO')err(400,'explicit_photo_delete_required');
    await requireEmptyBody(req);
    const id=req.headers.get('X-Profile-Photo-Id')||'';
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id))err(400,'explicit_photo_id_required');
    const r=await readOwner(env,owner);if(!r)return json({status:'none'});
    if(r.media_id!==id)err(409,'stale_photo_delete');
    if(r.state==='reserved'&&r.expires_at>now())err(409,'media_upload_in_progress');
    await remove(env,r);return json({status:'none'});
   }
   return json(await upload(req,env,owner));
  }catch(e){return json({error:e?.error||'media_unavailable'},e?.status||503);}
 },
 async scheduled(_event,env){return sweepExpired(env);}
};
