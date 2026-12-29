import { useEffect, useRef } from 'react';
import { SHEET, FOLD, WORD, WORD_WIDTH } from './brand.mjs';
import { T, setLang, useLang, go } from './lib.mjs';

export const Mark = ({ size = 32 }) => <svg className="mark" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true"><path d={SHEET} fill="#000" /><path d={FOLD} fill="var(--fold, #fff)" /></svg>;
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
