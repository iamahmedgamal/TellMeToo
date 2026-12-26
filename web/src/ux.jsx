import React,{useEffect,useRef,useState} from 'react';
import {INVITATION_IDEAS,canExportAnswer,renderCard} from './share.mjs';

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
    try{await navigator.clipboard.writeText(link);setCopyStatus(phrase('اتنسخ الرابط.','Link copied.'))}
    catch{setCopyStatus(phrase('حدد الرابط الموجود تحت وانسخه.','Select and copy the link below.'))}
  }
  function download(){
    if(!preview)return;
    const a=document.createElement('a');a.download='local-'+(invitation?'invitation':'answer')+'-'+format+'.png';a.href=preview;a.click();
  }
  return <div className="share-studio">
    <p className="small">{invitation?phrase('النص ده للكارت بس؛ مش هيغيّر حسابك ولا يبعت حاجة.','This text is only for the card — it won\'t change your profile or send anything.'):phrase('الصورة اللي تنزّلها بتفضل معاك حتى لو حذفت الرد بعدين.','Once downloaded, the image is yours to keep — deleting the answer later won\'t pull it back.')}</p>
    {invitation&&<><label>{phrase('نص الدعوة','Invitation text')}<textarea dir="auto" rows="2" maxLength={120} aria-describedby="invitationCharCount" value={prompt} onChange={e=>setPrompt(e.target.value)}/><small className="char-count" id="invitationCharCount"><bdi>{[...prompt].length}/120</bdi></small></label><button type="button" className="idea" onClick={()=>{let n=(idea+1)%INVITATION_IDEAS[lang].length;setIdea(n);setPrompt(INVITATION_IDEAS[lang][n])}}>{phrase('فكرة تانية','Another idea')}</button></>}
    <fieldset><legend>{phrase('مقاس الصورة','Card format')}</legend><div className="choices"><button type="button" className={format==='story'?'selected':''} aria-pressed={format==='story'} onClick={()=>setFormat('story')}>{phrase('ستوري','Story')} <bdi>9:16</bdi></button><button type="button" className={format==='portrait'?'selected':''} aria-pressed={format==='portrait'} onClick={()=>setFormat('portrait')}>{phrase('بوست','Portrait')} <bdi>4:5</bdi></button></div></fieldset>
    <figure className="export-preview">
      {preview?<img alt={invitation?phrase('معاينة كارت الدعوة','Invitation card image preview'):phrase('معاينة كارت السؤال والرد','Question and answer card image preview')} src={preview}/>:<p role="status">{error||phrase('اكتب دعوة علشان تظهر المعاينة.','Write an invitation to see the preview.')}</p>}
    </figure>
    <button type="button" className="primary wide" onClick={download} disabled={!preview}>{phrase('تنزيل الكارت PNG','Download PNG')}</button>
    <div className="link-block"><label>{phrase('الرابط (للتجربة بس)','Link (test only)')}<input dir="ltr" readOnly value={link} onFocus={e=>e.target.select()}/></label><button type="button" onClick={copyLink}>{t.copy}</button><small role="status">{copyStatus}</small></div>
    <p className="small">{phrase('للستوري حط ملصق الرابط بنفسك؛ الصورة نفسها مفيهاش رابط، ومش هننشر حاجة مكانك.','For Stories, add the link sticker yourself — the image has no clickable link, and we won\'t post anything for you.')}</p>
  </div>;
}

export function IntakeControl({settings,busy,phrase,onToggle}){
  const accepting=!!settings.acceptQuestions;
  return <div className="intake-control">
    <div><span className={'intake-dot '+(accepting?'':'paused')} aria-hidden="true"/><strong>{accepting?phrase('الرابط مفتوح','Link is accepting messages'):phrase('الرابط متوقف','Link is paused')}</strong>{!accepting&&<small>{phrase('الرسائل القديمة مش هتتمسح.','Existing messages stay in your inbox.')}</small>}</div>
    <button type="button" disabled={busy} onClick={()=>onToggle(!accepting)}>{accepting?phrase('إيقاف الرابط مؤقتًا','Pause my link'):phrase('إعادة فتح الرابط','Resume my link')}</button>
  </div>;
}
export function PrivacyAvailability({phrase}){
  return <section className="unavailable-safety">
    <h3>{phrase('تحكمات إضافية في الأمان','Additional safety controls')}</h3>
    <div><strong>{phrase('الكلمات المخفية وقائمة المحظورين','Hidden words and blocked list')}</strong><small>{phrase('مش متاحين في البيئة دي لسه. الإبلاغ والحظر متاحين من الرسالة أو البروفايل.','Not available in this lab yet. Report and block remain available from a message or profile.')}</small></div>
  </section>;
}
