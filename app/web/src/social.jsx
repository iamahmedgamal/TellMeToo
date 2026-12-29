import { useEffect, useRef, useState } from 'react';
import { api, T, why, ago, copy, link, useConfig } from './lib.mjs';
import { A, Err, Face, Logo, Sheet, Who } from './parts.jsx';

const n = x => (x || 0).toLocaleString('en');
const on = (c, k) => c?.[k] !== false;

// --- the bar along the bottom, on every signed-in page ---
const PATHS = {
  home: 'M3.5 10.5 12 3.5l8.5 7V20.5h-5.5v-6h-6v6H3.5z', explore: 'M10.5 3.5a7 7 0 1 1 0 14a7 7 0 0 1 0-14zM15.6 15.6 20.5 20.5',
  mail: 'M3 5.5h18v13H3zM3.5 6l8.5 7 8.5-7', self: 'M12 3.5a4 4 0 1 1 0 8a4 4 0 0 1 0-8zM4.5 20.5c0-4.2 3.4-6.5 7.5-6.5s7.5 2.3 7.5 6.5z',
  heart: 'M12 20.3s-7.6-4.7-9.4-9.4C1.4 7.7 3.5 4.4 6.9 4.4c2.1 0 3.7 1.2 5.1 3.1 1.4-1.9 3-3.1 5.1-3.1 3.4 0 5.5 3.3 4.3 6.5-1.8 4.7-9.4 9.4-9.4 9.4z',
};
const Glyph = ({ d, filled, size = 24 }) => <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="glyph"><path d={PATHS[d]} fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /></svg>;

export function Nav({ path, me }) {
  const c = useConfig();
  const items = [
    on(c, 'follows') && ['/feed', 'home', T('الرئيسية', 'Home')], on(c, 'explore') && ['/explore', 'explore', T('استكشف', 'Explore')],
    ['/', 'mail', T('رسايلي', 'Messages')], ['/profile', 'self', T('بروفايلي', 'Profile')],
  ].filter(Boolean);
  return <nav className="tabs" aria-label={T('الأقسام', 'Sections')}>{items.map(([to, d, label]) => {
    const here = path === to;
    return <A key={to} to={to} aria-current={here ? 'page' : undefined}><span className="tab-icon"><Glyph d={d} filled={here && d !== 'explore'} />{d === 'mail' && me.unread > 0 && <b className="badge">{me.unread > 99 ? '99+' : n(me.unread)}</b>}</span><span>{label}</span></A>;
  })}</nav>;
}

// --- answers, likes, people ---
export function Like({ a, onChange }) {
  const c = useConfig(), [busy, setBusy] = useState(false), [pop, setPop] = useState(0);
  if (!on(c, 'likes')) return null;
  async function flip() {
    const want = !a.liked; onChange({ ...a, liked: want, likes: Math.max(0, a.likes + (want ? 1 : -1)) }); if (want) setPop(p => p + 1);
    setBusy(true);
    try { const r = await api(want ? 'POST' : 'DELETE', `/answers/${a.id}/like`, {}); onChange({ ...a, liked: r.liked, likes: r.likes }); }
    catch (e) { onChange(a); if (e.code === 'sign_in') location.href = '/'; } finally { setBusy(false); }
  }
  return <button className={'like' + (a.liked ? ' on' : '')} onClick={flip} disabled={busy} aria-pressed={!!a.liked} aria-label={a.liked ? T('شيل اللايك', 'Unlike') : T('لايك', 'Like')}>
    <span key={pop} className={pop ? 'pop' : ''}><Glyph d="heart" filled={a.liked} size={22} /></span>{a.likes > 0 && <span>{n(a.likes)}</span>}</button>;
}

export function Answer({ a, who, theme, onChange }) {
  const p = who || a;
  return <article className="card">
    {!who && <A to={'/' + a.handle} className="card-who"><Face p={a} size={40} /><span><Who p={a} /><span className="when"><bdi dir="ltr">@{a.handle}</bdi> · {ago(a.at)}</span></span></A>}
    <p dir="auto" className={'slip t-' + (theme || a.theme || 'yellow')}>{a.text}</p>
    {a.reply && <p dir="auto" className="reply">{a.reply}</p>}
    {a.pic && <img src={a.pic} alt={T(`صورة رد بيها ${p.name}`, `A picture ${p.name} replied with`)} loading="lazy" />}
    <div className="card-foot"><Like a={a} onChange={onChange} />{who && <span className="when">{ago(a.at)}</span>}</div>
  </article>;
}

export function FollowButton({ handle, following, onChange, className = '' }) {
  const c = useConfig(), [busy, setBusy] = useState(false);
  if (!on(c, 'follows')) return null;
  const flip = () => { setBusy(true); api(following ? 'DELETE' : 'POST', '/follow/' + handle, {}).then(r => onChange(r.following), () => {}).finally(() => setBusy(false)); };
  return <button className={(following ? 'btn line ' : 'btn ') + className} disabled={busy} onClick={flip} aria-pressed={following}>{following ? T('بتتابعه', 'Following') : T('تابِع', 'Follow')}</button>;
}

function PersonCard({ s, onChange }) {
  return <li className="person-card"><A to={'/' + s.handle}><Face p={s} size={64} /><Who p={s} /><span className="when"><bdi dir="ltr">@{s.handle}</bdi></span><span className="fine bio">{s.bio || '\u00a0'}</span></A>
    <FollowButton handle={s.handle} following={s.following} onChange={f => onChange({ ...s, following: f })} className="wide" /></li>;
}
function People({ title, list, onChange }) {
  if (!list?.length) return null;
  return <section className="people"><h2 className="big">{title}</h2><ul>{list.map(s => <PersonCard key={s.handle} s={s} onChange={onChange} />)}</ul></section>;
}
const swap = (list, x, k = 'id') => list?.map(y => y[k] === x[k] ? x : y);

function Page({ title, children }) {
  return <main className="social"><header className="social-top"><h1 className="big">{title}</h1><Logo height={22} /></header>{children}</main>;
}

// --- Home: what the people you follow answered ---
export function Feed() {
  const c = useConfig(), [feed, setFeed] = useState(), [people, setPeople] = useState(), [error, setError] = useState('');
  const load = more => api('GET', '/feed' + (more ? '?before=' + feed.next : '')).then(r => setFeed(f => ({ ...r, items: more ? [...f.items, ...r.items] : r.items })), e => setError(why(e)));
  useEffect(() => { load(); }, []);
  useEffect(() => { if (feed && !feed.items.length && on(c, 'explore')) api('GET', '/explore?tab=top').then(r => setPeople(r.people), () => {}); }, [feed, c]);
  return <Page title={T('الرئيسية', 'Home')}>
    {error && <Err>{error}</Err>}
    {feed && !feed.items.length && <div className="empty"><p className="strong">{T('هنا هتلاقي ردود الناس اللي بتتابعهم أول بأول.', 'Replies from the people you follow show up here as they post them.')}</p>
      <p className="fine">{T('ابدأ بمتابعة كام حد من دول، أو دوّر على صحابك.', 'Start by following a few of these, or look for your friends.')}</p>
      {on(c, 'explore') && <A to="/explore" className="btn line">{T('دوّر على ناس', 'Find people')}</A>}</div>}
    <People title={T('ناس ممكن تعجبك', 'People you might like')} list={feed && !feed.items.length ? people : null} onChange={s => setPeople(p => swap(p, s, 'handle'))} />
    <div className="cards">{feed?.items.map(a => <Answer key={a.id} a={a} onChange={x => setFeed(f => ({ ...f, items: swap(f.items, x) }))} />)}</div>
    {feed?.next && <button className="btn line wide" onClick={() => load(true)}>{T('ردود أقدم', 'Older replies')}</button>}
  </Page>;
}

// --- Explore ---
const VIEWS = [['today', 'top', 'day', ['الأشهر النهارده', 'Top today']], ['week', 'top', 'week', ['الأشهر الأسبوع ده', 'Top this week']], ['new', 'new', '', ['الجديد', 'Newest']], ['random', 'random', '', ['عشوائي', 'Random']]];
export function Explore({ me }) {
  const [view, setView] = useState('today'), [data, setData] = useState(), [people, setPeople] = useState([]), [q, setQ] = useState(''), [found, setFound] = useState(), [error, setError] = useState('');
  const [, tab, range] = VIEWS.find(v => v[0] === view);
  const load = more => api('GET', `/explore?tab=${tab}${range ? '&range=' + range : ''}${more ? (tab === 'top' ? '&page=' : '&before=') + data.next : ''}`)
    .then(r => { setData(d => ({ ...r, items: more ? [...d.items, ...r.items] : r.items })); if (r.people?.length) setPeople(r.people); }, e => setError(why(e)));
  useEffect(() => { setData(undefined); load(); }, [view]);
  useEffect(() => { if (q.trim().length < 2) { setFound(undefined); return; } const t = setTimeout(() => api('GET', '/search?q=' + encodeURIComponent(q.trim())).then(r => setFound(r.items), e => setError(why(e))), 300); return () => clearTimeout(t); }, [q]);
  return <Page title={T('استكشف', 'Explore')}>
    <label className="sr" htmlFor="q">{T('دوّر', 'Search')}</label>
    <input id="q" type="search" className="search" dir="auto" value={q} onChange={e => setQ(e.target.value.slice(0, 40))} placeholder={T('دوّر باسم أو يوزرنيم', 'Search by name or username')} autoComplete="off" />
    {error && <Err>{error}</Err>}
    {found ? <ul className="found">{!found.length && <li className="fine">{T('مفيش حد بالاسم ده.', 'Nobody by that name.')}</li>}{found.map(s => <li key={s.handle}><A to={'/' + s.handle} className="card-who"><Face p={s} size={48} /><span><Who p={s} /><span className="when"><bdi dir="ltr">@{s.handle}</bdi></span>{s.bio && <span className="fine bio">{s.bio}</span>}</span></A>
      <FollowButton handle={s.handle} following={s.following} onChange={f => setFound(l => swap(l, { ...s, following: f }, 'handle'))} /></li>)}</ul> : <>
      <div className="chips" role="tablist">{VIEWS.map(([k, , , l]) => <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'chip on' : 'chip'} onClick={() => setView(k)}>{T(...l)}</button>)}</div>
      <People title={T('ناس تتابعها', 'People to follow')} list={people.filter(s => s.handle !== me.handle)} onChange={s => setPeople(p => swap(p, s, 'handle'))} />
      {data && !data.items.length && <p className="fine">{T('مفيش ردود هنا لسه. جرّب "الجديد" أو "عشوائي".', 'No replies here yet. Try Newest or Random.')}</p>}
      <div className="cards">{data?.items.map(a => <Answer key={a.id} a={a} onChange={x => setData(d => ({ ...d, items: swap(d.items, x) }))} />)}</div>
      {view === 'random' && data ? <button className="btn line wide" onClick={() => load()}>{T('هات غيرهم', 'Show me others')}</button>
        : data?.next != null && <button className="btn line wide" onClick={() => load(true)}>{T('كمان', 'More')}</button>}</>}
  </Page>;
}

// --- your profile ---
export function Profile({ me, setMe }) {
  const c = useConfig(), [p, setP] = useState(), [error, setError] = useState(''), [edit, setEdit] = useState(false), [note, setNote] = useState('');
  const load = more => api('GET', '/p/' + me.handle + (more ? '?before=' + p.next : '')).then(r => setP(x => more ? { ...r, answers: [...x.answers, ...r.answers] } : r), e => setError(why(e)));
  useEffect(() => { load(); api('GET', '/me').then(setMe, () => {}); }, []);
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(''), 2500); return () => clearTimeout(t); } }, [note]);
  return <main className="social">
    <header className={'profile-head t-' + me.theme}>
      <div className="top"><Logo height={24} /><A to="/settings" className="text">{T('الإعدادات', 'Settings')}</A></div>
      <Face p={me} size={96} />
      <h1 className="big name"><Who p={me} className="" />{me.plus && <span className="plus-pill">Plus</span>}</h1>
      <p className="strong"><bdi dir="ltr">@{me.handle}</bdi></p>
      {me.bio && <p dir="auto" className="bio">{me.bio}</p>}
      <dl className="stats">
        {on(c, 'follows') && <><div><dt>{T('متابع', 'followers')}</dt><dd>{n(me.followers)}</dd></div><div><dt><A to="/following" className="text">{T('بتتابعهم', 'following')}</A></dt><dd>{n(me.following)}</dd></div></>}
        <div><dt>{T('رد منشور', 'answers')}</dt><dd>{n(me.answers)}</dd></div>{on(c, 'likes') && <div><dt>{T('لايك', 'likes')}</dt><dd>{n(me.likes)}</dd></div>}
      </dl>
      <div className="actions"><button className="btn" onClick={() => setEdit(true)}>{T('عدّل البروفايل', 'Edit profile')}</button>
        <button className="btn line" onClick={() => copy('https://' + link(me.handle)).then(() => setNote(T('اللينك اتنسخ', 'Link copied')))}>{T('انسخ اللينك', 'Copy link')}</button></div>
    </header>
    {me.followers > 0 && <p className="fine">{T('محدش غيرك بيشوف عدد متابعينك.', 'Only you see how many people follow you.')}</p>}
    <h2 className="big sub">{T('ردودك المنشورة', 'Your published answers')}</h2>
    {error && <Err>{error}</Err>}
    {p && !p.answers.length && <p className="fine">{T('لما ترد على رسالة وتنشر الرد، هيظهر هنا وعلى صفحتك.', 'When you reply to a message and publish it, it shows here and on your page.')}</p>}
    <div className="cards">{p?.answers.map(a => <Answer key={a.id} a={a} who={me} theme={me.theme} onChange={x => setP(y => ({ ...y, answers: swap(y.answers, x) }))} />)}</div>
    {p?.next && <button className="btn line wide" onClick={() => load(true)}>{T('ردود أقدم', 'Older answers')}</button>}
    {edit && <EditProfile me={me} onClose={() => setEdit(false)} onSave={m => { setMe(m); setEdit(false); setNote(T('اتحفظ', 'Saved')); }} />}
    {note && <p className="toast" role="status">{note}</p>}
  </main>;
}

function EditProfile({ me, onClose, onSave }) {
  const [name, setName] = useState(me.name), [bio, setBio] = useState(me.bio || ''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function save(e) { e.preventDefault(); setBusy(true); setError(''); try { onSave(await api('PATCH', '/me', { name: name.trim(), bio: bio.trim() })); } catch (x) { setError(why(x)); } finally { setBusy(false); } }
  return <Sheet title={T('عدّل البروفايل', 'Edit profile')} onClose={onClose}><form className="fields" onSubmit={save}>
    <label htmlFor="pn">{T('اسمك', 'Your name')}</label><input id="pn" dir="auto" maxLength={40} value={name} onChange={e => setName(e.target.value)} />
    <label htmlFor="pb">{T('نبذة عنك', 'About you')}</label><textarea id="pb" dir="auto" rows={3} maxLength={160} value={bio} onChange={e => setBio(e.target.value.replace(/\n/g, ' '))} placeholder={T('سطر أو اتنين، زي: بحب الكورة والقهوة', 'A line or two about you')} />
    <p className="fine">{n([...bio].length)}/160</p>
    {error && <Err>{error}</Err>}<button className="btn wide" disabled={busy || !name.trim()}>{T('احفظ', 'Save')}</button>
    <p className="fine">{T('الصورة ولون الصفحة من الإعدادات.', 'Your picture and page colour are in Settings.')}</p></form></Sheet>;
}

// A notice from staff stays over everything until the owner says they read it.
export function Warning({ me, setMe }) {
  const ref = useRef(null), w = me?.warning, [busy, setBusy] = useState(false);
  useEffect(() => { if (w) ref.current?.showModal(); }, [w?.id]);
  if (!w) return null;
  const done = async () => { setBusy(true); try { await api('POST', '/me/warning/' + w.id, {}); } catch {} ref.current?.close(); setMe({ ...me, warning: null }); };
  return <dialog ref={ref} className="sheet" aria-label={T('تنبيه من فريق TellMeToo', 'A notice from the TellMeToo team')} onCancel={e => e.preventDefault()}>
    <div className="sheet-in"><h2 className="big">{T('تنبيه من فريق TellMeToo', 'A notice from the TellMeToo team')}</h2><p dir="auto" className="warning-text">{w.text}</p>
      <button className="btn wide" onClick={done} disabled={busy}>{T('فهمت', 'I understand')}</button></div></dialog>;
}
