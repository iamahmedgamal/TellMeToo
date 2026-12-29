// Polls, badges, the weekly summary, reactions, invites, visitors, the QR code and support.
import { useEffect, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { api, T, why, ago, copy, link, uploadPic, useConfig, toast, share } from './lib.mjs';
import { A, Err, Sheet, Logo } from './parts.jsx';
import { drawCard, shareCard, COLORS } from './card.mjs';

const n = x => (x || 0).toLocaleString('en');
const on = (c, k) => c?.[k] !== false;

// --- polls: anonymous votes, everyone sees only counts ---
export function Polls({ list, mine, onChange }) {
  const c = useConfig(), [make, setMake] = useState(false);
  if (!on(c, 'polls') || (!list?.length && !mine)) return null;
  return <section className="polls">
    <div className="qday-head"><h2>{T('استطلاعات', 'Polls')}</h2>{mine && <button className="btn small" onClick={() => setMake(true)}>{T('استطلاع جديد', 'New poll')}</button>}</div>
    {!list?.length && <p className="fine">{T('اسأل الناس يختاروا بين حاجتين أو أكتر، بكلام أو بصور. التصويت من غير أسماء.', 'Ask people to choose between options, in words or pictures. Votes are anonymous.')}</p>}
    {list?.map(p => <Poll key={p.id} p={p} onChange={x => onChange(list.map(y => y.id === p.id ? x : y).filter(Boolean))} onGone={() => onChange(list.filter(y => y.id !== p.id))} />)}
    {make && <NewPoll onClose={() => setMake(false)} onDone={p => { setMake(false); onChange([p, ...(list || [])]); }} />}
  </section>;
}
function Poll({ p, onChange, onGone }) {
  const [busy, setBusy] = useState(false), shown = p.options[0]?.n !== undefined, pics = !!p.options[0]?.pic;
  const vote = i => { setBusy(true); api('POST', `/polls/${p.id}/vote`, { choice: i }).then(onChange, e => toast(e.code === 'sign_in' ? T('ادخل بحسابك عشان تصوّت.', 'Sign in to vote.') : why(e))).finally(() => setBusy(false)); };
  const top = Math.max(...p.options.map(o => o.n || 0));
  return <article className="poll">
    <p className="poll-title" dir="auto">{p.title}</p>
    <div className={pics ? 'poll-pics' : 'poll-opts'}>{p.options.map((o, i) => {
      const lead = shown && p.total && o.n === top;
      return <button key={i} className={'poll-opt' + (p.voted === i ? ' mine' : '') + (lead ? ' lead' : '')} disabled={busy || shown || p.mine} onClick={() => vote(i)} aria-pressed={p.voted === i}>
        {o.pic ? <img src={o.pic} alt={T(`اختيار ${i + 1}`, `Option ${i + 1}`)} loading="lazy" /> : <span dir="auto">{o.text}</span>}
        {shown && <><span className="poll-bar" style={{ '--w': o.pct + '%' }} aria-hidden="true" /><b className="poll-pct">{o.pct}%</b></>}
      </button>; })}</div>
    <p className="fine">{T(`${n(p.total)} صوت`, `${n(p.total)} votes`)} · {p.closed ? T('خلص', 'Closed') : ago(p.at)}{!shown && !p.mine && <> · {T('النتيجة تبان بعد ما تصوّت', 'Results show after you vote')}</>}{shown && <> · {T('مفيش أسماء، أعداد بس', 'No names, only counts')}</>}</p>
    {p.mine && <div className="row">{!p.closed && <button className="btn small line" onClick={() => api('POST', `/polls/${p.id}/close`, {}).then(onChange, e => toast(why(e)))}>{T('اقفل التصويت', 'Close voting')}</button>}<button className="btn small line warn" onClick={() => api('DELETE', `/polls/${p.id}`, {}).then(onGone, e => toast(why(e)))}>{T('امسح', 'Delete')}</button></div>}
  </article>;
}
function NewPoll({ onClose, onDone }) {
  const c = useConfig(), [title, setTitle] = useState(''), [kind, setKind] = useState('words'), [opts, setOpts] = useState(['', '']), [pics, setPics] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function pick(e) { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); setError(''); try { const p = await uploadPic('reply', f); setPics(l => [...l, p]); } catch (x) { setError(why(x)); } finally { setBusy(false); } }
  const ready = title.trim() && (kind === 'words' ? opts.filter(o => o.trim()).length >= 2 : pics.length >= 2);
  const send = () => { setBusy(true); setError(''); api('POST', '/polls', kind === 'words' ? { title, options: opts.map(o => o.trim()).filter(Boolean) } : { title, pics: pics.map(p => p.pic) }).then(onDone, e => { setError(why(e)); setBusy(false); }); };
  return <Sheet title={T('استطلاع جديد', 'New poll')} onClose={onClose}><form className="fields" onSubmit={e => { e.preventDefault(); send(); }}>
    <label htmlFor="pt">{T('السؤال', 'Question')}</label><input id="pt" dir="auto" maxLength={120} value={title} onChange={e => setTitle(e.target.value)} placeholder={T('مثلًا: أنهي لبس أحلى؟', 'e.g. Which outfit is better?')} />
    <div className="chips" role="tablist">{[['words', T('بالكلام', 'Words')], ...(c?.pictures === false ? [] : [['pics', T('بالصور', 'Pictures')]])].map(([k, l]) => <button type="button" key={k} role="tab" aria-selected={kind === k} className={kind === k ? 'chip on' : 'chip'} onClick={() => setKind(k)}>{l}</button>)}</div>
    {kind === 'words' ? <>{opts.map((o, i) => <input key={i} dir="auto" maxLength={60} value={o} aria-label={T(`اختيار ${i + 1}`, `Option ${i + 1}`)} placeholder={T(`اختيار ${i + 1}`, `Option ${i + 1}`)} onChange={e => setOpts(l => l.map((x, j) => j === i ? e.target.value : x))} />)}
      {opts.length < 4 && <button type="button" className="btn small line" onClick={() => setOpts(l => [...l, ''])}>{T('ضيف اختيار', 'Add option')}</button>}</>
      : <div className="poll-pics edit">{pics.map((p, i) => <div key={i} className="poll-opt"><img src={p.url} alt="" /><button type="button" className="text" onClick={() => setPics(l => l.filter((_, j) => j !== i))}>{T('شيل', 'Remove')}</button></div>)}
        {pics.length < 4 && <label className="poll-add">{T('ضيف صورة', 'Add picture')}<input type="file" accept="image/*" onChange={pick} disabled={busy} /></label>}</div>}
    <p className="fine">{T('اللي بيصوّت مش بيبان اسمه لحد، ولا ليك. الكل بيشوف الأعداد بس.', 'Nobody sees who voted, not even you. Everyone sees only the counts.')}</p>
    {error && <Err>{error}</Err>}<button className="btn wide" disabled={busy || !ready}>{T('انشر الاستطلاع', 'Publish poll')}</button></form></Sheet>;
}

// --- badges ---
const BADGE = { answers: ['ردود', 'Answers', 'M5 5.5h14v10h-7l-4 3.5v-3.5H5z'], likes: ['لايكات', 'Likes', 'M12 19s-6.5-4-8-8c-1-2.7.8-5.5 3.7-5.5 1.8 0 3.1 1 4.3 2.6 1.2-1.6 2.5-2.6 4.3-2.6 2.9 0 4.7 2.8 3.7 5.5-1.5 4-8 8-8 8z'],
  streak: ['أيام ورا بعض', 'Streak', 'M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.6-8.3.6 1.6 1.6 2.6 2.6 3 .2-2.6 1.1-4.8 3.2-6.5-.3 3.3 3.6 5.8 3.6 11.3 0 3.4-2.6 6.7-6.5 6.7z'], invites: ['دعوات', 'Invites', 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M17 8v6M14 11h6'] };
export function Badges({ list, all }) {
  const c = useConfig();
  if (!on(c, 'badges') || !list?.length) return null;
  const shown = all ? list : list.filter(b => b.level > 0);
  if (!shown.length) return null;
  return <ul className="badges">{shown.map(b => { const [ar, en, d] = BADGE[b.kind] || ['', b.kind, '']; return <li key={b.kind} className={'badge-' + Math.min(b.level, 4) + (b.level ? '' : ' none')} title={b.next ? T(`${n(b.have)} من ${n(b.next)}`, `${n(b.have)} of ${n(b.next)}`) : ''}>
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill="currentColor" /></svg><span>{T(ar, en)}</span>{b.level > 0 && <b>{'★'.repeat(b.level)}</b>}
    {all && b.next && <span className="badge-next"><i style={{ width: Math.min(100, (b.have || 0) / b.next * 100) + '%' }} /></span>}</li>; })}</ul>;
}

// --- reactions on an answer ---
export const REACTIONS = [['fire', '🔥'], ['laugh', '😂'], ['wow', '😮'], ['touched', '🥹'], ['clap', '👏']];
export function Reactions({ a, onChange }) {
  const c = useConfig(), [open, setOpen] = useState(false);
  if (!on(c, 'reactions')) return null;
  const set = k => { setOpen(false); const kind = a.reaction === k ? null : k; api('POST', `/answers/${a.id}/react`, { kind }).then(r => onChange({ ...a, ...r }), e => toast(e.code === 'sign_in' ? T('ادخل بحسابك عشان تتفاعل.', 'Sign in to react.') : why(e))); };
  const counts = Object.entries(a.reactions || {}).filter(([, v]) => v > 0);
  return <span className="reacts">
    {counts.map(([k, v]) => <button key={k} className={'react' + (a.reaction === k ? ' on' : '')} onClick={() => set(k)} aria-label={k}>{REACTIONS.find(r => r[0] === k)?.[1]}<span>{n(v)}</span></button>)}
    <button className="react add" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={T('اتفاعل', 'React')}>{a.reaction ? REACTIONS.find(r => r[0] === a.reaction)?.[1] : <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M8.5 14c1 1.3 2.1 2 3.5 2s2.5-.7 3.5-2M9 10h.01M15 10h.01" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>}</button>
    {open && <span className="react-pick" role="menu">{REACTIONS.map(([k, e]) => <button key={k} role="menuitem" className={a.reaction === k ? 'on' : ''} onClick={() => set(k)}>{e}</button>)}</span>}
  </span>;
}

// --- the weekly summary, shown once a week, and shareable as a story ---
export function WeekCard({ me, setMe }) {
  const [w, setW] = useState(), [gone, setGone] = useState(false);
  useEffect(() => { if (me.week) api('GET', '/week').then(setW, () => {}); }, [me.week]);
  if (!me.week || !w || gone) return null;
  const done = () => { setGone(true); api('POST', '/week/seen', {}).then(() => setMe({ ...me, week: undefined }), () => {}); };
  const story = async () => {
    const lines = [T(`${n(w.questions)} سؤال`, `${n(w.questions)} questions`), T(`${n(w.replies)} رد`, `${n(w.replies)} replies`), T(`${n(w.likes)} لايك`, `${n(w.likes)} likes`)].join(T('، ', ', '));
    const r = await shareCard(await drawCard({ theme: me.theme, title: T('أسبوعي على TellMeToo', 'My week on TellMeToo'), note: lines + (w.best ? '\n\n' + w.best.text : ''), url: link(me.handle) }), 'https://' + link(me.handle));
    if (r === 'saved') toast(T('الصورة نزلت عندك', 'Picture saved'));
  };
  return <section className={'week t-' + me.theme}>
    <div className="week-top"><h2>{T('أسبوعك', 'Your week')}</h2><span className="fine">{w.from} – {w.to}</span></div>
    <dl className="week-stats"><div><dd>{n(w.questions)}</dd><dt>{T('سؤال', 'questions')}</dt></div><div><dd>{n(w.replies)}</dd><dt>{T('رد', 'replies')}</dt></div><div><dd>{n(w.likes)}</dd><dt>{T('لايك', 'likes')}</dt></div><div><dd>{n(w.followers)}</dd><dt>{T('متابع جديد', 'new followers')}</dt></div>{w.visitors !== undefined && <div><dd>{n(w.visitors)}</dd><dt>{T('زيارة', 'visits')}</dt></div>}</dl>
    {w.best && <p className="week-best"><span className="fine">{T('أحلى رد ليك', 'Your best reply')}</span><br /><bdi dir="auto">{w.best.text}</bdi></p>}
    <div className="actions"><button className="btn" onClick={story}>{T('شاركه في الستوري', 'Share to your story')}</button><button className="btn line" onClick={done}>{T('تمام', 'Got it')}</button></div>
  </section>;
}

// --- visitors (Plus): numbers only, never who ---
export function Visitors({ me }) {
  const c = useConfig(), [v, setV] = useState();
  useEffect(() => { if (me.plus && on(c, 'visitors')) api('GET', '/visitors').then(setV, () => {}); }, [me.plus, c?.visitors]);
  if (!on(c, 'visitors')) return null;
  if (!me.plus) return <p className="visitors locked"><span className="plus-pill">Plus</span> {T('اعرف كام واحد زار صفحتك. أعداد بس، من غير أسماء.', 'See how many people visited your page. Numbers only, never names.')}</p>;
  if (!v) return null;
  const top = Math.max(1, ...v.days.map(d => d.n));
  return <section className="visitors"><h3>{T('زيارات صفحتك', 'Visits to your page')}</h3>
    <dl className="stats"><div><dt>{T('النهارده', 'today')}</dt><dd>{n(v.today)}</dd></div><div><dt>{T('الأسبوع ده', 'this week')}</dt><dd>{n(v.week)}</dd></div><div><dt>{T('الشهر ده', 'this month')}</dt><dd>{n(v.month)}</dd></div></dl>
    <div className="spark" aria-hidden="true">{v.days.slice(-14).map(d => <i key={d.day} style={{ height: Math.max(4, d.n / top * 48) + 'px' }} />)}</div>
    <p className="fine">{T('مفيش حد بيعرف إنه اتعد، ولا إنت بتعرف مين.', 'Nobody knows they were counted, and you don’t see who.')}</p></section>;
}

// --- invite friends ---
export function Invite({ onClose }) {
  const [i, setI] = useState(), url = i && `https://${location.host}/?by=${i.code}`;
  useEffect(() => { api('GET', '/invites').then(setI, () => setI({ code: '', joined: 0 })); }, []);
  return <Sheet title={T('ادعي صحابك', 'Invite friends')} onClose={onClose}>{!i ? <p className="fine">…</p> : <>
    <p>{T('كل واحد يشترك من لينكك ويرد على أول سؤال، تكسب', 'For each friend who joins from your link and answers a first question, you get')} {i.reward?.plusDays ? T(`${i.reward.plusDays} أيام Plus`, `${i.reward.plusDays} days of Plus`) : T(`${i.reward?.freezes || 1} يوم حماية لأيامك ورا بعض`, `${i.reward?.freezes || 1} streak freeze day`)}.</p>
    <p className="welcome-link" dir="ltr">{url.replace('https://', '')}</p>
    <div className="actions"><button className="btn" onClick={() => share(url, T('تعالى على TellMeToo', 'Join me on TellMeToo'))}>{T('ابعت اللينك', 'Send the link')}</button><button className="btn line" onClick={() => copy(url).then(() => toast(T('اللينك اتنسخ', 'Link copied')))}>{T('انسخ', 'Copy')}</button></div>
    <dl className="stats"><div><dt>{T('اشتركوا', 'joined')}</dt><dd>{n(i.joined)}</dd></div><div><dt>{T('اتحسبوا', 'counted')}</dt><dd>{n(i.counted)}</dd></div><div><dt>{T('أيام حماية عندك', 'freeze days')}</dt><dd>{n(i.freezes)}</dd></div></dl></>}
  </Sheet>;
}

// --- a QR code of your link, to print or show ---
export function QR({ me, onClose }) {
  const url = 'https://' + link(me.handle), ref = useRef(null);
  const q = qrcode(0, 'M'); q.addData(url); q.make();
  const size = q.getModuleCount(), cells = [];
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (q.isDark(r, c)) cells.push(`M${c} ${r}h1v1h-1z`);
  const save = () => {
    const k = 24, pad = 4, W = (size + pad * 2) * k, H = W + 220, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
    x.fillStyle = COLORS[me.theme] || '#FFC815'; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; x.fillRect(pad * k / 2, pad * k / 2, W - pad * k, W - pad * k);
    x.fillStyle = '#000'; x.save(); x.translate(pad * k, pad * k); x.scale(k, k); x.fill(new Path2D(cells.join(''))); x.restore();
    x.font = '600 52px "IBM Plex Sans Arabic"'; x.textAlign = 'center'; x.fillText(link(me.handle), W / 2, W + 120);
    cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'tellmetoo-qr.png'; a.click(); toast(T('الصورة نزلت عندك', 'Picture saved')); });
  };
  return <Sheet title={T('كود صفحتك', 'Your page’s code')} onClose={onClose}>
    <div className={'qr t-' + me.theme} ref={ref}><svg viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label={url}><rect x="-2" y="-2" width={size + 4} height={size + 4} fill="#fff" /><path d={cells.join('')} fill="#000" /></svg><p dir="ltr">{link(me.handle)}</p></div>
    <p className="fine">{T('أي حد يصوّره بكاميرا الموبايل يفتح صفحتك ويكتبلك.', 'Anyone who points a phone camera at it opens your page and can write to you.')}</p>
    <div className="actions"><button className="btn" onClick={save}>{T('احفظ الكود', 'Save the code')}</button><button className="btn line" onClick={() => share(url, T('ابعتلي رسالة على TellMeToo', 'Send me a message on TellMeToo'))}>{T('شارك اللينك', 'Share link')}</button></div>
  </Sheet>;
}

// --- talk to the TellMeToo team ---
export function Support() {
  const [s, setS] = useState(), [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), end = useRef(null);
  useEffect(() => { api('GET', '/support').then(setS, e => setError(why(e))); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [s]);
  const send = () => { setBusy(true); setError(''); api('POST', '/support', { text }).then(r => { setS(r); setText(''); }, e => setError(e.code === 'bad_support' ? T('اكتب من حرف لـ 1000 حرف.', 'Write between 1 and 1000 characters.') : why(e))).finally(() => setBusy(false)); };
  return <main className="plain support"><A to="/settings" className="text">{T('رجوع للإعدادات', 'Back to settings')}</A><h1>{T('كلّم فريق TellMeToo', 'Talk to the TellMeToo team')}</h1>
    <p className="fine">{T('اكتب مشكلتك أو اقتراحك، وهنرد عليك هنا وهيوصلك إشعار.', 'Tell us a problem or an idea. We reply here and you’ll get a notification.')}</p>
    {error && <Err>{error}</Err>}
    <ol className="chat">{s?.items.map(m => <li key={m.id} className={m.mine ? 'me' : 'team'}>{!m.mine && <span className="who"><Logo height={14} /></span>}<p dir="auto">{m.text}</p><span className="when">{ago(m.at)}</span></li>)}<li ref={end} className="end" /></ol>
    <form className="fields chat-box" onSubmit={e => { e.preventDefault(); send(); }}><textarea rows={3} maxLength={1000} dir="auto" value={text} onChange={e => setText(e.target.value)} aria-label={T('رسالتك', 'Your message')} placeholder={T('اكتب هنا…', 'Write here…')} />
      <button className="btn wide" disabled={busy || !text.trim()}>{T('ابعت', 'Send')}</button></form></main>;
}
