import React,{useEffect,useRef,useState} from 'react';
import {guestClient,validUsername,canGuestSend,guestPayload,stableDraft} from './guest.mjs';
import {ThemeSelect} from './theme.jsx';
import {BrandLockup} from './brand.jsx';
import {composeHint,guestVerifyHint} from './compose.mjs';

const guestApi=guestClient(location.origin);
const initialDraft={text:'',kind:'question',visibility:'private',consent:false};
const states={pending:['تم الاستلام','Received'],held:['موقوف للمراجعة','Held for review'],review:['قيد المراجعة','Under review'],published:['منشور','Published'],rejected:['مرفوض','Rejected'],hidden:['مخفي','Hidden']};
function readableError(code,phrase){
 const words={
  network_error:['الاتصال اتقطع. مش عندنا تأكيد للإجراء؛ حاول بنفس البيانات.','Connection lost. The action is not confirmed; retry with the same details.'],
  invalid_response:['الرد غير مفهوم. الإجراء مش مؤكد؛ حاول بنفس البيانات.','The response was unreadable. The action is not confirmed; retry with the same details.'],
  invalid_token:['الإثبات ده مش صالح.','That proof isn\'t valid.'],
  expired_or_wrong_token:['انتهى وقت الإرسال، أو التصريح مش للخطوة دي.','Your sending window expired, or this pass isn\'t for this step.'],
  adult_and_rules_required:['لازم تكون بالغ وموافق على القواعد.','You need to be an adult who agreed to the rules.'],
  guest_disabled:['استقبال الضيوف واقف دلوقتي.','Guest messages are turned off right now.'],
  recipient_unavailable:['استقبال الرسائل غير متاح.','Message intake is unavailable.'],
  recipient_send_limit:['وصلت لحد الإرسال للحساب ده.','You reached this recipient’s send limit.'],
  guest_token_used:['التصريح ده اتستخدم خلاص. ما تبعتش نسخة جديدة لو مش متأكد الرسالة اللي فاتت وصلت ولا لأ.','This pass was already used. Don\'t send a new copy if you\'re not sure the last one arrived.'],
  receipt_not_found:['الإيصال مش متاح أو انتهت صلاحيته.','The receipt is unavailable or expired.'],
  idempotency_conflict:['المحاولة دي مش زي الطلب الأصلي.','This attempt doesn\'t match the original request.']
 };
 return phrase(...(words[code]||['تعذر الإجراء. مفيش تأكيد نجاح.','Action failed. Success has not been confirmed.']));
}
export default function GuestPage({username,lang,setLang,theme,setTheme,t,phrase}){
 const ar=lang==='ar';
 const [profile,setProfile]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[adult,setAdult]=useState(false),[rules,setRules]=useState(false),[proof,setProof]=useState(''),[cap,setCap]=useState(''),[expiresAt,setExpiresAt]=useState(0),[expired,setExpired]=useState(false),[draft,setDraft]=useState(initialDraft),[receipt,setReceipt]=useState(''),[status,setStatus]=useState(''),[deleted,setDeleted]=useState(false),[confirmDelete,setConfirmDelete]=useState(false),[online,setOnline]=useState(navigator.onLine),[uncertain,setUncertain]=useState(false);
 const challengeRequest=useRef(null),sendRequest=useRef(null),deleteRequest=useRef(null),flight=useRef(false);
 const receiptHeading=useRef(null),composeHeading=useRef(null),deletedHeading=useRef(null);
 useEffect(()=>{let alive=true;(async()=>{
  try{if(!validUsername(username))throw Error('invalid_profile');const p=await guestApi.profile(username);if(alive)setProfile(p)}
  catch(e){if(alive)setError(e.code||e.message||'request_failed')}
  finally{if(alive)setLoading(false)}
 })();return()=>{alive=false}},[username]);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)}},[]);
 useEffect(()=>{if(!expiresAt)return;const elapsed=()=>setExpired(Date.now()>=expiresAt);elapsed();const timer=setTimeout(elapsed,Math.max(expiresAt-Date.now(),0));return()=>clearTimeout(timer)},[expiresAt]);
 useEffect(()=>{if(receipt)receiptHeading.current?.focus()},[receipt]);
 useEffect(()=>{if(cap)composeHeading.current?.focus()},[cap]);
 useEffect(()=>{if(deleted)deletedHeading.current?.focus()},[deleted]);
 async function run(fn){if(flight.current||!online)return;flight.current=true;setBusy(true);setError('');try{await fn()}catch(e){setError(e.code||e.message||'request_failed')}finally{flight.current=false;setBusy(false)}}
 async function verify(e){e.preventDefault();if(!adult||!rules||!proof.trim()||!canGuestSend(profile)||cap)return;
  const signed=proof.trim(),key=stableDraft(challengeRequest,{adultProof:signed});
  await run(async()=>{const out=await guestApi.challenge(username,signed,key);if(!out.guestToken)throw Error('invalid_response');setCap(out.guestToken);setProof('');challengeRequest.current=null;setExpired(false);setExpiresAt(Date.now()+180000);});
 }
 function edit(part){if(!busy&&!uncertain)setDraft(p=>({...p,...part}))}
 async function send(e){e.preventDefault();const payload=guestPayload(draft);if(!cap||!payload||expired||receipt||!canGuestSend(profile))return;
  const key=stableDraft(sendRequest,payload);
  await run(async()=>{
   try{
    const out=await guestApi.send(username,cap,payload,key);
    if(!out.receiptToken||!out.status)throw Object.assign(Error('invalid_response'),{code:'invalid_response'});
    setReceipt(out.receiptToken);setStatus(out.status);setDraft(initialDraft);setUncertain(false);setCap('');setExpiresAt(0);sendRequest.current=null;
   }catch(e){if(['network_error','invalid_response'].includes(e.code))setUncertain(true);throw e}
  });
 }
 async function checkReceipt(){if(!receipt||deleted)return;await run(async()=>{const r=await guestApi.receipt(receipt);setStatus(r.status)})}
 async function remove(){if(!receipt||!confirmDelete||deleted)return;const key=stableDraft(deleteRequest,{receipt});await run(async()=>{const r=await guestApi.remove(receipt,key);if(r.deleted!==true)throw Error('invalid_response');setDeleted(true);setConfirmDelete(false);setReceipt('');setStatus('');deleteRequest.current=null})}
 function reset(){setError('');setCap('');setExpiresAt(0);setExpired(false);setProof('');setAdult(false);setRules(false);setDraft(initialDraft);setUncertain(false);setDeleted(false);setReceipt('');setStatus('');challengeRequest.current=null;sendRequest.current=null;deleteRequest.current=null}
 const allowed=canGuestSend(profile),payload=guestPayload(draft);
 const hintKey=cap&&!receipt&&!expired&&!uncertain?composeHint({...draft,anonymous:true}):null;
 const hint={text:phrase('اكتب رسالتك علشان تقدر تبعت.','Write your message to enable sending.'),consent:phrase('علشان تبعت سؤال ممكن يتنشر، وافق على النشر فوق.','To send a publishable question, tick the consent above.')}[hintKey]||'';
 const verifyHintKey=allowed&&!cap&&!receipt&&!deleted?guestVerifyHint({adult,rules,proof,online}):null;
 const verifyHint={adult:phrase('أكّد إن عمرك 18 سنة أو أكتر علشان تكمّل.','Confirm you are 18 or older to continue.'),rules:phrase('وافق على القواعد علشان تكمّل.','Accept the rules to continue.'),proof:phrase('الصق إثبات الضيف علشان تكمّل.','Paste your guest proof to continue.'),offline:phrase('التحقق محتاج اتصال.','Verification needs a connection.')}[verifyHintKey]||'';
 return <div className="guest-shell"><a className="skip-link" href="#guest-main">{phrase('تخطَّي إلى المحتوى','Skip to content')}</a>
  <header className="guest-top"><BrandLockup size={40} caption={phrase('ضيف','Guest')}/><div className="top-actions"><ThemeSelect theme={theme} setTheme={setTheme} phrase={phrase}/><button lang={ar?'en':'ar'} aria-label={ar?'EN · التبديل للإنجليزية':'عربي · Switch to Arabic'} onClick={()=>setLang(ar?'en':'ar')}>{ar?'EN':'عربي'}</button></div></header>
  <main className="guest-main" id="guest-main" tabIndex={-1}><span className="eyebrow">{phrase('من غير حساب','No account needed')} · 18+</span>
  <h1>{phrase('ابعت سؤال أو رسالة خاصة','Send a question or private note')}</h1>
  <details className="guest-lab-note"><summary>{phrase('تجربة محلية · بيانات خيالية','Local lab · fictional data')}</summary><p>{phrase('لازم إثبات موقّع من سيرفر التجربة؛ علامة السن لوحدها مش إثبات.','You need a signed proof from the test server — ticking the age box alone isn\'t proof.')}</p></details>
  {loading&&<p role="status">{phrase('جارٍ تحميل الحساب…','Loading recipient…')}</p>}
  {profile&&<section className="guest-recipient" aria-label={phrase('صاحب الرابط','Recipient')}><span className="avatar l" aria-hidden="true">{[...profile.profile.displayName][0]}</span><div><h2 dir="auto">{profile.profile.displayName}</h2><bdi dir="ltr">@{profile.profile.username}</bdi><p dir="auto">{profile.profile.bio}</p><span className={'badge '+(allowed?'green':'sand')}>{allowed?phrase('بيستقبل رسائل ضيوف','Accepting guest messages'):phrase('مش بيستقبل ضيوف دلوقتي','Not accepting guests right now')}</span></div></section>}
  {!online&&<p className="notice" role="status">{phrase('النت مقطوع. مفيش إرسال أو تأكيد دلوقتي.','Offline. No sending or confirmation now.')}</p>}
  {error&&<p className="notice" role="alert">{readableError(error,phrase)}</p>}{!loading&&!profile&&error&&<button onClick={()=>location.reload()}>{phrase('حاول تاني','Try again')}</button>}
  {profile&&!allowed&&!receipt&&!deleted&&<section className="panel"><h2>{phrase('الحساب مش بيستقبل ضيوف دلوقتي','Guest messages are not accepted right now')}</h2><p>{phrase('صاحب الحساب قافل استقبال الضيوف أو الرسائل المجهولة دلوقتي.','They\'ve turned off guest or anonymous messages for now.')}</p></section>}
  {allowed&&!cap&&!receipt&&!deleted&&<form className="panel guest-form" onSubmit={verify}>
    <h2>{phrase('قبل ما تبعت','Before you send')}</h2>
    <label className="check"><input type="checkbox" checked={adult} disabled={busy} onChange={e=>setAdult(e.target.checked)}/>{phrase('عمري 18 سنة أو أكتر.','I am 18 or older.')}</label>
    <label className="check"><input type="checkbox" checked={rules} disabled={busy} onChange={e=>setRules(e.target.checked)}/>{phrase('موافق على القواعد، ومش هبعت بيانات شخصية ولا أذى لحد.','I agree to the rules and won\'t send personal details or anything harmful.')}</label>
    <label>{phrase('إثبات الضيف الموقّع','Signed guest proof')}<input type="password" dir="ltr" autoComplete="off" spellCheck={false} value={proof} onChange={e=>setProof(e.target.value)} disabled={busy}/></label>
    <small>{phrase('من غير بريد ولا حساب. الإثبات مؤقت ومش بيتحفظ عندك.','No email, no account. The proof is temporary and isn\'t stored in your browser.')}</small>
    {verifyHint&&!busy&&<p className="small" id="guestVerifyHint" aria-live="polite">{verifyHint}</p>}<button type="submit" className="primary wide" aria-describedby={verifyHint&&!busy?'guestVerifyHint':undefined} disabled={busy||!online||!adult||!rules||!proof.trim()}>{busy?phrase('جارٍ التحقق…','Verifying…'):phrase('تحقق وكمّل','Verify and continue')}</button>
  </form>}
  {cap&&!receipt&&!deleted&&<form className="panel guest-form" onSubmit={send}>
    <h2 tabIndex={-1} ref={composeHeading}>{phrase('اكتب رسالتك','Write your message')}</h2>
    <small className="guest-privacy-line">{phrase('اسمك مش هيظهر لصاحب الرابط، بس يقدر ياخد سكرين شوت من رسالتك. إرسال واحد بس، والإساءة بتتراجع.','Your name won\'t show — but they can screenshot your message. One send only, and abuse gets reviewed.')}</small>
    <label>{phrase('رسالتك','Your message')}<textarea dir="auto" rows="4" maxLength={500} aria-describedby="guestCharCount" placeholder={phrase('اكتب براحتك، بس من غير بيانات شخصية أو أذى…','Say it your way — just no personal details or harm…')} value={draft.text} disabled={busy||uncertain||expired} onChange={e=>edit({text:e.target.value})}/><small className="char-count" id="guestCharCount"><bdi>{[...draft.text].length}/500</bdi> {t.characters}</small></label>
    <fieldset disabled={busy||uncertain||expired}><legend>{phrase('نوع الرسالة','Message type')}</legend><div className="choices"><button type="button" aria-pressed={draft.kind==='question'} className={draft.kind==='question'?'selected':''} onClick={()=>edit({kind:'question'})}>{t.question}</button><button type="button" aria-pressed={draft.kind==='confession'} className={draft.kind==='confession'?'selected':''} onClick={()=>edit({kind:'confession',visibility:'private',consent:false})}>{t.confession}</button></div></fieldset>
    <fieldset disabled={busy||uncertain||expired}><legend>{phrase('الخصوصية','Visibility')}</legend><label className="check"><input type="radio" name="guest-visibility" aria-describedby="guestVisPrivateDesc" checked={draft.visibility==='private'} onChange={()=>edit({visibility:'private',consent:false})}/>{t.private}</label><small className="vis-desc" id="guestVisPrivateDesc">{phrase('صاحب الرابط بس يشوفها، ومش هتتنشر أبدًا.','Only the recipient sees it. It will never be published.')}</small><label className="check"><input type="radio" name="guest-visibility" aria-describedby="guestVisPublicDesc" checked={draft.visibility==='public'} disabled={draft.kind==='confession'} onChange={()=>edit({visibility:'public',consent:false})}/>{t.public}</label><small className="vis-desc" id="guestVisPublicDesc">{draft.kind==='confession'?phrase('الفضفضة خاصة دايمًا، فمفيش خيار نشر.','Confessions are always private, so the publishable option is locked off.'):phrase('ممكن تظهر للناس بس بعد ما صاحب الحساب يرد، وبعد مراجعة، وبموافقتك.','It may appear publicly only after the recipient answers, moderation approves, and you consent.')}</small>{draft.visibility==='public'&&<label className="check"><input type="checkbox" checked={draft.consent} onChange={e=>edit({consent:e.target.checked})}/>{phrase('موافق إن السؤال يتنشر لو صاحب الحساب اختار، وبعد المراجعة.','OK to publish if they choose to, after review.')}</label>}</fieldset>
    {uncertain&&<p className="notice" role="status">{phrase('المحاولة السابقة ممكن تكون وصلت. إعادة المحاولة هتستخدم نفس الطلب من غير تعديل النص.','The previous attempt may have arrived. Retry will reuse the same request without editing it.')}</p>}
    {expired&&<p className="notice" role="status">{phrase('انتهى وقت الإرسال. مش هنبعت حاجة لوحدنا.','Your sending window expired. Nothing will be sent automatically.')}</p>}
    {hint&&<p className="small" id="guestComposeHint" aria-live="polite">{hint}</p>}<button type="submit" className="primary wide" aria-describedby={hint?'guestComposeHint':undefined} disabled={!payload||busy||expired||!online}>{busy?phrase('جارٍ الإرسال…','Sending…'):uncertain?phrase('إعادة نفس المحاولة','Retry same request'):t.send}</button>
    {expired&&!uncertain&&<button type="button" onClick={reset}>{phrase('ابدأ من جديد من غير ما تبعت','Start over without sending')}</button>}
  </form>}
  {receipt&&!deleted&&<section className="panel guest-form"><h2 tabIndex={-1} ref={receiptHeading}>{phrase('وصلت رسالتك','Your message arrived')}</h2><BadgeStatus value={status} phrase={phrase}/><p>{phrase('ده تأكيد استلام، مش معناه إن صاحب الحساب شافها. الإيصال ده على الشاشة دي بس؛ لو قفلتها مش هيترجع.','That\'s a delivery receipt — it doesn\'t mean they\'ve seen it yet. This receipt lives on this screen only; close it and it\'s gone.')}</p><button disabled={busy||!online} onClick={checkReceipt}>{phrase('تحقق من حالة الرسالة','Check receipt status')}</button><button disabled={busy||!online} aria-expanded={confirmDelete} aria-controls="guestDeleteConfirm" onClick={()=>setConfirmDelete(v=>!v)}>{phrase('حذف رسالتي','Delete my message')}</button>{confirmDelete&&<div className="notice" id="guestDeleteConfirm"><p>{phrase('الحذف نهائي ومش بيتراجع.','Deletion is permanent and can\'t be undone.')}</p><button className="primary" disabled={busy||!online} onClick={remove}>{phrase('أكد حذف رسالتي','Confirm delete my message')}</button><button disabled={busy} onClick={()=>setConfirmDelete(false)}>{t.cancel}</button></div>}</section>}
  {deleted&&<section className="panel" role="status"><h2 tabIndex={-1} ref={deletedHeading}>{phrase('اتحذفت رسالتك','Your message was deleted')}</h2><p>{phrase('مش هنبعت رسالة جديدة تلقائيًا.','A new message will not be sent automatically.')}</p></section>}
  <a className="guest-back" href={'/u/'+encodeURIComponent(username)+'?api=local'}>{phrase('رجوع لصفحة الحساب','Back to the account page')}</a></main></div>
}
function BadgeStatus({value,phrase}){return <p role="status"><span className="badge green">{states[value]?phrase(...states[value]):phrase('الحالة غير متاحة','Status unavailable')}</span></p>}
