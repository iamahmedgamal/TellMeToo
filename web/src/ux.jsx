import React,{useEffect,useRef,useState} from 'react';
import {BRAND_CARD_ASSET} from './brand.mjs';
import {StudioIcon} from './studio-icons.jsx';
import {INVITATION_IDEAS,canExportAnswer,renderCard,shareCard} from './share.mjs';
import {PROMPT_PACKS,promptPackLabel,promptPackPrompts} from './prompts.mjs';

// Labelled for what it is: a suggestion from TellMeToo, not a message
// from a person. Picking one only fills the draft to edit.
export function PromptSuggestions({lang,phrase,onPick,disabled=false}){
  const [packId,setPackId]=useState(PROMPT_PACKS[0].id);
  const pack=PROMPT_PACKS.find(p=>p.id===packId)||PROMPT_PACKS[0];
  return <details className="prompt-packs">
    <summary>{phrase('اقتراح من TellMeToo','A suggestion from TellMeToo')}</summary>
    <div className="prompt-pack-tabs" role="group" aria-label={phrase('مجموعات الاقتراحات','Suggestion packs')}>
      {PROMPT_PACKS.map(p=><button type="button" key={p.id} className={p.id===pack.id?'selected':''} aria-pressed={p.id===pack.id} disabled={disabled} onClick={()=>setPackId(p.id)}>{promptPackLabel(p,lang)}</button>)}
    </div>
    <ul className="prompt-list">
      {promptPackPrompts(pack,lang).map(prompt=><li key={prompt}><button type="button" dir="auto" disabled={disabled} onClick={()=>onPick(prompt)}>{prompt}</button></li>)}
    </ul>
    <p className="small">{phrase('اختار واحدة وعدّلها براحتك قبل ما تبعت.','Pick one and make it yours before sending.')}</p>
  </details>;
}

export function ShareStudio({t,phrase,lang,profile,question,link,allowAnonymous=true}){
  const invitation=!question, safe=invitation||canExportAnswer(question);
  const [format,setFormat]=useState('story');
  const [prompt,setPrompt]=useState(INVITATION_IDEAS[lang][0]);
  const [preview,setPreview]=useState('');
  const [error,setError]=useState('');
  const [copyStatus,setCopyStatus]=useState('');
  const [shareStatus,setShareStatus]=useState('');
  const canvas=useRef(null);
  const profileHandle=(profile||question?.recipient)?.username;
  useEffect(()=>{
    if(!safe||!profileHandle||invitation&&!prompt.trim()){setPreview('');return;}
    let cancelled=false;
    canvas.current=null;setPreview('');setError('');
    const brandAsset=new Image();
    brandAsset.src=BRAND_CARD_ASSET;
    brandAsset.decode().then(()=>{
      if(cancelled)return;
      const c=document.createElement('canvas');
      renderCard(c,{type:invitation?'invitation':'answer',format,lang,brand:t.brand,handle:'@'+profileHandle,prompt:prompt.trim(),question:question?.text,answer:question?.answer,allowAnonymous,brandAsset});
      canvas.current=c;setPreview(c.toDataURL('image/png'));setError('');
    }).catch(()=>{
      if(cancelled)return;
      canvas.current=null;setPreview('');setError(phrase('معرفناش نجهّز الكارت. جرّب تاني أو اختصر النص.','Could not prepare the card. Try again or shorten the text.'));
    });
    return()=>{cancelled=true};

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
  async function share(){
    if(!preview)return;
    let file=null;
    try{
      const blob=await new Promise(resolve=>canvas.current?.toBlob(resolve,'image/png'));
      if(blob&&typeof File==='function')file=new File([blob],'tellmetoo-'+format+'.png',{type:'image/png'});
    }catch{file=null;}
    const outcome=await shareCard(navigator,{file,link,title:t.brand,text:invitation?prompt.trim():''});
    if(outcome==='shared')setShareStatus(phrase('اتفتحت قائمة المشاركة.','The share sheet is open.'));
    else if(outcome==='cancelled')setShareStatus('');
    else{download();setShareStatus(phrase('المشاركة المباشرة مش متاحة هنا، فنزّلنا الكارت. انسخ الرابط وابعت الاتنين بنفسك.','Direct sharing is not available here, so we downloaded the card. Copy the link and send both yourself.'));}
  }
  return <div className="share-studio" data-share-kind={invitation?"invitation":"answer"}>
    <div className="share-studio-intro"><img className="share-prop" src="/visuals/studio/share-formats.webp" alt="" aria-hidden="true" width="512" height="512" decoding="async"/><p className="small">{invitation?phrase('النص ده للكارت بس؛ مش هيغيّر حسابك ولا يبعت حاجة.','This text is only for the card — it won\'t change your profile or send anything.'):phrase('الصورة اللي تنزّلها بتفضل معاك حتى لو حذفت الرد بعدين.','Once downloaded, the image is yours to keep — deleting the answer later won\'t pull it back.')}</p></div>
    {invitation&&<><label>{phrase('نص الدعوة','Invitation text')}<textarea dir="auto" rows="2" maxLength={120} aria-describedby="invitationCharCount" value={prompt} onChange={e=>setPrompt(e.target.value)}/><small className="char-count" id="invitationCharCount"><bdi>{[...prompt].length}/120</bdi></small></label><PromptSuggestions lang={lang} phrase={phrase} onPick={setPrompt}/></>}
    <fieldset><legend>{phrase('مقاس الصورة','Card format')}</legend><div className="choices share-format-choices"><button type="button" className={format==='story'?'selected':''} aria-pressed={format==='story'} onClick={()=>setFormat('story')}><StudioIcon name="story" size={23}/>{phrase('ستوري','Story')} <bdi>9:16</bdi></button><button type="button" className={format==='portrait'?'selected':''} aria-pressed={format==='portrait'} onClick={()=>setFormat('portrait')}><StudioIcon name="portrait" size={23}/>{phrase('بوست','Portrait')} <bdi>4:5</bdi></button><button type="button" className={format==='square'?'selected':''} aria-pressed={format==='square'} onClick={()=>setFormat('square')}><StudioIcon name="square" size={23}/>{phrase('مربع','Square')} <bdi>1:1</bdi></button></div></fieldset>
    <figure className="export-preview">
      {preview?<img key={format} className="export-card-arrive" alt={invitation?phrase('معاينة كارت الدعوة','Invitation card image preview'):phrase('معاينة كارت السؤال والرد','Question and answer card image preview')} src={preview}/>:<p role="status">{error||phrase('اكتب دعوة علشان تظهر المعاينة.','Write an invitation to see the preview.')}</p>}
    </figure>
    <div className="share-actions"><button type="button" className="primary action-with-icon" onClick={share} disabled={!preview}><StudioIcon name="share"/>{phrase('شارك الكارت','Share card')}</button><button type="button" className="action-with-icon" onClick={download} disabled={!preview}><StudioIcon name="download"/>{phrase('تنزيل PNG','Download PNG')}</button></div>
    {shareStatus&&<p className="small" role="status">{shareStatus}</p>}
    <div className="link-block"><label>{phrase('الرابط (للتجربة بس)','Link (test only)')}<input dir="ltr" readOnly value={link} onFocus={e=>e.target.select()}/></label><button type="button" className={'action-with-icon '+(copyStatus===phrase('اتنسخ الرابط.','Link copied.')?'copy-confirmed':'')} onClick={copyLink}><StudioIcon name={copyStatus===phrase('اتنسخ الرابط.','Link copied.')?'check':'link'}/>{t.copy}</button><small role="status">{copyStatus}</small></div>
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
