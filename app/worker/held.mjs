import { face } from './insight.mjs';
// Messages with insults in them wait here for staff before their owner sees anything. If nobody looks within a day,
// one goes to the owner's filtered box, which is where it would have gone without a review.
const DAY = 86400, PAGE = 50;
const now = () => Math.floor(Date.now() / 1000);

export const hold = (api, m) => api.q('INSERT INTO held(uid,body,sender,receipt,created,trace,from_uid,prompt) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(receipt) DO NOTHING', m.uid, m.body, m.sender, m.receipt, m.created, m.trace, m.from, m.prompt ?? null).run();
// Someone the owner blocked in the meantime is dropped, not delivered.
const move = (run, where, box, ...p) => [
  run(`INSERT INTO messages(uid,body,sender,receipt,box,created,trace,from_uid,prompt) SELECT h.uid,h.body,h.sender,h.receipt,'${box}',h.created,h.trace,h.from_uid,h.prompt FROM held h WHERE ${where}
    AND NOT EXISTS(SELECT 1 FROM blocks b WHERE b.uid=h.uid AND b.sender=h.sender) ORDER BY h.id ON CONFLICT(receipt) DO NOTHING`, ...p),
  run(`DELETE FROM held AS h WHERE ${where}`, ...p)];
export const overdue = (run, t) => move(run, 'h.created<?', 'filtered', t - DAY);
export const forget = (api, uid) => [api.q('DELETE FROM held WHERE uid=?', uid), api.q('UPDATE held SET from_uid=NULL WHERE from_uid=?', uid)];
export const counts = api => api.q('SELECT count(*) AS open,min(created) AS oldest FROM held');

// Staff see the words and how the sender behaves elsewhere, not where they are: that stays with reported messages.
export async function list(api) {
  const at = Number(api.url.searchParams.get('cursor')) || 0;
  const { results } = await api.q(`SELECT h.id,h.body,h.created,h.uid,h.from_uid IS NOT NULL AS named,u.handle,u.name,u.avatar,u.verified,u.plus_until,
    (SELECT count(*) FROM messages m WHERE m.sender=h.sender) AS sent,(SELECT count(*) FROM held x WHERE x.sender=h.sender) AS waiting,(SELECT count(*) FROM reports r WHERE r.sender=h.sender) AS reports
    FROM held h JOIN users u ON u.id=h.uid WHERE h.id>? ORDER BY h.id LIMIT ?`, at, PAGE + 1).all();
  const rows = results.slice(0, PAGE);
  return { next: results.length > PAGE ? rows.at(-1).id : null, items: await Promise.all(rows.map(async h => ({ id: h.id, at: h.created, until: h.created + DAY, text: await api.keys.open(h.body, 'msg:' + h.uid), named: !!h.named, to: face(api, h), sender: { sent: h.sent, waiting: h.waiting, reports: h.reports } }))) };
}
// `inbox` lets it through, `filtered` leaves it to the owner, `delete` drops it, `ban` also stops the sender and drops the rest of theirs.
export async function decide(api, id, b, { need, ban, notify }, log) {
  need(['inbox', 'filtered', 'delete', 'ban'].includes(b.decision), 400, 'bad_value');
  const h = await api.q('SELECT h.*,u.handle FROM held h JOIN users u ON u.id=h.uid WHERE h.id=?', id).first(); need(h, 404, 'not_found');
  const run = (s, ...p) => api.q(s, ...p);
  const done = await api.env.DB.batch([...(b.decision === 'inbox' || b.decision === 'filtered' ? move(run, 'h.id=?', b.decision, id)
    : b.decision === 'delete' ? [run('DELETE FROM held WHERE id=?', id)] : [ban(api, h.sender), run('DELETE FROM held WHERE sender=?', h.sender)]), log(api, 'held_' + b.decision, h.handle, null, h.uid)]);
  if (b.decision === 'inbox' && done[0].meta.changes) notify(h.uid);
  return { ok: true };
}
