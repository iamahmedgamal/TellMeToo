import React,{useEffect,useRef,useState} from 'react';
import {CARD_SIZES,INVITATION_IDEAS,canExportAnswer,renderCard} from './share.mjs';

export function ShareStudio({t,phrase,lang,profile,question,link,allowAnonymous=true}){
  const invitation=!question, safe=invitation||canExportAnswer(question);
  const [format,setFormat]=useState('story');
  const [prompt,setPrompt]=useState(INVITATION_IDEAS[lang][0]);
  const [idea,setIdea]=useState(0);
  const [preview,setPreview]=useState('');
  const [error,setError]=useState('');
  const [copyStatus,setCopyStatus]=useState('');
  const canvas=useRef(null);
  const profileHandle=(profile||question?.recipient)?.username;
  useEffect(()=>{
    if(!safe||!profileHandle||invitation&&!prompt.trim()){setPreview('');return;}
    try{
      const c=document.createElement('canvas');
      renderCard(c,{type:invitation?'invitation':'answer',format,lang,brand:t.brand,handle:'@'+profileHandle,prompt:prompt.trim(),question:question?.text,answer:question?.answer,allowAnonymous});
      canvas.current=c;setPreview(c.toDataURL('image/png'));setError('');
    }catch{canvas.current=null;setPreview('');setError(phrase('النص أكبر من مساحة الكارت. جرّب مقاس الستوري أو اختصر الدعوة.','Text does not fit. Try the Story size or a shorter invitation.'))}
  },[safe,format,lang,t.brand,prompt,question,profileHandle,allowAnonymous]);
  if(!safe)return <p className="notice" role="status">{phrase('المشاركة متاحة للردود العامة المعتمدة فقط.','Only approved public answers can be shared.')}</p>;
  async function copyLink(){
    try{await navigator.clipboard.writeText(link);setCopyStatus(phrase('اتنسخ الرابط المحلي.','Local link copied.'))}
    catch{setCopyStatus(phrase('حدد الرابط الموجود تحت وانسخه.','Select and copy the link below.'))}
  }
  function download(){
    if(!preview)return;
    const a=document.createElement('a');a.download='local-'+(invitation?'invitation':'answer')+'-'+format+'.png';a.href=preview;a.click();
  }
  const [width,height]=CARD_SIZES[format];
  return <div className="share-studio">
    <p className="small">{invitation?phrase('عدّل نص الدعوة للكارت ده بس. مش هيغيّر البروفايل أو أي رسالة.','Edit this invitation card only. It will not change the profile or send any message.'):phrase('تنزيل الصورة منفصل عن نشر الرد. الصورة اللي اتنزّلت مش هتتمسح لو حذفت الرد بعدين.','Downloading is separate from publishing. A downloaded image cannot be recalled by deleting the answer later.')}</p>
    {invitation&&<><label>{phrase('نص الدعوة','Invitation text')}<textarea dir="auto" rows="2" maxLength={120} aria-describedby="invitationCharCount" value={prompt} onChange={e=>setPrompt(e.target.value)}/><small className="char-count" id="invitationCharCount"><bdi>{[...prompt].length}/120</bdi></small></label><button type="button" className="idea" onClick={()=>{let n=(idea+1)%INVITATION_IDEAS[lang].length;setIdea(n);setPrompt(INVITATION_IDEAS[lang][n])}}>{phrase('فكرة تانية','Another idea')}</button></>}
    <fieldset><legend>{phrase('مقاس الصورة','Card format')}</legend><div className="choices"><button type="button" className={format==='story'?'selected':''} aria-pressed={format==='story'} onClick={()=>setFormat('story')}>{phrase('ستوري','Story')} <bdi>9:16</bdi></button><button type="button" className={format==='portrait'?'selected':''} aria-pressed={format==='portrait'} onClick={()=>setFormat('portrait')}>{phrase('بوست','Portrait')} <bdi>4:5</bdi></button></div></fieldset>
    <figure className="export-preview">
      {preview?<img alt={invitation?phrase('معاينة كارت الدعوة','Invitation card image preview'):phrase('معاينة كارت السؤال والرد','Question and answer card image preview')} src={preview}/>:<p role="status">{error||phrase('اكتب دعوة علشان تظهر المعاينة.','Write an invitation to see the preview.')}</p>}
      <figcaption><bdi>{width} × {height}</bdi> · PNG</figcaption>
    </figure>
    <button type="button" className="primary wide" onClick={download} disabled={!preview}>{phrase('تنزيل الكارت PNG','Download PNG')}</button>
    <div className="link-block"><label>{phrase('الرابط المحلي (مش للنشر)','Local link (not for publishing)')}<input dir="ltr" readOnly value={link} onFocus={e=>e.target.select()}/></label><button type="button" onClick={copyLink}>{t.copy}</button><small role="status">{copyStatus}</small></div>
    <p className="small">{phrase('للستوري: أضف ملصق الرابط بنفسك. الصورة مفيهاش رابط قابل للضغط، ومش هنفتح أي منصة أو ننشر حاجة.','For Stories, add the link sticker yourself. Images do not contain clickable links; no social app opens and nothing is posted.')}</p>
  </div>;
}

export function IntakeControl({settings,busy,phrase,onToggle}){
  const accepting=!!settings.acceptQuestions;
  return <div className="intake-control">
    <div><span className={'intake-dot '+(accepting?'':'paused')} aria-hidden="true"/><strong>{accepting?phrase('الرابط مفتوح','Link is accepting messages'):phrase('الرابط متوقف','Link is paused')}</strong><small>{accepting?phrase('الرسائل الجديدة بتوصلك حسب إعدادات الأمان.','New messages follow your safety settings.'):phrase('الرسائل القديمة مش هتتمسح.','Existing messages stay in your inbox.')}</small></div>
    <button type="button" disabled={busy} onClick={()=>onToggle(!accepting)}>{accepting?phrase('إيقاف الرابط مؤقتًا','Pause my link'):phrase('إعادة فتح الرابط','Resume my link')}</button>
  </div>;
}
export function PrivacyAvailability({phrase}){
  return <section className="unavailable-safety">
    <h3>{phrase('تحكمات إضافية في الأمان','Additional safety controls')}</h3>
    <div><strong>{phrase('كلمات مخفية','Hidden words')}</strong><small>{phrase('قواعد الكلمات الخاصة بحسابك مش متاحة في البيئة دي لسه.','Account-specific keyword rules are not available in this lab yet.')}</small></div>
    <div><strong>{phrase('الحسابات المحظورة','Blocked accounts')}</strong><small>{phrase('الحظر متاح من الرسالة أو البروفايل. قائمة المحظورين وإلغاء الحظر منها مش متاحة لسه.','Block from a message or profile. A blocked-account list and unblock from that list are not available yet.')}</small></div>
    <div><strong>{phrase('فلترة إضافية','Advanced filtering')}</strong><small>{phrase('المراجعة موجودة. مفيش إعداد متقدم للفلترة الشخصية لسه.','Moderation is available; advanced personal filter settings are not yet available.')}</small></div>
  </section>;
}
