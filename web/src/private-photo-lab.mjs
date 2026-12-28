// Browser-only synthetic fixture transport, deliberately unavailable in production builds.
const PATH='/local-media/v1/me/profile-photo';
const SERVER_REASONS=new Set(['photo_daily_quota','photo_request_retired','media_review_pending','media_upload_in_progress','stale_photo_delete','media_cleanup_pending','sign_in_required','media_owner_required','invalid_photo_dimensions','invalid_photo_png','invalid_photo_scanlines','invalid_photo_crc','invalid_photo_deflate','invalid_photo_filter','unsupported_photo_chunk','photo_too_large','png_required']);
export function photoFailureCode(status,payload){
 if(status===401||status===403)return 'sign_in_required';
 return SERVER_REASONS.has(payload?.error)?payload.error:'photo_request_failed';
}
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function photoFixtureEnabled(env,loc,fixtureMode){
 return env?.DEV===true&&env.VITE_LOCAL_PRIVATE_PHOTO_FIXTURE==='explicit-synthetic-photo-ui'&&fixtureMode===true&&loc.protocol==='http:'&&loc.hostname==='127.0.0.1';
}
export function parsePhotoState(x){
 if(!x||typeof x!=='object')throw Error('invalid_photo_state');
 if(x.status==='none'&&Object.keys(x).length===1)return {status:'none'};
 if(!idPattern.test(x.mediaId||''))throw Error('invalid_photo_state');
 if(x.status==='pending_review'&&Number.isSafeInteger(x.expiresAt)&&x.expiresAt>0&&Number.isFinite(new Date(x.expiresAt*1000).getTime())&&Object.keys(x).sort().join(',')==='expiresAt,mediaId,status')return {status:x.status,mediaId:x.mediaId,expiresAt:x.expiresAt};
 if(['uploading','cleanup_pending','expired'].includes(x.status)&&Object.keys(x).sort().join(',')==='mediaId,status')return {status:x.status,mediaId:x.mediaId};
 throw Error('invalid_photo_state');
}
export function createPhotoFixtureClient({enabled,token,fetcher=fetch}){
 async function request(method,path,headers={},body){
  const t=token();if(!enabled||!/^([A-Za-z0-9_-]{43})$/.test(t||''))throw Error('fixture_closed');
  const response=await fetcher(PATH+path,{method,headers:{Authorization:'Bearer '+t,...headers},...(body?{body}:{}),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
  if(!response.ok){let payload=null;try{payload=await response.json()}catch{}throw Error(photoFailureCode(response.status,payload));}
  return parsePhotoState(await response.json());
 }
 return {get:()=>request('GET',''),upload:(png,consent,key)=>{
  if(consent!==true||!(png instanceof Blob)||png.type!=='image/png'||png.size<1||png.size>700*1024||!/^[A-Za-z0-9_-]{16,64}$/.test(key||''))throw Error('explicit_photo_consent_required');
  return request('POST','',{'Content-Type':'image/png','X-Profile-Photo-Consent':'profile-photo-review-v1','Idempotency-Key':key},png);
 },remove:(id,confirmed)=>{
  if(confirmed!==true||!idPattern.test(id||''))throw Error('explicit_photo_delete_required');
  return request('POST','/remove',{'X-Profile-Photo-Confirmation':'DELETE_PENDING_PHOTO','X-Profile-Photo-Id':id});
 }};
}
