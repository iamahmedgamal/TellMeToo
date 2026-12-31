import { useEffect, useState } from 'react';
import { api, T, why, ago, copy, go, link, uploadPic, uploadVoice, useConfig, toast, mode, setMode, share } from './lib.mjs';
import { A, Err, Face, Logo, ReportForm, Sheet, Who, Viewer, Voice, Recorder, canRecord } from './parts.jsx';
import { Glyph, ActivityBell } from './social.jsx';
import { WeekCard, BirthdayCard, PromptLinks } from './extras.jsx';
import { GAMES } from './games.mjs';
import { drawCard, shareCard } from './card.mjs';
import { today } from './daily.mjs';

const ask = me => me.prompt || T('قولّي اللي في بالك بصراحة', 'Tell me what you really think');

export function Home({ me, setMe }) {
  const cfg = useConfig();
  const [box, setBox] = useState('inbox'), [list, setList] = useState(), [error, setError] = useState(''), [open, setOpen] = useState(), [note, setNote] = useState(''), [edit, setEdit] = useState(false), [who, setWho] = useState(''), [old, setOld] = useState(false), [filters, setFilters] = useState(false);
  // Inside the messages box: waiting for a reply (first), or already answered.
  const [state, setState] = useState('open');
  async function load(more) {
    setError('');
    try { const r = await api('GET', `/messages?box=${box}${who ? '&from=' + who : ''}${old ? '&order=old' : ''}${box === 'inbox' ? '&state=' + state : ''}${more ? '&before=' + list.next : ''}`); setList(l => ({ ...r, items: more ? [...l.items, ...r.items] : r.items })); } catch (e) { setError(why(e)); }
  }
  useEffect(() => { setList(undefined); load(); const f = () => { if (!document.hidden) load(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [box, state, who, old]);
  // A tapped notification (/?m=12) opens its message, wherever it is listed now.
  useEffect(() => {
    const id = Number(new URLSearchParams(location.search).get('m')); if (!id) return;
    history.replaceState(null, '', '/');
    const find = s => api('GET', '/messages?box=inbox&state=' + s).then(r => r.items.find(x => x.id === id) && { r, s });
    find('open').then(x => x || find('done')).then(x => { if (!x) return; setState(x.s); setList(x.r); setOpen(id); api('POST', `/messages/${id}/read`, {}).then(m => change(id, m), () => {}); }, () => {});
  }, []);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), 3000); return () => clearTimeout(t); }, [note]);
  // The list may be reloading (another tab was picked, or a notification opened an answered message): nothing to patch then.
  const change = (id, m) => setList(l => l && ({ ...l, items: m.id ? l.items.map(x => x.id === id ? m : x) : l.items.filter(x => x.id !== id) }));
  function read(m) { setOpen(m.id); if (!m.read) api('POST', `/messages/${m.id}/read`, {}).then(x => change(m.id, x), () => {}); }
  async function story() { setNote(T('بنجهّز الصورة…', 'Making the picture…')); const r = await shareCard(await drawCard({ theme: me.theme, title: ask(me), url: link(me.handle) }), 'https://' + link(me.handle)); setNote(r === 'saved' ? T('الصورة نزلت عندك', 'Picture saved') : ''); }
  const current = list?.items.find(m => m.id === open);
  // Nobody has written yet: the empty list itself carries the share buttons, so the strip above doesn't repeat them.
  const fresh = list && !list.items.length && box === 'inbox' && state === 'open' && !(me.answers > 0);
  // The folded filter button says what is chosen, so a short list never looks like missing messages.
  const filterName = [who === 'anon' ? T('مجهول', 'Anonymous') : who === 'named' ? T('بأسماء', 'With names') : '', old ? T('الأقدم الأول', 'Oldest first') : ''].filter(Boolean).join(T('، ', ', ')) || T('فلتر وترتيب', 'Filter and sort');
  return <div className="home">
    <header className={'mylink t-' + me.theme}>
      <div className="social-top"><h1 className="big">{T('رسايلي', 'Messages')}</h1><span className="top-end"><ActivityBell me={me} /><Logo height={22} /></span></div>
      <div className="link-q"><p className="strong" dir="auto">{ask(me)}</p><button className="btn small line" onClick={() => setEdit(true)}><Glyph d="pen" size={18} />{T('غيّر السؤال', 'Change the question')}</button></div>
      <p className="url" dir="ltr">{link(me.handle)}</p>
      {me.paused && <p className="strong">{T('الاستقبال متوقف. شغّله من الإعدادات.', 'You’ve paused messages. Turn them back on in settings.')}</p>}
      {!fresh && <div className="actions"><button className="btn" onClick={story}><Glyph d="story" size={20} />{T('صورة للستوري', 'Picture for your story')}</button><button className="btn line" onClick={() => copy('https://' + link(me.handle)).then(() => setNote(T('اللينك اتنسخ', 'Link copied')))}>{T('انسخ اللينك', 'Copy link')}</button></div>}
    </header>
    <main className="inbox">
      <BirthdayCard me={me} />
      <div className="chips" role="tablist">{[['open', T('مستني ردك', 'To answer') + (list?.waiting ? ` ${list.waiting}` : '')], ['done', T('رديت عليها', 'Answered')], ['starred', T('بنجمة', 'Starred') + (list?.starred ? ` ${list.starred}` : '')], ['filtered', T('المتفلتر', 'Filtered') + (list?.filtered ? ` ${list.filtered}` : '')]].map(([k, l]) =>
        { const reply = k === 'open' || k === 'done', on = reply ? box === 'inbox' && state === k : box === k; return <button key={k} role="tab" aria-selected={on} className={on ? 'chip on' : 'chip'} onClick={() => { if (reply) { setState(k); setBox('inbox'); } else setBox(k); }}>{l}</button>; })}</div>
      <div className="filter-line"><button className={'chip small' + (who || old ? ' on' : '')} aria-expanded={filters} onClick={() => setFilters(!filters)}><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>{filterName}</button></div>
      {filters && <div className="filters">{[['', T('من الكل', 'Everyone')], ['anon', T('مجهول', 'Anonymous')], ['named', T('بأسماء', 'With names')]].map(([k, l]) =>
        <button key={k} aria-pressed={who === k} className={who === k ? 'chip small on' : 'chip small'} onClick={() => setWho(k)}>{l}</button>)}
        <button className="chip small sort" aria-pressed={old} onClick={() => setOld(!old)}><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>{old ? T('الأقدم الأول', 'Oldest first') : T('الأحدث الأول', 'Newest first')}</button></div>}
      {box === 'inbox' && list?.filtered > 0 && <div className="hidden-note"><p>{T(`خبّينا ${list.filtered} رسايل ممكن تكون مؤذية أو فيها كلمات إنت مخبّيها.`, `We hid ${list.filtered} messages that may be hurtful or contain words you hid.`)}</p><button className="btn small line" onClick={() => setBox('filtered')}>{T('وريني', 'Show them')}</button></div>}
      {box === 'filtered' && <p className="fine">{T('شتايم ولينكات وأرقام وكلمات إنت مخبّيها. بتتمسح لوحدها بعد 30 يوم.', 'Insults, links, numbers and words you chose to hide. Deleted after 30 days.')}</p>}
      {error && <Err>{error} <button className="btn small line" onClick={() => load()}>{T('حمّل تاني', 'Reload')}</button></Err>}
      {list && !list.items.length && box === 'starred' && <p className="none">{T('حط نجمة على الرسايل اللي عايز ترجعلها، هتلاقيها هنا.', 'Star the messages you want to come back to and they’ll be here.')}</p>}
      {list && !list.items.length && box === 'inbox' && state === 'done' && <p className="none">{T('الرسايل اللي ترد عليها هتلاقيها هنا.', 'Messages you answer move here.')}</p>}
      {list && !list.items.length && box === 'inbox' && state === 'open' && me.answers > 0 && <p className="none">{T('مفيش حاجة مستنية ردك.', 'Nothing is waiting for your reply.')}</p>}
      {list && !list.items.length && box === 'inbox' && state === 'open' && !(me.answers > 0) && <p className="none">{T('لسه مفيش رسايل. حط اللينك في الستوري أو البايو، وأول رسالة هتظهر هنا.', 'No messages yet. Put your link in your story or bio and the first one will show up here.')}</p>}
      {fresh && <div className="actions share-now"><button className="btn" onClick={story}><Glyph d="story" size={20} />{T('شاركه في الستوري', 'Share it to your story')}</button><button className="btn line" onClick={() => share('https://' + link(me.handle), T('ابعتلي رسالة على TellMeToo', 'Send me a message on TellMeToo'))}>{T('ابعت اللينك', 'Send the link')}</button></div>}
      <ul className="msgs">{list?.items.map(m => <li key={m.id} className={m.read ? '' : 'new'}><button onClick={() => read(m)}>{m.self && <span className="from self-tag">{T('سؤال سألته لنفسك', 'You asked yourself')}</span>}{m.prompt && <span className="from prompt-tag">{T('من لينك: ', 'Via link: ')}<bdi>{m.prompt.text}</bdi></span>}{m.from && <span className="from"><Face p={m.from} size={22} /><Who p={m.from} /></span>}<span dir="auto" className="words">{m.text}</span><span className="when">{m.star && <span className="star" aria-label={T('بنجمة', 'Starred')}>★</span>}{!m.read && <b>{T('جديدة', 'New')}</b>} {ago(m.at)}{m.reply && (m.public ? T('، رديت ونشرت', ', published') : T('، رديت', ', replied'))}</span></button></li>)}</ul>
      {list?.next && <button className="btn line wide" onClick={() => load(true)}>{T('رسايل أقدم', 'Older messages')}</button>}
      <Bell />
      <div className="below">
        <PromptLinks me={me} />
        <WeekCard me={me} setMe={setMe} />
        {cfg?.follows === false && <Questions me={me} setMe={setMe} onAnswered={() => { if (box === 'inbox') load(); }} />}
      </div>
    </main>
    {current && <Message key={current.id} m={current} me={me} onClose={() => { setOpen(null); if (box === 'inbox' && !!(current.reply || current.pic) !== (state === 'done')) load(); }} onChange={x => { change(current.id, x); if (!x.id || x.filtered !== current.filtered || (box === 'starred' && !x.star)) { setOpen(null); load(); } }} />}
    {me.welcome && <Welcome me={me} setMe={setMe} onStory={story} />}
    {edit && <Question me={me} onClose={() => setEdit(false)} onSave={x => { setMe(x); setEdit(false); }} />}
    {note && <p className="toast" role="status">{note}</p>}
  </div>;
}

// The question on your page: write your own, or pick a ready card, which brings its own colour.
function Question({ me, onClose, onSave }) {
  const c = useConfig(), [text, setText] = useState(me.prompt), [theme, setTheme] = useState(me.theme), [error, setError] = useState('');
  const allowed = g => !c?.themes || c.themes.includes(g.theme);
  return <Sheet title={T('السؤال اللي الناس هتشوفه', 'The question people will see')} onClose={onClose}><form className="fields" onSubmit={e => { e.preventDefault(); api('PATCH', '/me', { prompt: text, ...(theme !== me.theme ? { theme } : {}) }).then(onSave, x => setError(why(x))); }}>
    <textarea aria-label={T('السؤال', 'Question')} rows={2} maxLength={100} dir="auto" value={text} onChange={e => setText(e.target.value.replace(/\n/g, ' '))} />
    {c?.question && <Daily text={text} onPick={setText} />}
    {c?.cards !== false && <><h3 className="games-title">{T('أو اختار كارت جاهز', 'Or pick a ready card')}</h3>
    <div className="games">{GAMES.filter(allowed).map(g => { const q = T(...g.ask); return <button type="button" key={g.id} className={'game t-' + g.theme + (text === q ? ' on' : '')} aria-pressed={text === q} onClick={() => { setText(q); setTheme(g.theme); }}>
      <span className="game-name">{T(g.ar, g.en)}</span><span className="game-q" dir="auto">{q}</span></button>; })}</div></>}
    {theme !== me.theme && <p className="fine">{T('الكارت ده هيغيّر لون صفحتك كمان.', 'This card changes your page colour too.')}</p>}
    {error && <Err>{error}</Err>}<button className="btn wide">{T('احفظ السؤال', 'Save question')}</button></form></Sheet>;
}

function Message({ m, me, onClose, onChange }) {
  const c = useConfig(), pictures = c?.pictures, voiceOn = c?.voice !== false && canRecord() && (me.plus || c?.plusSale === true), limit = c?.voiceSeconds || 30;
  const [voice, setVoice] = useState(m.voice ? { url: m.voice, secs: m.secs } : null), [recording, setRecording] = useState(false);
  async function recorded(r) { setRecording(false); setBusy(true); setError(''); try { setVoice(await uploadVoice(r)); } catch (x) { setError(why(x)); } finally { setBusy(false); } }
  const [text, setText] = useState(m.reply || ''), [editing, setEditing] = useState(!m.reply && !m.pic), [busy, setBusy] = useState(false), [error, setError] = useState(''), [more, setMore] = useState('');
  // A reply picture: what's already on the reply, or a new one uploaded here and attached when the reply is sent.
  const [pic, setPic] = useState(m.pic ? { url: m.pic } : null);
  async function pick(e) { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); setError(''); try { setPic(await uploadPic('reply', f)); } catch (x) { setError(why(x)); } finally { setBusy(false); } }
  const send = pub => act('reply', { text, public: pub, ...(pic?.pic ? { pic: pic.pic } : !pic && m.pic ? { pic: null } : {}), ...(voice?.voice ? { voice: voice.voice } : !voice && m.voice ? { voice: null } : {}) });
  const ready = text.trim() || pic || voice;
  async function act(name, body = {}) { setBusy(true); setError(''); try { const r = await api('POST', `/messages/${m.id}/${name}`, body); if (name === 'reply') setEditing(false); onChange(r); } catch (e) { setError(why(e)); } finally { setBusy(false); } }
  const picture = async () => { await shareCard(await drawCard({ theme: me.theme, title: m.text, note: m.reply, pic: m.pic, url: link(me.handle), answer: true }), 'https://' + link(me.handle)); };
  const [big, setBig] = useState(false);
  return <Sheet title={T(`وصلتك ${ago(m.at)}`, `Received ${ago(m.at)}`)} onClose={onClose}>
    {m.self ? <p className="fine anon">{T('سؤال سألته لنفسك. ردك هيبان كأن حد سألهولك.', 'You asked yourself this. Your reply shows like any other answer.')}</p> : m.from ? <A to={'/' + m.from.handle} className="from-line"><Face p={m.from} size={32} /><span>{T('من ', 'From ')}<Who p={m.from} /></span><b aria-hidden="true">›</b></A> : <p className="fine anon">{T('من حد مش معروف', 'From someone anonymous')}</p>}
    <p className="note" dir="auto">{m.text}</p>
    {editing ? <><label className="sr" htmlFor="rep">{T('ردك', 'Your reply')}</label><textarea id="rep" rows={3} dir={text ? 'auto' : undefined} maxLength={500} value={text} onChange={e => setText(e.target.value)} placeholder={T('اكتب ردك…', 'Write your reply…')} />
      <div className="attach">{pic ? <><img src={pic.url} alt={T('الصورة اللي هترد بيها', 'The picture you’re replying with')} /><button className="btn small line" onClick={() => setPic(null)}>{T('شيل الصورة', 'Remove picture')}</button></>
        : pictures === false ? null : <label className="btn small line pic-pick"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="glyph"><path d="M3.5 5.5h17v13h-17zM3.5 15.5l5-5 4 4 3-3 5 5M15.5 8.5h.01" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /></svg>{T('رد بصورة', 'Reply with a picture')}<input type="file" accept="image/*" onChange={pick} disabled={busy} /></label>}
        {voiceOn && !voice && !recording && <button className="btn small line" disabled={busy} onClick={() => me.plus ? setRecording(true) : toast(T('الرد بالصوت لمشتركين Plus.', 'Voice replies are part of Plus.'))}><Glyph d="mic" size={18} />{T('رد بصوتك', 'Reply with your voice')}{!me.plus && <span className="plus-pill">Plus</span>}</button>}</div>
      {recording && <Recorder limit={limit} onDone={recorded} onError={e => { setRecording(false); setError(e); }} />}
      {voice && <div className="attach"><Voice src={voice.url} secs={voice.secs} /><button className="btn small line" onClick={() => setVoice(null)}>{T('شيل التسجيل', 'Remove recording')}</button></div>}
      <div className="actions"><button className="btn" disabled={busy || !ready} onClick={() => send(true)}>{T('انشر الرد', 'Publish reply')}</button><button className="btn line" disabled={busy || !ready} onClick={() => send(false)}>{T('رد خاص', 'Reply privately')}</button></div>
      <p className="fine">{T('المنشور بيظهر على صفحتك مع الرسالة. الخاص بيشوفه اللي بعت بس.', 'Published replies appear on your page with the message. Private ones are seen only by whoever sent it.')}</p></>
      : <>{m.reply && <p className="reply" dir="auto">{m.reply}</p>}{m.voice && <Voice src={m.voice} secs={m.secs} />}{m.pic && <button className="pic" onClick={() => setBig(true)} aria-label={T('كبّر الصورة', 'Open the picture')}><img className="note-pic" src={m.pic} alt={T('الصورة اللي رديت بيها', 'The picture you replied with')} /></button>}{big && <Viewer src={m.pic} alt={T('الصورة اللي رديت بيها', 'The picture you replied with')} onClose={() => setBig(false)} />}<p className="fine">{m.public ? T('منشور على صفحتك', 'Published on your page') : T('رد خاص', 'Private reply')}</p>
      <div className="actions"><button className="btn" onClick={picture}>{T('صورة للستوري', 'Picture for your story')}</button><button className="btn line" onClick={() => setEditing(true)}>{T('عدّل الرد', 'Edit reply')}</button></div></>}
    {error && <Err>{error}</Err>}
    <div className="msg-tools"><button className={'btn small line' + (m.star ? ' on' : '')} disabled={busy} onClick={() => act(m.star ? 'unstar' : 'star')}>{m.star ? '★ ' + T('شيل النجمة', 'Unstar') : '☆ ' + T('حط نجمة', 'Star')}</button>{m.filtered && <button className="btn small line" onClick={() => act('keep')}>{T('انقلها لرسايلك', 'Move to messages')}</button>}<button className="btn small line" onClick={() => setMore('delete')}>{T('امسح', 'Delete')}</button>{!m.self && <><button className="btn small line warn" onClick={() => setMore('block')}>{m.from ? T(`احظر ${m.from.name}`, `Block ${m.from.name}`) : T('احظر اللي بعت', 'Block sender')}</button><button className="btn small line warn" onClick={() => setMore('report')}>{T('بلّغ', 'Report')}</button></>}</div>
    {more === 'delete' && <Sure q={T('الرسالة هتتمسح نهائي.', 'The message will be gone for good.')} yes={T('امسح الرسالة', 'Delete message')} go={() => act('delete')} />}
    {more === 'block' && <Sure q={T('كل رسايله هتتمسح ومش هيعرف يبعتلك من جهازه تاني. مش هنقوله.', 'All their messages will be deleted and their device can’t write to you again. They won’t be told.')} yes={T('احظر', 'Block')} go={() => act('block')} />}
    {more === 'report' && <><p>{T('هنراجع الرسالة، وهتختفي من عندك واللي بعتها هيتحظر.', 'We’ll review it. It disappears from your inbox and the sender is blocked.')}</p><ReportForm busy={busy} onSend={reason => act('report', { reason })} /></>}
  </Sheet>;
}
// A question you ask yourself, to answer on your page as if someone had asked it.
function AskSelf({ onClose, onDone }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const send = () => { setBusy(true); setError(''); api('POST', '/me/ask', { text }).then(onDone, e => { setError(why(e)); setBusy(false); }); };
  return <Sheet title={T('اسأل نفسك', 'Ask yourself')} onClose={onClose}>
    <p className="fine">{T('عندك حاجة نفسك تقولها؟ اكتب السؤال، وبعدها رد عليه وانشره زي أي سؤال وصلك.', 'Something you want to talk about? Write the question, then answer it and publish it like any other.')}</p>
    <form className="fields" onSubmit={e => { e.preventDefault(); send(); }}>
      <textarea aria-label={T('السؤال', 'Question')} rows={3} maxLength={500} dir="auto" value={text} onChange={e => setText(e.target.value)} placeholder={T('مثلًا: إيه أكتر حاجة اتعلمتها السنة دي؟', 'e.g. What did you learn most this year?')} autoFocus />
      {error && <Err>{error}</Err>}
      <button className="btn wide" disabled={busy || !text.trim()}>{T('اسأل وجاوب', 'Ask and answer')}</button></form></Sheet>;
}

// Three steps the first time someone signs up: what the link is, how people write, and sharing it.
function Welcome({ me, setMe, onStory }) {
  const [step, setStep] = useState(0), [look, setLook] = useState(mode() === 'dark' ? 'dark' : 'light'), url = 'https://' + link(me.handle);
  const pickLook = k => { setLook(k); setMode(k); };
  const done = () => api('PATCH', '/me', { welcomed: true }).then(setMe, () => setMe({ ...me, welcome: undefined }));
  const steps = [
    [T(`أهلًا يا ${me.name}`, `Welcome, ${me.name}`), T('الأول، تحب التطبيق شكله إيه؟ تقدر تغيّره من الإعدادات في أي وقت.', 'First, how do you like it? You can change this in settings any time.'),
      <div className="looks">{[['light', T('فاتح', 'Light')], ['dark', T('غامق', 'Dark')]].map(([k, l]) => <button key={k} className={'look-pick look-' + k + (look === k ? ' on' : '')} aria-pressed={look === k} onClick={() => pickLook(k)}>
        <span className="look-shot" aria-hidden="true"><i className="ls-head" /><i className="ls-slip" /><i className="ls-line" /><i className="ls-line short" /><i className="ls-btn" /></span><span>{l}</span></button>)}</div>],
    [T('ده لينكك', 'This is your link'), T('ده لينكك. أي حد يفتحه يقدر يكتبلك.', 'This is your link. Anyone who opens it can write to you.'), <p className="welcome-link" dir="ltr">{link(me.handle)}</p>],
    [T('من غير اسم، أو باسمه', 'Anonymous, or with a name'), T('اللي يكتبلك يختار يفضل مجهول أو يظهر باسمه. ولو عايز رسايل بأسماء بس، اقفل المجهول من الإعدادات.', 'People choose to stay anonymous or show their name. Want names only? Turn off anonymous messages in settings.'), <div className="welcome-slips" aria-hidden="true"><p className="slip t-yellow">{T('مين انت؟', 'Who are you?')}</p><p className="slip t-pink">{T('بحب ضحكتك', 'I love your laugh')}</p></div>],
    [T('حطه في الستوري', 'Put it in your story'), T('الصورة جاهزة بلونك وسؤالك. أول رسالة هتوصلك هنا.', 'The picture is ready with your colour and question. Your first message lands here.'), <div className="actions"><button className="btn" onClick={onStory}><Glyph d="story" size={20} />{T('صورة للستوري', 'Picture for your story')}</button><button className="btn line" onClick={() => copy(url).then(() => toast(T('اللينك اتنسخ', 'Link copied')))}>{T('انسخ اللينك', 'Copy link')}</button></div>],
  ];
  const [title, body, extra] = steps[step];
  return <div className={'welcome t-' + me.theme} role="dialog" aria-modal="true" aria-label={title}>
    <div className="welcome-card" key={step}>
      <div className="dots" aria-hidden="true">{steps.map((_, i) => <i key={i} className={i === step ? 'on' : ''} />)}</div>
      <Logo height={28} />
      <h2 className="big">{title}</h2><p>{body}</p>{extra}
      <div className="welcome-foot">{step < steps.length - 1 ? <><button className="btn small line" onClick={() => setStep(steps.length - 1)}>{T('تخطّي', 'Skip')}</button><button className="btn" onClick={() => setStep(step + 1)}>{T('التالي', 'Next')}</button></> : <button className="btn wide" onClick={done}>{T('يلا نبدأ', 'Let’s go')}</button>}</div>
    </div></div>;
}

// Questions TellMeToo picked for you: your own random ones, one more each day. Unanswered ones wait here.
export function Questions({ me, setMe, onAnswered }) {
  const c = useConfig(), [selfAsk, setSelfAsk] = useState(false), [items, setItems] = useState(), [open, setOpen] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => { api('GET', '/questions').then(r => setItems(r.items), () => setItems([])); }, []);
  if (c?.daily === false || !items) return null;
  const more = () => { setBusy(true); api('POST', '/questions/more', {}).then(r => setItems(l => [r.item, ...l]), e => toast(e.code === 'no_question' ? T('خلّصت كل الأسئلة النهارده. ارجع بكرة.', 'That’s all for today. Come back tomorrow.') : why(e))).finally(() => setBusy(false)); };
  const skip = q => api('POST', `/questions/${q.id}/skip`, {}).then(() => setItems(l => l.filter(x => x.id !== q.id)), e => toast(why(e)));
  return <section className="qday">
    <div className="qday-head"><h2>{T('أسئلة ليك', 'Questions for you')}</h2>{me.streak > 0 && <span className="streak" title={T('أيام ورا بعض رديت فيها', 'Days in a row you answered')}><Glyph d="flame" size={18} filled />{T(me.streak === 1 ? 'يوم واحد' : `${me.streak} أيام ورا بعض`, me.streak === 1 ? '1 day' : `${me.streak} days in a row`)}</span>}</div>
    {!items.length ? <p className="fine">{T('جاوبت كل أسئلتك. دوس "سؤال تاني" لو عايز كمان.', 'You’ve answered them all. Tap “Another question” for more.')}</p>
      : <div className="qday-list">{items.map((q, i) => <article key={q.id} className={'qcard t-' + ['yellow', 'pink', 'blue', 'green', 'red'][q.id % 5]}>
        <span className="qcard-when">{i === 0 && Date.now() / 1000 - q.at < 86400 ? T('سؤال النهارده', 'Today’s question') : ago(q.at)}</span>
        <p className="qcard-q" dir="auto">{T(q.ar, q.en)}</p>
        <div className="qcard-foot"><button className="btn small" onClick={() => setOpen(q)}>{T('جاوب', 'Answer')}</button><button className="btn small line" onClick={() => skip(q)}>{T('تخطّي', 'Skip')}</button></div></article>)}</div>}
    <div className="qday-more"><button className="btn small line" disabled={busy} onClick={more}>{T('سؤال تاني', 'Another question')}</button>{c?.selfAsk !== false && <button className="btn small line" onClick={() => setSelfAsk(true)}><Glyph d="ask" size={18} />{T('اسأل نفسك', 'Ask yourself')}</button>}</div>
    {selfAsk && <AskSelf onClose={() => setSelfAsk(false)} onDone={m => { setSelfAsk(false); go('/?m=' + m.id); }} />}
    {open && <QAnswer q={open} onClose={() => setOpen(null)} onDone={m => { setItems(l => l.filter(x => x.id !== open.id)); setOpen(null); api('GET', '/me').then(setMe, () => {}); onAnswered(m); }} />}
  </section>;
}
function QAnswer({ q, onClose, onDone }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), lang = T('ar', 'en');
  const key = 'draft-q' + q.id;
  useEffect(() => { try { setText(localStorage.getItem(key) || ''); } catch {} }, []);
  const write = v => { setText(v); try { v ? localStorage.setItem(key, v) : localStorage.removeItem(key); } catch {} };
  const send = pub => { setBusy(true); setError(''); api('POST', `/questions/${q.id}/answer`, { lang, text, public: pub }).then(m => { try { localStorage.removeItem(key); } catch {} toast(pub ? T('اتنشر على صفحتك', 'Published on your page') : T('اتحفظ عندك', 'Saved')); onDone(m); }, e => { setError(why(e)); setBusy(false); }); };
  return <Sheet title={T('سؤال من TellMeToo', 'A question from TellMeToo')} onClose={onClose}>
    <p className="note" dir="auto">{T(q.ar, q.en)}</p>
    <textarea aria-label={T('ردك', 'Your reply')} rows={3} maxLength={500} dir="auto" value={text} onChange={e => write(e.target.value)} placeholder={T('اكتب ردك…', 'Write your reply…')} autoFocus />
    {error && <Err>{error}</Err>}
    <div className="actions"><button className="btn" disabled={busy || !text.trim()} onClick={() => send(true)}>{T('انشر الرد', 'Publish reply')}</button><button className="btn line" disabled={busy || !text.trim()} onClick={() => send(false)}>{T('احفظه لنفسي', 'Keep it private')}</button></div>
    <p className="fine">{T('ردك بيحسب في أيامك ورا بعض.', 'Answering counts towards your streak.')}</p>
  </Sheet>;
}

const Sure = ({ q, yes, go }) => <div className="sure"><p>{q}</p><button className="btn danger" onClick={go}>{yes}</button></div>;

export async function pushState() { if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null; const { push } = await api('GET', '/config'); if (!push || Notification.permission === 'denied') return null; const reg = await navigator.serviceWorker.ready; return { key: push, reg, sub: await reg.pushManager.getSubscription() }; }
// mine: also wake this browser for the signed-in person's own messages. A sender asking about a reply does not.
export async function pushOn(s, mine = true) { if (await Notification.requestPermission() !== 'granted') return null; const sub = await s.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: s.key }); if (mine) await api('POST', '/push', { endpoint: sub.endpoint }); return sub; }
function Bell() {
  const [s, setS] = useState(); useEffect(() => { pushState().then(setS, () => {}); }, []);
  if (!s || s.sub) return null;
  return <p className="bell">{T('تحب نبّهك لما توصلك رسالة؟', 'Want to know when a message arrives?')} <button className="btn small line" onClick={() => pushOn(s).then(sub => setS({ ...s, sub: sub || true }), () => setS(null))}>{T('شغّل الإشعارات', 'Turn on notifications')}</button></p>;
}

// The question of the day, from TellMeToo. Hidden once it is already the one written.
function Daily({ text, onPick }) {
  const c = useConfig(), q = c?.question ? T(c.question.ar || c.question.en, c.question.en || c.question.ar) : T(...today());
  if (text === q) return null;
  return <p className="daily"><span className="when">{T('سؤال النهارده من TellMeToo', 'Today’s question from TellMeToo')}</span><br /><bdi dir="auto">{q}</bdi> <button type="button" className="btn small line" onClick={() => onPick(q)}>{T('خليه سؤالي', 'Use it')}</button></p>;
}
