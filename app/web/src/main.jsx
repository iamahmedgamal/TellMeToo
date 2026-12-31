import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/lalezar/arabic-400.css';
import '@fontsource/lalezar/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import '@fontsource/ibm-plex-sans-arabic/latin-600.css';
import './style.css';
import { api, useLang, T, go, setActing } from './lib.mjs';
import { Landing } from './landing.jsx';
import { Home } from './home.jsx';
import { SendPage, SentNote } from './send.jsx';
import { Settings, Reports } from './settings.jsx';
import { Privacy, Terms, Missing, DeleteAccount, ChildSafety } from './legal.jsx';
import { Following } from './follow.jsx';
import { Nav, Feed, Explore, Profile, Warning, Activity, AnswerPage } from './social.jsx';
import { Toast, A, Mark } from './parts.jsx';
import { Support } from './extras.jsx';

// A message from the team to everyone, set from the dashboard.
// While staff speak as the official account, a bar says so on every screen.
function Acting({ setMe }) {
  const back = () => { setActing(false); setMe(undefined); go('/'); };
  return <div className="acting" role="status"><Mark size={20} /><span>{T('إنت دلوقتي بتستخدم حساب TellMeToo الرسمي', 'You’re using TellMeToo’s official account')}</span><button className="btn small" onClick={back}>{T('ارجع لحسابي', 'Back to my account')}</button></div>;
}
function Notice() {
  const [n, setN] = useState(null); useEffect(() => { api('GET', '/config').then(c => setN(c.notice || null), () => {}); }, []);
  if (!n) return null;
  const text = T(n.ar || n.en, n.en || n.ar);
  return n.link ? <A to={n.link} className="notice link" dir="auto">{text}</A> : <p className="notice" role="status" dir="auto">{text}</p>;
}
function App() {
  useLang();
  const [path, setPath] = useState(location.pathname), [me, setMe] = useState();
  // An invite link (/?by=handle) is kept until sign-up.
  useEffect(() => { const by = new URLSearchParams(location.search).get('by'); if (by && /^[\w.]{3,30}$/.test(by)) try { localStorage.setItem('invite', by); } catch {} }, []);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener('popstate', f); return () => removeEventListener('popstate', f); }, []);
  const needsMe = ['/', '/settings', '/admin', '/following', '/feed', '/explore', '/profile', '/activity', '/support'].includes(path) || path.startsWith('/settings/');
  useEffect(() => { if (needsMe && me === undefined) api('GET', '/me').then(setMe, e => setMe(e.code === 'sign_in' || e.code === 'suspended' ? null : { failed: e })); }, [needsMe, me]);
  if (path === '/privacy') return <Privacy />;
  if (path === '/terms') return <Terms />;
  if (path === '/delete-account') return <DeleteAccount />;
  if (path === '/child-safety') return <ChildSafety />;
  if (path.startsWith('/r/')) return <SentNote key={path} id={path.slice(3)} />;
  const one = path.match(/^\/a\/(\d+)\/?$/)?.[1];
  if (one) return <AnswerPage key={one} id={one} />;
  if (needsMe) {
    if (me === undefined) return null;
    if (!me) return <Landing onIn={setMe} />;
    if (me.failed) return <Missing error={me.failed} retry={() => setMe(undefined)} />;
    if (path === '/settings' || path.startsWith('/settings/')) return <Settings key={path} me={me} setMe={setMe} part={path.slice(10)} />;
    if (path === '/support') return <Support />;
    if (path === '/admin' && me.admin) return <Reports />;
    const page = path === '/following' ? <Following /> : path === '/feed' ? <Feed me={me} setMe={setMe} /> : path === '/activity' ? <Activity me={me} setMe={setMe} /> : path === '/explore' ? <Explore me={me} /> : path === '/profile' ? <Profile me={me} setMe={setMe} /> : <Home me={me} setMe={setMe} />;
    return <div className="signed-in">{me.acting && <Acting setMe={setMe} />}{page}<Nav path={path} me={me} /><Warning me={me} setMe={setMe} /></div>;
  }
  return <SendPage key={path} handle={path.slice(1).replace(/\/$/, '')} />;
}
// The app's addresses for the messages box and one message, opened in a browser instead.
const deep = location.pathname.match(/^\/(?:messages|m\/(\d+))\/?$/);
if (deep) history.replaceState(null, '', deep[1] ? '/?m=' + deep[1] : '/');
createRoot(document.getElementById('root')).render(<><Notice /><App /><Toast /></>);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
