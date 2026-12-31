// Prompt links: extra links an owner makes, each with its own question, e.g. tellmetoo.pages.dev/boss?q=12.
// The question is sealed like everything else the owner writes. A deleted one stops showing but old messages keep it.
const MAX = 10;
const seal = (api, uid, text) => api.keys.seal(text, 'prompt:' + uid);
const open = (api, uid, body) => api.keys.open(body, 'prompt:' + uid);

export async function list(api, u) {
  const { results } = await api.q('SELECT id, text, created FROM prompts WHERE uid=? AND gone IS NULL ORDER BY id DESC', u.id).all();
  const counts = await api.q('SELECT prompt, count(*) AS n FROM messages WHERE uid=? AND prompt IS NOT NULL GROUP BY prompt', u.id).all();
  const n = new Map(counts.results.map(r => [r.prompt, r.n]));
  return { items: await Promise.all(results.map(async r => ({ id: r.id, text: await open(api, u.id, r.text), at: r.created, messages: n.get(r.id) || 0 }))), max: MAX };
}
export async function make(api, u, b, { need, line, ownText, now }) {
  const text = ownText(line(b.text, 100, 'bad_prompt'));
  const live = await api.q('SELECT count(*) AS n FROM prompts WHERE uid=? AND gone IS NULL', u.id).first('n'); need(live < MAX, 409, 'too_many_prompts');
  const r = await api.q('INSERT INTO prompts(uid,text,created) VALUES(?,?,?) RETURNING id', u.id, await seal(api, u.id, text), now()).first();
  return { id: r.id, text, at: now(), messages: 0 };
}
export async function remove(api, u, id, { need, now }) {
  const r = await api.q('UPDATE prompts SET gone=? WHERE id=? AND uid=? AND gone IS NULL', now(), Number(id), u.id).run(); need(r.meta.changes === 1, 404, 'not_found'); return { ok: true };
}
// For the page someone opens: the question of a live prompt link, or nothing.
export async function forPage(api, uid, q) {
  if (!/^\d{1,12}$/.test(q || '')) return undefined;
  const r = await api.q('SELECT id, text FROM prompts WHERE id=? AND uid=? AND gone IS NULL', Number(q), uid).first();
  return r ? { id: r.id, text: await open(api, uid, r.text) } : undefined;
}
// For send(): the prompt id to keep with the message, if it is this page's and still live.
export async function check(api, uid, id) {
  if (id == null) return null;
  const r = await api.q('SELECT id FROM prompts WHERE id=? AND uid=? AND gone IS NULL', Number(id), uid).first(); return r ? r.id : null;
}
// For the inbox: the question each message came through. Deleted prompts still show, so the message keeps its sense.
export async function forMessages(api, uid, ids) {
  const want = [...new Set(ids.filter(Boolean))]; if (!want.length) return new Map();
  const { results } = await api.q(`SELECT id, text FROM prompts WHERE uid=? AND id IN (${want.map(() => '?').join(',')})`, uid, ...want).all();
  return new Map(await Promise.all(results.map(async r => [r.id, { id: r.id, text: await open(api, uid, r.text) }])));
}
export const forget = (api, uid) => [api.q('DELETE FROM prompts WHERE uid=?', uid)];
