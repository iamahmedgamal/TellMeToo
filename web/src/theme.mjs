export const THEME_KEY='qna-lab-theme';
export const THEMES=['light','dark','system'];
export const normalizeTheme=value=>THEMES.includes(value)?value:'system';
export const resolveTheme=(preference,systemDark)=>normalizeTheme(preference)==='system'?(systemDark?'dark':'light'):normalizeTheme(preference);
export function loadTheme(storage){try{return normalizeTheme(storage.getItem(THEME_KEY))}catch{return 'system'}}
export function storeTheme(storage,value){try{storage.setItem(THEME_KEY,normalizeTheme(value))}catch{/* Preference remains in memory when storage is unavailable. */}}
export function applyTheme(preference,root,systemDark){const resolved=resolveTheme(preference,systemDark);root.dataset.theme=resolved;root.style.colorScheme=resolved;return resolved;}
export function isGuestLoopback(location){return ['localhost','127.0.0.1','[::1]','::1'].includes(location.hostname)&&new URLSearchParams(location.search).get('api')==='local'}
