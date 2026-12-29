import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/lalezar/arabic-400.css';
import '@fontsource/lalezar/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import '@fontsource/ibm-plex-sans-arabic/latin-600.css';
import './style.css';
import { api, useLang, T } from './lib.mjs';
import { Landing } from './landing.jsx';
import { Home } from './home.jsx';
import { SendPage, SentNote } from './send.jsx';
import { Settings, Reports } from './settings.jsx';
import { Privacy, Terms, Missing } from './legal.jsx';
import { Following } from './follow.jsx';
import { Nav, Feed, Explore, Profile, Warning, Activity, AnswerPage } from './social.jsx';
import { Toast } from './parts.jsx';

// A message from the team to everyone, set from the dashboard.
function Notice() {
  const [n, setN] = useState(null); useEffect(() => { api('GET', '/config').then(c => setN(c.notice || null), () => {}); }, []);
  return n ? <p className="notice" role="status" dir="auto">{T(n.ar || n.en, n.en || n.ar)}</p> : null;
}
function App() {
  useLang();
  const [path, setPath] = useState(location.pathname), [me, setMe] = useState();
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener('popstate', f); return () => removeEventListener('popstate', f); }, []);
  const needsMe = ['/', '/settings', '/admin', '/following', '/feed', '/explore', '/profile', '/activity'].includes(path);
  useEffect(() => { if (needsMe && me === undefined) api('GET', '/me').then(setMe, e => setMe(e.code === 'sign_in' || e.code === 'suspended' ? null : { failed: e })); }, [needsMe, me]);
  if (path === '/privacy') return <Privacy />;
  if (path === '/terms') return <Terms />;
  if (path.startsWith('/r/')) return <SentNote key={path} id={path.slice(3)} />;
  const one = path.match(/^\/a\/(\d+)\/?$/)?.[1];
  if (one) return <AnswerPage key={one} id={one} />;
  if (needsMe) {
    if (me === undefined) return null;
    if (!me) return <Landing onIn={setMe} />;
    if (me.failed) return <Missing error={me.failed} retry={() => setMe(undefined)} />;
    if (path === '/settings') return <Settings me={me} setMe={setMe} />;
    if (path === '/admin' && me.admin) return <Reports />;
    const page = path === '/following' ? <Following /> : path === '/feed' ? <Feed me={me} /> : path === '/activity' ? <Activity me={me} setMe={setMe} /> : path === '/explore' ? <Explore me={me} /> : path === '/profile' ? <Profile me={me} setMe={setMe} /> : <Home me={me} setMe={setMe} />;
    return <div className="signed-in">{page}<Nav path={path} me={me} /><Warning me={me} setMe={setMe} /></div>;
  }
  return <SendPage key={path} handle={path.slice(1).replace(/\/$/, '')} />;
}
createRoot(document.getElementById('root')).render(<><Notice /><App /><Toast /></>);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
