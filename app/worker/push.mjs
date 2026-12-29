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
  if (!env.VAPID_PUBLIC || !env.VAPID_PRIVATE) return;
  const { results } = await env.DB.prepare('SELECT endpoint FROM push WHERE uid=? ORDER BY created DESC LIMIT 5').bind(uid).all();
  if (!results.length) return;
  const key = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIVATE), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = o => b64u(new TextEncoder().encode(JSON.stringify(o)));
  await Promise.all(results.map(async ({ endpoint }) => {
    const head = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: origin });
    const sig = b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(head)));
    try {
      const res = await fetcher(endpoint, { method: 'POST', headers: { TTL: '86400', Topic: 'new-message', Authorization: `vapid t=${head}.${sig}, k=${env.VAPID_PUBLIC}` } });
      if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM push WHERE endpoint=?').bind(endpoint).run();
    } catch { /* the message is already in the inbox; a missed push is not an error */ }
  }));
}

// A notice from the team (sent from the dashboard). For one person it wakes their browsers the same way a message does;
// for everyone nothing is sent from here, because a free Worker may make only 50 outside requests per call:
// the Android app checks for notices on its own every 15 minutes, and the website shows them in Activity.
export async function announce(env, notice, fetcher = fetch) {
  try { if (notice?.uid) await notify(env, notice.uid, 'https://' + (env.PUBLIC_HOST || 'tellmetoo.pages.dev'), fetcher); } catch { /* never throws: the notice is already saved */ }
}
