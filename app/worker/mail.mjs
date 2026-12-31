import { randomToken } from './crypto.mjs';
import { realOnly } from './insight.mjs';
import { settings } from './desk.mjs';
// Mail from the app's own Gmail, through Google's free Gmail API. Only that one address can be linked, so nobody's
// personal mailbox is ever tied to the app by mistake. Gmail lets a free account send about 500 a day; we stop well before.
export const ADDRESS = 'tellmetoo.app@gmail.com';
const SCOPE = 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/userinfo.email';
const DAY = 86400, MOST = 50, now = () => Math.floor(Date.now() / 1000);
const back = api => 'https://' + (api.env.PUBLIC_HOST || api.url.host) + '/api/desk/mail/back';
const desk = api => (api.env.DESK_ORIGINS || 'https://ijimmy.pages.dev').split(',')[0].trim() + '/tellmetoo#controls/mail';
const web = api => api.pushFetcher || fetch;

const keep = (api, k, text) => api.keys.seal(text, 'vault:' + k).then(v => api.q('INSERT INTO vault VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v,at=excluded.at', k, v, now()));
async function take(api, k) { const r = await api.q('SELECT v,at FROM vault WHERE k=?', k).first(); return r ? { text: await api.keys.open(r.v, 'vault:' + k), at: r.at } : null; }
const client = async api => JSON.parse((await take(api, 'mail_client'))?.text || 'null');
const sentToday = async api => (await api.q('SELECT count(*) AS n FROM mails WHERE at>? AND ok=1', now() - DAY).first()).n;

export async function state(api) {
  const [c, linked, recent] = await Promise.all([client(api), take(api, 'mail_token'), api.q('SELECT m.id,m.at,m.kind,m.address,m.subject,m.ok,u.handle FROM mails m LEFT JOIN users u ON u.id=m.uid ORDER BY m.id DESC LIMIT 30').all()]);
  return { address: ADDRESS, client: c ? { id: c.id } : null, linked: linked ? linked.at : null, redirect: back(api), today: await sentToday(api), limit: (await settings(api.env)).mailPerDay, recent: recent.results };
}
// The client comes from Google Cloud, pasted by an owner. Its secret is never sent back.
export async function setClient(api, b, { need }, log) {
  const id = String(b.id ?? '').trim(), secret = String(b.secret ?? '').trim();
  need(/^[\w-]+\.apps\.googleusercontent\.com$/.test(id) && /^[\w-]{10,100}$/.test(secret), 400, 'bad_client');
  await api.env.DB.batch([await keep(api, 'mail_client', JSON.stringify({ id, secret })), api.q("DELETE FROM vault WHERE k='mail_token'"), log(api, 'mail_client')]);
  return state(api);
}
export async function unlink(api, log) { await api.env.DB.batch([api.q("DELETE FROM vault WHERE k IN ('mail_token','mail_client','mail_state')"), log(api, 'mail_unlink')]); return state(api); }
export async function start(api, { need }) {
  const c = await client(api); need(c, 409, 'no_client');
  const nonce = randomToken(); await (await keep(api, 'mail_state', JSON.stringify({ nonce, staff: api.staffId }))).run();
  const q = new URLSearchParams({ client_id: c.id, redirect_uri: back(api), response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', login_hint: ADDRESS, state: nonce });
  return { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + q };
}
// Google sends the browser back here. No dashboard sign-in rides along, so the one-time state stands for it.
export async function finish(api) {
  const p = api.url.searchParams, go = why => Response.redirect(desk(api) + (why ? '?mail=' + why : '?mail=ok'), 302);
  const st = await take(api, 'mail_state'), c = await client(api); await api.q("DELETE FROM vault WHERE k='mail_state'").run();
  const saved = JSON.parse(st?.text || 'null');
  if (!saved || !c || now() - st.at > 900 || p.get('state') !== saved.nonce) return go('expired');
  if (!p.get('code')) return go('refused');
  const got = await (await web(api)('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: p.get('code'), client_id: c.id, client_secret: c.secret, redirect_uri: back(api), grant_type: 'authorization_code' }) })).json().catch(() => ({}));
  if (!got.refresh_token || !got.access_token) return go('failed');
  const who = await (await web(api)('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + got.access_token } })).json().catch(() => ({}));
  if (String(who.email || '').toLowerCase() !== ADDRESS) return go('wrong_account');
  await api.env.DB.batch([await keep(api, 'mail_token', got.refresh_token), api.q('INSERT INTO desk_log(at,staff,action) VALUES(?,?,?)', now(), saved.staff, 'mail_link')]);
  return go();
}

let access = null;
async function token(api) {
  if (access && access.until > now() + 60) return access.value;
  const [c, r] = [await client(api), await take(api, 'mail_token')]; if (!c || !r) return null;
  const got = await (await web(api)('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, refresh_token: r.text, grant_type: 'refresh_token' }) })).json().catch(() => ({}));
  if (!got.access_token) return null;
  access = { value: got.access_token, until: now() + (got.expires_in || 3000) }; return access.value;
}
const b64 = text => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const b64u = text => b64(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
// Plain text, the way a person writes an email. Arabic reads right to left in every mail app by itself.
const letter = (to, subject, text) => [`From: TellMeToo <${ADDRESS}>`, `To: ${to}`, `Subject: =?UTF-8?B?${b64(subject)}?=`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(text).replace(/.{76}/g, '$&\r\n')].join('\r\n');
const EMAIL = /^[^\s@<>,;"]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

// Each one goes separately, so nobody sees who else got it.
async function deliver(api, list, subject, text, kind) {
  const t = await token(api); if (!t) return { sent: 0, failed: list.length, error: 'not_linked' };
  let sent = 0;
  for (const { address, uid } of list) {
    const ok = (await web(api)('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw: b64u(letter(address, subject, text)) }) }).catch(() => null))?.ok;
    sent += ok ? 1 : 0;
    await api.q('INSERT INTO mails(at,staff,kind,uid,address,subject,ok) VALUES(?,?,?,?,?,?,?)', now(), api.staffId, kind, uid || null, address, subject, ok ? 1 : 0).run();
  }
  return { sent, failed: list.length - sent };
}
// To one person (by account), to everyone in the closed test, or to addresses an owner typed.
export async function send(api, b, { need, line }, log) {
  const subject = line(b.subject, 120, 'bad_subject'), text = line(b.text, 5000, 'bad_text', { multiline: true });
  let list;
  if (b.uid || b.handle) {
    const u = await api.q('SELECT id,handle,email FROM users WHERE id=? OR handle=?', String(b.uid ?? ''), String(b.handle ?? '').replace(/^@/, '').toLowerCase()).first(); need(u, 404, 'not_found'); need(u.email && EMAIL.test(u.email), 409, 'no_email');
    list = [{ address: u.email, uid: u.id }];
  } else if (b.testers === true) {
    const s = await settings(api.env); need(s.testStart, 409, 'no_test');
    list = (await api.q(`SELECT DISTINCT u.id,u.email FROM sessions x JOIN users u ON u.id=x.uid WHERE x.client='android' AND x.seen>=? AND u.email IS NOT NULL AND ${realOnly('u.email')} LIMIT ?`, s.testStart, MOST).all()).results.map(u => ({ address: u.email, uid: u.id }));
  } else {
    need(Array.isArray(b.addresses) && b.addresses.length && b.addresses.length <= MOST, 400, 'bad_address');
    list = [...new Set(b.addresses.map(a => String(a).trim().toLowerCase()))].map(address => { need(EMAIL.test(address), 400, 'bad_address'); return { address }; });
  }
  need(list.length, 409, 'nobody');
  need((await sentToday(api)) + list.length <= (await settings(api.env)).mailPerDay, 429, 'mail_limit');
  const out = await deliver(api, list, subject, text, b.uid || b.handle ? 'person' : b.testers ? 'testers' : 'typed');
  need(out.error !== 'not_linked', 409, 'not_linked');
  await log(api, 'mail_send', null, `${subject} (${out.sent}/${list.length})`, list.length === 1 ? list[0].uid || null : null).run();
  return { ...out, ...await state(api) };
}
// A support answer can also go to the person's email, for when they have not opened the app.
export async function copy(api, u, text) {
  if (!u.email || !EMAIL.test(u.email) || (await sentToday(api)) >= (await settings(api.env)).mailPerDay) return false;
  return (await deliver(api, [{ address: u.email, uid: u.id }], 'ردّ من فريق TellMeToo · Reply from the TellMeToo team', `${text}\n\n—\nتقدر تكمّل الكلام معانا من جوه التطبيق.\nYou can keep talking to us inside the app.\nhttps://tellmetoo.pages.dev`, 'support')).sent === 1;
}
export const cleanup = (run, t) => [run('DELETE FROM mails WHERE at<?', t - 90 * DAY)];
