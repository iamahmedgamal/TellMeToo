import React,{useEffect,useRef,useState} from 'react';
import {discoverPath,discoverPage,normalizePrefix} from './discover.mjs';
export default function DiscoverPanel({mode="discover",phrase,request,openProfile,Avatar,online}){
 const [raw,setRaw]=useState(''),[active,setActive]=useState(''),[items,setItems]=useState([]),[cursor,setCursor]=useState(null),[status,setStatus]=useState('loading'),[invalid,setInvalid]=useState(false);
 const seq=useRef(0),busy=useRef(false),requestRef=useRef(request);requestRef.current=request;
 async function fetchPage(prefix,after=null){
  if(busy.current)return;
  const generation=++seq.current;busy.current=true;setStatus('loading');setInvalid(false);
  if(!after){setActive(prefix);setItems([]);setCursor(null)}
  try{
   const next=discoverPage(await requestRef.current('GET',discoverPath(prefix,after)),after);
   if(generation!==seq.current)return;
   setItems(old=>after?Array.from(new Map([...old,...next.items].map(x=>[x.username,x])).values()):next.items);
   setCursor(next.nextCursor);setStatus('ready');
  }catch{if(generation===seq.current){setStatus('error');if(!after)setCursor(null)}}
  finally{if(generation===seq.current)busy.current=false;}
 }
 useEffect(()=>{fetchPage('');return()=>{seq.current++;busy.current=false}},[]);
 function search(e){e.preventDefault();try{const p=normalizePrefix(raw);if(!p&&raw.trim()!=='')throw Error('invalid_prefix');fetchPage(p)}catch{setInvalid(true)}}
 function clear(){setRaw('');setInvalid(false);fetchPage('')}
 const loading=status==='loading';
 return <section className="discover-screen" aria-label={phrase('اكتشف الحسابات','Discover accounts')}>
 {mode==='ask'&&<div className="ask-stage depth-enter"><div><span className="stage-kicker">{phrase('ابدأ محادثة','Start a conversation')}</span><h2>{phrase('مين في بالك؟','Who’s on your mind?')}</h2><p>{phrase('اختار حساب عشان تشوف طرق إرسال الرسائل المتاحة عنده.','Choose an account to see the message options they allow.')}</p></div><img src="/visuals/studio/conversation.webp" className="studio-art" alt="" aria-hidden="true" width="512" height="512" decoding="async"/></div>}
 <form className="discover-search" onSubmit={search}>
  <label>{phrase('ابحث باسم المستخدم','Search by username')}<span className="search-field"><svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input dir="ltr" value={raw} maxLength={25} onChange={e=>{setRaw(e.target.value);setInvalid(false)}} autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="@username" aria-invalid={invalid} aria-describedby="handle-search-hint"/>{(raw||active)&&<button className="search-clear" type="button" aria-label={phrase('مسح','Clear')} disabled={!online||loading} onClick={clear}>×</button>}</span></label>
  <div className="actions"><button className="primary" type="submit" disabled={!online||loading}>{phrase('بحث','Search')}</button></div>
 </form>
 <p id="handle-search-hint" className="small">{phrase('اكتب حرفين إنجليزي أو أكتر من اسم المستخدم، وممكن تبدأ بـ @.','Enter at least 2 Latin characters, digits or underscores; @ is optional.')}</p>
 {invalid&&<p role="alert" className="notice">{phrase('اسم المستخدم من حرفين لـ24، حروف إنجليزية أو أرقام أو _.','Use 2–24 Latin letters, digits or underscores.')}</p>}
 {status==='loading'&&<p className="pending-state" role="status">{phrase('جاري البحث…','Searching…')}</p>}
 {status==='error'&&<div className="notice status-error" role="status">{phrase('معرفناش نحمّل الحسابات. جرّب تاني.','Could not load accounts. Try again.')} <button disabled={!online} onClick={()=>fetchPage(active,cursor)}>{phrase('إعادة المحاولة','Retry')}</button></div>}
 {status==='ready'&&!items.length&&<div className="empty"><img className="studio-art empty-studio-art" src="/visuals/studio/conversation.webp" alt="" aria-hidden="true" width="512" height="512"/><p>{active?phrase('مفيش حساب مطابق للاسم ده.','No matching accounts.'):phrase('مفيش حسابات متاحة دلوقتي.','No accounts available right now.')}</p></div>}
 {items.map(p=><article className="person" key={p.username}><Avatar p={p} size="l"/><div><strong dir="auto">{p.displayName}</strong><small><bdi dir="ltr">@{p.username}</bdi></small><p dir="auto">{p.bio}</p></div><button className="primary" onClick={()=>openProfile(p)}>{phrase('الملف','Profile')}</button></article>)}
 {cursor&&status==='ready'&&<button className="discover-more" disabled={!online} onClick={()=>fetchPage(active,cursor)}>{phrase('حسابات أكتر','More accounts')}</button>}
 </section>
}
