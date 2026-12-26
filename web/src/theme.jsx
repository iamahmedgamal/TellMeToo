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
export function ThemeSelect({theme,setTheme,phrase}){
 return <label className="theme-choice"><span className="sr-only">{phrase('المظهر','Appearance')}</span><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg><select aria-label={phrase('المظهر','Appearance')} value={theme} onChange={e=>setTheme(e.target.value)}><option value="light">{phrase('فاتح','Light')}</option><option value="dark">{phrase('داكن','Dark')}</option><option value="system">{phrase('النظام','System')}</option></select></label>;
}
