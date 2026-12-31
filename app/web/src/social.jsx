import { useEffect, useRef, useState } from 'react';
import { api, T, why, ago, copy, link, useConfig, share, answerLink, toast, go, uploadPic } from './lib.mjs';
import { A, Err, Face, Logo, ReportForm, Sheet, Who, Art, Viewer, Voice, When } from './parts.jsx';
import { Questions } from './home.jsx';
import { drawCard, shareCard } from './card.mjs';
import { Badges, Polls, PageTabs, Reactions, Visitors, QR, Invite, GiftSheet, GiftsRow, BoostSheet, RandomAsk } from './extras.jsx';

const n = x => (x || 0).toLocaleString('en');
const on = (c, k) => c?.[k] !== false;

// --- the bar along the bottom, on every signed-in page ---
const PATHS = {
  home: 'M3.5 10.5 12 3.5l8.5 7V20.5h-5.5v-6h-6v6H3.5z', explore: 'M10.5 3.5a7 7 0 1 1 0 14a7 7 0 0 1 0-14zM15.6 15.6 20.5 20.5',
  mail: 'M3 5.5h18v13H3zM3.5 6l8.5 7 8.5-7', self: 'M12 3.5a4 4 0 1 1 0 8a4 4 0 0 1 0-8zM4.5 20.5c0-4.2 3.4-6.5 7.5-6.5s7.5 2.3 7.5 6.5z',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 2.2H4.4zM10 21h4', share: 'M12 14.5V3.8M7.8 7.8 12 3.6l4.2 4.2M5 12.5v8h14v-8',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01', pin: 'M9.2 3.5h5.6l-.9 5.6 3.6 3.9H6.5l3.6-3.9zM12 13v7.5',
  pen: 'M4 20l1-4.5L15.8 4.7a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19zM13.5 7l3.5 3.5', mic: 'M12 3.5a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3', story: 'M7 2.5h10a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 20V4A1.5 1.5 0 0 1 7 2.5zM9 7.5h6M9 11h6M9 14.5h3.5', flame: 'M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.6-8.3.6 1.6 1.6 2.6 2.6 3 .2-2.6 1.1-4.8 3.2-6.5-.3 3.3 3.6 5.8 3.6 11.3 0 3.4-2.6 6.7-6.5 6.7z', ask: 'M4.5 5.5h15v10h-8l-4.5 4v-4h-2.5zM12 8.3v.01M12 10.3v2.5',
  heart: 'M12 20.3s-7.6-4.7-9.4-9.4C1.4 7.7 3.5 4.4 6.9 4.4c2.1 0 3.7 1.2 5.1 3.1 1.4-1.9 3-3.1 5.1-3.1 3.4 0 5.5 3.3 4.3 6.5-1.8 4.7-9.4 9.4-9.4 9.4z',
};
export const Glyph = ({ d, filled, size = 24 }) => <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="glyph"><path d={PATHS[d]} fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={d === 'more' ? 3.2 : 2} strokeLinejoin="round" strokeLinecap="round" /></svg>;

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
export function Like({ a, onChange, mine }) {
  const c = useConfig(), [busy, setBusy] = useState(false), [pop, setPop] = useState(0), [who, setWho] = useState(false), named = mine && on(c, 'likers');
  if (!on(c, 'likes')) return null;
  async function flip() {
    const want = !a.liked; onChange({ ...a, liked: want, likes: Math.max(0, a.likes + (want ? 1 : -1)) }); if (want) { setPop(p => p + 1); navigator.vibrate?.(12); }
    setBusy(true);
    try { const r = await api(want ? 'POST' : 'DELETE', `/answers/${a.id}/like`, {}); onChange({ ...a, liked: r.liked, likes: r.likes }); }
    catch (e) { onChange(a); if (e.code === 'sign_in') location.href = '/'; } finally { setBusy(false); }
  }
  return <span className="like-group"><button className={'like' + (a.liked ? ' on' : '')} onClick={flip} disabled={busy} aria-pressed={!!a.liked} aria-label={a.liked ? T('شيل اللايك', 'Unlike') : T('لايك', 'Like')}>
    <span key={pop} className={pop ? 'pop' : ''}><Glyph d="heart" filled={a.liked} size={22} /></span>{a.likes > 0 && !named && <span>{n(a.likes)}</span>}</button>
    {named && a.likes > 0 && <button type="button" className="like like-who" onClick={() => setWho(true)} aria-label={T(`مين عمل لايك، ${a.likes}`, `Who liked, ${a.likes}`)}>{n(a.likes)}</button>}
    {who && <Likers id={a.id} onClose={() => setWho(false)} />}</span>;
}
function Likers({ id, onClose }) {
  const [data, setData] = useState(), [error, setError] = useState('');
  useEffect(() => { api('GET', `/answers/${id}/likes`).then(setData, e => setError(why(e))); }, [id]);
  return <Sheet title={T('اللي عملوا لايك', 'Who liked this')} onClose={onClose}>
    {error && <Err>{error}</Err>}
    {!data && !error && <Loading n={1} />}
    {data && <ul className="found">{data.items.map(p => <li key={p.handle}><A to={'/' + p.handle} className="card-who"><Face p={p} size={40} /><span><Who p={p} /><span className="when"><bdi dir="ltr">@{p.handle}</bdi></span></span></A></li>)}</ul>}
    {data?.others > 0 && <p className="fine">{T(`وكمان ${n(data.others)} من غير أسماء.`, `And ${data.others} more without names.`)}</p>}
  </Sheet>;
}

// Placeholders in the shape of answers while they load, so the page never jumps.
export const Loading = ({ n = 3 }) => <div className="cards" aria-busy="true" aria-label={T('بيحمّل', 'Loading')}>{Array.from({ length: n }, (_, i) => <div key={i} className="card ghost"><span className="g-who" /><span className="g-slip" /><span className="g-line" /><span className="g-line short" /></div>)}</div>;

export function Answer({ a, who, theme, onChange, mine, pinned, onPin, onGone, onPass }) {
  const p = who || a, [menu, setMenu] = useState(false), [big, setBig] = useState(false), [gift, setGift] = useState(false), c = useConfig();
  return <article className={'card' + (pinned ? ' pinned' : '') + (a.promoted ? ' promoted' : '')}>
    {a.promoted && <p className="promo-note">{T('مروَّج', 'Promoted')}</p>}
    {pinned && <p className="pin-note"><Glyph d="pin" size={16} />{T('رد مثبّت', 'Pinned answer')}</p>}
    {!who && <A to={'/' + a.handle} className="card-who"><Face p={a} size={40} /><span><Who p={a} /><span className="when"><bdi dir="ltr">@{a.handle}</bdi></span></span></A>}
    {a.from && <A to={'/' + a.from.handle} className="asked-by"><Face p={a.from} size={20} /><span>{T('سؤال من ', 'Asked by ')}<Who p={a.from} className="" /></span></A>}
    <p dir="auto" className={'slip t-' + (theme || a.theme || 'yellow')}>{a.text}</p>
    {a.reply && <p dir="auto" className="reply">{a.reply}</p>}
    {a.voice && <Voice src={a.voice} secs={a.secs} />}
    {a.pic && <button className="pic" onClick={() => setBig(true)} aria-label={T('كبّر الصورة', 'Open the picture')}><img src={a.pic} alt={T(`صورة رد بيها ${p.name}`, `A picture ${p.name} replied with`)} loading="lazy" /></button>}
    {big && <Viewer src={a.pic} alt={T(`صورة رد بيها ${p.name}`, `A picture ${p.name} replied with`)} onClose={() => setBig(false)} />}
    <div className="card-foot"><Like a={a} onChange={onChange} mine={mine} /><Reactions a={a} onChange={onChange} /><When at={a.at} /><span className="grow" />
      {mine && onPin && <button className={'icon' + (pinned ? ' on' : '')} aria-pressed={!!pinned} onClick={() => api(pinned ? 'DELETE' : 'POST', `/answers/${a.id}/pin`, {}).then(() => { onPin(pinned ? null : a); toast(pinned ? T('الرد مبقاش مثبّت', 'Unpinned') : T('اتثبّت في أول صفحتك', 'Pinned to the top of your page')); }, e => toast(why(e)))} aria-label={pinned ? T('شيل التثبيت', 'Unpin') : T('ثبّت الرد في أول صفحتك', 'Pin to the top of your page')}><Glyph d="pin" size={21} filled={!!pinned} /></button>}
      {c?.gifts && !mine && <button className="icon" onClick={() => setGift(true)} aria-label={T('ابعت هدية', 'Send a gift')}><span aria-hidden="true" className="gift-ico">🎁</span></button>}
      <button className="icon" onClick={() => storyOf(a, p, theme)} aria-label={T('صورة للستوري', 'Picture for your story')}><Glyph d="story" size={21} /></button>
      <button className="icon" onClick={() => share(answerLink(a.id), T(`رد من ${p.name}`, `A reply from ${p.name}`))} aria-label={T('شارك الرد', 'Share this answer')}><Glyph d="share" size={21} /></button>
      <button className="icon" onClick={() => setMenu(true)} aria-label={T('اختيارات تانية', 'More options')}><Glyph d="more" size={21} /></button></div>
    {gift && <GiftSheet a={a} onClose={() => setGift(false)} />}
    {menu && <AnswerMenu a={a} name={p.name} mine={mine} pinned={pinned} onPin={onPin} onGone={onGone} onPass={onPass} onClose={() => setMenu(false)} />}
  </article>;
}

// One tap: the answer drawn as a story picture, with the page's link on it, then the phone's share sheet.
export async function storyOf(a, p, theme) {
  toast(T('بنجهّز الصورة…', 'Making the picture…'));
  try { const r = await shareCard(await drawCard({ theme: theme || a.theme || p.theme || 'yellow', title: a.text, note: a.reply, pic: a.pic, url: link(p.handle), answer: true }), answerLink(a.id)); toast(r === 'saved' ? T('الصورة نزلت عندك', 'Picture saved') : ''); }
  catch { toast(T('معرفناش نعمل الصورة. جرّب تاني.', 'Couldn’t make the picture. Try again.')); }
}

function AnswerMenu({ a, name, mine, pinned, onPin, onGone, onPass, onClose }) {
  const [step, setStep] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), c = useConfig();
  if (step === 'boost') return <BoostSheet a={a} onClose={onClose} />;
  const run = async (f, note) => { setBusy(true); setError(''); try { await f(); toast(note); onClose(); } catch (e) { setError(why(e)); } finally { setBusy(false); } };
  const url = answerLink(a.id);
  return <Sheet title={step === 'report' ? T('إيه المشكلة في الرد ده؟', 'What’s wrong with this answer?') : step === 'hide' ? T('تشيل الرد من صفحتك؟', 'Take this answer off your page?') : T('الرد ده', 'This answer')} onClose={onClose}>
    {error && <Err>{error}</Err>}
    {step === 'report' ? <><p className="fine">{T(`${name} مش هيعرف إنك بلّغت.`, `${name} won’t know you reported it.`)}</p>
      <ReportForm busy={busy} onSend={reason => run(() => api('POST', `/answers/${a.id}/report`, { reason }), T('وصلنا بلاغك وهنراجعه', 'We got your report'))} /></>
    : step === 'hide' ? <><p>{T('الرسالة هتفضل عندك في رسايلك، والرد مش هيظهر لحد غيرك. اللايكات اللي عليه هتروح.', 'The message stays in your inbox and only you will see the reply. Its likes go away.')}</p>
      <div className="actions"><button className="btn danger" disabled={busy} onClick={() => run(async () => { await api('POST', `/messages/${a.id}/unpublish`, {}); onGone?.(a); }, T('الرد اتشال من صفحتك', 'Taken off your page'))}>{T('شيله', 'Take it off')}</button><button className="btn line" onClick={() => setStep('')}>{T('سيبه', 'Keep it')}</button></div></>
    : <div className="choices">
      <button onClick={() => { onClose(); share(url, T(`رد من ${name}`, `A reply from ${name}`)); }}>{T('شارك الرد', 'Share this answer')}</button>
      <button onClick={() => copy(url).then(() => { toast(T('اللينك اتنسخ', 'Link copied')); onClose(); })}>{T('انسخ لينك الرد', 'Copy link to answer')}</button>
      <button onClick={() => { onClose(); go('/a/' + a.id); }}>{T('افتح الرد لوحده', 'Open on its own')}</button>
      {mine ? <>
        <button disabled={busy} onClick={() => run(async () => { await api(pinned ? 'DELETE' : 'POST', `/answers/${a.id}/pin`, {}); onPin?.(pinned ? null : a); }, pinned ? T('الرد مبقاش مثبّت', 'Unpinned') : T('الرد اتثبّت في أول صفحتك', 'Pinned to the top of your page'))}>{pinned ? T('شيل التثبيت', 'Unpin') : T('ثبّته في أول صفحتك', 'Pin to the top of your page')}</button>
        {c?.boosts && <button onClick={() => setStep('boost')}>{T('روّج الرد في استكشف', 'Promote in Explore')}</button>}
        <button className="red" onClick={() => setStep('hide')}>{T('شيله من صفحتك', 'Take off your page')}</button></>
        : <>{onPass && on(c, 'notInterested') && <button disabled={busy} onClick={() => run(async () => { await api('POST', `/answers/${a.id}/pass`, {}); onPass(a); }, T('مش هنعرضه عليك تاني', 'You won’t see it again'))}>{T('مش مهتم', 'Not interested')}</button>}
        <button className="red" onClick={() => setStep('report')}>{T('بلّغ عن الرد', 'Report this answer')}</button></>}
    </div>}
  </Sheet>;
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

export function ActivityBell({ me }) {
  const k = me?.activity || 0;
  return <A to="/activity" className="bell" aria-label={k ? T(`النشاط، ${k} جديد`, `Activity, ${k} new`) : T('النشاط', 'Activity')}><span className="tab-icon"><Glyph d="bell" />{k > 0 && <b className="badge">{k > 99 ? '99+' : n(k)}</b>}</span></A>;
}
function Page({ title, me, children }) {
  return <main className="social"><header className="social-top"><h1 className="big">{title}</h1><span className="top-end">{me && <ActivityBell me={me} />}<Logo height={22} /></span></header>{children}</main>;
}

// --- Home: what the people you follow answered ---
export function Feed({ me, setMe }) {
  const c = useConfig(), [feed, setFeed] = useState(), [people, setPeople] = useState(), [error, setError] = useState('');
  const load = more => api('GET', '/feed' + (more ? '?before=' + feed.next : '')).then(r => { setFeed(f => ({ ...r, items: more ? [...f.items, ...r.items] : r.items })); if (r.people) setPeople(r.people); }, e => setError(why(e)));
  useEffect(() => { load(); }, []);
  return <Page title={T('الرئيسية', 'Home')} me={me}>
    {error && <Err>{error}</Err>}
    <Questions me={me} setMe={setMe} onAnswered={() => {}} />
    {!feed && !error && <Loading />}
    {feed && !feed.items.length && <div className="empty"><Art kind="feed" /><p className="strong">{T('هنا هتلاقي ردود الناس اللي بتتابعهم أول بأول.', 'Replies from the people you follow show up here as they post them.')}</p>
      <p className="fine">{T('ابدأ بمتابعة كام حد من دول، أو دوّر على صحابك.', 'Start by following a few of these, or look for your friends.')}</p>
      {on(c, 'explore') && <A to="/explore" className="btn line">{T('دوّر على ناس', 'Find people')}</A>}</div>}
    <People title={T('ناس ممكن تعجبك', 'People you might like')} list={people} onChange={s => setPeople(p => swap(p, s, 'handle'))} />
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
    .then(r => { setData(d => ({ ...r, items: more ? [...d.items, ...r.items] : r.items })); if (r.people?.length) setPeople(r.people.filter(s => !s.following && s.handle !== me.handle)); }, e => setError(why(e)));
  useEffect(() => { setData(undefined); load(); }, [view]);
  useEffect(() => { if (q.trim().length < 2) { setFound(undefined); return; } const t = setTimeout(() => api('GET', '/search?q=' + encodeURIComponent(q.trim())).then(r => setFound(r.items), e => setError(why(e))), 300); return () => clearTimeout(t); }, [q]);
  const card = a => <Answer key={a.id} a={a} onPass={a.handle !== me.handle ? () => setData(d => ({ ...d, items: d.items.filter(x => x.id !== a.id) })) : undefined} onChange={x => setData(d => ({ ...d, items: swap(d.items, x) }))} />;
  return <Page title={T('استكشف', 'Explore')} me={me}>
    <label className="sr" htmlFor="q">{T('دوّر', 'Search')}</label>
    <input id="q" type="search" className="search" dir="auto" value={q} onChange={e => setQ(e.target.value.slice(0, 40))} placeholder={T('دوّر باسم أو يوزرنيم', 'Search by name or username')} autoComplete="off" />
    {error && <Err>{error}</Err>}
    {found ? <ul className="found">{!found.length && <li className="fine">{T('مفيش حد بالاسم ده.', 'Nobody by that name.')}</li>}{found.map(s => <li key={s.handle}><A to={'/' + s.handle} className="card-who"><Face p={s} size={48} /><span><Who p={s} /><span className="when"><bdi dir="ltr">@{s.handle}</bdi></span>{s.bio && <span className="fine bio">{s.bio}</span>}</span></A>
      <FollowButton handle={s.handle} following={s.following} onChange={f => setFound(l => swap(l, { ...s, following: f }, 'handle'))} /></li>)}</ul> : <>
      <div className="chips" role="tablist">{VIEWS.map(([k, , , l]) => <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'chip on' : 'chip'} onClick={() => setView(k)}>{T(...l)}</button>)}</div>
      {!data && !error && <Loading />}
      {data && !data.items.length && <p className="fine">{T('مفيش ردود هنا لسه. جرّب "الجديد" أو "عشوائي".', 'No replies here yet. Try Newest or Random.')}</p>}
      {/* Answers first; people to follow come after the first three. */}
      <div className="cards">{data?.items.slice(0, 3).map(card)}</div>
      {data && <><People title={T('ناس تتابعها', 'People to follow')} list={people} onChange={s => setPeople(p => swap(p, s, 'handle'))} /><div className="random-ask"><RandomAsk /></div></>}
      <div className="cards">{data?.items.slice(3).map(card)}</div>
      {view === 'random' && data ? <button className="btn line wide" onClick={() => load()}>{T('هات غيرهم', 'Show me others')}</button>
        : data?.next != null && <button className="btn line wide" onClick={() => load(true)}>{T('كمان', 'More')}</button>}</>}
  </Page>;
}

// --- your profile ---
export const pagePath = (handle, sort, next) => '/p/' + handle + (sort ? '?sort=likes' + (next ? '&page=' + next : '') : next ? '?before=' + next : '');
export function SortChips({ p, value, onPick }) {
  if (!p?.likesSort || !(p.answerCount > 1)) return null;
  return <div className="chips" role="tablist">{[['', T('الأحدث', 'Newest')], ['likes', T('الأكتر لايكات', 'Most liked')]].map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'chip on' : 'chip'} onClick={() => onPick(k)}>{l}</button>)}</div>;
}
export function Profile({ me, setMe }) {
  const c = useConfig(), [p, setP] = useState(), [error, setError] = useState(''), [edit, setEdit] = useState(false), [note, setNote] = useState(''), [sheet, setSheet] = useState(''), [sort, setSort] = useState(''), [polls, setPolls] = useState(false), hasPolls = on(c, 'polls'), onPolls = polls && hasPolls;
  const load = (more, by = sort) => api('GET', pagePath(me.handle, by, more && p.next)).then(r => setP(x => more ? { ...r, answers: [...x.answers, ...r.answers] } : r), e => setError(why(e)));
  const pick = by => { setSort(by); load(false, by); };
  useEffect(() => { load(); api('GET', '/me').then(setMe, () => {}); }, []);
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(''), 2500); return () => clearTimeout(t); } }, [note]);
  return <main className="social">
    <header className={'profile-head t-' + me.theme}>
      <div className="top"><Logo height={24} /><span className="top-end"><ActivityBell me={me} /><A to="/settings" className="btn small line">{T('الإعدادات', 'Settings')}</A></span></div>
      <Face p={me} size={96} />
      <h1 className="big name"><Who p={me} className="" />{me.plus && <span className="plus-pill">Plus</span>}</h1>
      <p className="strong"><bdi dir="ltr">@{me.handle}</bdi></p>
      {me.bio && <p dir="auto" className="bio">{me.bio}</p>}
      <Badges list={me.badges} />
      <dl className="stats">
        {on(c, 'follows') && <><div><dt>{T('متابع', 'followers')}</dt><dd>{n(me.followers)}</dd></div><div className="stat-link"><A to="/following"><dt>{T('بتتابعهم', 'following')}</dt><dd>{n(me.following)}</dd></A></div></>}
        <div><dt>{T('رد منشور', 'answers')}</dt><dd>{n(me.answers)}</dd></div>{on(c, 'likes') && (p?.likesSort && me.answers > 1 ? <div className="stat-link"><button onClick={() => { setPolls(false); pick('likes'); document.getElementById('answers')?.scrollIntoView({ behavior: 'smooth' }); }}><dt>{T('لايك', 'likes')}</dt><dd>{n(me.likes)}</dd></button></div> : <div><dt>{T('لايك', 'likes')}</dt><dd>{n(me.likes)}</dd></div>)}
      </dl>
      <div className="actions"><button className="btn" onClick={() => setEdit(true)}>{T('عدّل البروفايل', 'Edit profile')}</button>
        <button className="btn line" onClick={() => share('https://' + link(me.handle), T(`ابعتلي رسالة على TellMeToo`, 'Send me a message on TellMeToo'))}>{T('شارك صفحتك', 'Share your page')}</button></div>
      <div className="tools"><button className="btn small line" onClick={() => setSheet('qr')}><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" fill="none" stroke="currentColor" strokeWidth="2" /></svg>{T('كود QR', 'QR code')}</button>
        {on(c, 'invites') && <button className="btn small line" onClick={() => setSheet('invite')}>{T('ادعي صحابك', 'Invite friends')}</button>}</div>
    </header>
    <Visitors me={me} />
    <GiftsRow me={me} />
    {on(c, 'badges') && me.badges?.length > 0 && <details className="badge-all"><summary>{T('شاراتك والجاية', 'Your badges and the next ones')}</summary><Badges list={me.badges} all /></details>}
    {sheet === 'qr' && <QR me={me} onClose={() => setSheet('')} />}
    {sheet === 'invite' && <Invite onClose={() => setSheet('')} />}
    {me.followers > 0 && <p className="fine">{T('محدش غيرك بيشوف عدد متابعينك.', 'Only you see how many people follow you.')}</p>}
    {hasPolls ? <PageTabs polls={polls} count={p?.polls?.length} onPick={setPolls} /> : <h2 className="big sub" id="answers">{T('ردودك المنشورة', 'Your published answers')}</h2>}
    {error && <Err>{error}</Err>}
    {onPolls ? p && <Polls list={p.polls} mine onChange={l => setP(x => ({ ...x, polls: l }))} /> : <>
    <SortChips p={p} value={sort} onPick={pick} />
    {!p && !error && <Loading n={2} />}
    {p?.pinned && <div className="cards"><Answer a={p.pinned} who={me} theme={me.theme} mine pinned onPin={() => load()} onGone={() => load()} onChange={x => setP(y => ({ ...y, pinned: x }))} /></div>}
    {p && !p.answers.length && !p.pinned && <div className="empty"><Art kind="answers" /><p className="fine">{T('لما ترد على رسالة وتنشر الرد، هيظهر هنا وعلى صفحتك.', 'When you reply to a message and publish it, it shows here and on your page.')}</p></div>}
    <div className="cards">{p?.answers.map(a => <Answer key={a.id} a={a} who={me} theme={me.theme} mine onPin={() => load()} onGone={() => load()} onChange={x => setP(y => ({ ...y, answers: swap(y.answers, x) }))} />)}</div>
    {p?.next && <button className="btn line wide" onClick={() => load(true)}>{T('ردود أقدم', 'Older answers')}</button>}</>}
    {edit && <EditProfile me={me} setMe={setMe} onClose={() => setEdit(false)} onSave={() => { setEdit(false); setNote(T('اتحفظ', 'Saved')); }} />}
    {note && <p className="toast" role="status">{note}</p>}
  </main>;
}

// The one place for who you are: picture, name, page name and bio. Profile and Settings both open it.
export function EditProfile({ me, setMe, onClose, onSave }) {
  const cfg = useConfig(), min = cfg?.handle?.min || 5, max = cfg?.handle?.max || 20, days = cfg?.handle?.days || 30;
  const [name, setName] = useState(me.name), [handle, setHandle] = useState(me.handle), [bio, setBio] = useState(me.bio || ''), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [error, setError] = useState('');
  const wait = me.handleNext ? Math.max(1, Math.ceil((me.handleNext - Date.now() / 1000) / 86400)) : 0, fixed = me.handleFixed || wait > 0;
  async function change(work, done) { setBusy(true); setError(''); try { const m = await work(); setMe(m); done(m); } catch (x) { setMsg(''); setError(why(x)); } finally { setBusy(false); } }
  const save = e => { e.preventDefault(); change(() => api('PATCH', '/me', { name: name.trim(), bio: bio.trim(), ...(!fixed && handle !== me.handle ? { handle } : {}) }), onSave); };
  return <Sheet title={T('عدّل البروفايل', 'Edit profile')} onClose={onClose}><form className="fields" onSubmit={save}>
    <section className="pic-pick"><Face p={me} size={76} /><div className="pic-actions">{cfg?.pictures !== false && <label className="btn small line">{me.avatar ? T('غيّر صورتك', 'Change your picture') : T('حط صورة ليك', 'Add your picture')}<input type="file" accept="image/*" disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setMsg(T('بنرفع الصورة…', 'Uploading…')); change(() => uploadPic('avatar', f), () => setMsg(T('الصورة اتحفظت', 'Picture saved'))); }} /></label>}
      {me.avatar && <button type="button" className="btn small line" disabled={busy} onClick={() => change(() => api('PATCH', '/me', { avatar: null }), () => setMsg(T('الصورة اتشالت', 'Picture removed')))}>{T('شيل الصورة', 'Remove picture')}</button>}</div></section>
    {me.avatarHeld && <p className="held-note">{T('صورتك الجديدة بتتراجع قبل ما تظهر للناس. لحد ما تخلص، هيظهر أول حرف من اسمك.', 'Your new picture is being reviewed before people see it. Until then, your initial shows.')}</p>}
    <p className="saved" role="status">{msg}</p>
    <label htmlFor="pn">{T('اسمك (اللي بيظهر للناس)', 'Your name (what people see)')}</label><input id="pn" dir="auto" maxLength={40} value={name} onChange={e => setName(e.target.value)} />
    <label htmlFor="ph">{T('اسم الصفحة (اليوزرنيم)', 'Username')}</label>
    {fixed ? <><p><bdi dir="ltr">@{me.handle}</bdi></p><p className="fine">{me.handleFixed ? T('اسم الصفحة ده مش بيتغيّر.', 'This username can’t be changed.') : T(`تقدر تغيّره تاني بعد ${n(wait)} يوم.`, `You can change it again in ${wait} days.`)}</p></>
      : <><input id="ph" dir="ltr" maxLength={max} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={handle} onChange={e => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} />
        <p className="fine">{T(`من ${n(min)} لـ ${n(max)} حرف: إنجليزي وأرقام و _، ولازم فيه حرف. بتغيّره مرة كل ${n(days)} يوم.`, `${min} to ${max} characters: English letters, numbers and _, with at least one letter. You can change it once every ${days} days.`)}</p>
        {handle !== me.handle && <p className="fine"><strong>{T('خلي بالك: لينكك القديم هيقف، فحط الجديد مكانه في أي حتة شاركته فيها.', 'Your old link will stop working, so replace it wherever you shared it.')}</strong></p>}</>}
    <label htmlFor="pb">{T('نبذة عنك', 'About you')}</label><textarea id="pb" dir="auto" rows={3} maxLength={160} value={bio} onChange={e => setBio(e.target.value.replace(/\n/g, ' '))} placeholder={T('سطر أو اتنين، زي: بحب الكورة والقهوة', 'A line or two about you')} />
    <p className="fine">{n([...bio].length)}/160</p>
    {error && <Err>{error}</Err>}<button className="btn wide" disabled={busy || !name.trim() || handle.length < min}>{T('احفظ', 'Save')}</button></form></Sheet>;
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

// --- Activity: what happened around your answers. Counts only: likes and follows stay as private as followers. ---
export function Activity({ me, setMe }) {
  const [list, setList] = useState(), [error, setError] = useState('');
  const [news, setNews] = useState([]);
  // Notices from the TellMeToo team, newest first; opening Activity marks them read.
  useEffect(() => { api('GET', '/notices').then(r => { setNews(r.items || []); if (r.items?.[0]) api('POST', '/notices/seen', { id: r.items[0].id }).catch(() => {}); }, () => {}); }, []);
  useEffect(() => { api('GET', '/activity').then(r => { setList(r.items); if (me.activity) api('POST', '/activity/seen', {}).then(() => setMe({ ...me, activity: 0 }), () => {}); }, e => setError(why(e))); }, []);
  const line = i => i.kind === 'message'
    ? (i.n === 1 ? T('وصلتك رسالة جديدة', 'You got a new message') : T(`وصلك ${n(i.n)} رسايل جديدة`, `You got ${n(i.n)} new messages`))
    : i.kind === 'follow'
    ? (i.n === 1 ? T('حد جديد بدأ يتابعك', 'Someone new followed you') : T(`${n(i.n)} ناس جداد بدأوا يتابعوك`, `${n(i.n)} new people followed you`))
    : i.who?.length ? (i.n === 1 ? T(`لايك من ${i.who[0].name} على ردك`, `${i.who[0].name} liked your answer`) : T(`لايك من ${i.who[0].name} و${n(i.n - 1)} كمان على ردك`, `${i.who[0].name} and ${i.n - 1} more liked your answer`))
    : (i.n === 1 ? T('حد عمل لايك على ردك', 'Someone liked your answer') : T(`${n(i.n)} عملوا لايك على ردك`, `${n(i.n)} people liked your answer`));
  return <Page title={T('النشاط', 'Activity')}>
    {error && <Err>{error}</Err>}
    {!list && !error && <Loading n={2} />}
    {news.length > 0 && <ul className="news">{news.slice(0, 5).map(x => <li key={x.id} className={x.seen ? '' : 'new'}><p className="when">{T('من فريق TellMeToo', 'From the TellMeToo team')} · {ago(x.at)}</p>
      {x.title && <p className="strong" dir="auto">{x.title}</p>}<p dir="auto">{x.text}</p>{x.link && <A to={x.link} className="btn small line" onClick={() => api('POST', '/notices/opened', { id: x.id }).catch(() => {})}>{T('افتح', 'Open')}</A>}</li>)}</ul>}
    {list && !list.length && <div className="empty"><Art kind="activity" /><p className="strong">{T('لسه مفيش جديد.', 'Nothing new yet.')}</p><p className="fine">{T('لما توصلك رسالة، أو حد يعمل لايك على ردودك أو يبدأ يتابعك، هتلاقيه هنا. محدش غيرك بيشوف النشاط ده، ومحدش بيعرف مين بيتابع.', 'New messages, likes on your answers and new followers show here. Only you see this, and nobody sees who follows.')}</p>
      <A to="/" className="btn line">{T('رد على رسايلك', 'Answer your messages')}</A></div>}
    {list?.length > 0 && <ul className="activity">{list.map(i => <li key={i.kind + i.at + (i.id || '')} className={i.new ? 'new' : ''}>
      {!(i.kind === 'like' && i.who?.[0]) && <span className={'act-icon k-' + i.kind}><Glyph d={i.kind === 'follow' ? 'self' : i.kind === 'message' ? 'mail' : 'heart'} filled={i.kind !== 'message'} size={20} /></span>}
      {i.kind === 'like' && i.who?.[0] && <A to={'/' + i.who[0].handle} className="act-face" aria-label={i.who[0].name}><Face p={i.who[0]} size={40} /></A>}
      {i.kind === 'like' ? <A to={'/a/' + i.id} className="act-body"><span className="strong">{line(i)}</span><span dir="auto" className="act-q">{i.text}</span><span className="when">{ago(i.at)}</span></A>
        : i.kind === 'message' ? <A to="/" className="act-body"><span className="strong">{line(i)}</span><span className="when">{ago(i.at)}</span></A>
        : <A to="/profile" className="act-body"><span className="strong">{line(i)}</span><span className="when">{ago(i.at)}</span></A>}</li>)}</ul>}
    {list?.length > 0 && <p className="fine">{T('محدش غيرك بيشوف النشاط ده.', 'Only you see this.')}</p>}
  </Page>;
}

// --- one answer on its own page, the address people share ---
export function AnswerPage({ id }) {
  const [a, setA] = useState(), [failed, setFailed] = useState();
  useEffect(() => { api('GET', '/a/' + id).then(setA, setFailed); }, [id]);
  if (failed) return <main className="social"><div className="empty"><Art kind="answers" /><p className="strong">{failed.code === 'no_message' ? T('الرد ده مبقاش موجود.', 'This answer isn’t here any more.') : why(failed)}</p><A to="/explore" className="btn line">{T('شوف ردود تانية', 'See other answers')}</A></div></main>;
  if (!a) return <main className="social"><Loading n={1} /></main>;
  return <main className={'social one t-' + a.theme}>
    <header className="social-top"><A to="/" aria-label="TellMeToo"><Logo height={24} /></A><A to="/explore" className="btn small line">{T('استكشف', 'Explore')}</A></header>
    <div className="cards"><Answer a={a} mine={a.mine} onChange={setA} onGone={() => setFailed({ code: 'no_message' })} /></div>
    {!a.mine && <section className="one-cta"><p className="strong">{T(`عندك سؤال لـ ${a.name}؟`, `Got a question for ${a.name}?`)}</p><p className="fine">{T(`ابعتله من غير ما يعرف إنت مين.`, `Ask without them knowing who you are.`)}</p>
      <div className="actions"><A to={'/' + a.handle} className="btn">{T(`ابعت لـ ${a.name}`, `Message ${a.name}`)}</A><A to="/" className="btn line">{T('اعمل لينك ليك', 'Make your own link')}</A></div></section>}
  </main>;
}
