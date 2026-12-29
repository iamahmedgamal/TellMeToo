import React,{useEffect,useRef,useState} from 'react';
import {prepareLocalAvatar} from './avatar-preview.mjs';
import './avatar-preview.css';

// This component mounts only in explicitly enabled loopback synthetic fixture mode.
export default function PrivatePhotoFixture({phrase,client,online,lang='en'}){
 const [state,setState]=useState(null),[png,setPng]=useState(null),[preview,setPreview]=useState(''),[consent,setConsent]=useState(false),[confirmRemove,setConfirmRemove]=useState(false),[busy,setBusy]=useState(false),[problem,setProblem]=useState(''),[localProblem,setLocalProblem]=useState('');
 const active=useRef(false),lock=useRef(false),url=useRef(''),ticket=useRef(0),key=useRef('');
 function drop(){URL.revokeObjectURL(url.current);url.current='';setPreview('');setPng(null);setConsent(false);setLocalProblem('');key.current='';}
 async function run(fn,{clear=false}={}){
  if(lock.current||!online)return;
  lock.current=true;setBusy(true);setProblem('');const n=++ticket.current;
  try{const next=await fn();if(active.current&&ticket.current===n){setState(next);setConfirmRemove(false);if(clear||next.status!=='none')drop();}}
  catch(err){if(active.current&&ticket.current===n){setState(null);setConsent(false);const code=err?.message||'photo_request_failed';setProblem(code);if(code==='photo_request_retired'||code.startsWith('invalid_photo')||['unsupported_photo_chunk','photo_too_large','png_required'].includes(code))drop();}}
  finally{lock.current=false;if(active.current&&ticket.current===n)setBusy(false);}
 }
 useEffect(()=>{active.current=true;void run(()=>client.get());return()=>{active.current=false;++ticket.current;URL.revokeObjectURL(url.current);url.current='';};},[]);
 async function choose(e){
  const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(!file||lock.current)return;
  drop();lock.current=true;setBusy(true);setProblem('');const n=++ticket.current;
  try{const blob=await prepareLocalAvatar(file);if(active.current&&n===ticket.current){url.current=URL.createObjectURL(blob);setPng(blob);setPreview(url.current);key.current=crypto.randomUUID();}}
  catch(err){if(active.current&&n===ticket.current)setLocalProblem(err?.code||'invalid');}
  finally{lock.current=false;if(active.current&&n===ticket.current)setBusy(false);}
 }
 const settled=state?.status==='none',pending=state?.status==='pending_review';
 const localErrors={
  type:phrase('اختار صورة JPEG أو PNG ثابتة.','Choose a still JPEG or PNG image.'),
  size:phrase('الصورة أكبر من 8 ميجابايت. اختار صورة أصغر.','The image exceeds 8 MB. Choose a smaller file.'),
  dimensions:phrase('أبعاد الصورة أكبر من الحد. اختار صورة أصغر.','Image dimensions exceed the limit. Choose a smaller image.'),
  animated:phrase('الصور المتحركة مش مدعومة.','Animated images are not supported.'),
  unavailable:phrase('جهازك مش قادر يجهز الصورة دلوقتي.','Your device cannot prepare this image right now.'),
  invalid:phrase('الصورة مش قابلة للقراءة. اختار ملف تاني.','This image could not be read. Choose another file.')
 };
 const serverErrors={
  photo_daily_quota:phrase('وصلت للحد اليومي للتجربة. مش هنحاول رفع الصورة تاني تلقائيًا.','Daily photo test limit reached. No automatic retry will be made.'),
  photo_request_retired:phrase('طلب الصورة ده انتهى أو اتسحب. حدّث الحالة واختار الصورة من جديد.','This photo request expired or was withdrawn. Refresh status and select it again.'),
  media_review_pending:phrase('في صورة تانية تحت المراجعة. حدّث الحالة.','Another photo is awaiting review. Refresh status.'),
  media_upload_in_progress:phrase('في إرسال شغال. حدّث الحالة قبل أي طلب تاني.','An upload is in progress. Refresh before another request.'),
  media_cleanup_pending:phrase('حذف الصورة لسه ما اتأكدش. حدّث الحالة لإكمال السحب.','Photo removal is not confirmed yet. Refresh to finish withdrawal.'),
  stale_photo_delete:phrase('الصورة اتغيرت. حدّث الحالة قبل الحذف.','The photo has changed. Refresh status before deleting.'),
  sign_in_required:phrase('الجلسة مش صالحة. سجّل دخولك من جديد.','Your session is no longer valid. Sign in again.')
 };
 const serverText=serverErrors[problem]||(problem.startsWith('invalid_photo')||['unsupported_photo_chunk','photo_too_large','png_required'].includes(problem)?phrase('الخدمة رفضت صيغة الصورة. حدّث الحالة واختار صورة تانية.','The service rejected this image format. Refresh status and choose another image.'):phrase('العملية ما اتأكدتش. حدّث الحالة قبل المحاولة مرة تانية.','Action not confirmed. Refresh status before retrying.'));
 const expiry=pending?new Intl.DateTimeFormat(lang==='ar'?'ar-EG-u-nu-latn':'en-US',{dateStyle:'medium',timeStyle:'short'}).format(new Date(state.expiresAt*1000)):'';

 return <section className="panel local-avatar" aria-label={phrase('اختبار صورة الحساب الخاص','Private profile photo fixture')} data-photo-fixture={state?.status||'unknown'}>
  <h3>{phrase('صورة الحساب · اختبار خاص','Profile photo · private fixture')}</h3>
  <p>{phrase('اختبار محلي لصور خيالية فقط. مفيش نشر أو عرض للناس.','Local synthetic images only. Nothing is published or visible to others.')}</p>
  {state&&<p role="status">{pending?phrase('الصورة في انتظار مراجعة خاصة. صورتك العامة ما اتغيرتش.','Photo awaiting private review. Your public avatar has not changed.'):settled?phrase('مفيش صورة تحت المراجعة.','No photo awaiting review.'):phrase('الصورة مش متاحة دلوقتي. حدّث الحالة أو اسحبها لو متاح.','Photo unavailable. Refresh status or withdraw when available.')}</p>}
  {pending&&<p>{phrase('تنتهي صلاحية الصورة في الاختبار:','Fixture image expires:')} <time dateTime={new Date(state.expiresAt*1000).toISOString()}>{expiry}</time></p>}
  {problem&&<p role="alert">{serverText}</p>}
  {localProblem&&<p role="alert">{localErrors[localProblem]||localErrors.invalid}</p>}
  <button type="button" disabled={busy||!online} onClick={()=>run(()=>client.get())}>{phrase('حدّث حالة الصورة','Refresh photo status')}</button>
  {settled&&<><div className="local-avatar-layout">
   <div className="local-avatar-portrait">{preview?<img src={preview} alt={phrase('معاينة الصورة المقصوصة','Cropped photo preview')}/>:<span aria-hidden="true">?</span>}</div>
   <label className="local-avatar-pick">{phrase('اختار صورة خيالية','Choose synthetic image')}<input type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" disabled={busy} onChange={choose}/></label>
  </div>{preview&&<><button type="button" disabled={busy} onClick={drop}>{phrase('إزالة المعاينة','Clear preview')}</button>
   <label className="check"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/>{phrase('الصورة خيالية، وأنا موافق على إرسال النسخة المقصوصة فقط للمراجعة الخاصة.','This is a synthetic image. I consent to sending only the cropped copy for private review.')}</label>
   <button type="button" className="primary" disabled={busy||!online||!consent||!png} onClick={()=>run(()=>client.upload(png,consent,key.current),{clear:true})}>{phrase('إرسال للمراجعة الخاصة','Send for private review')}</button></>}</>}
  {state?.mediaId&&state.status!=='uploading'&&<><label className="check"><input type="checkbox" checked={confirmRemove} disabled={busy} onChange={e=>setConfirmRemove(e.target.checked)}/>{phrase('موافق على سحب الصورة وحذفها من الاختبار.','I confirm withdrawal and deletion of the fixture image.')}</label>
  <button type="button" disabled={busy||!online||!confirmRemove} onClick={()=>run(()=>client.remove(state.mediaId,confirmRemove),{clear:true})}>{phrase('اسحب واحذف الصورة','Withdraw and delete photo')}</button></>}
 </section>;
}
