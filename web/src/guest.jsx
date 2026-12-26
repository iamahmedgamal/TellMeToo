import React,{useEffect,useRef,useState} from 'react';
import {guestClient,validUsername,canGuestSend,guestPayload,stableDraft} from './guest.mjs';
import {ThemeSelect} from './theme.jsx';
import {INVITATION_IDEAS} from './share.mjs';

const guestApi=guestClient(location.origin);
const initialDraft={text:'',kind:'question',visibility:'private',consent:false};
const states={pending:['تم الاستلام','Received'],held:['موقوف للمراجعة','Held for review'],review:['قيد المراجعة','Under review'],published:['منشور','Published'],rejected:['مرفوض','Rejected'],hidden:['مخفي','Hidden']};
function readableError(code,phrase){
 const words={
  network_error:['الاتصال اتقطع. مش عندنا تأكيد للإجراء؛ حاول بنفس البيانات.','Connection lost. The action is not confirmed; retry with the same details.'],
  invalid_response:['الرد غير مفهوم. الإجراء مش مؤكد؛ حاول بنفس البيانات.','The response was unreadable. The action is not confirmed; retry with the same details.'],
  invalid_token:['إثبات التجربة مش صالح.','The synthetic proof is not valid.'],
  expired_or_wrong_token:['التفويض انتهت صلاحيته أو مش للمرحلة دي.','The capability expired or has the wrong scope.'],
  adult_and_rules_required:['الإثبات لازم يكون لضيف بالغ وموافق على القواعد.','A verified adult guest with accepted rules is required.'],
  guest_disabled:['صاحب الحساب أو إدارة التجربة أوقفوا استقبال الضيوف.','The recipient or lab administration has disabled guest messages.'],
  recipient_unavailable:['استقبال الرسائل غير متاح.','Message intake is unavailable.'],
  recipient_send_limit:['وصلت لحد الإرسال للحساب ده.','You reached this recipient’s send limit.'],
  guest_token_used:['التفويض اتستخدم. ما تبعتش نسخة جديدة لو مش متأكد من نتيجة الرسالة السابقة.','This capability was used. Do not resend a new copy if the previous outcome is uncertain.'],
  receipt_not_found:['الإيصال مش متاح أو انتهت صلاحيته.','The receipt is unavailable or expired.'],
  idempotency_conflict:['المحاولة مش مطابقة للطلب الأصلي.','This attempt does not match the original request.']
 };
 return phrase(...(words[code]||['تعذر الإجراء. مفيش تأكيد نجاح.','Action failed. Success has not been confirmed.']));
}
export default function GuestPage({username,lang,setLang,theme,setTheme,t,phrase}){
 const ar=lang==='ar';
 const [profile,setProfile]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[adult,setAdult]=useState(false),[rules,setRules]=useState(false),[proof,setProof]=useState(''),[cap,setCap]=useState(''),[expiresAt,setExpiresAt]=useState(0),[expired,setExpired]=useState(false),[draft,setDraft]=useState(initialDraft),[receipt,setReceipt]=useState(''),[status,setStatus]=useState(''),[deleted,setDeleted]=useState(false),[confirmDelete,setConfirmDelete]=useState(false),[online,setOnline]=useState(navigator.onLine),[uncertain,setUncertain]=useState(false);
 const challengeRequest=useRef(null),sendRequest=useRef(null),deleteRequest=useRef(null),flight=useRef(false);
 const receiptHeading=useRef(null);
 useEffect(()=>{let alive=true;(async()=>{
  try{if(!validUsername(username))throw Error('invalid_profile');const p=await guestApi.profile(username);if(alive)setProfile(p)}
  catch(e){if(alive)setError(e.code||e.message||'request_failed')}
  finally{if(alive)setLoading(false)}
 })();return()=>{alive=false}},[username]);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)}},[]);
 useEffect(()=>{if(!expiresAt)return;const elapsed=()=>setExpired(Date.now()>=expiresAt);elapsed();const timer=setTimeout(elapsed,Math.max(expiresAt-Date.now(),0));return()=>clearTimeout(timer)},[expiresAt]);
 useEffect(()=>{if(receipt)receiptHeading.current?.focus()},[receipt]);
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
 return <div className="guest-shell">
  <header className="guest-top"><div className="brand"><img src="/mark.svg" width="40" height="40" alt=""/><div><strong>{t.brand}</strong><small>{phrase('تجربة ضيف محلية','Local guest lab')}</small></div></div><div className="top-actions"><ThemeSelect theme={theme} setTheme={setTheme} phrase={phrase}/><button onClick={()=>setLang(ar?'en':'ar')}>{ar?'EN':'عربي'}</button></div></header>
  <main className="guest-main"><span className="eyebrow">{phrase('اختبار بدون حساب','No-account test')} · 18+</span>
  <h1>{phrase('ابعت سؤال أو رسالة خاصة','Send a question or private note')}</h1>
  <p className="notice">{phrase('دي تجربة محلية ببيانات خيالية. لازم إثبات أهلية موقّع من سيرفر التيست؛ اختيار السن لوحده مش بيولّد إثبات.','This is a local fictional lab. A signed eligibility proof from the synthetic fixture server is required; the age checkbox alone does not issue a proof.')}</p>
  {loading&&<p role="status">{phrase('جارٍ تحميل الحساب…','Loading recipient…')}</p>}
  {profile&&<section className="guest-recipient" aria-label={phrase('صاحب الرابط','Recipient')}><span className="avatar l" aria-hidden="true">{[...profile.profile.displayName][0]}</span><div><h2 dir="auto">{profile.profile.displayName}</h2><bdi dir="ltr">@{profile.profile.username}</bdi><p dir="auto">{profile.profile.bio}</p><span className={'badge '+(allowed?'green':'sand')}>{allowed?phrase('الضيوف متاحين للتيست','Eligible test guests accepted'):phrase('إرسال الضيوف متوقف','Guest intake is closed')}</span></div></section>}
  {!online&&<p className="notice" role="status">{phrase('النت مقطوع. مفيش إرسال أو تأكيد دلوقتي.','Offline. No sending or confirmation now.')}</p>}
  {error&&<p className="notice" role="alert">{readableError(error,phrase)}</p>}
  {profile&&!allowed&&!receipt&&!deleted&&<section className="panel"><h2>{phrase('الحساب مش بيستقبل ضيوف دلوقتي','Guest messages are not accepted right now')}</h2><p>{phrase('صاحب الحساب لازم يفعّل استقبال الضيوف والرسائل المجهولة والجديدة.','The account must allow guests, anonymous messages and new questions.')}</p></section>}
  {allowed&&!cap&&!receipt&&!deleted&&<form className="panel guest-form" onSubmit={verify}>
    <h2>{phrase('تأكيد أهلية الضيف','Verify guest eligibility')}</h2>
    <label className="check"><input type="checkbox" checked={adult} disabled={busy} onChange={e=>setAdult(e.target.checked)}/>{phrase('عمري 18 سنة أو أكتر.','I am 18 or older.')}</label>
    <label className="check"><input type="checkbox" checked={rules} disabled={busy} onChange={e=>setRules(e.target.checked)}/>{phrase('موافق على قواعد التجربة ومش هبعت بيانات شخصية أو أذى.','I accept the synthetic lab rules and will not send personal information or harmful content.')}</label>
    <label>{phrase('إثبات ضيف موقّع من سيرفر التيست','Signed synthetic guest proof')}<input type="password" dir="ltr" autoComplete="off" spellCheck={false} value={proof} onChange={e=>setProof(e.target.value)} disabled={busy}/></label>
    <small>{phrase('مفيش بريد أو حساب مطلوب. الإثبات مؤقت ومش بيتحفظ في المتصفح.','No email or account needed. The proof is temporary and is not stored by the browser.')}</small>
    <button type="submit" className="primary wide" disabled={busy||!online||!adult||!rules||!proof.trim()}>{busy?phrase('جارٍ التحقق…','Verifying…'):phrase('تحقق وكمّل','Verify and continue')}</button>
  </form>}
  {cap&&!receipt&&!deleted&&<form className="panel guest-form" onSubmit={send}>
    <h2>{phrase('اكتب رسالتك','Write your message')}</h2>
    <p className="notice">{phrase('تم التحقق من إثبات التيست. إرسال واحد بتفويض مؤقت مربوط بصاحب الرابط. اسمك مش هيظهر له؛ إساءة الاستخدام تظل قابلة للمراجعة.','Synthetic proof verified. The temporary capability permits one recipient-scoped send. Your name is hidden from the recipient; abuse review still applies.')}</p>
    <fieldset disabled={busy||uncertain||expired}><legend>{phrase('نوع الرسالة','Message type')}</legend><div className="choices"><button type="button" aria-pressed={draft.kind==='question'} className={draft.kind==='question'?'selected':''} onClick={()=>edit({kind:'question'})}>{t.question}</button><button type="button" aria-pressed={draft.kind==='confession'} className={draft.kind==='confession'?'selected':''} onClick={()=>edit({kind:'confession',visibility:'private',consent:false})}>{t.confession}</button></div></fieldset>
    <label>{phrase('رسالتك','Your message')}<textarea dir="auto" rows="4" maxLength={500} value={draft.text} disabled={busy||uncertain||expired} onChange={e=>edit({text:e.target.value})}/><small>{[...draft.text].length}/500 {t.characters}</small></label>
    {!draft.text&&<button type="button" disabled={busy||uncertain||expired} onClick={()=>edit({text:INVITATION_IDEAS[lang][0]})}>{phrase('استخدم اقتراح قابل للتعديل','Use an editable suggestion')}</button>}
    <fieldset disabled={busy||uncertain||expired}><legend>{phrase('الخصوصية','Visibility')}</legend><label className="check"><input type="radio" name="guest-visibility" checked={draft.visibility==='private'} onChange={()=>edit({visibility:'private',consent:false})}/>{t.private}</label><label className="check"><input type="radio" name="guest-visibility" checked={draft.visibility==='public'} disabled={draft.kind==='confession'} onChange={()=>edit({visibility:'public',consent:false})}/>{t.public}</label>{draft.visibility==='public'&&<label className="check"><input type="checkbox" checked={draft.consent} onChange={e=>edit({consent:e.target.checked})}/>{phrase('موافق إن السؤال ممكن يتنشر باختيار صاحب الحساب وبعد المراجعة.','I consent to possible publication only after recipient choice and review.')}</label>}</fieldset>
    {uncertain&&<p className="notice" role="status">{phrase('المحاولة السابقة ممكن تكون وصلت. إعادة المحاولة هتستخدم نفس الطلب من غير تعديل النص.','The previous attempt may have arrived. Retry will reuse the same request without editing it.')}</p>}
    {expired&&<p className="notice" role="status">{phrase('التفويض المؤقت انتهى. مش هنبعت نسخة جديدة تلقائيًا.','The temporary capability expired. A new copy will not be sent automatically.')}</p>}
    <button type="submit" className="primary wide" disabled={!payload||busy||expired||!online}>{busy?phrase('جارٍ الإرسال…','Sending…'):uncertain?phrase('إعادة نفس المحاولة','Retry same request'):t.send}</button>
    {expired&&!uncertain&&<button type="button" onClick={reset}>{phrase('ابدأ تحقق جديد بدون إرسال','Start new verification without sending')}</button>}
  </form>}
  {receipt&&!deleted&&<section className="panel guest-form"><h2 tabIndex={-1} ref={receiptHeading}>{phrase('السيرفر أكد استلام الرسالة','Server confirmed receipt')}</h2><BadgeStatus value={status} phrase={phrase}/><p>{phrase('السيرفر قبِل الطلب؛ ده مش ضمان إن صاحب الحساب شافه. الإيصال موجود في الشاشة دي بس ولو قفلتها مش هنقدر نسترجعه.','The server accepted the request; this does not guarantee that the recipient saw it. The private receipt stays on this screen only, and cannot be recovered after closing it.')}</p><button disabled={busy||!online} onClick={checkReceipt}>{phrase('تحقق من حالة الرسالة','Check receipt status')}</button><button disabled={busy||!online} onClick={()=>setConfirmDelete(v=>!v)}>{phrase('حذف رسالتي','Delete my message')}</button>{confirmDelete&&<div className="notice"><p>{phrase('الحذف نهائي في البيئة المحلية.','Deletion is permanent in this local lab.')}</p><button className="primary" disabled={busy||!online} onClick={remove}>{phrase('أكد حذف رسالتي','Confirm delete my message')}</button><button disabled={busy} onClick={()=>setConfirmDelete(false)}>{t.cancel}</button></div>}</section>}
  {deleted&&<section className="panel" role="status"><h2>{phrase('السيرفر أكد حذف الرسالة','Server confirmed message deletion')}</h2><p>{phrase('مش هنبعت رسالة جديدة تلقائيًا.','A new message will not be sent automatically.')}</p></section>}
  <a className="guest-back" href={'/u/'+encodeURIComponent(username)+'?api=local'}>{phrase('رجوع لتسجيل حساب التيست','Return to test account sign-in')}</a></main></div>
}
function BadgeStatus({value,phrase}){return <p role="status"><span className="badge green">{states[value]?phrase(...states[value]):phrase('الحالة غير متاحة','Status unavailable')}</span></p>}
