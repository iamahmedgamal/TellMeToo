import React,{useState,useEffect,useRef} from 'react';
import './admin.css';
export const adminPublicPreview=r=>r?.previewMode==='consented_public'&&r?.preview&&r.preview.visibility==='public'&&r.preview.kind==='question'&&['publication','event_publication'].includes(r.kind);
export function adminSafeCase(r){
 // Do not retain private messages, identity data or raw report evidence in dashboard state.
 const p=adminPublicPreview(r)?{visibility:'public',kind:'question',text:r.preview.text,answer:r.preview.answer,eventTitle:r.preview.eventTitle}:null;
 return {id:r.id,kind:r.kind,priority:r.priority,reason:r.reason,status:r.status,createdAt:r.createdAt,preview:p,withheld:!p};
}
const validSummary=r=>Array.isArray(r?.items)&&r.items.every(x=>!Object.hasOwn(x,'targetId')&&['metadata_only','consented_public'].includes(x.previewMode));
const count=n=>Number.isFinite(n)&&n>=0?String(n):'—';
function date(n,lang){if(!Number.isFinite(n)||n<=0)return '—';return new Intl.DateTimeFormat(lang==='ar'?'ar-EG-u-nu-latn':'en-GB',{dateStyle:'short',timeStyle:'short',timeZone:'UTC'}).format(new Date(n*1000))+' UTC'}
function QuotaBar({label,used,limit,phrase}){
 const ok=Number.isFinite(used)&&Number.isFinite(limit)&&limit>0;
 return <div className="quota-row"><div><strong>{label}</strong><bdi>{ok?count(used)+' / '+count(limit):'—'}</bdi></div>{ok?<><progress value={Math.min(used,limit)} max={limit} aria-label={label}/><small>{phrase('متبقي','Remaining')}: <bdi>{count(Math.max(0,limit-used))}</bdi></small></>:<small>{phrase('القياس مش متاح','Measurement unavailable')}</small>}</div>
}
function Metric({label,value,detail}){return <div className="admin-metric"><strong><bdi>{count(value)}</bdi></strong><span>{label}</span>{detail&&<small>{detail}</small>}</div>}
const kinds={screen:['محتوى موقوف','Screening'],publication:['نشر رد عام','Public answer'],event_publication:['عرض سؤال البث','Stream overlay'],report:['بلاغ','Report'],profile:['ملف شخصي','Profile']};
const actions={moderation_approve:['موافقة','Approved'],moderation_reject:['رفض','Rejected'],moderation_hide:['إخفاء','Hidden'],moderation_dismiss:['إغلاق بلاغ','Report dismissed'],moderation_suspend:['تعليق','Suspended'],config_update:['تغيير إعدادات التوقف','Pause controls updated']};
function label(table,k,phrase){return table[k]?phrase(...table[k]):phrase('إجراء آخر','Other')}
export default function AdminDashboard({phrase,lang,req,online,busy,decision,saveControls,reasonLabel,section,setSection,revision}){
 const [overview,setOverview]=useState(null),[config,setConfig]=useState(null),[draft,setDraft]=useState(null);
 const [queue,setQueue]=useState([]),[audit,setAudit]=useState([]),[cursor,setCursor]=useState(null),[auditCursor,setAuditCursor]=useState(null);
 const [priority,setPriority]=useState('all'),[loading,setLoading]=useState(true),[queueReady,setQueueReady]=useState(false),[error,setError]=useState(''),[ready,setReady]=useState(false),[updated,setUpdated]=useState(null);
 const current=useRef(0),request=useRef(req);request.current=req;
 const [refreshing,setRefreshing]=useState(false);
 const query=p=>'/v1/admin/reports?summary=1&limit=20'+(p==='all'?'':'&priority='+p);
 const showErr=()=>phrase('تعذر تحميل بيانات الإدارة. مفيش أرقام تقديرية. حاول تاني.','Admin data could not be loaded. No estimated figures are shown. Try again.');
 async function refresh(p=priority){
  const version=++current.current;setRefreshing(true);setLoading(true);setError('');setReady(false);
  try{
   const [o,c,q,a]=await Promise.all([request.current('GET','/v1/admin/overview'),request.current('GET','/v1/admin/config'),request.current('GET',query(p)),request.current('GET','/v1/admin/audit?limit=20')]);
   if(version!==current.current)return;
   if(!validSummary(q)||!Array.isArray(a.items)||!['intakePaused','guestsPaused','publicationPaused'].every(k=>typeof c[k]==='boolean')||!['openCases','normalUsed','safetyUsed'].every(k=>Number.isFinite(o[k])))throw Error('invalid_schema');
   setOverview(o);setConfig(c);setDraft(c);setQueue(q.items.map(adminSafeCase));setCursor(q.nextCursor);setAudit(a.items.map(x=>({action:x.action,createdAt:x.createdAt})));setAuditCursor(a.nextCursor);
   setUpdated(o.asOf??Math.floor(Date.now()/1000));setQueueReady(true);setReady(true);
  }catch(e){if(version===current.current){setError(e.code||'request_failed');setQueue([]);setAudit([]);setOverview(null);setDraft(null);setConfig(null)}}
  finally{if(version===current.current){setLoading(false);setRefreshing(false)}}
 }
 useEffect(()=>{refresh(priority);return()=>{current.current++}},[revision]);
 async function more(type){
  if(refreshing||!online)return;const next=type==='audit'?auditCursor:cursor;if(!next)return;
  setRefreshing(true);setError('');const version=current.current;
  try{const r=await request.current('GET',(type==='audit'?'/v1/admin/audit?limit=20':query(priority))+'&cursor='+encodeURIComponent(next));if(version!==current.current)return;
   if(!Array.isArray(r.items)||(type==='queue'&&!validSummary(r)))throw Error('invalid_schema');
   if(type==='audit'){setAudit(old=>[...old,...r.items.map(x=>({action:x.action,createdAt:x.createdAt}))]);setAuditCursor(r.nextCursor)}
   else{setQueue(old=>[...old,...r.items.map(adminSafeCase).filter(x=>!old.some(y=>y.id===x.id))]);setCursor(r.nextCursor)}
  }catch(e){if(version===current.current)setError(e.code||'request_failed')}finally{if(version===current.current)setRefreshing(false)}
 }
 async function filter(p){
  const version=++current.current;setPriority(p);setRefreshing(true);setError('');setQueue([]);setCursor(null);setQueueReady(false);
  try{const r=await request.current('GET',query(p));if(version!==current.current)return;if(!validSummary(r))throw Error('invalid_schema');setQueue(r.items.map(adminSafeCase));setCursor(r.nextCursor);setQueueReady(true)}
  catch(e){if(version===current.current)setError(e.code||'request_failed')}finally{if(version===current.current)setRefreshing(false)}
 }
 const labels={overview:phrase('نظرة عامة','Overview'),queue:phrase('المراجعة والبلاغات','Queue & reports'),controls:phrase('إعدادات التشغيل','Operations'),audit:phrase('سجل القرارات','Audit')};
 const dirty=JSON.stringify(draft)!==JSON.stringify(config);
 const q=overview?.queue,quota=overview?.quota;
 const limits=quota||{normal:{used:overview?.normalUsed,limit:overview?.normalLimit},safety:{used:overview?.safetyUsed,limit:overview?.safetyLimit}};
 const controls=[['intakePaused',phrase('استقبال الرسائل الجديدة','New submissions')],['guestsPaused',phrase('إرسال الزوار','Guest submission')],['publicationPaused',phrase('النشر وعرض البث','Publication and overlay')]];
 return <div className="admin-space">
  <div className="admin-heading"><span className="eyebrow">{phrase('لوحة إدارة مستقلة','Administration')}</span><h2>{phrase('مركز التشغيل والمراجعة','Operations & review center')}</h2><p>{phrase('بيئة اختبار محلية، بيانات خيالية فقط. لا بيانات مستخدمين حقيقية أو متابعة مباشرة لخدمات الإنتاج.','Local synthetic environment only. No real user data or production monitoring.')}</p><div className="admin-tools"><button disabled={!online||refreshing||dirty} onClick={()=>refresh(priority)}>{phrase('تحديث الأرقام','Refresh metrics')}</button><small>{ready?phrase('آخر قراءة','Last read')+': '+date(updated,lang):phrase('البيانات غير متاحة','Data unavailable')}</small></div></div>
  {!online&&<p className="notice" role="status">{phrase('الاتصال غير متاح. ما ينفعش تنفيذ قرارات دلوقتي.','Connection unavailable. Decisions cannot be applied.')}</p>}
  {error&&<p className="notice" role="alert">{showErr()}</p>}
  {loading?<p role="status" className="panel">{phrase('جارٍ تحميل البيانات…','Loading admin data…')}</p>:!ready?<div className="panel"><h3>{phrase('البيانات مش متاحة','Data unavailable')}</h3><button disabled={!online||refreshing} onClick={()=>refresh(priority)}>{phrase('حاول تاني','Try again')}</button></div>:<>
  <nav className="admin-sections" aria-label={phrase('أقسام الإدارة','Admin sections')}>{Object.entries(labels).map(([k,label])=><button key={k} type="button" className={section===k?'selected':''} aria-pressed={section===k} disabled={dirty&&section==='controls'&&k!=='controls'} onClick={()=>setSection(k)}>{label}</button>)}</nav>
  <section className="admin-overview" aria-label={phrase('مؤشرات التشغيل','Operational metrics')} hidden={section!=='overview'}>
   <div className="admin-metrics"><Metric label={phrase('الحالات المفتوحة','Open cases')} value={overview.openCases}/><Metric label={phrase('أولوية عالية','High priority')} value={overview.highPriority} detail={phrase('تحتاج انتباه فوري','Needs attention')}/><Metric label={phrase('قرارات مغلقة إجمالًا','Closed cases total')} value={q?.closedTotal}/><Metric label={phrase('طلبات الأمان المتبقية','Safety requests remaining')} value={limits.safety?.remaining??(Number.isFinite(limits.safety?.used)&&Number.isFinite(limits.safety?.limit)?Math.max(0,limits.safety.limit-limits.safety.used):null)}/></div>
   <section className="panel admin-detail"><h3>{phrase('حالة قائمة المراجعة','Queue status')}</h3><p>{phrase('أقدم حالة مفتوحة','Oldest open case')}: <bdi>{q?.oldestOpenCreatedAt?date(q.oldestOpenCreatedAt,lang):overview.openCases===0?phrase('مفيش','None'):'—'}</bdi></p><div className="admin-breakdown">{Object.keys(kinds).map(k=><div key={k}><span>{label(kinds,k,phrase)}</span><strong><bdi>{count(q?.byKind?.[k])}</bdi></strong></div>)}</div><button onClick={()=>setSection('queue')}>{phrase('افتح قائمة المراجعة','Open review queue')}</button></section>
   <section className="panel admin-detail"><h3>{phrase('حدود الاستخدام اليومية','Daily request budgets')}</h3><small>{phrase('عدادات السيرفر المحلي فقط، مش فوترة Cloudflare أو Firebase. اللقطة قبل طلب النظرة العامة نفسه.','Local server counters only, not Cloudflare or Firebase billing. Snapshot excludes the overview request itself.')}</small>{[['normal',phrase('الطلبات العادية','Normal requests')],['safety',phrase('طلبات الأمان','Safety requests')],['publicSubmissions',phrase('طلبات النشر العام','Public submissions')],['guestSubmissions',phrase('رسائل الضيوف','Guest submissions')],['guestChallenges',phrase('تحقق الضيوف','Guest challenges')]].map(([k,l])=><QuotaBar key={k} label={l} used={limits[k]?.used} limit={limits[k]?.limit} phrase={phrase}/>)}
    <small>{phrase('إعادة ضبط اليوم','Daily reset')}: <bdi>{date(quota?.resetAt,lang)}</bdi></small></section>
   <section className="panel admin-detail"><h3>{phrase('حالة مفاتيح التشغيل','Control status')}</h3>{controls.map(([k,l])=><div className="admin-control-row" key={k}><span>{l}</span><strong className={config[k]?'paused-indicator':'open-indicator'}>{config[k]?phrase('متوقف','Paused'):phrase('مفتوح','Open')}</strong></div>)}<small>{phrase('الحالة دي تصف إعدادات السيرفر، مش اختبار توفر خدمة حقيقية.','These are server settings, not an external uptime check.')}</small><button onClick={()=>setSection('controls')}>{phrase('إدارة مفاتيح التوقف','Manage pause controls')}</button></section>
  </section>
  <section className="panel admin-detail" hidden={section!=='queue'}>
   <div className="section-title"><h2>{phrase('قائمة المراجعة','Review queue')}</h2><span><bdi>{count(overview.openCases)}</bdi> {phrase('مفتوح إجمالًا','open total')}</span></div>
   <p className="small">{phrase('المحتوى الخاص وبيانات الأشخاص مش بتظهر في القائمة. الأعداد في الصفحة فقط مش إجمالي البلاغات.','Private content and identities are excluded from this list. Loaded rows are not the total case count.')}</p>
   <div className="admin-filters">{[['all',phrase('الكل','All')],['high',phrase('أولوية عالية','High priority')],['normal',phrase('عادية','Normal')]].map(([k,l])=><button key={k} className={priority===k?'selected':''} aria-pressed={priority===k} disabled={refreshing||!online} onClick={()=>filter(k)}>{l}</button>)}</div>
   <small>{phrase('المحمّل','Loaded')}: <bdi>{queue.length}</bdi></small>
   {!queueReady?<p role="status">{refreshing?phrase('جارٍ تحميل القائمة…','Loading queue…'):phrase('القائمة غير متاحة، جرّب تحديثها.','Queue unavailable. Refresh to retry.')}</p>:queue.length?queue.map(r=><div className="review-row admin-queue-row" key={r.id} data-reason={r.reason}><div><span className="badge">{label(kinds,r.kind,phrase)}</span><strong>{reasonLabel(r.reason)}</strong><small>{r.priority==='high'?phrase('أولوية عالية','High priority'):phrase('أولوية عادية','Normal priority')} · <bdi>{date(r.createdAt,lang)}</bdi></small>{r.withheld&&<small>{phrase('المحتوى مش معروض حفاظًا على الخصوصية.','Content withheld for privacy.')}</small>}</div><button disabled={busy||!online} onClick={()=>decision(r)}>{phrase('مراجعة القرار','Review decision')}</button></div>):<div className="safety-empty">{phrase('مفيش حالات مفتوحة في الفلتر ده.','No open cases in this filter.')}</div>}
   {cursor&&<button disabled={refreshing||!online} onClick={()=>more('queue')}>{phrase('عرض المزيد من الحالات','Load more cases')}</button>}
  </section>
  <section className="panel admin-detail" hidden={section!=='controls'}><h2>{phrase('مفاتيح التوقف الآمنة','Safety pause controls')}</h2><p>{phrase('تغيير حقيقي في السيرفر المحلي فقط. إيقاف النشر يشيل السؤال المختار من OBS.','Real local-server changes only. Pausing publication clears the selected OBS question.')}</p>{controls.map(([k,l])=><div key={k} className="switchrow"><span>{l}</span><button type="button" aria-label={phrase('إيقاف','Pause')+' · '+l} aria-pressed={draft[k]} className={draft[k]?'selected':''} disabled={busy||!online} onClick={()=>setDraft(v=>({...v,[k]:!v[k]}))}>{draft[k]?phrase('متوقف','Paused'):phrase('مفتوح','Open')}</button></div>)}{dirty&&<p className="notice">{phrase('تغييرات لسه متحفظتش.','Unsaved changes.')}</p>}<div className="actions"><button className="primary" type="button" disabled={!dirty||busy||!online} onClick={()=>saveControls(Object.fromEntries(Object.entries(draft).filter(([k,v])=>config[k]!==v)))}>{phrase('حفظ إعدادات التشغيل','Save operation settings')}</button><button type="button" disabled={!dirty||busy} onClick={()=>setDraft(config)}>{phrase('تراجع عن التغييرات','Discard changes')}</button></div></section>
  <section className="panel admin-detail" hidden={section!=='audit'}><h2>{phrase('سجل القرارات','Audit log')}</h2><p className="small">{phrase('نوع الإجراء ووقت حدوثه فقط؛ مفيش أسماء أو معرفات أو نصوص خاصة.','Action type and timestamp only; no names, identifiers or private text.')}</p>{audit.length?audit.map((a,i)=><div className="review-row admin-audit" key={i}><strong>{label(actions,a.action,phrase)}</strong><small><bdi>{date(a.createdAt,lang)}</bdi></small></div>):<div className="safety-empty">{phrase('لسه مفيش قرارات مسجلة.','No recorded decisions yet.')}</div>}{auditCursor&&<button disabled={refreshing||!online} onClick={()=>more('audit')}>{phrase('عرض المزيد من القرارات','Load more decisions')}</button>}</section>
  </>}
 </div>
}
