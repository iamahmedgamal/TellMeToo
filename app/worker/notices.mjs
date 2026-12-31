import { announce } from './push.mjs';
import { face } from './insight.mjs';
// Notifications staff write in the dashboard. They are kept here and shown inside the app; the phone push is only the knock.
const DAY = 86400, PAGE = 50;
const now = () => Math.floor(Date.now() / 1000);

// People see what was sent to them, and what was sent to everyone since they joined. Older than a month is gone from the app.
const MINE = '(n.uid=?1 OR (n.uid IS NULL AND n.grp IS NULL AND n.at>=?2) OR (n.grp IS NOT NULL AND EXISTS(SELECT 1 FROM notice_to t WHERE t.notice=n.id AND t.uid=?1))) AND n.at>?3 AND n.gone IS NULL';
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
export const forget = (api, uid) => ['notices', 'notice_opens', 'planned', 'notice_to'].map(t => api.q(`DELETE FROM ${t} WHERE uid=?`, uid));

// --- the dashboard's side ---
// Groups staff can write to. Each is a condition on the account `u`, and ?1 is now.
const GROUPS = {
  new: `u.created>?1-${7 * DAY}`,
  away7: `coalesce(u.seen,u.created)<?1-${7 * DAY}`,
  away30: `coalesce(u.seen,u.created)<?1-${30 * DAY}`,
  unanswered: "EXISTS(SELECT 1 FROM messages m WHERE m.uid=u.id AND m.box='inbox' AND m.replied IS NULL)",
  silent: "NOT EXISTS(SELECT 1 FROM messages m WHERE m.uid=u.id AND m.sender<>'self')",
  plus: 'u.plus_until>?1',
  free: 'coalesce(u.plus_until,0)<=?1',
  android: "EXISTS(SELECT 1 FROM sessions s WHERE s.uid=u.id AND s.client='android' AND s.expires>?1)",
};
export async function groups(api) {
  const names = Object.keys(GROUPS), r = await api.q(`SELECT ${names.map(g => `coalesce(sum(${GROUPS[g]}),0) AS ${g}`).join(',')},count(*) AS everyone FROM users u WHERE u.status='active' AND ?1=?1`, now()).first();
  return { everyone: r.everyone, groups: Object.fromEntries(names.map(g => [g, r[g]])) };
}
// Runs in the same step as the insert before it: a notice for a group arrives with reach -1, and leaves with its people.
const fill = (run, t, names) => names.length ? [...names.map(g => run(`INSERT OR IGNORE INTO notice_to SELECT n.id,u.id FROM notices n JOIN users u ON u.status='active' AND ${GROUPS[g]} WHERE n.reach=-1 AND n.grp=?2 AND ?1=?1`, t, g)),
  run('UPDATE notices SET reach=(SELECT count(*) FROM notice_to t WHERE t.notice=notices.id) WHERE reach=-1')] : [];

export async function sent(api) {
  const p = api.url.searchParams, uid = p.get('uid'), at = Number(p.get('cursor')) || Number.MAX_SAFE_INTEGER;
  const { results } = await api.q(`SELECT n.*,u.handle,u.name,u.avatar,u.verified,u.plus_until FROM notices n LEFT JOIN users u ON u.id=n.uid WHERE n.id<?1 AND n.link IS NOT '/support' AND n.staff<>'alert' ${uid ? 'AND n.uid=?3' : ''} ORDER BY n.id DESC LIMIT ?2`, at, PAGE + 1, ...(uid ? [uid] : [])).all();
  const rows = results.slice(0, PAGE);
  const plans = p.get('cursor') ? undefined : (await api.q(`SELECT n.*,u.handle,u.name,u.avatar,u.verified,u.plus_until FROM planned n LEFT JOIN users u ON u.id=n.uid ${uid ? 'WHERE n.uid=?' : ''} ORDER BY n.at,n.id LIMIT 200`, ...(uid ? [uid] : [])).all()).results;
  return { next: results.length > PAGE ? rows.at(-1).id : null, planned: plans?.map(n => ({ id: n.id, at: n.at, staff: n.staff, title: n.title, text: n.text, link: n.link, to: n.uid ? face(api, n) : null, group: n.grp })),
    items: rows.map(n => ({ id: n.id, at: n.at, staff: n.staff, title: n.title, text: n.text, link: n.link, reach: n.reach, seen: n.seen, opened: n.opened, gone: n.gone, to: n.uid ? face(api, n) : null, group: n.grp })) };
}
// Only a place inside the app: nothing from us may ever lead anywhere else.
export const inside = link => typeof link === 'string' && link.length <= 80 && /^\/(?:[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*)?$/i.test(link);
export async function send(api, b, { need, line }, log) {
  const title = line(b.title, 50, 'bad_title'), text = line(b.text, 200, 'bad_text', { multiline: true }), link = b.link ?? null;
  need(link === null || inside(link), 400, 'bad_link');
  need(b.uid === null || typeof b.uid === 'string', 400, 'bad_value');
  const u = b.uid === null ? null : await api.q("SELECT id,handle FROM users WHERE id=? AND status='active'", b.uid).first(); need(b.uid === null || u, 404, 'not_found');
  const grp = b.group ?? null; need(grp === null || (b.uid === null && Object.hasOwn(GROUPS, grp)), 400, 'bad_group');
  // A second press, or a retry after a lost answer, must not reach people twice.
  need(!await api.q('SELECT 1 FROM notices WHERE uid IS ? AND grp IS ? AND title=? AND text=? AND at>? AND gone IS NULL', b.uid, grp, title, text, now() - 600).first(), 409, 'sent_already');
  if (b.at !== undefined) {
    need(Number.isInteger(b.at) && b.at > now() && b.at <= now() + 60 * DAY, 400, 'bad_time');
    need(!await api.q('SELECT 1 FROM planned WHERE uid IS ? AND grp IS ? AND title=? AND text=? AND at=?', b.uid, grp, title, text, b.at).first(), 409, 'sent_already');
    const [made] = await api.env.DB.batch([api.q('INSERT INTO planned(uid,at,staff,title,text,link,grp) VALUES(?,?,?,?,?,?,?) RETURNING id', b.uid, b.at, api.staffId, title, text, link, grp), log(api, 'notice_plan', u?.handle ?? null, title, b.uid)]);
    return { id: made.results[0].id, at: b.at };
  }
  if (grp) {
    const t = now(), out = await api.env.DB.batch([api.q('INSERT INTO notices(uid,at,staff,title,text,link,reach,grp) VALUES(NULL,?,?,?,?,?,-1,?) RETURNING id', t, api.staffId, title, text, link, grp), ...fill((sql, ...p) => api.q(sql, ...p), t, [grp]), log(api, 'notice_send', null, title)]);
    const { id } = out[0].results[0]; return { id, reach: (await api.q('SELECT reach FROM notices WHERE id=?', id).first()).reach };
  }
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
export async function cancel(api, id, need, log) {
  const n = await api.q('DELETE FROM planned WHERE id=? RETURNING title,uid', id).first(); need(n, 404, 'not_found');
  await log(api, 'notice_cancel', null, n.title, n.uid).run(); return { ok: true };
}
// Moved in one step, so two servers looking at the same moment cannot send one twice.
export async function due(env, ctx, fetcher) {
  const t = now(); if (!await env.DB.prepare('SELECT 1 FROM planned WHERE at<=? LIMIT 1').bind(t).first()) return;
  const run = (sql, ...p) => env.DB.prepare(sql).bind(...p);
  const waiting = (await run('SELECT DISTINCT grp FROM planned WHERE at<=? AND grp IS NOT NULL', t).all()).results.map(r => r.grp);
  const [made] = await env.DB.batch([
    env.DB.prepare("INSERT INTO notices(uid,at,staff,title,text,link,grp,reach) SELECT uid,at,staff,title,text,link,grp,CASE WHEN grp IS NOT NULL THEN -1 WHEN uid IS NULL THEN (SELECT count(*) FROM users WHERE status='active') ELSE 1 END FROM planned WHERE at<=? ORDER BY at,id RETURNING id,uid,title,text,link").bind(t),
    env.DB.prepare('DELETE FROM planned WHERE at<=?').bind(t), ...fill(run, t, waiting)]);
  for (const n of made.results) ctx?.waitUntil?.(announce(env, n, fetcher));
}
