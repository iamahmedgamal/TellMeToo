import { useEffect, useState } from 'react';
import { api, T, why, google, warmGoogle, copy, link, inAppBrowser, useConfig, rule } from './lib.mjs';
import { A, Err, LangSwitch, Logo } from './parts.jsx';
import { SentLinks } from './send.jsx';

export function Landing({ onIn }) {
  const [handle, setHandle] = useState(''), [free, setFree] = useState(), [step, setStep] = useState(), [busy, setBusy] = useState(false), [error, setError] = useState(''), [copied, setCopied] = useState(false);
  const head = useConfig()?.headline;
  const [name, setName] = useState(''), [year, setYear] = useState(''), [terms, setTerms] = useState(false);
  // Safari only opens the popup if nothing slow happens between the tap and it.
  useEffect(() => { if (!inAppBrowser) warmGoogle().catch(() => {}); }, []);
  useEffect(() => { setFree(undefined); if (handle.length < rule.min) return; const t = setTimeout(() => api('GET', '/handle/' + encodeURIComponent(handle)).then(r => setFree(r.free ? 'yes' : 'handle_taken'), e => setFree(e.code)), 350); return () => clearTimeout(t); }, [handle]);
  async function enter() {
    setBusy(true); setError('');
    try { const g = await google(), r = await api('POST', '/login', { idToken: g.idToken }); if (r.isNew) { setName(g.name.split(' ')[0]); setStep(g); } else onIn(r.me); }
    catch (e) { setError(why(e)); } finally { setBusy(false); }
  }
  async function create(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { onIn((await api('POST', '/signup', { idToken: step.idToken, handle, name, birthYear: Number(year), terms, ...(localStorage.getItem('invite') ? { invite: localStorage.getItem('invite') } : {}) })).me); } catch (x) { setError(why(x)); } finally { setBusy(false); }
  }
  const field = <><label htmlFor="h">{T('اختار اسم اللينك بتاعك', 'Choose your link name')}</label>
    <div className="claim" dir="ltr"><span>{link('')}</span><input id="h" autoComplete="off" autoCapitalize="none" spellCheck="false" maxLength={rule.max} value={handle} onChange={e => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} aria-describedby="hs" /></div>
    <p id="hs" className="hint" role="status">{free === 'yes' ? <>{T('متاح:', 'Available:')} <bdi dir="ltr">{link(handle)}</bdi></> : free ? why({ code: free }) : why({ code: 'bad_handle' })}</p></>;
  if (step) return <div className="poster t-yellow"><header className="ask"><h1 className="big">{T('فاضل حاجة بسيطة', 'Nearly there')}</h1></header>
    <main className="paper"><form onSubmit={create} className="fields">{field}
      <label htmlFor="n">{T('اسمك اللي هيظهر للناس', 'The name people will see')}</label><input id="n" maxLength={40} value={name} onChange={e => setName(e.target.value)} dir="auto" />
      <label htmlFor="y">{T('سنة ميلادك (مش هتظهر لحد ومش هنحفظها)', 'Your birth year (never shown or saved)')}</label><input id="y" inputMode="numeric" maxLength={4} value={year} onChange={e => setYear(e.target.value.replace(/[0-9]/g, d => d.charCodeAt(0) - 0x660).replace(/\D/g, ''))} dir="ltr" />
      <label className="check"><input type="checkbox" checked={terms} onChange={e => setTerms(e.target.checked)} /><span>{T('موافق على', 'I agree to the')} <a href="/terms" target="_blank">{T('القواعد', 'rules')}</a> {T('و', 'and')}<a href="/privacy" target="_blank">{T('الخصوصية', ' privacy policy')}</a></span></label>
      {error && <Err>{error}</Err>}<button className="btn wide" disabled={busy || free !== 'yes' || !name.trim() || year.length !== 4 || !terms}>{T('اعمل اللينك', 'Create my link')}</button></form></main></div>;
  return <div className="landing-page"><div className="poster t-yellow landing" id="top">
    <header className="top"><Logo height={34} /><span className="top-end">{!inAppBrowser && <button className="btn small line" onClick={enter} disabled={busy}>{T('ادخل', 'Sign in')}</button>}<LangSwitch /></span></header>
    <div className="ask"><h1 className="huge" dir="auto">{head ? T(head.ar || head.en, head.en || head.ar) : T('خلّي الناس تقولك اللي مش هتقوله في وشك', 'Let people tell you what they won’t say to your face')}</h1>
      <p>{T('اعمل لينك وحطه في الستوري. اللي يفتحه يكتبلك من غير اسم ومن غير حساب، وإنت ترد عليه أو تنشر الرد.', 'Make a link and put it in your story. Anyone who opens it can write to you with no name and no account. Reply privately, or publish your answer.')}</p></div>
    <main className="paper">{field}{error && <Err>{error}</Err>}
      {inAppBrowser ? <><p>{T('جوجل مش بيسمح بالدخول من جوه التطبيق ده. انسخ العنوان وافتحه في كروم أو سفاري.', 'Google doesn’t allow sign-in inside this app. Copy the address and open it in Chrome or Safari.')}</p><button className="btn wide" onClick={() => copy(location.origin).then(() => setCopied(true))}>{copied ? T('العنوان اتنسخ', 'Address copied') : T('انسخ العنوان', 'Copy address')}</button></>
        : <><button className="btn wide" onClick={enter} disabled={busy || !!free && free !== 'yes'}>{T('كمّل بحساب جوجل', 'Continue with Google')}</button>
      <p className="fine">{T('جوجل بيثبت إن الحساب ليك. إيميلك مش بيظهر لحد، ومش بننشر حاجة باسمك. ولو عندك لينك، نفس الزرار هيدخّلك عليه.', 'Google proves the account is yours. Your email is never shown to anyone and we never post as you. Already have a link? The same button signs you in.')}</p></>}
      <SentLinks /></main>
  </div><Tour /><footer className="foot"><Logo height={24} /><A to="/terms" className="btn small line">{T('القواعد', 'Rules')}</A><A to="/privacy" className="btn small line">{T('الخصوصية', 'Privacy')}</A></footer></div>;
}

// What a page owner actually sees, so the first visit shows the product instead of describing it.
const SAMPLES = [
  ['هو إنت لسه بتكتب شعر ولا بطلت؟', 'Do you still write poetry, or did you stop?', 'بطلت من ساعة ما اشتغلت، بس عندي كشكول كامل لو عايز تقرا', 'I stopped when I started working, but I have a whole notebook if you want to read it'],
  ['كنت بقعد في المدرج ورا مخصوص عشان أشوفك بتضحك', 'I used to sit at the back of the lecture hall just to see you laugh'],
  ['ردودك في الجروب ناشفة شوية، بس إنت أحن واحد لما حد يقع', 'Your replies in the group chat are a bit dry, but you are the kindest when someone falls'],
];

function Tour() {
  const steps = [
    [T('اعمل لينكك', 'Make your link'), T('اختار اسم، وادخل بحساب جوجل. مفيش باسورد تفتكره.', 'Pick a name and sign in with Google. No password to remember.')],
    [T('حطه في الستوري أو البايو', 'Put it in your story or bio'), T('الناس تفتحه وتكتبلك من غير اسم ومن غير ما يعملوا حساب.', 'People open it and write to you with no name and no account.')],
    [T('رد زي ما تحب', 'Reply your way'), T('رد خاص، أو انشر الرد على صفحتك، أو اعمله صورة للستوري. وممكن ترد بصورة.', 'Reply privately, publish it on your page, or turn it into a story picture. You can reply with a photo too.')],
  ];
  const safe = [
    [T('فلتر للكلام الوحش', 'A filter for nasty words'), T('الشتايم والتهديد بيتحجزوا قبل ما يوصلوك، ولو عايز تشوفهم بتفتحهم بنفسك.', 'Insults and threats are held back before they reach you. Open them only if you want to.')],
    [T('حظر من غير ما تعرف مين', 'Block without knowing who'), T('احظر اللي بعت رسالة، فمايقدرش يبعتلك تاني، واسمه برضه مايظهرش.', 'Block whoever sent a message so they can’t write again, and they still stay anonymous.')],
    [T('إبلاغ بيتراجع بجد', 'Reports a person reads'), T('في فريق بيقرا الرسايل اللي اتبلغ عنها بس، وبيوقف اللي بيأذي.', 'A team reads reported messages, and only those, and stops people who cause harm.')],
    [T('إنت اللي بتتحكم', 'You stay in control'), T('اختار مين يكتبلك: أي حد، أو اللي يكتب باسمه بس. وتقدر تمسح حسابك وكل رسايلك مرة واحدة.', 'Choose who can write: anyone, or only people who show their name. Delete your account and every message at once.')],
  ];
  return <div className="tour">
    <section className="demo" aria-labelledby="demo-h">
      <h2 id="demo-h" className="big">{T('كده الرسايل بتوصلك', 'This is how messages arrive')}</h2>
      <ul className="notes" aria-label={T('أمثلة لرسايل', 'Sample messages')}>
        {SAMPLES.map(([ar, en, rar, ren], i) => <li key={i} className={'demo-note t-' + ['yellow', 'pink', 'blue'][i]} style={{ '--i': i }}>
          <p className="note">{T(ar, en)}</p>
          {rar && <p className="demo-reply"><span className="fine">{T('ردّك المنشور', 'Your published reply')}</span>{T(rar, ren)}</p>}
        </li>)}
      </ul>
    </section>
    <section className="steps" aria-labelledby="steps-h">
      <h2 id="steps-h" className="big">{T('تلات خطوات', 'Three steps')}</h2>
      <ol>{steps.map(([h, p], i) => <li key={i}><span className="n" aria-hidden="true">{i + 1}</span><div><h3>{h}</h3><p>{p}</p></div></li>)}</ol>
    </section>
    <section className="safe" aria-labelledby="safe-h">
      <h2 id="safe-h" className="big">{T('مجهول، بس مش سايب', 'Anonymous, not lawless')}</h2>
      <ul>{safe.map(([h, p], i) => <li key={i}><h3>{h}</h3><p>{p}</p></li>)}</ul>
    </section>
    <section className="end t-yellow">
      <h2 className="big">{T('عايز تعرف الناس شايفاك إزاي؟', 'Want to know what people really think?')}</h2>
      <p>{T('التطبيق على أندرويد جاي قريب. لحد ما ينزل، الموقع فيه كل حاجة.', 'The Android app is coming soon. Until then, the website does everything.')}</p>
      <a className="btn" href="#top" onClick={e => { e.preventDefault(); scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); setTimeout(() => document.getElementById('h')?.focus({ preventScroll: true }), 400); }}>{T('اعمل لينكك', 'Make your link')}</a>
    </section>
  </div>;
}
