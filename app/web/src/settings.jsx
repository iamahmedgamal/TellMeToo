import { useEffect, useState } from 'react';
import { api, T, why, go, ago, mode, setMode, textSize, setTextSize, useConfig, setActing } from './lib.mjs';
import { COLORS } from './card.mjs';
import { A, Err, Face, LangSwitch } from './parts.jsx';
import { pushState, pushOn } from './home.jsx';
import { StoryLooks, Birthday } from './extras.jsx';
import { EditProfile } from './social.jsx';

// Settings open on a short list; each part has its own address (/settings/privacy), so Back works.
export function Settings({ me, setMe, part }) {
  const cfgAll = useConfig(), cfgThemes = cfgAll?.themes;
  const [edit, setEdit] = useState(false), [words, setWords] = useState(me.hiddenWords.join('\n')), [msg, setMsg] = useState(''), [error, setError] = useState(''), [bye, setBye] = useState(), [push, setPush] = useState(), [look, setLook] = useState(mode());
  useEffect(() => { pushState().then(setPush, () => {}); }, []);
  const save = body => { setError(''); setMsg(''); return api('PATCH', '/me', body).then(x => { setMe(x); setMsg(T('اتحفظ', 'Saved')); }, e => setError(why(e))); };
  const colors = { yellow: T('أصفر', 'Yellow'), red: T('أحمر', 'Red'), green: T('أخضر', 'Green'), blue: T('أزرق', 'Blue'), pink: T('بمبي', 'Pink') };
  async function togglePush() { try { if (push.sub) { await api('DELETE', '/push', { endpoint: push.sub.endpoint }); await push.sub.unsubscribe(); setPush({ ...push, sub: null }); } else setPush({ ...push, sub: await pushOn(push) }); } catch (e) { setError(why(e)); } }
  async function out() { try { await api('POST', '/logout', { endpoint: push?.sub?.endpoint }); setMe(null); go('/'); } catch (e) { setError(why(e)); } }
  async function download() { try { const d = await api('GET', '/me/export'), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = 'tellmetoo.json'; a.click(); } catch (e) { setError(why(e)); } }
  const parts = { account: T('حسابك', 'Your account'), privacy: T('الخصوصية والأمان', 'Privacy and safety'), notifications: T('الإشعارات', 'Notifications'), look: T('الشكل', 'Appearance'), help: T('المساعدة وعن التطبيق', 'Help and about') };
  if (part && !parts[part]) part = undefined;
  const row = (k, hint) => <A to={'/settings/' + k} className="row-link"><span>{parts[k]}<small className="fine">{hint}</small></span></A>;
  return <main className="plain"><A to={part ? '/settings' : '/profile'} className="btn small line">{T('رجوع', 'Back')}</A><h1>{part ? parts[part] : T('الإعدادات', 'Settings')}</h1>
    {!part && me.actAs && <div className="act-as"><p><strong>{me.acting ? T('إنت بتستخدم حساب TellMeToo الرسمي', 'You’re using TellMeToo’s official account') : T('تقدر تستخدم حساب TellMeToo الرسمي', 'You can use TellMeToo’s official account')}</strong><br /><span className="fine">{T('كل اللي تعمله هيبان إنه من الحساب الرسمي، لحد ما ترجع لحسابك.', 'Everything you do shows as the official account until you switch back.')}</span></p>
      <button className="btn small" onClick={() => { setActing(!me.acting); setMe(undefined); go('/'); }}>{me.acting ? T('ارجع لحسابي', 'Back to my account') : T('استخدم الحساب الرسمي', 'Use the official account')}</button></div>}
    <p className="saved" role="status">{msg}</p>{error && <Err>{error}</Err>}
    {part === 'account' && <>
    <section className="pic-pick"><Face p={me} size={64} /><p><strong dir="auto">{me.name}</strong><br /><bdi dir="ltr" className="fine">@{me.handle}</bdi></p></section>
    <button type="button" className="btn line wide" onClick={() => setEdit(true)}>{T('عدّل الصورة والاسم واليوزرنيم', 'Edit picture, name and username')}</button>
    {edit && <EditProfile me={me} setMe={setMe} onClose={() => setEdit(false)} onSave={() => { setEdit(false); setMsg(T('اتحفظ', 'Saved')); }} />}
    <fieldset><legend>{T('لون صفحتك', 'Your page colour')}</legend><div className="swatches">{Object.entries(colors).filter(([k]) => !cfgThemes || cfgThemes.includes(k) || me.theme === k).map(([k, l]) => <label key={k} style={{ '--c': COLORS[k] }}><input type="radio" name="theme" checked={me.theme === k} onChange={() => save({ theme: k })} /><span>{l}</span></label>)}</div></fieldset>
    <Birthday me={me} save={save} />
    <section>{bye === undefined ? <button className="btn line wide warn" onClick={() => setBye('')}>{T('امسح حسابك', 'Delete your account')}</button> : <form className="fields" onSubmit={e => { e.preventDefault(); api('DELETE', '/me', { confirm: bye }).then(() => { setMe(null); go('/'); }, x => setError(why(x))); }}><label htmlFor="d">{T(`كل رسايلك وردودك هتتمسح ومش هترجع. اكتب ${me.handle} عشان تأكد.`, `All your messages and replies will be deleted for good. Type ${me.handle} to confirm.`)}</label><input id="d" dir="ltr" autoComplete="off" value={bye} onChange={e => setBye(e.target.value)} /><button className="btn danger" disabled={bye !== me.handle}>{T('امسح الحساب', 'Delete account')}</button></form>}</section>
    </>}
    {part === 'privacy' && <>
    <fieldset><legend>{T('مين يقدر يكتبلك', 'Who can write to you')}</legend>
      {[[false, T('أي حد، مجهول أو باسمه', 'Anyone, anonymous or with their name')], [true, T('اللي يكتب باسمه بس', 'Only people who show their name')]].map(([k, l]) => <label key={String(k)} className="switch"><input type="radio" name="named" checked={!!me.namedOnly === k} onChange={() => save({ namedOnly: k })} /><span>{l}</span></label>)}
      <p className="fine">{me.namedOnly ? T('اللي عايز يكتبلك لازم يدخل بحسابه، واسمه هيظهر عندك.', 'People have to sign in to write to you, and you’ll see who they are.') : T('كل واحد بيختار يظهر اسمه أو يفضل مجهول.', 'Each person chooses to show their name or stay anonymous.')}</p></fieldset>
    {cfgAll?.likesSort !== false && cfgAll?.likes !== false && <label className="switch"><input type="checkbox" checked={me.likesSort !== false} onChange={e => save({ likesSort: e.target.checked })} /><span>{T('الناس تقدر ترتّب ردودك بعدد اللايكات', 'Visitors can sort your answers by likes')}</span></label>}
    {cfgAll?.hiddenWords !== false && <form className="fields" onSubmit={e => { e.preventDefault(); save({ hiddenWords: words.split(/[\n,،]/).map(s => s.trim()).filter(Boolean) }); }}><label htmlFor="w">{T('كلمات مش عايز تشوفها', 'Words you don’t want to see')}</label><p className="fine">{T('أي رسالة فيها كلمة منهم هتروح للمتفلتر. كلمة في كل سطر.', 'Messages containing any of these go to Filtered. One per line.')}</p><textarea id="w" rows={4} dir="auto" value={words} onChange={e => setWords(e.target.value)} /><button className="btn line">{T('احفظ الكلمات', 'Save words')}</button></form>}
    <nav className="row-links"><button className="row-link" onClick={download}>{T('نزّل بياناتك', 'Download your data')}</button></nav>
    </>}
    {part === 'notifications' && <>
    <section>{me.paused && <label className="switch"><input type="checkbox" checked={!me.paused} onChange={e => save({ paused: !e.target.checked })} /><span>{T('استقبال رسايل جديدة', 'Accept new messages')}</span></label>}
      {push && <label className="switch"><input type="checkbox" checked={!!push.sub} onChange={togglePush} /><span>{T('إشعار لما توصل رسالة', 'Notify me about new messages')}</span></label>}</section>
    </>}
    {part === 'look' && <>
    <fieldset><legend>{T('شكل التطبيق عندك', 'How the app looks to you')}</legend>{[['auto', T('زي إعدادات الجهاز', 'Same as your device')], ['light', T('فاتح', 'Light')], ['dark', T('غامق', 'Dark')]].map(([k, l]) => <label key={k} className="switch"><input type="radio" name="look" checked={look === k} onChange={() => { setMode(k); setLook(k); }} /><span>{l}</span></label>)}</fieldset>
    <TextSize />
    <StoryLooks me={me} />
    </>}
    {part === 'help' && <>
    <nav className="row-links">{useConfig()?.support !== false && <A to="/support" className="row-link">{T('كلّم فريق TellMeToo', 'Talk to the TellMeToo team')}{me.support > 0 && <b className="badge">{me.support}</b>}</A>}<LangSwitch row /><A to="/terms" className="row-link">{T('القواعد', 'Rules')}</A><A to="/privacy" className="row-link">{T('الخصوصية', 'Privacy')}</A>{me.admin && <A to="/admin" className="row-link">{T('البلاغات', 'Reports')}</A>}</nav>
    </>}
    {!part && <><nav className="row-links settings-list">
      <A to="/settings/account" className="row-link who"><Face p={me} size={52} /><span><span dir="auto">{me.name}</span><small className="fine">{T('الصورة والاسم ولون صفحتك', 'Picture, name and page colour')}</small></span></A>
      {row('privacy', me.namedOnly ? T('رسايل بأسماء بس', 'Named messages only') : T('أي حد يقدر يكتبلك', 'Anyone can write to you'))}
      {(me.paused || push) && row('notifications', push?.sub ? T('شغالة', 'On') : T('مقفولة', 'Off'))}
      {row('look', T('فاتح أو غامق، حجم الكلام، صورة الستوري', 'Light or dark, text size, story picture'))}
      {row('help', T('كلّمنا، اللغة، القواعد', 'Contact us, language, rules'))}</nav>
    <button className="btn line wide" onClick={out}>{T('اخرج من حسابك', 'Sign out')}</button></>}
  </main>;
}

export function Reports() {
  const [list, setList] = useState(), [error, setError] = useState('');
  const load = () => api('GET', '/admin/reports').then(r => setList(r.items), e => setError(why(e))); useEffect(() => { load(); }, []);
  const decide = (id, decision) => api('POST', '/admin/reports/' + id, { decision }).then(load, e => setError(why(e)));
  return <main className="plain"><A to="/" className="btn small line">{T('رجوع لرسايلك', 'Back to your messages')}</A><h1>{T('البلاغات', 'Reports')}</h1>{error && <Err>{error}</Err>}{list && !list.length && <p>{T('مفيش بلاغات مفتوحة.', 'No open reports.')}</p>}
    <ul className="msgs">{list?.map(r => <li key={r.id}><p dir="auto">{r.text}</p><p className="when">{r.kind === 'page' ? T('صفحة', 'Page') : T('رسالة لـ', 'Message to')} {r.handle}، {r.reason}، {ago(r.at)}</p><div className="actions"><button className="btn danger" onClick={() => decide(r.id, 'ban')}>{r.kind === 'page' ? T('وقّف الحساب', 'Suspend account') : T('امنع المرسل', 'Ban sender')}</button><button className="btn line" onClick={() => decide(r.id, 'dismiss')}>{T('مفيش مخالفة', 'No violation')}</button></div></li>)}</ul></main>;
}

function TextSize() {
  const [z, setZ] = useState(textSize());
  return <fieldset><legend>{T('حجم الكلام', 'Text size')}</legend><div className="sizes">{[['small', T('صغير', 'Small'), 15], ['normal', T('عادي', 'Normal'), 17], ['large', T('كبير', 'Large'), 20]].map(([k, l, px]) =>
    <label key={k} className={z === k ? 'on' : ''}><input type="radio" name="size" checked={z === k} onChange={() => { setTextSize(k); setZ(k); }} /><span style={{ fontSize: px + 'px' }}>{T('أ', 'A')}</span><small>{l}</small></label>)}</div></fieldset>;
}
