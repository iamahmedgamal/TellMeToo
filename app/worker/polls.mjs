// Polls: a page owner asks, signed-in people vote once, and everyone sees only how many chose what.
// The title is sealed like messages; option words are short and public, picture options are reply pictures.
import { claim, drop, picUrl } from './pics.mjs';
import { check } from './looks.mjs';
const now = () => Math.floor(Date.now() / 1000);
const OPEN = 10;

async function shape(api, p, v) {
  const counts = JSON.parse(p.counts), options = JSON.parse(p.options);
  const mine = v ? await api.q('SELECT choice FROM poll_votes WHERE pid=? AND uid=?', p.id, v.id).first('choice') : null;
  const show = mine !== null || v?.id === p.uid || !!p.closed;
  return { id: p.id, title: await api.keys.open(p.title, 'poll:' + p.uid), at: p.created, closed: !!p.closed || undefined, total: p.total, mine: v?.id === p.uid || undefined,
    voted: mine ?? undefined, options: options.map((o, i) => ({ ...(p.pics ? { pic: picUrl(o) } : { text: o }), ...(show ? { n: counts[i], pct: p.total ? Math.round(counts[i] * 100 / p.total) : 0 } : {}) })) };
}

export async function make(api, u, b, { need, line, ownText }) {
  const title = ownText(line(b.title, 120, 'bad_title'));
  const pics = Array.isArray(b.pics), list = pics ? b.pics : b.options;
  need(Array.isArray(list) && list.length >= 2 && list.length <= 4, 400, 'bad_options');
  const options = pics ? list : list.map(o => ownText(line(o, 60, 'bad_options')));
  need(new Set(options).size === options.length, 400, 'bad_options');
  need((await api.q('SELECT count(*) AS n FROM polls WHERE uid=? AND closed IS NULL', u.id).first('n')) < OPEN, 409, 'too_many_polls');
  await api.limit('poll', u.id, 20, 86400);
  if (pics) for (const id of options) await claim(api.env, u.id, id, need);
  const r = await api.q('INSERT INTO polls(uid,title,options,pics,counts,created) VALUES(?,?,?,?,?,?) RETURNING *', u.id, await api.keys.seal(title, 'poll:' + u.id), JSON.stringify(options), +pics, JSON.stringify(options.map(() => 0)), now()).first();
  if (pics) await check(api, u.id, 'poll', options, r.id);
  return shape(api, r, u);
}
export async function ofPage(api, uid, v) {
  const { results } = await api.q('SELECT * FROM polls WHERE uid=? ORDER BY closed IS NOT NULL, id DESC LIMIT 6', uid).all();
  return Promise.all(results.map(p => shape(api, p, v)));
}
export async function one(api, id, v, need) {
  const p = await api.q("SELECT p.* FROM polls p JOIN users u ON u.id=p.uid AND u.status='active' WHERE p.id=?", Number(id)).first(); need(p, 404, 'no_poll');
  return { ...await shape(api, p, v), handle: (await api.q('SELECT handle FROM users WHERE id=?', p.uid).first('handle')) };
}
export async function vote(api, u, id, b, need) {
  const p = await api.q('SELECT * FROM polls WHERE id=?', Number(id)).first(); need(p, 404, 'no_poll'); need(!p.closed, 409, 'poll_closed');
  const n = JSON.parse(p.options).length; need(Number.isInteger(b.choice) && b.choice >= 0 && b.choice < n, 400, 'bad_value');
  await api.limit('vote', u.id, 300, 86400);
  const r = await api.q('INSERT OR IGNORE INTO poll_votes VALUES(?,?,?,?)', p.id, u.id, b.choice, now()).run();
  // Counted in one statement, so two votes at once both count.
  if (r.meta.changes) await api.q('UPDATE polls SET total=total+1, counts=json_set(counts, ?, json_extract(counts, ?) + 1) WHERE id=?', `$[${b.choice}]`, `$[${b.choice}]`, p.id).run();
  return shape(api, await api.q('SELECT * FROM polls WHERE id=?', p.id).first(), u);
}
export async function close(api, u, id, need) {
  const r = await api.q('UPDATE polls SET closed=? WHERE id=? AND uid=? AND closed IS NULL RETURNING *', now(), Number(id), u.id).first(); need(r, 404, 'no_poll');
  return shape(api, r, u);
}
export async function remove(api, u, id, need) {
  const p = await api.q('SELECT * FROM polls WHERE id=? AND uid=?', Number(id), u.id).first(); need(p, 404, 'no_poll');
  await api.env.DB.batch([api.q('DELETE FROM poll_votes WHERE pid=?', p.id), api.q('DELETE FROM polls WHERE id=?', p.id)]);
  if (p.pics) await drop(api.env, JSON.parse(p.options));
  return { ok: true };
}
// When an account goes: its polls and its votes. Picture options go with the account's other pictures.
export const forget = (api, uid) => [api.q('DELETE FROM poll_votes WHERE uid=?1 OR pid IN (SELECT id FROM polls WHERE uid=?1)', uid), api.q('DELETE FROM polls WHERE uid=?1', uid)];
