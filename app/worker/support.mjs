import { announce } from './push.mjs';
import { settings } from './desk.mjs';
import { face } from './insight.mjs';
import { later } from './alerts.mjs';
import { copy } from './mail.mjs';
// People write to the team from inside the app, and staff answer from the dashboard.
const DAY = 86400, PAGE = 50, LATEST = 200;
const now = () => Math.floor(Date.now() / 1000);

const rows = async (api, uid) => (await api.q('SELECT * FROM (SELECT * FROM support WHERE uid=? ORDER BY id DESC LIMIT ?) ORDER BY id', uid, LATEST).all()).results;
const open = async (api, uid) => !!(await api.q('SELECT open FROM support_talks WHERE uid=?', uid).first())?.open;
const words = (api, r) => api.keys.open(r.text, 'support:' + r.uid);
const talk = (api, uid, waiting) => api.q('INSERT INTO support_talks(uid,at,open,waiting) VALUES(?1,?2,1,?3) ON CONFLICT(uid) DO UPDATE SET at=excluded.at,open=1,waiting=excluded.waiting', uid, now(), waiting);

export const unread = async (api, u) => (await api.q('SELECT count(*) AS n FROM support WHERE uid=? AND staff IS NOT NULL AND seen IS NULL', u.id).first()).n || undefined;
export async function mine(api, u) {
  const list = await rows(api, u.id);
  if (list.some(r => r.staff && !r.seen)) await api.q('UPDATE support SET seen=? WHERE uid=? AND staff IS NOT NULL AND seen IS NULL', now(), u.id).run();
  // Which member of staff wrote is not shown.
  return { items: await Promise.all(list.map(async r => ({ id: r.id, mine: !r.staff, text: await words(api, r), at: r.at }))), open: await open(api, u.id) };
}
export async function write(api, u, b, { need, line }) {
  need((await settings(api.env)).support, 403, 'feature_off');
  const text = line(b.text, 1000, 'bad_support', { multiline: true }); await api.limit('support', u.id, 20, DAY);
  await api.env.DB.batch([api.q('INSERT INTO support(uid,text,at) VALUES(?,?,?)', u.id, await api.keys.seal(text, 'support:' + u.id), now()), talk(api, u.id, 1)]);
  later(api, 'support');
  return mine(api, u);
}
export const forget = (api, uid) => ['support', 'support_talks'].map(t => api.q(`DELETE FROM ${t} WHERE uid=?`, uid));
// A closed conversation goes after a year.
export const cleanup = (run, t) => [run('DELETE FROM support WHERE uid IN (SELECT uid FROM support_talks WHERE open=0 AND at<?)', t - 365 * DAY), run('DELETE FROM support_talks WHERE open=0 AND at<?', t - 365 * DAY)];

// --- the dashboard's side ---
export const counts = api => api.q('SELECT count(*) AS open,min(at) AS oldest FROM support_talks WHERE open=1 AND waiting=1');
export async function talks(api, need) {
  const p = api.url.searchParams, state = p.get('state') || 'waiting', where = { waiting: 't.open=1 AND t.waiting=1', answered: 't.open=1 AND t.waiting=0', closed: 't.open=0' }[state]; need(where, 400, 'bad_value');
  // Whoever has waited longest comes first; everything else is newest first.
  const old = state === 'waiting', skip = Math.max(0, Number(p.get('cursor')) || 0);
  const { results } = await api.q(`SELECT t.at,t.open,t.waiting,t.uid,u.handle,u.name,u.avatar,u.verified,u.plus_until,s.text,s.staff FROM support_talks t JOIN users u ON u.id=t.uid
    JOIN support s ON s.id=(SELECT max(id) FROM support x WHERE x.uid=t.uid) WHERE ${where} ORDER BY t.at ${old ? '' : 'DESC'},t.uid LIMIT ? OFFSET ?`, PAGE + 1, skip).all();
  return { next: results.length > PAGE ? skip + PAGE : null, items: await Promise.all(results.slice(0, PAGE).map(async r => ({ id: r.uid, at: r.at, open: !!r.open, waiting: !!r.waiting, last: (await words(api, r)).slice(0, 120), mine: !!r.staff, by: face(api, r) }))) };
}
export async function read(api, u) {
  const linked = !!(await api.q("SELECT 1 FROM vault WHERE k='mail_token'").first());
  return { by: face(api, u), open: await open(api, u.id), canMail: linked && !!u.email, items: await Promise.all((await rows(api, u.id)).map(async r => ({ id: r.id, staff: r.staff, text: await words(api, r), at: r.at, seen: r.seen }))) };
}
export async function answer(api, u, b, { need, line }, log) {
  if (b.close === true) {
    need((await api.q('UPDATE support_talks SET open=0,waiting=0 WHERE uid=? AND open=1', u.id).run()).meta.changes, 409, 'closed_already');
    await log(api, 'support_close', u.handle, null, u.id).run(); return read(api, u);
  }
  const text = line(b.text, 1000, 'bad_support', { multiline: true }), t = now();
  // What was said stays in the encrypted conversation. The notification only says that there is an answer, in both
  // languages because the server does not know which one they read.
  const notice = { uid: u.id, title: 'TellMeToo', text: 'ردينا على رسالتك\nWe replied to your message', link: '/support' };
  const done = await api.env.DB.batch([api.q('INSERT INTO support(uid,staff,text,at) VALUES(?,?,?,?)', u.id, api.staffId, await api.keys.seal(text, 'support:' + u.id), t), talk(api, u.id, 0),
    // The phone learns of it the way it learns of any notification.
    api.q('INSERT INTO notices(uid,at,staff,title,text,link,reach) VALUES(?,?,?,?,?,?,1) RETURNING id', u.id, t, api.staffId, notice.title, notice.text, notice.link), log(api, 'support_answer', u.handle, null, u.id)]);
  api.ctx?.waitUntil?.(Promise.resolve().then(() => announce(api.env, { id: done[2].results[0].id, ...notice }, api.pushFetcher)).catch(e => console.error('announce error', e?.name)));
  // Staff can also send it to their email, from the app's Gmail.
  const mailed = b.email === true ? await copy(api, u, text).catch(() => false) : undefined;
  return { ...await read(api, u), mailed };
}
