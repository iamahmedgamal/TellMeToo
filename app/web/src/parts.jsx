import { useEffect, useId, useRef } from 'react';
import { SHEET, FOLD, WORD, WORD_WIDTH } from './brand.mjs';
import { T, setLang, useLang, go } from './lib.mjs';

export const Mark = ({ size = 32 }) => <svg className="mark" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true"><path d={SHEET} /><path d={FOLD} fill="var(--fold, #fff)" /></svg>;
export const Logo = ({ height = 30 }) => <svg className="logo" height={height} width={height * (WORD_WIDTH + 104) / 100} viewBox={`0 0 ${WORD_WIDTH + 104} 100`} role="img" aria-label="TellMeToo"><path d={SHEET} /><path d={FOLD} fill="var(--fold, #fff)" /><path d={WORD} transform="translate(100 4)" /></svg>;
export const A = ({ to, children, ...p }) => <a href={to} onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(to); }} {...p}>{children}</a>;
export function LangSwitch() { const l = useLang(); return <button className="text" lang={l === 'ar' ? 'en' : 'ar'} onClick={() => setLang(l === 'ar' ? 'en' : 'ar')}>{l === 'ar' ? 'English' : 'عربي'}</button>; }
export const Err = ({ children }) => <p className="err" role="alert">{children}</p>;

export function Sheet({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className="sheet" aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className="sheet-in"><header><h2>{title}</h2><button className="text" onClick={onClose}>{T('اقفل', 'Close')}</button></header>{children}</div></dialog>;
}
export function ReportForm({ onSend, busy }) {
  const why = [['threat', T('تهديد أو ابتزاز', 'Threats or blackmail')], ['sexual', T('كلام أو طلب جنسي', 'Sexual content or requests')], ['harassment', T('إهانة أو تنمر', 'Insults or bullying')], ['minor', T('خطر على طفل', 'A child is at risk')], ['spam', T('إعلانات أو نصب', 'Spam or a scam')], ['other', T('سبب تاني', 'Something else')]];
  return <div className="choices">{why.map(([k, l]) => <button key={k} disabled={busy} onClick={() => onSend(k)}>{l}</button>)}</div>;
}

// A face is cut from the same folded sheet as the logo. Plus pages get a heavier edge and a gold fold.
export function Face({ p, size = 56 }) {
  const id = useId(), first = [...(p.name || p.handle || '?').trim()][0] || '?';
  return <svg className={'face' + (p.plus ? ' plus' : '')} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={p.plus ? T(`صورة ${p.name}، مشترك Plus`, `${p.name}, Plus member`) : T(`صورة ${p.name}`, `${p.name}`)}>
    <clipPath id={id}><path d={SHEET} /></clipPath>
    {p.avatar ? <image href={p.avatar} x="14" y="12" width="72" height="76" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id})`} />
      : <><path d={SHEET} className="face-bg" /><text x="52" y="60" textAnchor="middle" dominantBaseline="middle" className="face-letter">{first}</text></>}
    <path d={SHEET} className="face-edge" />
    <path d={FOLD} className="face-fold" />
  </svg>;
}
// Given by staff by hand, so a famous name on TellMeToo is really them.
export const Verified = () => <svg className="tick" width="1em" height="1em" viewBox="0 0 24 24" role="img" aria-label={T('حساب موثّق', 'Verified account')}><title>{T('حساب موثّق', 'Verified account')}</title><circle cx="12" cy="12" r="11" /><path d="M6.5 12.5l3.6 3.4 7.4-8" /></svg>;
export const Who = ({ p, className = 'strong' }) => <span className={'who ' + className}><bdi>{p.name}</bdi>{p.verified && <Verified />}</span>;
