import { drop, picUrl } from './pics.mjs';
import { face } from './insight.mjs';
// Polls as staff see them: the question, the options and the counts. Who chose what is not shown here either.
const PAGE = 30;
const now = () => Math.floor(Date.now() / 1000);

export async function list(api) {
  const p = api.url.searchParams, uid = p.get('uid') || '';
  const { results } = await api.q(`SELECT p.*,u.handle,u.name,u.avatar,u.verified,u.plus_until FROM polls p JOIN users u ON u.id=p.uid WHERE p.id<?1 AND (?2='' OR p.uid=?2) ORDER BY p.id DESC LIMIT ?3`, Number(p.get('cursor')) || Number.MAX_SAFE_INTEGER, uid, PAGE + 1).all();
  const rows = results.slice(0, PAGE);
  return { next: results.length > PAGE ? rows.at(-1).id : null, items: await Promise.all(rows.map(async r => {
    const counts = JSON.parse(r.counts);
    return { id: r.id, at: r.created, closed: r.closed, total: r.total, title: await api.keys.open(r.title, 'poll:' + r.uid), by: face(api, r), options: JSON.parse(r.options).map((o, i) => ({ ...(r.pics ? { pic: api.url.origin + picUrl(o) } : { text: o }), n: counts[i] })) };
  })) };
}
const find = async (api, id, need) => { const p = await api.q('SELECT p.*,u.handle FROM polls p JOIN users u ON u.id=p.uid WHERE p.id=?', id).first(); need(p, 404, 'not_found'); return p; };
export async function close(api, id, need, log) {
  const p = await find(api, id, need); need(!p.closed, 409, 'poll_closed');
  await api.env.DB.batch([api.q('UPDATE polls SET closed=? WHERE id=?', now(), id), log(api, 'poll_close', p.handle, null, p.uid)]); return { ok: true };
}
export async function remove(api, id, need, log) {
  const p = await find(api, id, need);
  await api.env.DB.batch([api.q('DELETE FROM poll_votes WHERE pid=?', id), api.q('DELETE FROM polls WHERE id=?', id), log(api, 'poll_remove', p.handle, null, p.uid)]);
  if (p.pics) await drop(api.env, JSON.parse(p.options)); return { ok: true };
}
