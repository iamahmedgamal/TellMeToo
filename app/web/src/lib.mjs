import { useSyncExternalStore } from 'react';

// --- language ---
let lang = (() => { try { const s = localStorage.getItem('lang'); if (s) return s; } catch {} return (navigator.language || 'ar').startsWith('ar') ? 'ar' : 'en'; })();
const watchers = new Set();
const applyLang = () => { document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; };
applyLang();
export const T = (ar, en) => (lang === 'ar' ? ar : en);
export const setLang = l => { lang = l; try { localStorage.setItem('lang', l); } catch {} applyLang(); watchers.forEach(f => f()); };
export const useLang = () => useSyncExternalStore(f => { watchers.add(f); return () => watchers.delete(f); }, () => lang);

// --- light or dark: follows the device unless the person picks one ---
const night = matchMedia('(prefers-color-scheme: dark)');
export const mode = () => { try { return localStorage.getItem('mode') || 'auto'; } catch { return 'auto'; } };
const applyMode = () => { const m = mode(), dark = m === 'dark' || (m === 'auto' && night.matches); document.documentElement.dataset.mode = dark ? 'dark' : 'light'; document.querySelector('meta[name=theme-color]').content = dark ? '#161616' : '#FFC815'; };
applyMode(); night.addEventListener('change', applyMode);
export const setMode = m => { try { m === 'auto' ? localStorage.removeItem('mode') : localStorage.setItem('mode', m); } catch {} applyMode(); };

// --- api ---
export async function api(method, path, body) {
  let res;
  try { res = await fetch('/api' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) }); }
  catch { throw Object.assign(Error('offline'), { code: 'offline' }); }
  const data = await res.json().catch(() => ({ error: 'try_later' }));
  if (!res.ok) throw Object.assign(Error(data.error), { code: data.error });
  return data;
}
const ERRORS = {
  offline: ['مفيش نت. اللي كتبته لسه موجود، جرّب تاني لما النت يرجع.', 'You’re offline. Your text is still here, try again once you’re connected.'],
  slow_down: ['بعتّ كتير في وقت قصير. استنى عشر دقايق وجرّب تاني.', 'That’s a lot in a short time. Wait ten minutes and try again.'],
  not_allowed: ['الكلام ده فيه تهديد أو كلام جنسي، ومش هينفع يتبعت. غيّره وجرّب تاني.', 'This contains a threat or sexual content, so it can’t be sent. Change it and try again.'],
  paused: ['الصفحة دي مش بتستقبل رسايل دلوقتي.', 'This page isn’t taking messages right now.'],
  suspended: ['الحساب ده موقوف بسبب بلاغات.', 'This account is suspended because of reports.'],
  handle_taken: ['الاسم ده محجوز. جرّب اسم تاني.', 'That name is taken. Try another.'],
  bad_handle: ['من ٣ لـ ٢٤ حرف إنجليزي أو رقم.', 'Use 3 to 24 English letters or numbers.'],
  too_young: ['TellMeToo لمن هم ١٨ سنة أو أكبر.', 'TellMeToo is for people aged 18 or over.'],
  bad_year: ['اكتب سنة ميلادك كاملة، زي 1999.', 'Enter your full birth year, like 1999.'],
  bad_name: ['اكتب اسم لحد ٤٠ حرف.', 'Enter a name of up to 40 characters.'],
  bad_text: ['اكتب من حرف لـ ٥٠٠ حرف.', 'Write between 1 and 500 characters.'],
  sign_in: ['سجّل دخولك تاني عشان تكمّل.', 'Sign in again to continue.'],
  confirm_handle: ['اكتب اسم اللينك بتاعك بالظبط.', 'Type your link name exactly.'],
  signups_closed: ['التسجيل واقف دلوقتي. جرّب تاني بعدين.', 'Sign-ups are closed right now. Try again later.'],
  sending_closed: ['إرسال الرسايل واقف دلوقتي. جرّب تاني بعدين.', 'Sending is paused right now. Try again later.'],
  popup: ['شباك جوجل اتقفل قبل ما تخلّص. دوس تاني.', 'The Google window closed before you finished. Try again.'],
};
export const why = e => T(...(ERRORS[e?.code] || ['حصلت مشكلة عندنا. جرّب تاني كمان دقيقة.', 'Something went wrong on our side. Try again in a minute.']));

// --- small things ---
export const go = path => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); };
export const secret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const link = handle => location.host + '/' + handle;
export function ago(at) {
  const s = at - Date.now() / 1000, f = new Intl.RelativeTimeFormat(lang === 'ar' ? 'ar-EG' : 'en', { numeric: 'auto' });
  if (s > -60) return T('دلوقتي', 'now');
  for (const [u, n] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (-s >= n) return -s > 7 * 86400 ? new Date(at * 1000).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en', { day: 'numeric', month: 'long' }) : f.format(Math.round(s / n), u);
}
const KEY = 'sent';
export const sentList = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
export const rememberSent = x => { try { localStorage.setItem(KEY, JSON.stringify([x, ...sentList()].slice(0, 50))); } catch {} };
export const forgetSent = r => { try { localStorage.setItem(KEY, JSON.stringify(sentList().filter(x => x.r !== r))); } catch {} };
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
}

// --- Google ---
let ready;
export const warmGoogle = () => ready ??= (async () => {
  const [{ firebase }, app, auth] = await Promise.all([api('GET', '/config'), import('firebase/app'), import('firebase/auth')]);
  const a = auth.initializeAuth(app.initializeApp(firebase), { persistence: auth.inMemoryPersistence, popupRedirectResolver: auth.browserPopupRedirectResolver });
  return async () => { const r = await auth.signInWithPopup(a, new auth.GoogleAuthProvider()); return { idToken: await r.user.getIdToken(), name: r.user.displayName || '' }; };
})().catch(e => { ready = null; throw e; });
export async function google() {
  const open = await warmGoogle();
  try { return await open(); } catch (e) { throw Object.assign(Error('popup'), { code: /popup|cancelled/.test(e?.code) ? 'popup' : e?.code === 'auth/network-request-failed' ? 'offline' : 'try_later' }); }
}
// Google refuses to sign people in inside the Instagram, Facebook and TikTok browsers.
export const inAppBrowser = /Instagram|FBAN|FBAV|TikTok|musical_ly|Snapchat/i.test(navigator.userAgent);
