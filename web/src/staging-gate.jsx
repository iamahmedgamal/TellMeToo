import React,{useEffect,useRef,useState} from 'react';
import {BrandMark,BrandWordmark} from './brand.jsx';
import LanguagePicker from './language-picker.jsx';
import {STORAGE_KEY,negotiate,resolveLocale} from './i18n.mjs';
import {initStagingAuth} from './staging-auth.mjs';

export default function StagingGate({config,App,init=initStagingAuth}){
 const [locale,setLocale]=useState(()=>{try{return resolveLocale(localStorage.getItem(STORAGE_KEY)||negotiate(navigator.languages).id).id}catch{return 'ar'}}),
 [controller,setController]=useState(null),[session,setSession]=useState(null),[state,setState]=useState(config.mode==='staging'?'loading':'disabled'),[message,setMessage]=useState('');
 const epoch=useRef(0),mounted=useRef(true);
 const ar=locale==='ar',phrase=(a,b)=>ar?a:b;
 useEffect(()=>{document.documentElement.lang=ar?'ar':'en';document.documentElement.dir=ar?'rtl':'ltr';try{localStorage.setItem(STORAGE_KEY,locale)}catch{}},[locale,ar]);
 useEffect(()=>{mounted.current=true;let alive=true,unsub=null;
  if(config.mode==='staging')init(config).then(c=>{if(!alive)return;setController(c);setState('ready');
   unsub=c.observe(()=>{++epoch.current;setSession(null);setState('ready');setMessage('session_ended')});
  }).catch(()=>{if(alive)setState('disabled')});
  return()=>{alive=false;mounted.current=false;++epoch.current;unsub?.()};
 },[config,init]);
 async function signIn(){
  if(state!=='ready'||!controller)return;
  const ticket=++epoch.current;setState('signing');setMessage('');
  try{const result=await controller.signIn();if(mounted.current&&ticket===epoch.current){setSession({...result,epoch:ticket});setState('signed')}}
  catch(e){if(mounted.current&&ticket===epoch.current){setSession(null);setState('ready');setMessage(e?.code||'sign_in_failed')}}
 }
 async function signOut(){
  ++epoch.current;setSession(null);setState('signing');setMessage('');
  try{await controller.signOut();setState('ready')}catch{setState('disabled');setMessage('sign_out_failed')}
 }
 if(session)return <App key={session.epoch} stagingSession={session} stagingSignOut={signOut} stagingReauthenticate={()=>controller.reauthenticate()}/>;
 const copy={
  approval_required:phrase('الحساب لسه مش معتمد للتجربة. التسجيل بجوجل مش موافقة على السن أو الشروط.','This account is not approved for staging. Google sign-in does not establish age or terms eligibility.'),
  staging_unavailable:phrase('سيرفر التجربة غير متاح حاليًا. جرّب تاني بعدين.','The staging server is unavailable. Try again later.'),
  sign_in_failed:phrase('تسجيل الدخول ما تمش. جرّب تاني.','Sign-in did not complete. Try again.'),
  session_ended:phrase('الجلسة انتهت. سجّل دخول من جديد.','Your session ended. Sign in again.'),
  sign_out_failed:phrase('الجلسة المحلية اتقفلت، لكن تسجيل الخروج من المزوّد فشل. اقفل الصفحة.','Your local session is closed, but provider sign-out failed. Close this page.')
 };
 return <div className="gate welcome-gate"><section className="gate-card">
  <div className="welcome-lockup"><BrandMark size={36}/><h1 className="gate-brand" dir="ltr"><BrandWordmark/></h1></div>
  <p className="eyebrow">{phrase('مجتمع آمن · دخول خاص','Safe community · Private staging')}</p>
  <div className="gate-studio depth-enter"><img className="studio-art" src="/visuals/studio/envelope.webp" alt="" aria-hidden="true" width="512" height="512"/><div><h2 className="gate-stage-line">{phrase('أهلاً بيك','Welcome')}</h2><p>{phrase('ادخل بحساب جوجل المعتمد للتجربة الخاصة.','Use your approved Google account for this private test.')}</p></div></div>
  {state==='disabled'?<p className="notice" role="status">{phrase('التسجيل للتجربة لسه مش متظبط. مفيش دخول تجريبي بديل أو بيانات وهمية.','Staging sign-in is not configured. No demo fallback or fabricated account.')}</p>:<button className="primary wide" disabled={state!=='ready'} onClick={signIn}>{state==='loading'?phrase('جارٍ التجهيز…','Preparing…'):state==='signing'?phrase('جارٍ تسجيل الدخول…','Signing in…'):phrase('الدخول بجوجل','Continue with Google')}</button>}
  <p role="status">{copy[message]||''}</p>
  <small>{phrase('الحسابات المعتمدة فقط. لا تسجيل تلقائي ولا دخول ضيف.','Approved accounts only. No automatic registration or guest access.')}</small>
  <details className="welcome-options"><summary>{phrase('اللغة','Language')}</summary><LanguagePicker value={locale} onChange={setLocale} label={phrase('اللغة','Language')}/></details>
 </section></div>
}
