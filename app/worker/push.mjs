import { b64u } from './crypto.mjs';
const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/, /\.push\.services\.mozilla\.com$/];
export function validEndpoint(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.port && !u.username && raw.length < 1000 && HOSTS.some(h => h.test(u.hostname));
  } catch { return false; }
}

// Pushes carry no payload: the browser only learns "there is a new message", so
// nothing about it passes through Google's or Apple's servers.
export async function notify(env, uid, origin, fetcher = fetch) {
  const { results: all } = await env.DB.prepare('SELECT endpoint FROM push WHERE uid=? ORDER BY created DESC LIMIT 8').bind(uid).all();
  const phones = all.filter(r => r.endpoint.startsWith('fcm:')), results = all.filter(r => !r.endpoint.startsWith('fcm:')).slice(0, 5);
  if (phones.length && env.FCM_KEY) await toPhones(env, phones.map(r => r.endpoint), fetcher);
  await knock(env, results.map(r => r.endpoint), origin, fetcher);
}
// Phones only: the app says what happened after it looks. A browser's line is about messages, so likes and follows stay out of it.
export async function notifyPhones(env, uid, fetcher = fetch) {
  const { results } = await env.DB.prepare("SELECT endpoint FROM push WHERE uid=? AND endpoint LIKE 'fcm:%' ORDER BY created DESC LIMIT 8").bind(uid).all();
  if (results.length && env.FCM_KEY) await toPhones(env, results.map(r => r.endpoint), fetcher);
}
export async function knockPhones(env, endpoints, fetcher = fetch) { if (endpoints.length && env.FCM_KEY) await toPhones(env, endpoints, fetcher); }
// The empty web push itself.
export async function knock(env, endpoints, origin, fetcher = fetch, topic = 'new-message') {
  if (!endpoints.length || !env.VAPID_PUBLIC || !env.VAPID_PRIVATE) return;
  const key = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIVATE), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = o => b64u(new TextEncoder().encode(JSON.stringify(o)));
  await Promise.all(endpoints.map(async endpoint => {
    const head = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: origin });
    const sig = b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(head)));
    try {
      const res = await fetcher(endpoint, { method: 'POST', headers: { TTL: '86400', Topic: topic, Authorization: `vapid t=${head}.${sig}, k=${env.VAPID_PUBLIC}` } });
      if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM push WHERE endpoint=?').bind(endpoint).run();
    } catch { /* the message is already in the inbox; a missed push is not an error */ }
  }));
}

// The Android app: Firebase Cloud Messaging, with the same empty knock as the web. The message only says "look";
// the app then asks our server itself, so no text, name or count goes through Google.
// FCM_KEY is the service account JSON, set as a Cloudflare secret by the owner; it is never in code or chat.
const cached = new Map();
// A short-lived Google access token for a service account, signed here; no Google library needed.
export async function serviceToken(json, scope, fetcher) {
  const had = cached.get(scope);
  if (had && had.until > Date.now()) return had;
  const sa = JSON.parse(json);
  const pem = sa.private_key.replace(/-----[^-]+-----|\s/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const part = o => b64u(new TextEncoder().encode(JSON.stringify(o))), t = Math.floor(Date.now() / 1000);
  const head = part({ alg: 'RS256', typ: 'JWT' }) + '.' + part({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/' + scope, aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600 });
  const jwt = head + '.' + b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head)));
  const res = await fetcher('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + jwt });
  if (!res.ok) throw new Error('google token ' + res.status);
  const made = { token: (await res.json()).access_token, project: sa.project_id, until: Date.now() + 50 * 60_000 };
  cached.set(scope, made);
  return made;
}
async function toPhones(env, endpoints, fetcher) {
  try {
    const g = await serviceToken(env.FCM_KEY, 'firebase.messaging', fetcher);
    await Promise.all(endpoints.map(async ep => {
      const res = await fetcher(`https://fcm.googleapis.com/v1/projects/${g.project}/messages:send`, { method: 'POST', headers: { authorization: 'Bearer ' + g.token, 'content-type': 'application/json' },
        body: JSON.stringify({ message: { token: ep.slice(4), data: { look: '1' }, android: { priority: 'HIGH', ttl: '86400s', collapse_key: 'new' } } }) });
      if (res.status === 404 || res.status === 400) await env.DB.prepare('DELETE FROM push WHERE endpoint=?').bind(ep).run();
    }));
  } catch (e) { console.error('fcm error', e?.message); }
}
export const validPhone = t => typeof t === 'string' && /^[\w:-]{20,4096}$/.test(t);

// A notice from the team (sent from the dashboard). For one person it wakes their browsers the same way a message does;
// for everyone nothing is sent from here, because a free Worker may make only 50 outside requests per call:
// the Android app checks for notices on its own every 15 minutes, and the website shows them in Activity.
export async function announce(env, notice, fetcher = fetch) {
  try { if (notice?.uid) await notify(env, notice.uid, 'https://' + (env.PUBLIC_HOST || 'tellmetoo.pages.dev'), fetcher); } catch { /* never throws: the notice is already saved */ }
}
