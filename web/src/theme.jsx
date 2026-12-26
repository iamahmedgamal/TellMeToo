import React,{useState,useEffect} from 'react';
import {applyTheme,loadTheme,normalizeTheme,storeTheme} from './theme.mjs';

const system=()=>window.matchMedia('(prefers-color-scheme: dark)');
export function initializeTheme(){applyTheme(loadTheme(window.localStorage),document.documentElement,system().matches)}
export function useTheme(){
 const [theme,setTheme]=useState(()=>loadTheme(window.localStorage));
 useEffect(()=>{
  const media=system();
  const update=()=>applyTheme(theme,document.documentElement,media.matches);
  update();storeTheme(window.localStorage,theme);
  media.addEventListener('change',update);
  return()=>media.removeEventListener('change',update);
 },[theme]);
 return [theme,value=>setTheme(normalizeTheme(value))];
}
// `words` is the i18n catalog for the screen's effective locale; `phrase`
// remains only as the legacy ar/en path. Either way the control renders in
// exactly the screen's one locale (no mixed screens).
export function ThemeSelect({theme,setTheme,phrase,words}){
 const label=words?words.appearance:phrase('المظهر','Appearance');
 const light=words?words.light:phrase('فاتح','Light');
 const dark=words?words.dark:phrase('داكن','Dark');
 const systemLabel=words?words.system:phrase('النظام','System');
 return <label className="theme-choice"><span className="sr-only">{label}</span><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg><select aria-label={label} value={theme} onChange={e=>setTheme(e.target.value)}><option value="light">{light}</option><option value="dark">{dark}</option><option value="system">{systemLabel}</option></select></label>;
}
