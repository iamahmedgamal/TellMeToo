import { useEffect, useState } from 'react';
import { api, T, why, google, warmGoogle, copy, link, inAppBrowser } from './lib.mjs';
import { A, Err, LangSwitch, Logo } from './parts.jsx';
import { SentLinks } from './send.jsx';

export function Landing({ onIn }) {
  const [handle, setHandle] = useState(''), [free, setFree] = useState(), [step, setStep] = useState(), [busy, setBusy] = useState(false), [error, setError] = useState(''), [copied, setCopied] = useState(false);
  const [name, setName] = useState(''), [year, setYear] = useState(''), [terms, setTerms] = useState(false);
  // Safari only opens the popup if nothing slow happens between the tap and it.
  useEffect(() => { if (!inAppBrowser) warmGoogle().catch(() => {}); }, []);
  useEffect(() => { setFree(undefined); if (handle.length < 3) return; const t = setTimeout(() => api('GET', '/handle/' + encodeURIComponent(handle)).then(r => setFree(r.free ? 'yes' : 'handle_taken'), e => setFree(e.code)), 350); return () => clearTimeout(t); }, [handle]);
  async function enter() {
    setBusy(true); setError('');
    try { const g = await google(), r = await api('POST', '/login', { idToken: g.idToken }); if (r.isNew) { setName(g.name.split(' ')[0]); setStep(g); } else onIn(r.me); }
    catch (e) { setError(why(e)); } finally { setBusy(false); }
  }
  async function create(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { onIn((await api('POST', '/signup', { idToken: step.idToken, handle, name, birthYear: Number(year), terms })).me); } catch (x) { setError(why(x)); } finally { setBusy(false); }
  }
  const field = <><label htmlFor="h">{T('اختار اسم اللينك بتاعك', 'Choose your link name')}</label>
    <div className="claim" dir="ltr"><span>/</span><input id="h" autoComplete="off" autoCapitalize="none" spellCheck="false" maxLength={24} value={handle} onChange={e => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))} aria-describedby="hs" /></div>
    <p id="hs" className="hint" role="status">{free === 'yes' ? <>{T('متاح:', 'Available:')} <bdi dir="ltr">{link(handle)}</bdi></> : free ? why({ code: free }) : ' '}</p></>;
  if (step) return <div className="poster t-yellow"><header className="ask"><h1 className="big">{T('فاضل حاجة بسيطة', 'Nearly there')}</h1></header>
    <main className="paper"><form onSubmit={create} className="fields">{field}
      <label htmlFor="n">{T('اسمك اللي هيظهر للناس', 'The name people will see')}</label><input id="n" maxLength={40} value={name} onChange={e => setName(e.target.value)} dir="auto" />
      <label htmlFor="y">{T('سنة ميلادك (مش هتظهر لحد ومش هنحفظها)', 'Your birth year (never shown or saved)')}</label><input id="y" inputMode="numeric" maxLength={4} value={year} onChange={e => setYear(e.target.value.replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/\D/g, ''))} dir="ltr" />
      <label className="check"><input type="checkbox" checked={terms} onChange={e => setTerms(e.target.checked)} /><span>{T('موافق على', 'I agree to the')} <a href="/terms" target="_blank">{T('القواعد', 'rules')}</a> {T('و', 'and')}<a href="/privacy" target="_blank">{T('الخصوصية', ' privacy policy')}</a></span></label>
      {error && <Err>{error}</Err>}<button className="btn wide" disabled={busy || free !== 'yes' || !name.trim() || year.length !== 4 || !terms}>{T('اعمل اللينك', 'Create my link')}</button></form></main></div>;
  return <div className="poster t-yellow landing">
    <header className="top"><Logo height={34} /><LangSwitch /></header>
    <div className="ask"><h1 className="huge">{T('خلّي الناس تقولك اللي مش هتقوله في وشك', 'Let people tell you what they won’t say to your face')}</h1>
      <p>{T('اعمل لينك وحطه في الستوري. اللي يفتحه يكتبلك من غير اسم ومن غير حساب، وإنت ترد عليه أو تنشر الرد.', 'Make a link and put it in your story. Anyone who opens it can write to you with no name and no account. Reply privately, or publish your answer.')}</p></div>
    <main className="paper">{field}{error && <Err>{error}</Err>}
      {inAppBrowser ? <><p>{T('جوجل مش بيسمح بالدخول من جوه التطبيق ده. انسخ العنوان وافتحه في كروم أو سفاري.', 'Google doesn’t allow sign-in inside this app. Copy the address and open it in Chrome or Safari.')}</p><button className="btn wide" onClick={() => copy(location.origin).then(() => setCopied(true))}>{copied ? T('العنوان اتنسخ', 'Address copied') : T('انسخ العنوان', 'Copy address')}</button></>
        : <><button className="btn wide" onClick={enter} disabled={busy || !!free && free !== 'yes'}>{T('كمّل بحساب جوجل', 'Continue with Google')}</button>
      <p className="fine">{T('جوجل بيثبت إن الحساب ليك. إيميلك مش بيظهر لحد، ومش بننشر حاجة باسمك. ولو عندك لينك، نفس الزرار هيدخّلك عليه.', 'Google proves the account is yours. Your email is never shown to anyone and we never post as you. Already have a link? The same button signs you in.')}</p></>}
      <SentLinks /></main>
    <footer className="foot"><A to="/terms">{T('القواعد', 'Rules')}</A><A to="/privacy">{T('الخصوصية', 'Privacy')}</A></footer>
  </div>;
}
