import { drop as dropPics, picUrl } from './pics.mjs';
// What the project dashboard can do beyond reports. Every route here has already passed Api.staff().
// `api` is the request's Api object; `kit` holds app.mjs's own checks, so both sides refuse the same things.
const DAY = 86400, PAGE = 50;
const now = () => Math.floor(Date.now() / 1000);

// Features staff can switch off, texts they can set, and limits. Every client reads these from /api/config.
const DEFAULTS = { signups: true, sending: true, pictures: true, notice: null, question: null, blockWords: [], filterWords: [],
  explore: true, likes: true, follows: true, daily: true, headline: null, themes: ['yellow', 'red', 'green', 'blue', 'pink'], minAndroid: 0, maxMessage: 500 };
const saved = new WeakMap();
// Read on every send, so it is kept for a minute. A change reaches every server within that minute.
export async function settings(env, fresh = false) {
  const had = saved.get(env.DB);
  if (had && !fresh && now() - had.at < 60) return had.value;
  const { results } = await env.DB.prepare('SELECT key,value FROM settings').all();
  const value = { ...DEFAULTS, ...Object.fromEntries(results.map(r => [r.key, JSON.parse(r.value)])) };
  saved.set(env.DB, { at: now(), value }); return value;
}

const log = (api, action, handle = null, detail = null) => api.q('INSERT INTO desk_log(at,staff,action,handle,detail) VALUES(?,?,?,?,?)', now(), api.staffId, action, handle, detail);
export const logDecision = (api, report, decision, handle) => log(api, 'report_' + decision, handle, report.reason);

const cut = (rows, cursor) => ({ rows: rows.slice(0, PAGE), next: rows.length > PAGE ? cursor(rows[PAGE - 1]) : null });
const before = api => Number(api.url.searchParams.get('cursor')) || Number.MAX_SAFE_INTEGER;

async function person(api, id, need) { const u = await api.q('SELECT * FROM users WHERE id=?', id).first(); need(u, 404, 'not_found'); return u; }

async function people(api, need) {
  const p = api.url.searchParams, q = (p.get('q') || '').trim().slice(0, 40).replace(/[\\%_]/g, '\\$&'), status = p.get('status');
  need(!status || ['active', 'suspended', 'verified', 'plus'].includes(status), 400, 'bad_value');
  const { results } = await api.q(`SELECT u.rowid AS n,u.id,u.handle,u.name,u.status,u.paused,u.avatar,u.verified,u.plus_until,u.created,(SELECT count(*) FROM messages m WHERE m.uid=u.id) AS messages FROM users u
    WHERE u.rowid<?1 AND (?2='' OR u.handle LIKE ?2||'%' ESCAPE '\\' OR u.name LIKE '%'||?2||'%' ESCAPE '\\' OR u.email LIKE ?2||'%' ESCAPE '\\') AND (?3='' OR u.status=?3 OR (?3='verified' AND u.verified=1) OR (?3='plus' AND u.plus_until>?5)) ORDER BY u.rowid DESC LIMIT ?4`,
  before(api), q, status || '', PAGE + 1, now()).all();
  const { rows, next } = cut(results, r => r.n);
  return { items: rows.map(({ n, plus_until, ...u }) => ({ ...u, paused: !!u.paused, avatar: u.avatar ? api.url.origin + picUrl(u.avatar) : null, verified: !!u.verified, plus: plus_until > now() })), next };
}

async function detail(api, u) {
  const one = r => r.results[0], count = (table, more = '') => api.q(`SELECT count(*) AS n FROM ${table} WHERE uid=?${more}`, u.id);
  const [m, blocks, sessions, devices, about, made, followers, following] = await api.env.DB.batch([
    api.q("SELECT count(*) AS total, coalesce(sum(created>?),0) AS week, coalesce(sum(read=0 AND box='inbox'),0) AS unread, coalesce(sum(box='filtered'),0) AS filtered, count(reply) AS replied, coalesce(sum(reply_public),0) AS published, max(created) AS last FROM messages WHERE uid=?", now() - 7 * DAY, u.id),
    count('blocks'), count('sessions', ` AND expires>${now()}`), count('push'), count('reports', " AND kind='page'"), count('reports', " AND kind='message'"),
    api.q('SELECT count(*) AS n FROM follows WHERE followee=?', u.id), api.q('SELECT count(*) AS n FROM follows WHERE follower=?', u.id),
  ]);
  return { id: u.id, handle: u.handle, name: u.name, email: u.email ?? null, prompt: u.prompt, theme: u.theme, paused: !!u.paused, status: u.status,
    verified: !!u.verified, plusUntil: u.plus_until ?? null, avatar: u.avatar ? api.url.origin + picUrl(u.avatar) : null, created: u.created, messages: one(m),
    hiddenWords: (await api.words(u)).length, blocks: one(blocks).n, sessions: one(sessions).n, devices: one(devices).n, followers: one(followers).n, following: one(following).n, reports: { about: one(about).n, made: one(made).n } };
}

async function edit(api, u, b, { need, line, cleanHandle }) {
  const next = { ...u }, todo = [], fields = [];
  if ('name' in b) next.name = line(b.name, 40, 'bad_name');
  if ('prompt' in b) next.prompt = line(b.prompt, 100, 'bad_prompt', { empty: true });
  if ('paused' in b) { need(typeof b.paused === 'boolean', 400, 'bad_value'); next.paused = +b.paused; }
  if ('handle' in b) next.handle = cleanHandle(b.handle);
  if ('status' in b) { need(['active', 'suspended'].includes(b.status), 400, 'bad_value'); next.status = b.status; }
  // Verified is a mark staff give by hand. Plus is shown on the page; until payments exist staff set it, with an end date or none.
  if ('verified' in b) { need(typeof b.verified === 'boolean', 400, 'bad_value'); next.verified = +b.verified; }
  if ('plusUntil' in b) { need(b.plusUntil === null || (Number.isInteger(b.plusUntil) && b.plusUntil > 0), 400, 'bad_value'); next.plus_until = b.plusUntil; }
  if (b.avatar === null && u.avatar) { next.avatar = null; todo.push(log(api, 'avatar_remove', next.handle)); }
  if (next.handle !== u.handle) {
    need(await api.freeHandle(next.handle), 409, 'handle_taken');
    todo.push(api.q('INSERT OR REPLACE INTO retired_handles VALUES(?,?)', await api.keys.hash('handle', u.handle), now() + 180 * DAY));
  }
  for (const k of ['name', 'prompt', 'paused', 'handle', 'verified', 'plus_until']) if ((next[k] ?? null) !== (u[k] ?? null)) fields.push(k);
  if (fields.length) todo.push(log(api, 'user_edit', next.handle, fields.join(', ')));
  if (next.status !== u.status) {
    const key = await api.keys.hash('fuid', u.fuid);
    if (next.status === 'suspended') todo.push(api.q("INSERT OR IGNORE INTO bans(key,created,kind) VALUES(?,?,'account')", key, now()), api.q('DELETE FROM sessions WHERE uid=?', u.id), log(api, 'user_suspend', next.handle));
    else todo.push(api.q('DELETE FROM bans WHERE key=?', key), log(api, 'user_restore', next.handle));
  }
  if (todo.length) {
    todo.unshift(api.q('UPDATE users SET name=?,prompt=?,paused=?,handle=?,status=?,verified=?,plus_until=?,avatar=? WHERE id=?', next.name, next.prompt, next.paused, next.handle, next.status, next.verified ?? 0, next.plus_until ?? null, next.avatar ?? null, u.id));
    try { await api.env.DB.batch(todo); } catch (e) { need(!/UNIQUE/.test(String(e?.message)), 409, 'handle_taken'); throw e; }
    if (u.avatar && !next.avatar) await dropPics(api.env, [u.avatar]);
  }
  return detail(api, next);
}

// Who follows whom. Only staff see names; the app shows an owner a number and nobody else anything.
async function follows(api, u, side) {
  const [mine, other] = side === 'followers' ? ['followee', 'follower'] : ['follower', 'followee'];
  const [at, id] = (api.url.searchParams.get('cursor') || '').split('~'), created = Number(at) || Number.MAX_SAFE_INTEGER;
  const { results } = await api.q(`SELECT u.id,u.handle,u.name,u.status,f.created FROM follows f JOIN users u ON u.id=f.${other} WHERE f.${mine}=?1 AND (f.created<?2 OR (f.created=?2 AND u.id>?3)) ORDER BY f.created DESC,u.id LIMIT ?4`, u.id, created, id || '', PAGE + 1).all();
  const { rows, next } = cut(results, r => `${r.created}~${r.id}`); return { items: rows, next };
}

// What the person already shows on their own page. A private message is never returned by the dashboard:
// the privacy page promises only its owner and its sender see it, unless someone reports it.
async function published(api, u) {
  const { results } = await api.q('SELECT id,body,reply,replied,pic FROM messages WHERE uid=? AND reply_public=1 AND id<? ORDER BY id DESC LIMIT ?', u.id, before(api), PAGE + 1).all();
  const { rows, next } = cut(results, r => r.id);
  return { next, items: await Promise.all(rows.map(async m => ({ id: m.id, at: m.replied, text: await api.keys.open(m.body, 'msg:' + u.id), reply: await api.keys.open(m.reply, 'reply:' + u.id), pic: m.pic ? api.url.origin + picUrl(m.pic) : null }))) };
}

async function bans(api) {
  const [at, key] = (api.url.searchParams.get('cursor') || '').split('~'), created = Number(at) || Number.MAX_SAFE_INTEGER;
  const { results } = await api.q(`SELECT b.key AS id,b.created,b.kind,b.until,b.note,(SELECT r.reason FROM reports r WHERE r.sender=b.key AND r.decision='ban' ORDER BY r.id DESC LIMIT 1) AS reason,
    (SELECT u.handle FROM reports r JOIN users u ON u.id=r.uid WHERE r.sender=b.key AND r.decision='ban' ORDER BY r.id DESC LIMIT 1) AS handle
    FROM bans b WHERE b.kind<>'account' AND (b.until IS NULL OR b.until>?4) AND (b.created<?1 OR (b.created=?1 AND b.key>?2)) ORDER BY b.created DESC,b.key LIMIT ?3`, created, key || '', PAGE + 1, now()).all();
  const { rows, next } = cut(results, r => `${r.created}~${r.id}`); return { items: rows, next };
}

async function saveSettings(api, b, { need, line }) {
  const put = {};
  for (const k of ['signups', 'sending', 'pictures']) if (k in b) { need(typeof b[k] === 'boolean', 400, 'bad_value'); put[k] = b[k]; }
  if ('notice' in b) put.notice = b.notice === null ? null : { ar: line(b.notice?.ar, 200, 'bad_notice'), en: line(b.notice?.en, 200, 'bad_notice') };
  // Stands in for the app's own question of the day until it is cleared. 100 is the most a page's question can hold.
  if ('question' in b) put.question = b.question === null ? null : { ar: line(b.question?.ar, 100, 'bad_question'), en: line(b.question?.en, 100, 'bad_question') };
  for (const k of ['blockWords', 'filterWords']) if (k in b) {
    need(Array.isArray(b[k]) && b[k].length <= 300, 400, 'bad_words'); put[k] = [...new Set(b[k].map(w => line(w, 40, 'bad_words')))];
  }
  const keys = Object.keys(put);
  if (keys.length) await api.env.DB.batch([...keys.map(k => api.q('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, JSON.stringify(put[k]))),
    log(api, 'settings', null, keys.map(k => typeof put[k] === 'boolean' ? `${k}: ${put[k] ? 'on' : 'off'}` : k).join(', '))]);
  return settings(api.env, true);
}

const cairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });
const kept = new Map();
async function daily(api, need) {
  const span = Number(api.url.searchParams.get('days') || 30); need(Number.isInteger(span) && span >= 7 && span <= 90, 400, 'bad_value');
  const had = kept.get(span); if (had && now() - had.at < 600) return had.value;
  // Counted by the hour and put into Cairo days here, because SQLite does not know Egypt's summer time.
  const from = now() - (span + 1) * DAY, today = cairo.format(new Date()), days = new Map();
  for (let i = span - 1, noon = Date.parse(today + 'T12:00:00Z'); i >= 0; i--) days.set(new Date(noon - i * DAY * 1000).toISOString().slice(0, 10), { accounts: 0, messages: 0, replies: 0, follows: 0, reports: 0 });
  const kinds = [['accounts', 'users', 'created'], ['messages', 'messages', 'created'], ['replies', 'messages', 'replied'], ['follows', 'follows', 'created'], ['reports', 'reports', 'created']];
  const [top, ...sets] = await api.env.DB.batch([
    api.q('SELECT u.id,u.handle,u.name,count(*) AS messages FROM messages m JOIN users u ON u.id=m.uid WHERE m.created>? GROUP BY u.id ORDER BY messages DESC,u.handle LIMIT 10', now() - span * DAY),
    ...kinds.map(([, t, at]) => api.q(`SELECT ${at}/3600 AS h,count(*) AS n FROM ${t} WHERE ${at}>? GROUP BY h`, from))]);
  sets.forEach((set, i) => { for (const r of set.results) { const d = days.get(cairo.format(new Date(r.h * 3600000))); if (d) d[kinds[i][0]] += r.n; } });
  const value = { days: [...days].map(([day, n]) => ({ day, ...n })), top: top.results };
  kept.set(span, { at: now(), value }); return value;
}

export async function desk(api, m, p, kit) {
  const { need } = kit; let x;
  if (m === 'GET') {
    if (p === '/desk/users') return people(api, need);
    if (p === '/desk/bans') return bans(api);
    if (p === '/desk/settings') return settings(api.env, true);
    if (p === '/desk/daily') return daily(api, need);
    if (p === '/desk/log') {
      const { results } = await api.q('SELECT * FROM desk_log WHERE id<? ORDER BY id DESC LIMIT ?', before(api), PAGE + 1).all();
      const { rows, next } = cut(results, r => r.id); return { items: rows, next };
    }
  }
  if ((x = p.match(/^\/desk\/users\/([\w-]{1,64})(?:\/(signout|published|followers|following))?$/))) {
    const u = await person(api, x[1], need);
    if (m === 'GET') { need(x[2] !== 'signout', 404, 'not_found'); return !x[2] ? detail(api, u) : x[2] === 'published' ? published(api, u) : follows(api, u, x[2]); }
    const b = await api.body();
    if (m === 'PATCH' && !x[2]) return edit(api, u, b, kit);
    if (m === 'POST' && x[2] === 'signout') { await api.env.DB.batch([api.q('DELETE FROM sessions WHERE uid=?', u.id), log(api, 'user_signout', u.handle)]); return { ok: true }; }
    if (m === 'DELETE' && !x[2]) { const done = await api.deleteMe(u, b); api.setCookies = []; await log(api, 'user_delete', u.handle).run(); return done; }
  }
  // Takes an answer off the public page. The owner keeps the message and the reply in their inbox.
  if (m === 'POST' && (x = p.match(/^\/desk\/messages\/(\d+)\/unpublish$/))) {
    const t = await api.q('SELECT m.id,u.handle FROM messages m JOIN users u ON u.id=m.uid WHERE m.id=? AND m.reply_public=1', Number(x[1])).first(); need(t, 404, 'not_found');
    await api.env.DB.batch([api.q('UPDATE messages SET reply_public=0 WHERE id=?', t.id), log(api, 'unpublish', t.handle)]); return { ok: true };
  }
  if (m === 'DELETE' && (x = p.match(/^\/desk\/bans\/([\w-]{43})$/))) {
    const gone = await api.q("DELETE FROM bans WHERE key=? AND kind<>'account'", x[1]).run(); need(gone.meta.changes, 404, 'not_found');
    await log(api, 'sender_unban').run(); return { ok: true };
  }
  if (m === 'PATCH' && p === '/desk/settings') return saveSettings(api, await api.body(), kit);
  need(false, 404, 'not_found');
}
