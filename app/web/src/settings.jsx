import { useEffect, useState } from 'react';
import { api, T, why, go, ago, mode, setMode, textSize, setTextSize, uploadPic, useConfig, setActing } from './lib.mjs';
import { COLORS } from './card.mjs';
import { A, Err, Face, LangSwitch } from './parts.jsx';
import { pushState, pushOn } from './home.jsx';
import { StoryLooks, Birthday } from './extras.jsx';

export function Settings({ me, setMe }) {
  const cfgAll = useConfig(), pictures = cfgAll?.pictures, cfgThemes = cfgAll?.themes;
  const [name, setName] = useState(me.name), [words, setWords] = useState(me.hiddenWords.join('\n')), [msg, setMsg] = useState(''), [error, setError] = useState(''), [bye, setBye] = useState(), [push, setPush] = useState(), [look, setLook] = useState(mode());
  useEffect(() => { pushState().then(setPush, () => {}); }, []);
  const save = body => { setError(''); setMsg(''); return api('PATCH', '/me', body).then(x => { setMe(x); setMsg(T('اتحفظ', 'Saved')); }, e => setError(why(e))); };
  const colors = { yellow: T('أصفر', 'Yellow'), red: T('أحمر', 'Red'), green: T('أخضر', 'Green'), blue: T('أزرق', 'Blue'), pink: T('بمبي', 'Pink') };
  async function togglePush() { try { if (push.sub) { await api('DELETE', '/push', { endpoint: push.sub.endpoint }); await push.sub.unsubscribe(); setPush({ ...push, sub: null }); } else setPush({ ...push, sub: await pushOn(push) }); } catch (e) { setError(why(e)); } }
  async function out() { try { await api('POST', '/logout', { endpoint: push?.sub?.endpoint }); setMe(null); go('/'); } catch (e) { setError(why(e)); } }
  async function download() { try { const d = await api('GET', '/me/export'), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = 'tellmetoo.json'; a.click(); } catch (e) { setError(why(e)); } }
  return <main className="plain"><A to="/" className="btn small line">{T('رجوع', 'Back')}</A><h1>{T('الإعدادات', 'Settings')}</h1>
    {me.actAs && <div className="act-as"><p><strong>{me.acting ? T('إنت بتستخدم حساب TellMeToo الرسمي', 'You’re using TellMeToo’s official account') : T('تقدر تستخدم حساب TellMeToo الرسمي', 'You can use TellMeToo’s official account')}</strong><br /><span className="fine">{T('كل اللي تعمله هيبان إنه من الحساب الرسمي، لحد ما ترجع لحسابك.', 'Everything you do shows as the official account until you switch back.')}</span></p>
      <button className="btn small" onClick={() => { setActing(!me.acting); setMe(undefined); go('/'); }}>{me.acting ? T('ارجع لحسابي', 'Back to my account') : T('استخدم الحساب الرسمي', 'Use the official account')}</button></div>}
    <p className="saved" role="status">{msg}</p>{error && <Err>{error}</Err>}
    <h2 className="group">{T('حسابك', 'Your account')}</h2>
    <section className="pic-pick"><Face p={me} size={88} />{pictures !== false && <label className="btn small line">{me.avatar ? T('غيّر صورتك', 'Change your picture') : T('حط صورة ليك', 'Add your picture')}<input type="file" accept="image/*" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setError(''); setMsg(T('بنرفع الصورة…', 'Uploading…')); try { setMe(await uploadPic('avatar', f)); setMsg(T('اتحفظ', 'Saved')); } catch (x) { setMsg(''); setError(why(x)); } }} /></label>}
      {me.avatar && <button className="btn small line" onClick={() => save({ avatar: null })}>{T('شيل الصورة', 'Remove picture')}</button>}</section>
    {me.avatarHeld && <p className="held-note">{T('صورتك الجديدة بتتراجع قبل ما تظهر للناس. لحد ما تخلص، هيظهر أول حرف من اسمك.', 'Your new picture is being reviewed before people see it. Until then, your initial shows.')}</p>}
    <form className="fields" onSubmit={e => { e.preventDefault(); save({ name }); }}><label htmlFor="n">{T('اسمك', 'Your name')}</label><div className="inline"><input id="n" dir="auto" maxLength={40} value={name} onChange={e => setName(e.target.value)} /><button className="btn" disabled={!name.trim() || name === me.name}>{T('احفظ', 'Save')}</button></div></form>
    <fieldset><legend>{T('لون صفحتك', 'Your page colour')}</legend><div className="swatches">{Object.entries(colors).filter(([k]) => !cfgThemes || cfgThemes.includes(k) || me.theme === k).map(([k, l]) => <label key={k} style={{ '--c': COLORS[k] }}><input type="radio" name="theme" checked={me.theme === k} onChange={() => save({ theme: k })} /><span>{l}</span></label>)}</div></fieldset>
    <Birthday me={me} save={save} />
    <h2 className="group">{T('الخصوصية والأمان', 'Privacy and safety')}</h2>
    <fieldset><legend>{T('مين يقدر يكتبلك', 'Who can write to you')}</legend>
      {[[false, T('أي حد، مجهول أو باسمه', 'Anyone, anonymous or with their name')], [true, T('اللي يكتب باسمه بس', 'Only people who show their name')]].map(([k, l]) => <label key={String(k)} className="switch"><input type="radio" name="named" checked={!!me.namedOnly === k} onChange={() => save({ namedOnly: k })} /><span>{l}</span></label>)}
      <p className="fine">{me.namedOnly ? T('اللي عايز يكتبلك لازم يدخل بحسابه، واسمه هيظهر عندك.', 'People have to sign in to write to you, and you’ll see who they are.') : T('كل واحد بيختار يظهر اسمه أو يفضل مجهول.', 'Each person chooses to show their name or stay anonymous.')}</p></fieldset>
    {cfgAll?.hiddenWords !== false && <form className="fields" onSubmit={e => { e.preventDefault(); save({ hiddenWords: words.split(/[\n,،]/).map(s => s.trim()).filter(Boolean) }); }}><label htmlFor="w">{T('كلمات مش عايز تشوفها', 'Words you don’t want to see')}</label><p className="fine">{T('أي رسالة فيها كلمة منهم هتروح للمتفلتر. كلمة في كل سطر.', 'Messages containing any of these go to Filtered. One per line.')}</p><textarea id="w" rows={4} dir="auto" value={words} onChange={e => setWords(e.target.value)} /><button className="btn line">{T('احفظ الكلمات', 'Save words')}</button></form>}
    {(me.paused || push) && <><h2 className="group">{T('الإشعارات', 'Notifications')}</h2>
    <section>{me.paused && <label className="switch"><input type="checkbox" checked={!me.paused} onChange={e => save({ paused: !e.target.checked })} /><span>{T('استقبال رسايل جديدة', 'Accept new messages')}</span></label>}
      {push && <label className="switch"><input type="checkbox" checked={!!push.sub} onChange={togglePush} /><span>{T('إشعار لما توصل رسالة', 'Notify me about new messages')}</span></label>}</section>
    </>}
    <h2 className="group">{T('الشكل', 'Appearance')}</h2>
    <fieldset><legend>{T('شكل التطبيق عندك', 'How the app looks to you')}</legend>{[['auto', T('زي إعدادات الجهاز', 'Same as your device')], ['light', T('فاتح', 'Light')], ['dark', T('غامق', 'Dark')]].map(([k, l]) => <label key={k} className="switch"><input type="radio" name="look" checked={look === k} onChange={() => { setMode(k); setLook(k); }} /><span>{l}</span></label>)}</fieldset>
    <TextSize />
    <StoryLooks me={me} />
    <h2 className="group">{T('المساعدة وعن التطبيق', 'Help and about')}</h2>
    <nav className="row-links">{useConfig()?.support !== false && <A to="/support" className="row-link">{T('كلّم فريق TellMeToo', 'Talk to the TellMeToo team')}{me.support > 0 && <b className="badge">{me.support}</b>}</A>}<LangSwitch row /><A to="/terms" className="row-link">{T('القواعد', 'Rules')}</A><A to="/privacy" className="row-link">{T('الخصوصية', 'Privacy')}</A><button className="row-link" onClick={download}>{T('نزّل بياناتك', 'Download your data')}</button>{me.admin && <A to="/admin" className="row-link">{T('البلاغات', 'Reports')}</A>}</nav>
    <h2 className="group">{T('الدخول', 'Sign in')}</h2>
    <button className="btn line wide" onClick={out}>{T('اخرج من حسابك', 'Sign out')}</button>
    <section>{bye === undefined ? <button className="btn line wide warn" onClick={() => setBye('')}>{T('امسح حسابك', 'Delete your account')}</button> : <form className="fields" onSubmit={e => { e.preventDefault(); api('DELETE', '/me', { confirm: bye }).then(() => { setMe(null); go('/'); }, x => setError(why(x))); }}><label htmlFor="d">{T(`كل رسايلك وردودك هتتمسح ومش هترجع. اكتب ${me.handle} عشان تأكد.`, `All your messages and replies will be deleted for good. Type ${me.handle} to confirm.`)}</label><input id="d" dir="ltr" autoComplete="off" value={bye} onChange={e => setBye(e.target.value)} /><button className="btn danger" disabled={bye !== me.handle}>{T('امسح الحساب', 'Delete account')}</button></form>}</section>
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
