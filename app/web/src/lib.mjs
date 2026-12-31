import { useEffect, useState, useSyncExternalStore } from 'react';

// --- language ---
let lang = (() => { try { const s = localStorage.getItem('lang'); if (s) return s; } catch {} return (navigator.language || 'ar').startsWith('ar') ? 'ar' : 'en'; })();
const watchers = new Set();
const applyLang = () => { document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; };
applyLang();
export const T = (ar, en) => (lang === 'ar' ? ar : en);
export const setLang = l => { lang = l; try { localStorage.setItem('lang', l); } catch {} applyLang(); watchers.forEach(f => f()); };
export const useLang = () => useSyncExternalStore(f => { watchers.add(f); return () => watchers.delete(f); }, () => lang);

// --- light or dark, and text size: light until the person picks (they see both in the welcome steps) ---
const night = matchMedia('(prefers-color-scheme: dark)');
export const mode = () => { try { return localStorage.getItem('mode') || 'light'; } catch { return 'light'; } };
export const textSize = () => { try { return localStorage.getItem('size') || 'normal'; } catch { return 'normal'; } };
const SIZES = { small: '15px', normal: '17px', large: '19.5px' };
const applyMode = () => { const m = mode(), dark = m === 'dark' || (m === 'auto' && night.matches); document.documentElement.dataset.mode = dark ? 'dark' : 'light'; document.documentElement.style.fontSize = SIZES[textSize()] || ''; document.querySelector('meta[name=theme-color]').content = dark ? '#161616' : '#FFC815'; };
applyMode(); night.addEventListener('change', applyMode);
export const setMode = m => { try { localStorage.setItem('mode', m); } catch {} applyMode(); };
export const setTextSize = z => { try { localStorage.setItem('size', z); } catch {} applyMode(); };

// --- api ---
// Staff who may speak as the official account switch here; the server checks every call.
export let acting = localStorage.getItem('act') === 'official';
export const setActing = on => { acting = on; on ? localStorage.setItem('act', 'official') : localStorage.removeItem('act'); };
const own = (method, path) => /^\/(push|logout|me\/export)$/.test(path) || (path === '/me' && method === 'DELETE');
export async function api(method, path, body) {
  let res;
  const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(acting && !own(method, path) ? { 'X-Act-As': 'official' } : {}) };
  try { res = await fetch('/api' + path, { method, headers, body: body && JSON.stringify(body) }); }
  catch { throw Object.assign(Error('offline'), { code: 'offline' }); }
  const data = await res.json().catch(() => ({ error: 'try_later' }));
  if (!res.ok) throw Object.assign(Error(data.error), { code: data.error });
  return data;
}
// Username limits come from the server's settings, so staff can change them.
export const rule = { min: 5, max: 20 };
export const setRule = h => { if (h?.min) Object.assign(rule, { min: h.min, max: h.max }); };
const ERRORS = {
  offline: ['مفيش نت. اللي كتبته لسه موجود، جرّب تاني لما النت يرجع.', 'You’re offline. Your text is still here, try again once you’re connected.'],
  slow_down: ['بعتّ كتير في وقت قصير. استنى شوية وجرّب تاني.', 'That’s a lot in a short time. Wait a little and try again.'],
  not_allowed: ['الكلام ده فيه تهديد أو كلام جنسي، ومش هينفع يتبعت. غيّره وجرّب تاني.', 'This contains a threat or sexual content, so it can’t be sent. Change it and try again.'],
  paused: ['الصفحة دي مش بتستقبل رسايل دلوقتي.', 'This page isn’t taking messages right now.'],
  suspended: ['الحساب ده موقوف بسبب بلاغات.', 'This account is suspended because of reports.'],
  handle_taken: ['الاسم ده محجوز. جرّب اسم تاني.', 'That name is taken. Try another.'],
  get bad_handle() { return [`من ${rule.min} لـ ${rule.max} حرف: حروف إنجليزي وأرقام و _ بس.`, `Use ${rule.min} to ${rule.max} characters: English letters, numbers and _ only.`]; },
  handle_wait: ['غيّرت اسم الصفحة قريب. استنى لحد ما الميعاد ييجي.', 'You changed your username recently. Wait until it opens again.'],
  handle_fixed: ['اسم الصفحة ده مش بيتغيّر.', 'This username can’t be changed.'],
  too_young: ['TellMeToo لمن هم 18 سنة أو أكبر.', 'TellMeToo is for people aged 18 or over.'],
  bad_year: ['اكتب سنة ميلادك كاملة، زي 1999.', 'Enter your full birth year, like 1999.'],
  bad_name: ['اكتب اسم لحد 40 حرف.', 'Enter a name of up to 40 characters.'],
  bad_text: ['اكتب من حرف لـ 500 حرف.', 'Write between 1 and 500 characters.'],
  sign_in: ['سجّل دخولك تاني عشان تكمّل.', 'Sign in again to continue.'],
  confirm_handle: ['اكتب اسم اللينك بتاعك بالظبط.', 'Type your link name exactly.'],
  pictures_closed: ['رفع الصور واقف دلوقتي. جرّب تاني بعدين.', 'Picture uploads are paused right now. Try again later.'],
  signups_closed: ['التسجيل واقف دلوقتي. جرّب تاني بعدين.', 'Sign-ups are closed right now. Try again later.'],
  sending_closed: ['إرسال الرسايل واقف دلوقتي. جرّب تاني بعدين.', 'Sending is paused right now. Try again later.'],
  bad_picture: ['الصورة دي مش هينفع تترفع. جرّب صورة تانية.', 'That picture can’t be used. Try another one.'],
  too_large: ['الصورة كبيرة قوي حتى بعد ما صغّرناها. جرّب صورة تانية.', 'That picture is too big even after shrinking. Try another one.'],
  bad_voice: ['التسجيل ده مش هينفع يترفع. سجّل تاني.', 'That recording can’t be used. Record again.'],
  too_long: ['التسجيل أطول من المسموح.', 'That recording is too long.'],
  plus_only: ['الرد بالصوت لمشتركين Plus.', 'Voice replies are part of Plus.'],
  popup: ['شباك جوجل اتقفل قبل ما تخلّص. دوس تاني.', 'The Google window closed before you finished. Try again.'],
};
export const why = e => T(...(ERRORS[e?.code] || ['حصلت مشكلة عندنا. جرّب تاني كمان دقيقة.', 'Something went wrong on our side. Try again in a minute.']));

// --- small things ---
export const go = path => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); };
export const secret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const link = handle => location.host + '/' + handle;
export function ago(at) {
  const s = at - Date.now() / 1000, f = new Intl.RelativeTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en', { numeric: 'always' });
  if (s > -60) return T('دلوقتي', 'now');
  for (const [u, n] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (-s >= n) return -s > 7 * 86400 ? new Date(at * 1000).toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en', { day: 'numeric', month: 'long' }) : f.format(Math.round(s / n), u);
}
export const exact = at => new Date(at * 1000).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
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

// --- pictures: shrunk on the phone so the free storage lasts ---
// Profile pictures are square, 320 pixels, under 80 KB. Reply pictures are up to 1280 pixels, under 300 KB.
const PICS = { avatar: { side: 320, square: true, max: 80 * 1024 }, reply: { side: 1280, square: false, max: 300 * 1024 } };
export async function shrink(file, kind) {
  const { side, square, max } = PICS[kind];
  let img; try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw Object.assign(Error('bad_picture'), { code: 'bad_picture' }); }
  const s = square ? Math.min(img.width, img.height) : Math.max(img.width, img.height), scale = Math.min(1, side / s);
  const w = Math.round((square ? s : img.width) * scale), h = Math.round((square ? s : img.height) * scale);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.drawImage(img, square ? (img.width - s) / 2 : 0, square ? (img.height - s) / 2 : 0, square ? s : img.width, square ? s : img.height, 0, 0, w, h);
  for (const q of [0.86, 0.78, 0.68, 0.56, 0.45]) {
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    if (b && b.size <= max) return b;
  }
  throw Object.assign(Error('too_large'), { code: 'too_large' });
}
// The public settings, asked once per visit: staff can set the question of the day and pause picture uploads.
let cfg;
// The last /config seen, for code that can't wait for it (a missing key means on).
export let lastConfig = null;
export const config = () => cfg ||= api('GET', '/config').then(c => { setRule(c.handle); lastConfig = c; return c; }, e => { cfg = undefined; throw e; });
export function useConfig() { const [c, setC] = useState(null); useEffect(() => { config().then(setC, () => {}); }, []); return c; }
export async function uploadPic(kind, file) {
  const blob = await shrink(file, kind);
  let res; try { res = await fetch('/api/pics/' + kind, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob }); }
  catch { throw Object.assign(Error('offline'), { code: 'offline' }); }
  const data = await res.json().catch(() => ({ error: 'try_later' }));
  if (!res.ok) throw Object.assign(Error(data.error), { code: data.error });
  // A reply picture isn't public until it is attached, so the preview is the local copy.
  return kind === 'reply' ? { ...data, url: URL.createObjectURL(blob) } : data;
}

// A short note at the bottom of the screen, from anywhere.
const toasts = new Set();
export const toast = text => toasts.forEach(f => f(text));
export function useToast() { const [t, setT] = useState(''); useEffect(() => { const f = x => setT(x); toasts.add(f); return () => toasts.delete(f); }, []); useEffect(() => { if (t) { const id = setTimeout(() => setT(''), 2400); return () => clearTimeout(id); } }, [t]); return t; }
// The phone's own share sheet where there is one, otherwise the link is copied.
export async function share(url, title) {
  if (navigator.share) { try { await navigator.share({ url, title }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  await copy(url); toast(T('اللينك اتنسخ', 'Link copied'));
}
export const answerLink = id => `https://${location.host}/a/${id}`;

// A recorded voice reply, sent as it is: the browser already compressed it.
export async function uploadVoice({ blob, secs }) {
  let res; try { res = await fetch('/api/voices', { method: 'POST', headers: { 'Content-Type': blob.type, 'X-Seconds': String(Math.round(secs)) }, body: blob }); }
  catch { throw Object.assign(Error('offline'), { code: 'offline' }); }
  const data = await res.json().catch(() => ({ error: 'try_later' }));
  if (!res.ok) throw Object.assign(Error(data.error), { code: data.error });
  return { ...data, url: URL.createObjectURL(blob) };
}
