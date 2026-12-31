import { dayOf } from './insight.mjs';
import { settings } from './desk.mjs';
// Questions from TellMeToo for the person to answer. Everyone draws their own at random, one new one a day, and the ones
// they have not answered stay until they answer or skip them.
const DAY = 86400, now = () => Math.floor(Date.now() / 1000);
export const KINDS = ['me', 'memory', 'fun', 'honest', 'opinion', 'whatif'];
const CATCH_UP = 3, PILE = 15;

async function draw(api, u, days) {
  const pick = () => api.q('SELECT id FROM questions WHERE live=1 AND id NOT IN (SELECT qid FROM user_questions WHERE uid=?) ORDER BY random() LIMIT ?', u.id, days.length).all();
  let { results } = await pick();
  if (results.length < days.length) {
    // They have been through the whole bank, so finished ones may come round again.
    await api.q('DELETE FROM user_questions WHERE uid=? AND state>0 AND coalesce(day,0)<?', u.id, dayOf()).run(); ({ results } = await pick());
  }
  if (!results.length) return [];
  // Two phones opening at once both get here; the day can be filled only once.
  await api.env.DB.batch(results.map((r, i) => api.q('INSERT OR IGNORE INTO user_questions(uid,qid,at,day) VALUES(?,?,?,?)', u.id, r.id, now(), days[i])));
  return results.map(r => r.id);
}
const FIELDS = 'q.id,q.kind,q.ar,q.en,x.at';
export async function list(api, u) {
  if (!(await settings(api.env)).daily) return { items: [] };
  const today = dayOf(), had = await api.q('SELECT max(day) AS last,coalesce(sum(state=0),0) AS open FROM user_questions WHERE uid=?', u.id).first();
  const due = Math.min(had.last ? today - had.last : 1, CATCH_UP, Math.max(1, PILE - had.open));
  if (due > 0) await draw(api, u, Array.from({ length: due }, (_, i) => today - i));
  const { results } = await api.q(`SELECT ${FIELDS} FROM user_questions x JOIN questions q ON q.id=x.qid WHERE x.uid=? AND x.state=0 ORDER BY x.at DESC,x.day DESC LIMIT 50`, u.id).all();
  return { items: results };
}
export async function more(api, u, need) {
  await api.feature('daily'); await api.limit('question', u.id, 30, DAY);
  const [id] = await draw(api, u, [null]); need(id, 404, 'no_question');
  return { item: await api.q(`SELECT ${FIELDS} FROM user_questions x JOIN questions q ON q.id=x.qid WHERE x.uid=? AND x.qid=?`, u.id, id).first() };
}
const given = async (api, u, id, need) => { const q = await api.q('SELECT q.* FROM user_questions x JOIN questions q ON q.id=x.qid WHERE x.uid=? AND x.qid=? AND x.state=0', u.id, Number(id)).first(); need(q, 404, 'no_question'); return q; };
const mark = (api, u, id, state) => api.q('UPDATE user_questions SET state=? WHERE uid=? AND qid=?', state, u.id, id).run();
export async function skip(api, u, id, need) { const q = await given(api, u, id, need); await mark(api, u, q.id, 2); return { ok: true }; }
export async function answer(api, u, id, b, need) {
  const q = await given(api, u, id, need); need(b.lang === 'ar' || b.lang === 'en', 400, 'bad_value');
  const asked = await api.askSelf(u, { text: q[b.lang] });
  let done; try { done = await api.act(u, asked.id, 'reply', b); }
  // A refused answer must not leave the bare question in their inbox.
  catch (e) { await api.q("DELETE FROM messages WHERE id=? AND uid=? AND sender='self' AND replied IS NULL", asked.id, u.id).run(); throw e; }
  await mark(api, u, q.id, 1); return done;
}

// --- the dashboard's side ---
const PAGE = 50;
export async function bank(api, need) {
  const p = api.url.searchParams, q = (p.get('q') || '').trim().slice(0, 60).replace(/[\\%_]/g, '\\$&'), kind = p.get('kind') || '', live = p.get('live') || '';
  need((!kind || KINDS.includes(kind)) && ['', '0', '1'].includes(live), 400, 'bad_value');
  const { results } = await api.q(`SELECT q.id,q.kind,q.ar,q.en,q.live,q.at,(SELECT count(*) FROM user_questions x WHERE x.qid=q.id) AS given,(SELECT count(*) FROM user_questions x WHERE x.qid=q.id AND x.state=1) AS answered,(SELECT count(*) FROM user_questions x WHERE x.qid=q.id AND x.state=2) AS skipped
    FROM questions q WHERE q.id<?1 AND (?2='' OR q.ar LIKE '%'||?2||'%' ESCAPE '\\' OR q.en LIKE '%'||?2||'%' ESCAPE '\\') AND (?3='' OR q.kind=?3) AND (?4='' OR q.live=CAST(?4 AS INTEGER)) ORDER BY q.id DESC LIMIT ?5`, Number(p.get('cursor')) || Number.MAX_SAFE_INTEGER, q, kind, live, PAGE + 1).all();
  const rows = results.slice(0, PAGE), { results: counts } = await api.q('SELECT kind,count(*) AS n,sum(live) AS live FROM questions GROUP BY kind').all();
  return { items: rows.map(r => ({ ...r, live: !!r.live })), next: results.length > PAGE ? rows.at(-1).id : null, counts };
}
const both = (b, { need, line }) => { need(KINDS.includes(b.kind), 400, 'bad_value'); return [b.kind, line(b.ar, 140, 'bad_bank_question'), line(b.en, 140, 'bad_bank_question')]; };
export async function add(api, b, kit, log) {
  kit.need(Array.isArray(b.items) && b.items.length && b.items.length <= 100, 400, 'bad_value');
  const rows = b.items.map(item => both(item, kit));
  const done = await api.env.DB.batch(rows.map(r => api.q('INSERT OR IGNORE INTO questions(kind,ar,en,at) VALUES(?,?,?,?)', ...r, now())));
  const added = done.reduce((n, r) => n + r.meta.changes, 0); if (added) await log(api, 'question_add', null, String(added)).run();
  return { added, repeated: rows.length - added };
}
export async function change(api, id, b, kit, log) {
  const old = await api.q('SELECT * FROM questions WHERE id=?', id).first(); kit.need(old, 404, 'not_found');
  const next = both({ ...old, ...b }, kit), live = 'live' in b ? b.live : !!old.live; kit.need(typeof live === 'boolean', 400, 'bad_value');
  try { await api.env.DB.batch([api.q('UPDATE questions SET kind=?,ar=?,en=?,live=? WHERE id=?', ...next, +live, id), log(api, 'question_edit', null, next[1].slice(0, 80))]); }
  catch (e) { kit.need(!/UNIQUE/.test(String(e?.message)), 409, 'question_exists'); throw e; }
  return { ok: true };
}
export async function remove(api, id, need, log) {
  const q = await api.q('DELETE FROM questions WHERE id=? RETURNING ar', id).first(); need(q, 404, 'not_found');
  await api.env.DB.batch([api.q('DELETE FROM user_questions WHERE qid=?', id), log(api, 'question_remove', null, q.ar.slice(0, 80))]); return { ok: true };
}
