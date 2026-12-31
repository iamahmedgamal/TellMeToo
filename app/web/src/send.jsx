import { useEffect, useRef, useState } from 'react';
import { api, T, why, secret, rememberSent, forgetSent, sentList, ago, useLang, useConfig } from './lib.mjs';
import { pushState, pushOn } from './home.jsx';
import { A, Err, Face, LangSwitch, Logo, Mark, ReportForm, Sheet, Who } from './parts.jsx';
import { Missing } from './legal.jsx';
import { Answer, SortChips, pagePath } from './social.jsx';
import { Badges, Polls, PageTabs } from './extras.jsx';

const STARTERS = [
  ['أول مرة شفتك قلت في بالي…', 'The first time I saw you I thought…'], ['حاجة نفسي أقولهالك من زمان:', 'Something I’ve wanted to tell you for ages:'],
  ['لو هغيّر فيك حاجة واحدة هتبقى…', 'If I could change one thing about you…'], ['أكتر موقف فاكره ليك:', 'The moment with you I remember most:'], ['سؤال ومن غير لف ودوران:', 'A straight question:'],
];

// Shown only to someone signed in, on someone else's page. Nobody sees who follows whom.
function Follow({ handle, on, onChange }) {
  const [busy, setBusy] = useState(false);
  const flip = () => { setBusy(true); api(on ? 'DELETE' : 'POST', '/follow/' + handle, {}).then(r => onChange(r.following), () => {}).finally(() => setBusy(false)); };
  return <button className={on ? 'btn line follow' : 'btn follow'} disabled={busy} onClick={flip} aria-pressed={on}>{on ? T('بتتابعه', 'Following') : T('تابِع', 'Follow')}</button>;
}

export function SendPage({ handle }) {
  useLang();
  const [sort, setSort] = useState(''), [tab, setTab] = useState(false);
  const pick = by => { setSort(by); api('GET', pagePath(p.handle, by)).then(r => setP(y => ({ ...y, next: r.next, pinned: r.pinned, answers: r.answers })), () => {}); };
  const [p, setP] = useState(), [failed, setFailed] = useState(), [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState(), [report, setReport] = useState(false), [named, setNamed] = useState(false);
  const draft = useRef(secret()), start = useRef(0), box = useRef(null);
  const cfg = useConfig();
  const q = new URLSearchParams(location.search).get('q');
  useEffect(() => { api('GET', '/p/' + encodeURIComponent(handle) + (q ? '?q=' + encodeURIComponent(q) : '')).then(setP, setFailed); }, [handle]);
  if (failed) return <Missing error={failed} />;
  if (!p) return null;
  const hasPolls = cfg?.polls !== false && p.polls?.length > 0, hasAnswers = p.answers.length > 0 || !!p.pinned, onPolls = hasPolls && (tab || !hasAnswers);
  const counts = <span className="when">{p.answerCount.toLocaleString('en')}{p.likes > 0 && <> · {p.likesSort ? <button type="button" className="when-btn" onClick={() => pick('likes')}>{p.likes.toLocaleString('en')} {T('لايك', 'likes')}</button> : <>{p.likes.toLocaleString('en')} {T('لايك', 'likes')}</>}</>}</span>;
  const left = (cfg?.maxMessage || 500) - [...text].length;
  async function send(e) {
    e.preventDefault(); if (busy) return; setBusy(true); setError('');
    try { const r = await api('POST', '/p/' + p.handle, { text, receipt: draft.current, ...(named || p.namedOnly ? { named: true } : {}), ...(p.asked ? { prompt: p.asked.id } : {}) }); rememberSent({ r: draft.current, name: p.name, at: Math.floor(Date.now() / 1000) }); setSent({ id: draft.current, care: r.care, text, at: Date.now() }); draft.current = secret(); setText(''); scrollTo(0, 0); }
    catch (x) { setError(why(x)); } finally { setBusy(false); }
  }
  function idea() { setText(T(...STARTERS[start.current++ % STARTERS.length]) + ' '); box.current?.focus(); }
  if (sent) return <main className={'poster sent t-' + p.theme}>
    <div className="folded" aria-hidden="true"><Mark size={180} /></div>
    <h1 className="big" role="status">{T(`وصلت لـ ${p.name}`, `Delivered to ${p.name}`)}</h1>
    <p>{named || p.namedOnly ? T('اتبعتت باسمك.', 'It was sent with your name.') : T('اتبعتت من غير اسمك.', 'It was sent without your name.')} {T(`لو ${p.name} رد هتلاقي الرد في لينك رسالتك على الموبايل ده بس، ولو نشر الرد هيبان على الصفحة.`, `If ${p.name} replies you’ll find it at your message’s link, on this phone only. A published reply also shows on their page.`)}</p>
    <SenderNote />
    <Undo sent={sent} onUndo={() => { setText(sent.text); setSent(null); }} />
    <div className="actions"><A to={'/r/' + sent.id} className="btn line">{T('رسالتك والرد عليها', 'Your message and its reply')}</A></div>
    <NotifyMe id={sent.id} />
    <GetApp />
    {sent.care && <p className="care">{T('لو بتفكر تأذي نفسك، كلّم حد بتثق فيه دلوقتي أو اتصل بالطوارئ. وهنا هتلاقي أرقام ناس بتسمع في بلدك:', 'If you’re thinking about hurting yourself, talk to someone you trust now or call emergency services. You can find people who listen in your country here:')} <a href="https://findahelpline.com" rel="noreferrer" target="_blank">findahelpline.com</a></p>}
    <div className="actions"><A to="/" className="btn">{T('اعمل لينك ليك', 'Make your own link')}</A><button className="btn line" onClick={() => setSent(null)}>{T('ابعت رسالة تانية', 'Send another')}</button></div>
  </main>;
  return <div className={'poster t-' + p.theme}>
    <header className="ask"><div className="byline"><Face p={p} size={64} /><p>{T('رسالة لـ ', 'A message to ')}<Who p={p} />{p.plus && <span className="plus-pill">Plus</span>}</p></div>{p.bio && <p dir="auto" className="bio">{p.bio}</p>}<h1 className="big" dir="auto">{p.asked?.text || p.prompt || T('قولّي اللي في بالك بصراحة', 'Tell me what you really think')}</h1>
      <Badges list={p.badges} />
      {p.following !== undefined && <Follow handle={p.handle} on={p.following} onChange={on => setP({ ...p, following: on })} />}</header>
    {p.namedOnly && p.following === undefined ? <main className="paper"><p className="strong">{T(`${p.name} بيستقبل رسايل بأسماء بس.`, `${p.name} only takes messages with a name.`)}</p><p className="fine">{T('ادخل بحسابك عشان تكتبله، واسمك هيظهر معاك.', 'Sign in to write to them. Your name will show.')}</p><A to="/" className="btn wide">{T('ادخل بحسابك', 'Sign in')}</A></main> :
    p.paused ? <main className="paper"><p className="strong">{T('الصفحة دي مش بتستقبل رسايل دلوقتي.', 'This page isn’t taking messages right now.')}</p></main> :
    <main className="paper"><form onSubmit={send}>
      <label className="sr" htmlFor="msg">{T('رسالتك', 'Your message')}</label>
      <textarea id="msg" ref={box} dir={text ? 'auto' : undefined} rows={6} value={text} onChange={e => setText(e.target.value)} placeholder={T('اكتب هنا…', 'Write here…')} />
      <div className="under"><button type="button" className="btn small line" onClick={idea}>{T('مش عارف تبدأ منين؟', 'Not sure how to start?')}</button>{left <= 100 && <span className={left < 0 ? 'over' : ''}>{left}</span>}</div>
      {p.namedOnly ? <p className="named on">{T(`${p.name} بيستقبل بأسماء بس، فاسمك هيظهر`, `${p.name} takes named messages only, so your name will show`)}</p> : p.following !== undefined && <label className="named"><input type="checkbox" checked={named} onChange={e => setNamed(e.target.checked)} /><span>{named ? T(`${p.name} هيشوف اسمك`, `${p.name} will see your name`) : T('ابعت باسمي بدل ما تبقى مجهول', 'Send with my name instead of anonymously')}</span></label>}
      {error && <Err>{error}</Err>}
      <button className="btn wide" disabled={busy || !text.trim() || left < 0}>{busy ? T('بتتبعت…', 'Sending…') : T('ابعت', 'Send')}</button>
      <p className="fine">{named || p.namedOnly ? T('اسمك هيظهر مع الرسالة، وكمان مع الرد لو اتنشر.', 'Your name shows with the message, and with the reply if it is published.') : T('اسمك مش هيظهر. الرسالة والرد عليها ممكن يتنشروا على الصفحة دي.', 'Your name won’t be shown. The message and its reply may be published on this page.')} <A to="/terms">{T('القواعد', 'Rules')}</A></p>
      <SenderNote />
    </form></main>}
    {(hasPolls || hasAnswers) && <section className="answers">
      {hasPolls && hasAnswers ? <PageTabs polls={onPolls} count={p.polls.length} onPick={setTab} /> : <h2>{hasPolls ? T('استطلاعات', 'Polls') : <>{T('ردود منشورة', 'Published replies')} {counts}</>}</h2>}
      {onPolls ? <Polls list={p.polls} onChange={l => setP(x => ({ ...x, polls: l }))} /> : <>
      {hasPolls && <p>{T('ردود منشورة', 'Published replies')} {counts}</p>}
      <SortChips p={p} value={sort} onPick={pick} />
      {p.pinned && <div className="cards"><Answer a={p.pinned} who={p} theme={p.theme} pinned mine={p.mine} onChange={x => setP(y => ({ ...y, pinned: x }))} /></div>}
      <div className="cards">{p.answers.map(a => <Answer key={a.id} a={a} who={p} theme={p.theme} mine={p.mine} onChange={x => setP(y => ({ ...y, answers: y.answers.map(z => z.id === x.id ? x : z) }))} />)}</div>
      {p.next && <button className="btn line wide" onClick={() => api('GET', pagePath(p.handle, sort, p.next)).then(r => setP(y => ({ ...y, next: r.next, answers: [...y.answers, ...r.answers] })), () => {})}>{T('ردود أقدم', 'Older replies')}</button>}</>}</section>}
    <footer className="foot"><A to="/" aria-label="TellMeToo"><Logo height={26} /></A><button className="btn small line" onClick={() => setReport(true)}>{T('بلّغ عن الصفحة', 'Report this page')}</button><LangSwitch /></footer>
    {report && <Sheet title={T('إيه المشكلة؟', 'What’s wrong?')} onClose={() => setReport(false)}>{report === 'done' ? <p>{T('وصلنا بلاغك وهنراجعه.', 'We got your report and will review it.')}</p> : <ReportForm onSend={reason => api('POST', `/p/${p.handle}/report`, { reason }).then(() => setReport('done'), x => { setReport(false); setError(why(x)); })} />}</Sheet>}
  </div>;
}

// Text staff may add from the dashboard, for people sending from the website.
function SenderNote() {
  const note = useConfig()?.senderNote;
  return note ? <p className="fine" dir="auto">{T(note.ar, note.en)}</p> : null;
}
// "Tell me when they reply": a browser notification, only if they ask. The push says nothing but that there is a reply.
function NotifyMe({ id }) {
  const c = useConfig(), [s, setS] = useState(), [done, setDone] = useState(false), [error, setError] = useState('');
  useEffect(() => { pushState().then(setS, () => {}); }, []);
  if (!s || c?.replyPush === false) return null;
  const go = async () => {
    setError('');
    try { const sub = s.sub || await pushOn(s, false); if (!sub) return setS(null); await api('POST', `/r/${id}/notify`, { endpoint: sub.endpoint }); setDone(true); }
    catch (e) { setError(why(e)); }
  };
  if (done) return <p className="strong" role="status">{T('تمام، هنبعتلك إشعار لما يتردّ عليك.', 'Done. We’ll notify you when there’s a reply.')}</p>;
  return <div className="actions">{error && <Err>{error}</Err>}<button type="button" className="btn" onClick={go}>{T('بلّغني لما يرد', 'Tell me when they reply')}</button></div>;
}
function GetApp() {
  const c = useConfig();
  if (!c?.appPrompt || !c.appUrl) return null;
  return <div className="actions"><a className="btn line" href={c.appUrl}>{T('حمّل التطبيق واستقبل رسايلك', 'Get the app and receive your own messages')}</a></div>;
}

export function SentNote({ id }) {
  useLang();
  const [m, setM] = useState(), [failed, setFailed] = useState(), [sure, setSure] = useState(false);
  useEffect(() => { api('GET', '/r/' + id).then(setM, setFailed); }, [id]);
  if (failed) return <Missing error={failed} title={failed.code === 'no_message' && T('الرسالة دي اتمسحت', 'This message was deleted')} />;
  if (!m) return null;
  return <main className={'poster t-' + m.theme}>
    <header className="ask"><p>{T(`رسالتك لـ ${m.name}`, `Your message to ${m.name}`)}، {ago(m.at)}</p><h1 className="big" dir="auto">{m.reply || (m.pic ? T('رد عليك بصورة', 'Replied with a picture') : T('لسه مفيش رد', 'No reply yet'))}</h1>{m.pic && <img className="note-pic" src={m.pic} alt={T(`صورة رد بيها ${m.name}`, `A picture ${m.name} replied with`)} />}</header>
    <section className="paper"><p dir="auto" className="body">{m.text}</p>
      {!m.reply && !m.pic && <NotifyMe id={id} />}
      <GetApp />
      {sure ? <div className="actions"><button className="btn danger" onClick={() => api('DELETE', '/r/' + id, {}).then(() => { forgetSent(id); setFailed({ code: 'no_message' }); }, setFailed)}>{T('امسحها من عندهم', 'Delete it for them too')}</button><button className="btn line" onClick={() => setSure(false)}>{T('سيبها', 'Keep it')}</button></div>
        : <div className="actions"><A to={'/' + m.handle} className="btn">{T('ابعت تاني', 'Write again')}</A><button className="btn line" onClick={() => setSure(true)}>{T('امسح الرسالة', 'Delete message')}</button></div>}
    </section>
    <footer className="foot"><A to="/" aria-label="TellMeToo"><Logo height={26} /></A><LangSwitch /></footer>
  </main>;
}
export function SentLinks() {
  const list = sentList(); if (!list.length) return null;
  return <section className="mine"><h2>{T('رسايل بعتّها من الموبايل ده', 'Messages you sent from this phone')}</h2><ul>{list.slice(0, 10).map(x => <li key={x.r}><A to={'/r/' + x.r}>{T(`لـ ${x.name}`, `To ${x.name}`)}</A><span>{ago(x.at)}</span></li>)}</ul></section>;
}

// For five seconds after sending, the message can be taken back as if it was never sent.
// Staff can turn this off or change the seconds from the dashboard; until they do, it is on for 5 seconds.
function Undo({ sent, onUndo }) {
  const c = useConfig(), secs = c?.undo === false ? 0 : Math.max(1, Math.min(15, c?.undoSeconds || 5));
  const [left, setLeft] = useState(Math.max(0, secs - Math.floor((Date.now() - sent.at) / 1000))), [busy, setBusy] = useState(false);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  if (left <= 0 || !secs) return null;
  const undo = async () => { setBusy(true); try { await api('DELETE', '/r/' + sent.id, {}); forgetSent(sent.id); onUndo(); } catch { setBusy(false); } };
  return <div className="undo" role="status"><button className="btn" disabled={busy} onClick={undo}>{T('تراجع', 'Undo')}</button><span className="undo-bar" style={{ '--t': left + 's' }} aria-hidden="true" /><span className="fine">{T(`عندك ${left} ثواني`, `${left}s left`)}</span></div>;
}
