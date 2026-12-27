import React,{useEffect,useRef,useState} from 'react';
import {guestClient,validUsername,canGuestSend,guestPayload,stableDraft} from './guest.mjs';
import {ThemeSelect} from './theme.jsx';
import {BrandLockup} from './brand.jsx';
import {composeHint,guestVerifyHint} from './compose.mjs';
import {PromptSuggestions} from './ux.jsx';
import LanguagePicker from './language-picker.jsx';
import {formatNumber} from './i18n.mjs';

const initialDraft={text:'',kind:'question',visibility:'private',consent:false};
const states={pending:'statusReceived',held:'held',review:'review',published:'published',rejected:'statusRejected',hidden:'statusHidden'};
const ERROR_KEYS={network_error:'errNetwork',invalid_response:'errInvalidResponse',invalid_token:'errInvalidToken',expired_or_wrong_token:'errExpired',adult_and_rules_required:'errAdultRules',guest_disabled:'errGuestDisabled',recipient_unavailable:'errRecipientUnavailable',recipient_send_limit:'errSendLimit',guest_token_used:'errTokenUsed',receipt_not_found:'errReceiptNotFound',idempotency_conflict:'errConflict'};
function readableError(code,t){return t[ERROR_KEYS[code]||'errGeneric']}
export default function GuestPage({username,requestedLocale,setLocale,formattingTag,theme,setTheme,t,client,trial,phrase,lang}){
 const guestApi=client||guestClient(location.origin);
 const say=phrase||((a,b)=>b);
 const trialCopy=trial&&['ar','en'].includes(lang);
 const [profile,setProfile]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[adult,setAdult]=useState(false),[rules,setRules]=useState(false),[proof,setProof]=useState(''),[cap,setCap]=useState(''),[expiresAt,setExpiresAt]=useState(0),[expired,setExpired]=useState(false),[draft,setDraft]=useState(initialDraft),[receipt,setReceipt]=useState(''),[status,setStatus]=useState(''),[deleted,setDeleted]=useState(false),[confirmDelete,setConfirmDelete]=useState(false),[online,setOnline]=useState(navigator.onLine),[uncertain,setUncertain]=useState(false);
 const challengeRequest=useRef(null),sendRequest=useRef(null),deleteRequest=useRef(null),flight=useRef(false);
 const receiptHeading=useRef(null),composeHeading=useRef(null),deletedHeading=useRef(null);
 useEffect(()=>{let alive=true;(async()=>{
  try{if(!(trial?/^[a-z0-9_-]{3,24}$/.test(username):validUsername(username)))throw Error('invalid_profile');const p=await guestApi.profile(username);if(alive)setProfile(p)}
  catch(e){if(alive)setError(e.code||e.message||'request_failed')}
  finally{if(alive)setLoading(false)}
 })();return()=>{alive=false}},[username]);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)}},[]);
 useEffect(()=>{if(!expiresAt)return;const elapsed=()=>setExpired(Date.now()>=expiresAt);elapsed();const timer=setTimeout(elapsed,Math.max(expiresAt-Date.now(),0));return()=>clearTimeout(timer)},[expiresAt]);
 useEffect(()=>{if(receipt)receiptHeading.current?.focus()},[receipt]);
 useEffect(()=>{if(cap)composeHeading.current?.focus()},[cap]);
 useEffect(()=>{if(deleted)deletedHeading.current?.focus()},[deleted]);
 async function run(fn){if(flight.current||!online)return;flight.current=true;setBusy(true);setError('');try{await fn()}catch(e){setError(e.code||e.message||'request_failed')}finally{flight.current=false;setBusy(false)}}
 async function verify(e){e.preventDefault();if(!adult||!rules||(!trial&&!proof.trim())||!canGuestSend(profile)||cap)return;
  const signed=trial?'trial':proof.trim(),key=stableDraft(challengeRequest,{adultProof:signed});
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
 const hint={text:t.hintText,consent:t.hintConsent}[hintKey]||'';
 const verifyHintKey=allowed&&!cap&&!receipt&&!deleted?guestVerifyHint({adult,rules,proof:trial?'trial':proof,online}):null;
 const verifyHint={adult:t.verifyHintAdult,rules:t.verifyHintRules,proof:t.verifyHintProof,offline:t.verifyHintOffline}[verifyHintKey]||'';
 return <div className="guest-shell"><a className="skip-link" href="#guest-main">{t.skip}</a>
  <header className="guest-top"><BrandLockup size={40} caption={t.guest}/><div className="top-actions"><ThemeSelect theme={theme} setTheme={setTheme} words={t}/><LanguagePicker value={requestedLocale} onChange={setLocale} label={t.language}/></div></header>
  <main className="guest-main" id="guest-main" tabIndex={-1}><span className="eyebrow">{t.noAccount} · 18+</span>
  <h1>{t.guestTitle}</h1>
  <details className="guest-lab-note"><summary>{trialCopy?say('نسخة تجريبية · بيانات خيالية','Trial version · fictional data'):t.guestLabSummary}</summary><p>{trialCopy?say('دي نسخة تجريبية للتجربة بس: مفيش حسابات حقيقية، والرسالة مش بتروح لحد حقيقي ولا بتتخزن على سيرفر.','This is a trial version for trying things out: no real accounts, and your message goes to no real person and is stored on no server.'):t.guestLabBody}</p></details>
  {loading&&<p role="status">{t.loadingRecipient}</p>}
  {profile&&<section className="guest-recipient" aria-label={t.recipient}><span className="avatar l" aria-hidden="true">{[...profile.profile.displayName][0]}</span><div><h2 dir="auto">{profile.profile.displayName}</h2><bdi dir="ltr">@{profile.profile.username}</bdi><p dir="auto">{profile.profile.bio}</p><span className={'badge '+(allowed?'green':'sand')}>{allowed?t.acceptingGuests:t.notAcceptingGuests}</span></div></section>}
  {!online&&<p className="notice" role="status">{t.guestOffline}</p>}
  {error&&<p className="notice" role="alert">{readableError(error,t)}</p>}{!loading&&!profile&&error&&<button onClick={()=>location.reload()}>{t.tryAgain}</button>}
  {profile&&!allowed&&!receipt&&!deleted&&<section className="panel"><h2>{t.notAcceptedTitle}</h2><p>{t.notAcceptedBody}</p></section>}
  {allowed&&!cap&&!receipt&&!deleted&&<form className="panel guest-form" onSubmit={verify}>
    <h2>{t.beforeSend}</h2>
    <label className="check"><input type="checkbox" checked={adult} disabled={busy} onChange={e=>setAdult(e.target.checked)}/>{t.adultConfirm}</label>
    <label className="check"><input type="checkbox" checked={rules} disabled={busy} onChange={e=>setRules(e.target.checked)}/>{t.rulesAgree}</label>
    {trial?<small>{say('التحقق في النسخة التجريبية شكلي بس؛ تأكيد السن الحقيقي لسه ما اتبنى.','Verification in this trial is simulated only; real age assurance is not built yet.')}</small>:<><label>{t.proofLabel}<input type="password" dir="ltr" autoComplete="off" spellCheck={false} value={proof} onChange={e=>setProof(e.target.value)} disabled={busy}/></label>
    <small>{t.proofNote}</small></>}
    {verifyHint&&!busy&&<p className="small" id="guestVerifyHint" aria-live="polite">{verifyHint}</p>}<button type="submit" className="primary wide" aria-describedby={verifyHint&&!busy?'guestVerifyHint':undefined} disabled={busy||!online||!adult||!rules||(!trial&&!proof.trim())}>{busy?t.verifying:t.verifyContinue}</button>
  </form>}
  {cap&&!receipt&&!deleted&&<form className="panel guest-form" onSubmit={send}>
    <h2 tabIndex={-1} ref={composeHeading}>{t.writeMessage}</h2>
    <small className="guest-privacy-line">{t.guestPrivacy}</small>
    <label>{t.yourMessage}<textarea dir="auto" rows="4" maxLength={500} aria-describedby="guestCharCount" placeholder={t.messagePlaceholder} value={draft.text} disabled={busy||uncertain||expired} onChange={e=>edit({text:e.target.value})}/><small className="char-count" id="guestCharCount"><bdi>{formatNumber(formattingTag,[...draft.text].length)}/{formatNumber(formattingTag,500)}</bdi> {t.characters}</small></label>
    {['ar','en'].includes(requestedLocale)&&<PromptSuggestions lang={requestedLocale} phrase={(a,b)=>requestedLocale==='ar'?a:b} disabled={busy||uncertain||expired} onPick={prompt=>edit({text:prompt})}/>}
    <fieldset disabled={busy||uncertain||expired}><legend>{t.messageType}</legend><div className="choices"><button type="button" aria-pressed={draft.kind==='question'} className={draft.kind==='question'?'selected':''} onClick={()=>edit({kind:'question'})}>{t.question}</button><button type="button" aria-pressed={draft.kind==='confession'} className={draft.kind==='confession'?'selected':''} onClick={()=>edit({kind:'confession',visibility:'private',consent:false})}>{t.confession}</button></div></fieldset>
    <fieldset disabled={busy||uncertain||expired}><legend>{t.visibility}</legend><label className="check"><input type="radio" name="guest-visibility" aria-describedby="guestVisPrivateDesc" checked={draft.visibility==='private'} onChange={()=>edit({visibility:'private',consent:false})}/>{t.private}</label><small className="vis-desc" id="guestVisPrivateDesc">{t.privateDesc}</small><label className="check"><input type="radio" name="guest-visibility" aria-describedby="guestVisPublicDesc" checked={draft.visibility==='public'} disabled={draft.kind==='confession'} onChange={()=>edit({visibility:'public',consent:false})}/>{t.public}</label><small className="vis-desc" id="guestVisPublicDesc">{draft.kind==='confession'?t.confessionLocked:t.publicDesc}</small>{draft.visibility==='public'&&<label className="check"><input type="checkbox" checked={draft.consent} onChange={e=>edit({consent:e.target.checked})}/>{t.consentPublish}</label>}</fieldset>
    {uncertain&&<p className="notice" role="status">{t.uncertain}</p>}
    {expired&&<p className="notice" role="status">{t.expired}</p>}
    {hint&&<p className="small" id="guestComposeHint" aria-live="polite">{hint}</p>}<button type="submit" className="primary wide" aria-describedby={hint?'guestComposeHint':undefined} disabled={!payload||busy||expired||!online}>{busy?t.sending:uncertain?t.retrySame:t.send}</button>
    {expired&&!uncertain&&<button type="button" onClick={reset}>{t.startOver}</button>}
  </form>}
  {receipt&&!deleted&&<section className="panel guest-form"><h2 tabIndex={-1} ref={receiptHeading}>{t.arrived}</h2><BadgeStatus value={status} t={t}/><p>{t.receiptNote}</p><button disabled={busy||!online} onClick={checkReceipt}>{t.checkReceipt}</button><button disabled={busy||!online} aria-expanded={confirmDelete} aria-controls="guestDeleteConfirm" onClick={()=>setConfirmDelete(v=>!v)}>{t.deleteMyMessage}</button>{confirmDelete&&<div className="notice" id="guestDeleteConfirm"><p>{t.deletePermanent}</p><button className="primary" disabled={busy||!online} onClick={remove}>{t.confirmDelete}</button><button disabled={busy} onClick={()=>setConfirmDelete(false)}>{t.cancel}</button></div>}</section>}
  {deleted&&<section className="panel" role="status"><h2 tabIndex={-1} ref={deletedHeading}>{t.deletedTitle}</h2><p>{t.deletedNote}</p></section>}
  <a className="guest-back" href={'/u/'+encodeURIComponent(username)+(trial?'':'?api=local')}>{t.backToAccount}</a></main></div>
}
function BadgeStatus({value,t}){return <p role="status"><span className="badge green">{states[value]?t[states[value]]:t.statusUnavailable}</span></p>}
