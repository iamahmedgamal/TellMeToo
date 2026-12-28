import React,{useEffect,useRef,useState} from 'react';
import {prepareLocalAvatar} from './avatar-preview.mjs';
import './avatar-preview.css';

export default function LocalAvatarPreview({phrase,initial,disabled=false}){
 const input=useRef(null),seq=useRef(0),url=useRef(null);
 const [preview,setPreview]=useState(null),[working,setWorking]=useState(false),[error,setError]=useState('');
 function dispose(){if(url.current){URL.revokeObjectURL(url.current);url.current=null;}}
 function clear(){++seq.current;dispose();setPreview(null);setWorking(false);setError('');if(input.current)input.current.value='';}
 useEffect(()=>()=>{++seq.current;dispose();},[]);
 async function choose(e){
  const file=e.currentTarget.files?.[0];
  e.currentTarget.value='';
  if(!file)return;
  clear();const ticket=seq.current;setWorking(true);
  try{
   const png=await prepareLocalAvatar(file);
   if(ticket!==seq.current)return;
   url.current=URL.createObjectURL(png);setPreview(url.current);
  }catch(err){if(ticket===seq.current)setError(err.code||'invalid');}
  finally{if(ticket===seq.current)setWorking(false);}
 }
 const errors={
  type:phrase('اختار صورة JPEG أو PNG بس.','Choose a JPEG or PNG image.'),
  size:phrase('حجم الصورة أكبر من 8 ميجابايت.','The image is larger than 8 MB.'),
  dimensions:phrase('أبعاد الصورة كبيرة جدًا. اختار صورة أصغر.','Image dimensions are too large. Choose a smaller image.'),
  animated:phrase('اختار صورة ثابتة، مش متحركة.','Choose a still image, not an animation.'),
  invalid:phrase('الصورة مش واضحة للقراءة. اختار ملف تاني.','The image could not be read. Choose another file.'),
  unavailable:phrase('المعاينة مش متاحة على الجهاز ده دلوقتي.','Preview is currently unavailable on this device.')
 };
 return <fieldset className="local-avatar" aria-describedby="local-avatar-help">
  <legend>{phrase('معاينة صورة الحساب','Profile photo preview')}</legend>
  <div className="local-avatar-layout">
   <div className="local-avatar-portrait">{preview?<img src={preview} alt={phrase('معاينة الصورة المقصوصة','Cropped photo preview')} width="88" height="88"/>:<span aria-hidden="true">{initial||'?'}</span>}</div>
   <div className="local-avatar-controls">
    <label className={"local-avatar-pick"+(disabled||working?" is-disabled":"")}><span>{phrase('اختار صورة للمعاينة','Choose an image to preview')}</span><input ref={input} type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" disabled={disabled||working} onChange={choose}/></label>
    {(working||preview||error)&&<button type="button" className="local-avatar-reset" disabled={disabled} onClick={clear}>{phrase('إزالة المعاينة','Clear preview')}</button>}
   </div>
  </div>
  {working?<p role="status">{phrase('بجهز الصورة على جهازك…','Preparing your image on this device…')}</p>:preview?<p role="status">{phrase('المعاينة جاهزة هنا بس.','Preview ready on this device only.')}</p>:null}
  {error&&<p role="alert">{errors[error]||errors.invalid}</p>}
  <p id="local-avatar-help">{phrase('JPEG أو PNG · حتى 8 ميجابايت. الصورة مش بتترفع ومش بتتحفظ. حفظ التعديل بيغيّر بيانات الحساب النصية بس؛ المعاينة بتتمسح لما تقفل النافذة.','JPEG or PNG · up to 8 MB. Photo upload is unavailable; the image is not uploaded or saved. Save changes only updates profile text. The preview is cleared when you close this dialog.')}</p>
 </fieldset>;
}
