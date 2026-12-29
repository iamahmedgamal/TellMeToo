import React,{useEffect,useRef,useState} from 'react';
import {parseSentHistory,appendSentHistory,sentHistoryPath} from './sent-history.mjs';
import PrivateReplyThread from './private-reply.jsx';
export default function SentHistory({phrase,lang,request,req,online}){
 const [page,setPage]=useState(null),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false),[openReplyId,setOpenReplyId]=useState(null);
 const live=useRef(false),lock=useRef(false),seq=useRef(0);
 async function load(older=false){
  if(lock.current||!online||older&&!page?.nextCursor)return;
  lock.current=true;setBusy(true);setFailed(false);const n=++seq.current;
  try{const raw=await request(sentHistoryPath(older?page.nextCursor:null));
   const result=older?appendSentHistory(page.items,page.nextCursor,raw):parseSentHistory(raw);
   if(live.current&&seq.current===n)setPage(result);
  }catch{if(live.current&&seq.current===n)setFailed(true);}
  finally{lock.current=false;if(live.current&&seq.current===n)setBusy(false);}
 }
 useEffect(()=>{live.current=true;void load();return()=>{live.current=false;++seq.current;};},[]);
 const date=new Intl.DateTimeFormat(lang==='ar'?'ar-EG-u-nu-latn':'en-US',{dateStyle:'medium',timeStyle:'short'});
 return <section className="panel sent-history" aria-label={phrase('الرسائل اللي بعتها','Sent messages')}>
  <div className="row"><h2>{phrase('الرسائل اللي بعتها','Sent messages')}</h2><button type="button" disabled={busy||!online} onClick={()=>load()}>{phrase('حدّث','Refresh')}</button></div>
  <p className="notice">{phrase('دي نسختك من الرسائل اللي قدمتها. مش إثبات إنها وصلت أو اتقرت. مش بنعرض حالة المستلم أو المراجعة.','These are your submitted copies, not proof of delivery or reading. Recipient and moderation status are not shown.')}</p>
  {!online&&<p role="status">{phrase('الاتصال مقطوع. التحديث هيبقى متاح لما النت يرجع.','Offline. Refresh when your connection returns.')}</p>}
  {busy&&<p role="status">{phrase('بنعرض رسائلك…','Loading your messages…')}</p>}
  {failed&&<p role="alert">{phrase('معرفناش نحمّل الرسائل. جرّب التحديث تاني.','Could not load messages. Try refreshing.')}</p>}
  {page&&!page.items.length&&!busy&&<div className="empty"><h3>{phrase('لسه ما بعتش رسالة','No sent messages yet')}</h3><p>{phrase('رسائلك هتظهر هنا بعد تقديمها.','Your own submitted messages will appear here.')}</p></div>}
  {page?.items.map(q=><article className="post" key={q.id} data-sent-message={q.id}><div className="row"><span className="badge">{q.visibility==='private'?phrase('خاص','Private'):phrase('مسموح بطلب النشر','May be requested for publication')}</span><span className="badge">{phrase('اتقدمت','Submitted')}</span></div><p dir="auto">{q.text}</p><small>{q.anonymous?phrase('بعتها من غير اسمك','Sent anonymously'):phrase('بعتها باسمك','Sent with your name')} · <time dateTime={q.createdAt}>{date.format(new Date(q.createdAt))}</time></small>{req&&<div className="row" style={{marginTop:8}}><button type="button" onClick={()=>setOpenReplyId(openReplyId===q.id?null:q.id)}>{openReplyId===q.id?phrase('إخفاء الرد الخاص','Hide private replies'):phrase('عرض الرد الخاص','Private replies')}</button></div>}{req&&openReplyId===q.id&&<PrivateReplyThread questionId={q.id} phrase={phrase} req={req} online={online}/>}</article>)}
  {page?.nextCursor&&<button type="button" disabled={busy||!online} onClick={()=>load(true)}>{phrase('تحميل رسائل أقدم','Load older messages')}</button>}
 </section>;
}
