import { useEffect, useId, useRef, useState } from 'react';
import { SHEET, FOLD, WORD, WORD_WIDTH, BUBBLE, CORNER, QMARK, QDOT, QW } from './brand.mjs';
import { T, setLang, useLang, go, useToast, ago, exact } from './lib.mjs';

const Q = () => <><path d={QMARK} fill="none" stroke="#FFC815" strokeWidth={QW} strokeLinecap="round" strokeLinejoin="round" /><circle cx={QDOT.cx} cy={QDOT.cy} r={QDOT.r} fill="#FFC815" /></>;
export const Mark = ({ size = 32 }) => <svg className="mark" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true"><path d={BUBBLE} /><path d={CORNER} fill="#fff" /><Q /></svg>;
export const Logo = ({ height = 30 }) => <svg className="logo" height={height} width={height * (WORD_WIDTH + 104) / 100} viewBox={`0 0 ${WORD_WIDTH + 104} 100`} role="img" aria-label="TellMeToo"><path d={BUBBLE} /><path d={CORNER} fill="#fff" /><Q /><path d={WORD} transform="translate(100 4)" /></svg>;
export const A = ({ to, children, ...p }) => <a href={to} onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(to); }} {...p}>{children}</a>;
export function LangSwitch({ row }) { const l = useLang(); return <button className={row ? 'row-link' : 'btn small line'} lang={l === 'ar' ? 'en' : 'ar'} onClick={() => setLang(l === 'ar' ? 'en' : 'ar')}>{l === 'ar' ? 'English' : 'عربي'}</button>; }
export const Err = ({ children }) => <p className="err" role="alert">{children}</p>;

export function Sheet({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className="sheet" aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className="sheet-in"><header><h2>{title}</h2><button className="btn small line" onClick={onClose}>{T('رجوع', 'Back')}</button></header>{children}</div></dialog>;
}
export function ReportForm({ onSend, busy }) {
  const why = [['threat', T('تهديد أو ابتزاز', 'Threats or blackmail')], ['sexual', T('كلام أو طلب جنسي', 'Sexual content or requests')], ['harassment', T('إهانة أو تنمر', 'Insults or bullying')], ['minor', T('خطر على طفل', 'A child is at risk')], ['spam', T('إعلانات أو نصب', 'Spam or a scam')], ['other', T('سبب تاني', 'Something else')]];
  return <div className="choices">{why.map(([k, l]) => <button key={k} disabled={busy} onClick={() => onSend(k)}>{l}</button>)}</div>;
}

// A face is cut from the same folded sheet as the logo. Plus pages get a heavier edge and a gold fold.
export function Face({ p, size = 56 }) {
  const id = useId(), first = [...(p.name || p.handle || '?').trim()][0] || '?';
  // A picture waiting for review answers 404: show the letter instead of an empty frame.
  const [bad, setBad] = useState(null); if (bad && bad !== p.avatar) setBad(null);
  if (p.avatar && bad === p.avatar) p = { ...p, avatar: null };
  return <svg className={'face' + (p.plus ? ' plus' : '')} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={p.plus ? T(`صورة ${p.name}، مشترك Plus`, `${p.name}, Plus member`) : T(`صورة ${p.name}`, `${p.name}`)}>
    {/* A real photo is shown whole, in a circle. The folded note stands in only for people without one. */}
    {p.avatar ? <><clipPath id={id}><circle cx="50" cy="50" r="46" /></clipPath>
      <image href={p.avatar} x="4" y="4" width="92" height="92" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id})`} onError={() => setBad(p.avatar)} />
      <circle cx="50" cy="50" r="46" className="face-edge" /></>
      : <><path d={SHEET} className="face-bg" /><text x="52" y="60" textAnchor="middle" dominantBaseline="middle" className="face-letter">{first}</text><path d={SHEET} className="face-edge" /><path d={FOLD} className="face-fold" /></>}
  </svg>;
}
// Given by staff by hand, so a famous name on TellMeToo is really them.
export const Verified = () => <svg className="tick" width="1em" height="1em" viewBox="0 0 24 24" role="img" aria-label={T('حساب موثّق', 'Verified account')}><title>{T('حساب موثّق', 'Verified account')}</title><circle cx="12" cy="12" r="11" /><path d="M6.5 12.5l3.6 3.4 7.4-8" /></svg>;
// The app's own account wears the logo; the team wears a small tag. One mark per account.
export const Official = () => <svg className="official" width="1.1em" height="1.1em" viewBox="0 0 100 100" role="img" aria-label={T('حساب TellMeToo الرسمي', 'TellMeToo’s official account')}><title>{T('حساب TellMeToo الرسمي', 'TellMeToo’s official account')}</title><path d={BUBBLE} /><path d={CORNER} fill="#fff" /><Q /></svg>;
export const Staff = () => <span className="staff-tag" title={T('من فريق TellMeToo', 'TellMeToo team')}>{T('الفريق', 'Team')}</span>;
export const Who = ({ p, className = 'strong' }) => <span className={'who ' + className}><bdi>{p.name}</bdi>{p.official ? <Official /> : p.staff ? <Staff /> : p.verified && <Verified />}</span>;

export function Toast() { const t = useToast(); return t ? <p className="toast" role="status" key={t}>{t}</p> : null; }

// Empty places get a small drawing made of the same folded notes as the logo, so a blank screen still looks like TellMeToo.
const ART = {
  feed: [['#FF9DC5', -9, 18, 30], ['#7DB2FF', 7, 70, 18], ['#FFC815', -2, 44, 4]],
  activity: [['#2DBE7E', 8, 66, 24], ['#FFC815', -6, 34, 8]],
  answers: [['#FF6B4A', -7, 30, 22], ['#FFC815', 5, 58, 6]],
};
const MARK = { feed: 'M100 58c-4-5-13-4-13 4 0 7 13 13 13 13s13-6 13-13c0-8-9-9-13-4z', activity: 'M90 66v-8a10 10 0 0 1 20 0v8l3 4H87zM96 75h8', answers: 'M88 56h24M88 64h24M88 72h14' };
export function Art({ kind = 'feed' }) {
  return <svg className="art" viewBox="0 0 200 120" width="200" height="120" aria-hidden="true">
    {ART[kind].map(([c, r, x, y], i) => <g key={i} transform={`translate(${x} ${y}) rotate(${r} 50 50) scale(.9)`}><path d={SHEET} fill={c} stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" /><path d={FOLD} fill="var(--page)" stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" /></g>)}
    <path d={MARK[kind]} transform="translate(-6 -10)" fill={kind === 'feed' ? 'var(--ink)' : 'none'} stroke="var(--ink)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

// A picture on its own over the page: tap outside or Close to leave, Save keeps it on the phone.
export function Viewer({ src, alt, onClose }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className="viewer" aria-label={alt} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current || e.target.tagName === 'FIGURE') onClose(); }}>
    <div className="viewer-bar"><button className="btn small line" onClick={onClose}>{T('رجوع', 'Back')}</button><a className="btn" href={src} download="TellMeToo.jpg">{T('احفظ الصورة', 'Save picture')}</a></div>
    <figure><img src={src} alt={alt} /></figure></dialog>;
}

// A voice reply: one button that plays and pauses, bars that fill as it plays, and its length.
const BARS = [5, 9, 14, 8, 12, 18, 10, 6, 13, 17, 9, 12, 7, 15, 11, 8, 14, 6, 10, 13, 9, 16, 7, 11];
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export function Voice({ src, secs }) {
  const ref = useRef(null), [on, setOn] = useState(false), [at, setAt] = useState(0);
  const flip = () => { const a = ref.current; if (a.paused) { document.querySelectorAll('audio').forEach(x => x !== a && x.pause()); a.play().catch(() => {}); } else a.pause(); };
  const done = secs ? Math.min(1, at / secs) : 0;
  return <div className={'voice' + (on ? ' on' : '')}>
    <button className="voice-play" onClick={flip} aria-label={on ? T('وقّف', 'Pause') : T('اسمع الرد', 'Play the reply')}>
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">{on ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5.5v13l10.5-6.5z" />}</svg></button>
    <span className="voice-bars" aria-hidden="true">{BARS.map((h, i) => <i key={i} style={{ height: h + 'px' }} className={i / BARS.length < done ? 'done' : ''} />)}</span>
    <span className="voice-time">{clock(on || at ? at : secs || 0)}</span>
    <audio ref={ref} src={src} preload="none" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { setOn(false); setAt(0); }} onTimeUpdate={e => setAt(e.target.currentTime)} />
  </div>;
}

// Records a short voice reply in the browser, compressed, and stops on its own at the limit.
const KINDS = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
export function Recorder({ limit = 30, onDone, onError }) {
  const [secs, setSecs] = useState(0), rec = useRef(null);
  useEffect(() => {
    let stream, timer, start, stopped = false;
    (async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch { onError(T('محتاجين إذن الميكروفون عشان تسجّل.', 'We need the microphone to record.')); return; }
      if (stopped) { stream.getTracks().forEach(t => t.stop()); return; }
      const mimeType = KINDS.find(k => MediaRecorder.isTypeSupported(k));
      const r = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 24000 }), parts = [];
      r.ondataavailable = e => e.data.size && parts.push(e.data);
      r.onstop = () => { stream.getTracks().forEach(t => t.stop()); clearInterval(timer); const s = Math.min(limit, (Date.now() - start) / 1000); if (s < 1) return onError(T('التسجيل قصير قوي.', 'That was too short.')); onDone({ blob: new Blob(parts, { type: (r.mimeType || 'audio/webm').split(';')[0] }), secs: s }); };
      rec.current = r; start = Date.now(); r.start();
      timer = setInterval(() => { const s = (Date.now() - start) / 1000; setSecs(s); if (s >= limit) r.state === 'recording' && r.stop(); }, 200);
    })();
    return () => { stopped = true; clearInterval(timer); if (rec.current?.state === 'recording') { rec.current.onstop = null; rec.current.stop(); } stream?.getTracks().forEach(t => t.stop()); };
  }, []);
  return <div className="recorder" role="status">
    <span className="rec-dot" aria-hidden="true" /><span className="voice-time">{clock(secs)} / {clock(limit)}</span>
    <span className="rec-track" aria-hidden="true"><i style={{ width: Math.min(100, secs / limit * 100) + '%' }} /></span>
    <button className="btn" onClick={() => rec.current?.state === 'recording' && rec.current.stop()}>{T('خلّصت', 'Done')}</button>
  </div>;
}

// "3 hours ago" until it is tapped, then the day and the time.
export function When({ at }) {
  const [full, setFull] = useState(false);
  return <button type="button" className="when when-btn" aria-expanded={full} onClick={() => setFull(!full)}>{full ? exact(at) : ago(at)}</button>;
}
