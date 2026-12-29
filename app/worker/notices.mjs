import { announce } from './push.mjs';
import { face } from './insight.mjs';
// Notifications staff write in the dashboard. They are kept here and shown inside the app; the phone push is only the knock.
const DAY = 86400, PAGE = 50;
const now = () => Math.floor(Date.now() / 1000);

// People see what was sent to them, and what was sent to everyone since they joined. Older than a month is gone from the app.
const MINE = '(n.uid=?1 OR (n.uid IS NULL AND n.at>=?2)) AND n.at>?3 AND n.gone IS NULL';
const mine = u => [u.id, u.created, now() - 30 * DAY];

export const unseen = async (api, u) => (await api.q(`SELECT count(*) AS n FROM notices n WHERE n.id>?4 AND ${MINE}`, ...mine(u), u.notice_seen || 0).first()).n;
export async function list(api, u) {
  const { results } = await api.q(`SELECT n.id,n.title,n.text,n.link,n.at FROM notices n WHERE ${MINE} ORDER BY n.id DESC LIMIT 30`, ...mine(u)).all();
  return { items: results.map(n => ({ ...n, seen: n.id <= (u.notice_seen || 0) })) };
}
export async function saw(api, u, id, need) {
  need(Number.isSafeInteger(id) && id > 0, 400, 'bad_value');
  // An id ahead of the newest notice would hide the ones not written yet.
  const top = (await api.q(`SELECT max(n.id) AS id FROM notices n WHERE n.id<=?4 AND ${MINE}`, ...mine(u), id).first()).id;
  // Counted and moved together, so opening the list on two phones counts once.
  if (top) await api.env.DB.batch([
    api.q(`UPDATE notices AS n SET seen=seen+1 WHERE n.id>(SELECT notice_seen FROM users WHERE id=?1) AND n.id<=?4 AND ${MINE}`, ...mine(u), top),
    api.q('UPDATE users SET notice_seen=max(notice_seen,?) WHERE id=?', top, u.id)]);
  return { ok: true };
}
export async function opened(api, u, id, need) {
  need(Number.isSafeInteger(id) && id > 0, 400, 'bad_value');
  need(await api.q(`SELECT 1 FROM notices n WHERE n.id=?4 AND ${MINE}`, ...mine(u), id).first(), 404, 'not_found');
  const first = await api.q('INSERT OR IGNORE INTO notice_opens VALUES(?,?)', id, u.id).run();
  if (first.meta.changes) await api.q('UPDATE notices SET opened=opened+1 WHERE id=?', id).run();
  return { ok: true };
}
export const forget = (api, uid) => ['notices', 'notice_opens'].map(t => api.q(`DELETE FROM ${t} WHERE uid=?`, uid));

// --- the dashboard's side ---
export async function sent(api) {
  const p = api.url.searchParams, uid = p.get('uid'), at = Number(p.get('cursor')) || Number.MAX_SAFE_INTEGER;
  const { results } = await api.q(`SELECT n.*,u.handle,u.name,u.avatar,u.verified,u.plus_until FROM notices n LEFT JOIN users u ON u.id=n.uid WHERE n.id<?1 ${uid ? 'AND n.uid=?3' : ''} ORDER BY n.id DESC LIMIT ?2`, at, PAGE + 1, ...(uid ? [uid] : [])).all();
  const rows = results.slice(0, PAGE);
  return { next: results.length > PAGE ? rows.at(-1).id : null,
    items: rows.map(n => ({ id: n.id, at: n.at, staff: n.staff, title: n.title, text: n.text, link: n.link, reach: n.reach, seen: n.seen, opened: n.opened, gone: n.gone, to: n.uid ? face(api, n) : null })) };
}
export async function send(api, b, { need, line }, log) {
  const title = line(b.title, 50, 'bad_title'), text = line(b.text, 200, 'bad_text', { multiline: true }), link = b.link ?? null;
  // Only a place inside the app: a notification from us must never lead anywhere else.
  need(link === null || (typeof link === 'string' && link.length <= 80 && /^\/(?:[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*)?$/i.test(link)), 400, 'bad_link');
  need(b.uid === null || typeof b.uid === 'string', 400, 'bad_value');
  const u = b.uid === null ? null : await api.q("SELECT id,handle FROM users WHERE id=? AND status='active'", b.uid).first(); need(b.uid === null || u, 404, 'not_found');
  // A second press, or a retry after a lost answer, must not reach people twice.
  need(!await api.q('SELECT 1 FROM notices WHERE uid IS ? AND title=? AND text=? AND at>? AND gone IS NULL', b.uid, title, text, now() - 600).first(), 409, 'sent_already');
  const reach = u ? 1 : (await api.q("SELECT count(*) AS n FROM users WHERE status='active'").first()).n;
  const [made] = await api.env.DB.batch([api.q('INSERT INTO notices(uid,at,staff,title,text,link,reach) VALUES(?,?,?,?,?,?,?) RETURNING id', b.uid, now(), api.staffId, title, text, link, reach), log(api, 'notice_send', u?.handle ?? null, title, b.uid)]);
  const id = made.results[0].id;
  api.ctx?.waitUntil?.(Promise.resolve().then(() => announce(api.env, { id, uid: b.uid, title, text, link }, api.pushFetcher)).catch(e => console.error('announce error', e?.name)));
  return { id, reach };
}
export async function takeBack(api, id, need, log) {
  const n = await api.q('UPDATE notices SET gone=? WHERE id=? AND gone IS NULL RETURNING title,uid', now(), id).first(); need(n, 404, 'not_found');
  await log(api, 'notice_remove', null, n.title, n.uid).run(); return { ok: true };
}
