// Runs the real Worker in workerd with a real local D1. The only thing swapped
// is Google's key server, so tests can sign their own ID tokens.
// The stand-in still builds the Request, because workerd refuses options that Node accepts.
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readFile, readdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { extname } from 'node:path';

const PROJECT = 'tellmetoo-local-tests', root = new URL('..', import.meta.url);
const read = f => readFile(new URL(f, root), 'utf8');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const PAGE = '<!doctype html><title>x</title><meta name="description" content=""><meta property="og:title" content=""><meta property="og:description" content=""><meta property="og:image" content=""><div id="root"></div>';

export async function start({ port, dist = false, vars = {} } = {}) {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'local', alg: 'RS256', use: 'sig' };
  const entry = `import { createHandler } from './worker/app.mjs';
export default createHandler({ undoWait: 150, thinker: async (env, q) => (q === 'شتيمة' ? ['insult', 'سب'] : []), fetcher: async (u, o) => { new Request(u, o); return Response.json({ keys: [${JSON.stringify(jwk)}] }, { headers: { 'Cache-Control': 'max-age=600' } }); }, looker: async (env, data) => { const mark = data[data.length - 1]; if (mark === 9) throw new Error('model down'); return mark === 1 ? 'sexual' : 'ok'; }, pushFetcher: async (u, o) => { await globalThis.PUSHED?.(u, o); if (u.includes('/userinfo')) return Response.json({ email: o.headers.Authorization === 'Bearer other' ? 'someone.else@gmail.com' : 'tellmetoo.app@gmail.com' }); if (u.includes('gmail.googleapis.com')) return Response.json({ id: 'sent' }); if (u.includes('oauth2')) return Response.json({ access_token: String(o?.body || '').includes('code=wrong') ? 'other' : 'local', refresh_token: 'kept', expires_in: 3600 }); if (u.includes('androidpublisher')) { if (u.includes(':acknowledge')) return new Response('{}'); if (u.includes('forged')) return new Response(null, { status: 404 }); return Response.json({ subscriptionState: u.includes('expired') ? 'SUBSCRIPTION_STATE_EXPIRED' : 'SUBSCRIPTION_STATE_ACTIVE', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING', lineItems: [{ productId: 'plus_monthly', expiryTime: new Date(Date.now() + 30 * 86400e3).toISOString() }] }); } return new Response(null, { status: u.includes('gone') ? 410 : String(o?.body || '').includes('gone') ? 404 : 201 }); } });`;
  const files = (await readdir(new URL('worker/', root))).filter(f => f !== 'index.mjs');
  const mf = new Miniflare(convertV4MiniflareOptions({
    ...(port ? { port, host: '127.0.0.1' } : {}),
    modules: [{ type: 'ESModule', path: 'entry.mjs', contents: entry }, ...await Promise.all(files.map(async f => ({ type: 'ESModule', path: 'worker/' + f, contents: await read('worker/' + f) })))],
    compatibilityDate: '2026-12-01',
    d1Databases: { DB: 'local', PICS: 'pics' },
    bindings: { APP_KEY: randomBytes(32).toString('hex'), FIREBASE_PROJECT_ID: PROJECT, FIREBASE_API_KEY: 'local', FIREBASE_APP_ID: 'local', ADMIN_HANDLES: 'boss', ...vars },
    serviceBindings: { ASSETS: async req => {
      const path = new URL(req.url).pathname;
      if (!dist) return new Response(PAGE, { headers: { 'Content-Type': 'text/html' } });
      try { return new Response(await readFile(new URL('dist' + path, root)), { headers: { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream' } }); }
      catch { return new Response('not found', { status: 404 }); }
    } },
  }));
  const db = await mf.getD1Database('DB'), pics = await mf.getD1Database('PICS');
  for (const [d, dir] of [[db, 'migrations/'], [pics, 'migrations-pics/']])
    for (const f of (await readdir(new URL(dir, root))).sort())
      await d.batch((await read(dir + f)).replace(/^--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean).map(s => d.prepare(s)));
  // The tests are full of short names from before the five-letter rule, so they start with a lower limit.
  await db.prepare("INSERT INTO settings VALUES('handleMin','3')").run();
  const part = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const idToken = async (sub, claims = {}) => {
    const t = Math.floor(Date.now() / 1000);
    const head = part({ alg: 'RS256', kid: 'local', typ: 'JWT' }) + '.' + part({ iss: 'https://securetoken.google.com/' + PROJECT, aud: PROJECT, sub, iat: t, auth_time: t, exp: t + 600, firebase: { sign_in_provider: 'google.com' }, ...claims });
    return head + '.' + Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, Buffer.from(head))).toString('base64url');
  };
  return { mf, db, pics, idToken };
}

// A browser: keeps its own cookies.
export function browser(mf, ip = '41.40.0.1') {
  const jar = {};
  return async function call(method, path, body, headers = {}) {
    const raw = body instanceof Uint8Array;
    const send = () => mf.dispatchFetch('https://tmt.test' + path, { method, body: body === undefined || raw ? body : JSON.stringify(body), redirect: 'manual',
      headers: { 'CF-Connecting-IP': ip, ...(body === undefined ? {} : { 'Content-Type': raw ? 'image/jpeg' : 'application/json', Origin: 'https://tmt.test' }), Cookie: Object.entries(jar).map(c => c.join('=')).join('; '), ...headers } });
    // The server refuses an oversized upload without reading it, and the local connection can then drop
    // before the answer is read ('fetch failed'). Such an upload changed nothing, so it is sent once more.
    const res = await send().catch(e => { if (!raw) throw e; return send(); });
    for (const c of res.headers.getSetCookie()) { const [, k, v] = c.match(/^([^=]+)=([^;]*)/); if (v) jar[k] = v; else delete jar[k]; }
    if (/^(image|audio)\//.test(res.headers.get('Content-Type') || '')) return { status: res.status, data: new Uint8Array(await res.arrayBuffer()), headers: res.headers };
    const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  };
}
export const secret = () => randomBytes(32).toString('base64url');
