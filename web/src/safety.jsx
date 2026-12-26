import React,{useState,useEffect,useRef} from 'react';
import {PrivacyAvailability} from './ux.jsx';
import {FRESH_AUTH_ERROR,freshAuthCopy} from './fresh-auth.mjs';
import './safety.css';

const badChars=/[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/u;
export function validTerm(value){
 const s=value.trim();
 return !!s&&[...s].length<=40&&new TextEncoder().encode(s).length<=160&&!badChars.test(s)&&/[\p{L}\p{N}]/u.test(s);
}

export default function SafetyControls({enabled,phrase,req,online}){
 const [loading,setLoading]=useState(true),[ready,setReady]=useState(false),[unavailable,setUnavailable]=useState(false);
 const [words,setWords]=useState([]),[saved,setSaved]=useState([]),[draft,setDraft]=useState('');
 const [blocks,setBlocks]=useState([]),[cursor,setCursor]=useState(null),[confirm,setConfirm]=useState(null);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const active=useRef(true),request=useRef(req),retry=useRef(null),feedback=useRef(null),addInput=useRef(null);
 request.current=req;
 const same=JSON.stringify(saved)===JSON.stringify(words);
 const errText=error=>({
  duplicate_hidden_word:phrase('فيه كلمتين متشابهتين بعد توحيد الكتابة. احذف واحدة.','Two terms are equivalent after normalization. Remove one.'),
  invalid_hidden_words:phrase('القائمة بحد أقصى 20 كلمة أو عبارة.','Use at most 20 words or phrases.'),
  invalid_hidden_word:phrase('اكتب كلمة أو عبارة صالحة، من حرف إلى 40 حرف.','Enter a valid word or phrase, 1–40 characters.'),
  [FRESH_AUTH_ERROR]:freshAuthCopy(phrase),
  block_not_found:phrase('الحظر ده مبقاش متاح. حدّث القائمة.','This block is no longer available. Refresh the list.'),
 }[error]||phrase('الإجراء ما تمش. اتأكد من الاتصال وحاول تاني.','Unable to complete. Check your connection and try again.'));
 const clear=()=>{setError('');setNotice('')};
 async function load(){
  clear();setLoading(true);setReady(false);setUnavailable(false);retry.current=null;
  try{
   const [s,b]=await Promise.all([request.current('GET','/v1/me/safety'),request.current('GET','/v1/me/blocks?limit=20')]);
   if(!active.current)return;
   if(!Array.isArray(s.hiddenWords)||!Array.isArray(b.items))throw Error('invalid_schema');
   setWords(s.hiddenWords);setSaved(s.hiddenWords);setBlocks(b.items);setCursor(b.nextCursor);setConfirm(null);setReady(true);
  }catch(e){if(active.current){setUnavailable(e.code==='not_found'||e.code==='route_not_found');setError(e.code||'request_failed')}}
  finally{if(active.current)setLoading(false)}
 }
 useEffect(()=>{active.current=true;if(enabled)load();return()=>{active.current=false;retry.current=null}},[enabled]);
 function edit(next){clear();retry.current=null;setWords(next)}
 function add(e){
  e.preventDefault();const word=draft.trim();
  if(!validTerm(word)){setError('invalid_hidden_word');return}
  if(words.length>=20){setError('invalid_hidden_words');return}
  if(words.includes(word)){setError('duplicate_hidden_word');return}
  edit([...words,word]);setDraft('');
 }
 async function mutate(path,method,body,success){
  if(busy||!online)return;
  clear();setBusy(true);
  const fingerprint=JSON.stringify([path,method,body]);
  const key=retry.current?.fingerprint===fingerprint?retry.current.key:crypto.randomUUID();
  retry.current={fingerprint,key};
  try{
   const r=await request.current(method,path,body,key);
   if(!active.current)return;
   retry.current=null;success(r);
  }catch(e){if(active.current)setError(e.code||'request_failed')}
  finally{if(active.current)setBusy(false)}
 }
 function save(){return mutate('/v1/me/safety','PATCH',{hiddenWords:words},r=>{setSaved(r.hiddenWords);setWords(r.hiddenWords);setNotice('words_saved')})}
 function unblock(value){return mutate('/v1/me/blocks/'+encodeURIComponent(value)+'/unblock','POST',{},()=>{setBlocks(prev=>prev.filter(x=>x.blockToken!==value));setConfirm(null);setNotice('unblocked');feedback.current?.focus()})}
 async function more(){
  if(busy||!online||!cursor)return;clear();setBusy(true);
  try{const r=await request.current('GET','/v1/me/blocks?limit=20&cursor='+encodeURIComponent(cursor));if(active.current){setBlocks(prev=>[...prev,...r.items.filter(x=>!prev.some(p=>p.blockToken===x.blockToken))]);setCursor(r.nextCursor)}}
  catch(e){if(active.current)setError(e.code||'request_failed')}finally{if(active.current)setBusy(false)}
 }
 if(!enabled||unavailable)return <PrivacyAvailability phrase={phrase}/>;
 return <section className="recipient-safety" aria-labelledby="personal-safety-heading">
  <h3 id="personal-safety-heading">{phrase('تحكمات إضافية في الأمان','Additional safety controls')}</h3>
  {loading?<p role="status">{phrase('جارٍ تحميل اختياراتك…','Loading your preferences…')}</p>:null}
  {!loading&&!ready&&<><p className="notice" role="alert">{errText(error)}</p><button type="button" disabled={!online} onClick={load}>{phrase('حاول تاني','Try again')}</button></>}
  {!loading&&ready&&<><div className="safety-feedback" aria-live="polite" tabIndex={-1} ref={feedback}>
   {error&&<p className="notice" role="alert">{errText(error)}</p>}
   {notice&&<p className="notice" role="status">{notice==='words_saved'?phrase('اتحفظت قائمة الكلمات.','Hidden words saved.'):phrase('اتلغى الحظر. ده مش بيرجّع الرسائل القديمة.','Block removed. Earlier messages will not return.')}</p>}
  </div>
  {!online&&<p className="notice">{phrase('اتصل بالنت علشان تحفظ التغييرات.','Connect to save changes.')}</p>}
  <div className="safety-subsection">
   <h4>{phrase('الكلمات المخفية','Hidden words')}</h4>
   <p className="small">{phrase('أي رسالة جديدة بتحتوي كلمة أو عبارة من قائمتك مش هتظهر عندك. مسح الكلمة مش بيرجع رسائل قديمة.','Matching new messages won’t appear in your inbox. Removing a word doesn’t restore earlier messages.')}</p>
   <small>{phrase('تطابق كلمات وعبارات كاملة مع توحيد الكتابة، مش فلترة ذكية. القائمة خاصة بحسابك ومشفرة في السيرفر.','Matches complete words and phrases with normalized spelling, not AI filtering. Your list is private and encrypted on the server.')}</small>
   {words.length===0?<p className="safety-empty">{phrase('مفيش كلمات مضافة لسه.','No hidden words added yet.')}</p>:<ul className="hidden-word-list">{words.map((w,i)=><li key={w}><bdi dir="auto">{w}</bdi><button type="button" disabled={busy} aria-label={phrase('احذف ','Remove ')+w} onClick={()=>{edit(words.filter((_,j)=>i!==j));addInput.current?.focus()}}>{phrase('حذف','Remove')}</button></li>)}</ul>}
   <form className="safety-add" onSubmit={add}><label>{phrase('كلمة أو عبارة جديدة','New word or phrase')}<input dir="auto" ref={addInput} value={draft} disabled={busy||words.length>=20} onChange={e=>setDraft(e.target.value)} autoComplete="off" spellCheck="false"/></label><button disabled={busy||!draft.trim()||words.length>=20}>{phrase('إضافة','Add')}</button></form>
   <small><bdi>{words.length}/20</bdi> · {phrase('حد أقصى 40 حرف لكل عبارة.','Up to 40 characters per phrase.')}</small>
   <div className="actions"><button type="button" className="primary" onClick={save} disabled={busy||!online||same}>{phrase('حفظ قائمة الكلمات','Save hidden words')}</button><button type="button" onClick={()=>edit(saved)} disabled={busy||same}>{phrase('تراجع عن التعديلات','Discard edits')}</button></div>
   {!same&&<small role="status">{phrase('عندك تعديلات لسه متحفظتش.','You have unsaved edits.')}</small>}
  </div>
  <div className="safety-subsection">
   <h4>{phrase('الحسابات المحظورة','Blocked accounts')}</h4>
   <p className="small">{phrase('القائمة بتظهر المرسلين بشكل عام فقط، من غير أي اسم أو بيانات أو تلميح لهوية المرسل.','Every blocked sender is shown generically, without a name, personal data or identity clue.')}</p>
   {blocks.length===0?<p className="safety-empty">{phrase('مفيش مرسلين محظورين في القائمة دي.','No blocked senders in this list.')}</p>:<ul className="blocked-list">{blocks.map(item=><li key={item.blockToken}><strong>{phrase('مرسل محظور','Blocked sender')}</strong>{confirm===item.blockToken?<div className="unblock-confirm"><p>{phrase('تسمح بالتفاعل من جديد؟ الرسائل القديمة مش هترجع.','Allow new interactions? Earlier messages will not return.')}</p><button type="button" className="primary" disabled={busy||!online} onClick={()=>unblock(item.blockToken)}>{phrase('تأكيد إلغاء الحظر','Confirm unblock')}</button><button type="button" disabled={busy} onClick={()=>setConfirm(null)}>{phrase('إلغاء','Cancel')}</button></div>:<button type="button" disabled={busy} onClick={()=>{clear();setConfirm(item.blockToken)}}>{phrase('إلغاء الحظر','Unblock')}</button>}</li>)}</ul>}
   {cursor&&<button type="button" disabled={busy||!online} onClick={more}>{phrase('عرض المزيد','Load more')}</button>}
   <button type="button" disabled={busy||!online||!same} onClick={load}>{phrase('تحديث الإعدادات والقائمة','Refresh preferences and list')}</button>
  </div>
  <div className="safety-subsection"><h4>{phrase('فلترة إضافية','Advanced filtering')}</h4><small>{phrase('المراجعة موجودة. الفلترة الشخصية الذكية مش متاحة لسه.','Moderation is available. Advanced personal filtering is not yet available.')}</small></div>
  </>}
 </section>
}
