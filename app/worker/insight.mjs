import { deviceName, trace } from './sender.mjs';
import { picUrl } from './pics.mjs';
import { voiceUrl } from './voices.mjs';
// How the app is used: what is counted as people use it, and what the dashboard reads back.
const HOUR = 3600, DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);
const cairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayOf = (at = now()) => Date.parse(cairo.format(new Date(at * 1000))) / 864e5;
export const dayText = n => new Date(n * 864e5).toISOString().slice(0, 10);

// None of this may slow a request down or fail it.
const later = (api, work) => { const p = Promise.resolve().then(work).catch(e => console.error('count error', e?.name)); api.ctx?.waitUntil?.(p); };

// The Android app names itself and the phone: X-App "3 1.2", X-Phone "Samsung SM-A155F, Android 15". Plain text only.
const said = (api, name) => { const v = (api.req.headers.get(name) || '').trim(); return /^[\x20-\x7e]{1,60}$/.test(v) ? v : null; };
async function whereabouts(api, uid) {
  const { ip, city, isp, country } = trace(api.req);
  return { box: await api.keys.seal(JSON.stringify({ ip, city, isp }), 'owner-trace:' + uid), country, app: said(api, 'X-App'), model: said(api, 'X-Phone') };
}
export function sawOwner(api, u, session, seenAt) {
  // The Android app looks for news by itself every quarter of an hour. That is not a person opening it.
  if (seenAt > now() - HOUR || api.req.headers.get('X-Background')) return;
  later(api, async () => { const w = await whereabouts(api, u.id); return api.env.DB.batch([api.q('UPDATE users SET seen=? WHERE id=?', now(), u.id), api.q('UPDATE sessions SET seen=?,trace=?,country=?,app=coalesce(?,app),model=coalesce(?,model) WHERE hash=?', now(), w.box, w.country, w.app, w.model, session), api.q('INSERT OR IGNORE INTO active VALUES(?,?)', dayOf(), u.id)]); });
}
export function sawVisit(api, uid) {
  if (/bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram/i.test(api.req.headers.get('User-Agent') || '')) return;
  later(api, () => api.q('INSERT INTO visits(day,uid,n) VALUES(?,?,1) ON CONFLICT(day,uid) DO UPDATE SET n=n+1', dayOf(), uid).run());
}
export function sawMessage(api) {
  const { device, country } = trace(api.req);
  later(api, () => api.q('INSERT INTO sources VALUES(?,?,?,1) ON CONFLICT(day,device,country) DO UPDATE SET n=n+1', dayOf(), device || '', country || '').run());
}
export async function openSession(api, hash, uid, ttl, client) {
  // The Android app has no cookies, so it is only known by a device number it sends itself.
  const dev = client !== 'android' || api.req.headers.get('X-Device') ? await api.keys.hash('owner-device', api.deviceId()) : null, t = now(), w = await whereabouts(api, uid);
  await api.env.DB.batch([
    api.q('INSERT INTO sessions(hash,uid,expires,created,seen,client,device,country,trace,app,model) VALUES(?,?,?,?,?,?,?,?,?,?,?)', hash, uid, t + ttl, t, t, client === 'android' ? 'android' : 'web', deviceName(api.req.headers.get('User-Agent') || ''), w.country, w.box, w.app, w.model),
    ...(dev ? [api.q('INSERT OR REPLACE INTO owner_devices VALUES(?,?,?)', dev, uid, t)] : []),
    // The Android app says so when it runs on Firebase Test Lab, which is where Google's pre-launch checks run.
    ...(client === 'android' && api.req.headers.get('X-Test-Lab') === '1' ? [api.q('UPDATE users SET test=1 WHERE id=? AND test IS NULL', uid)] : []), api.q('UPDATE users SET seen=? WHERE id=?', t, uid), api.q('INSERT OR IGNORE INTO active VALUES(?,?)', dayOf(), uid),
  ]);
}
export const forget = (api, uid) => [...['active', 'visits', 'owner_devices', 'notes'].map(t => api.q(`DELETE FROM ${t} WHERE uid=?`, uid)), api.q('UPDATE desk_log SET uid=NULL WHERE uid=?', uid)];
export const cleanup = (run, t) => [
  ...['active', 'visits', 'sources'].map(table => run(`DELETE FROM ${table} WHERE day<?`, dayOf(t) - 190)),
  run("UPDATE users SET status='active',suspended_until=NULL WHERE suspended_until<?", t),
  run('DELETE FROM owner_devices WHERE at<?', t - 180 * DAY), run('DELETE FROM desk_cache WHERE at<?', t - DAY),
];

export async function kept(api, key, seconds, work) {
  const had = await api.q('SELECT at,value FROM desk_cache WHERE key=?', key).first();
  if (had && now() - had.at < seconds) return JSON.parse(had.value);
  const value = { ...await work(), at: now() };
  await api.q('INSERT INTO desk_cache VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET at=excluded.at,value=excluded.value', key, value.at, JSON.stringify(value)).run();
  return value;
}
export const messageTotals = api => kept(api, 'totals', 600, async () =>
  (await api.q("SELECT count(*) AS total, coalesce(sum(created>?),0) AS week, coalesce(sum(box='filtered'),0) AS filtered FROM messages", now() - 7 * DAY).first()));

// Google signs in to every build it checks (the pre-launch report, and its reviewers) with throwaway accounts named
// like almabecker.44442@gmail.com. They are kept, marked, and left out of the numbers about people.
// Google's test accounts stay out of the people numbers. Only a strong sign marks one by itself: an address on Google's
// Test Lab domain, or the app reporting Firebase Test Lab (saved as test=1). Staff can mark or clear any account.
// An address shaped like Google's review accounts (name.12345@gmail.com) is only a hint shown to staff, since real people use it too.
const LAB = '%@cloudtestlabaccounts.com';
export const isTest = (email = 'email') => { const t = email.includes('.') ? email.split('.')[0] + '.test' : 'test'; return `coalesce(${t},CASE WHEN coalesce(${email},'') LIKE '${LAB}' THEN 1 ELSE 0 END)=1`; };
export const realOnly = (email = 'email') => `NOT (${isTest(email)})`;
export const HINT = "'*[a-z].[0-9][0-9][0-9][0-9][0-9]@gmail.com'";
export const googleTest = u => u.test === 1 || (u.test == null && typeof u.email === 'string' && u.email.toLowerCase().endsWith('@cloudtestlabaccounts.com'));
export const maybeTest = u => u.test == null && !googleTest(u) && typeof u.email === 'string' && /^[a-z]+[a-z.]*\.\d{5}@gmail\.com$/.test(u.email);
export const face = (api, u) => ({ id: u.uid ?? u.id, handle: u.handle, name: u.name, avatar: u.avatar ? api.url.origin + picUrl(u.avatar) : null, verified: u.verified === 1, official: u.verified === 2, staff: u.verified === 3, plus: u.plus_until > now(), ...(googleTest(u) ? { googleTest: true } : maybeTest(u) ? { maybeTest: true } : {}) });
const FACE = 'u.handle,u.name,u.avatar,u.verified,u.plus_until,u.test,u.email';
// Only answers their owner has published. A private message never leaves through here.
export const heard = (api, m) => (m.voice ? { voice: api.url.origin + voiceUrl(m.voice), secs: m.voice_secs } : {});
const answer = async (api, m) => ({ id: m.id, at: m.replied, likes: m.likes, text: await api.keys.open(m.body, 'msg:' + m.uid), reply: await api.keys.open(m.reply, 'reply:' + m.uid), pic: m.pic ? api.url.origin + picUrl(m.pic) : null, ...heard(api, m), by: face(api, m) });
export async function answers(api, { sort, pics, cursor, size = 30 }) {
  const top = sort === 'top', at = Number(cursor) || (top ? 0 : Number.MAX_SAFE_INTEGER);
  const { results } = await api.q(`SELECT m.id,m.uid,m.body,m.reply,m.replied,m.pic,m.voice,m.voice_secs,m.likes,${FACE} FROM messages m JOIN users u ON u.id=m.uid AND u.status='active'
    WHERE m.reply_public=1 AND m.replied${top ? '>?2' : '<?1'} ${pics ? 'AND m.pic IS NOT NULL' : ''} AND ?1=?1 AND ?2=?2 ORDER BY ${top ? 'm.likes DESC,' : ''}m.replied DESC LIMIT ?3 ${top ? 'OFFSET ?1' : ''}`, at, now() - 30 * DAY, size + 1).all();
  const rows = results.slice(0, size);
  return { items: await Promise.all(rows.map(m => answer(api, m))), next: results.length <= size ? null : top ? at + size : rows.at(-1).replied };
}

const FIELDS = ['accounts', 'messages', 'replies', 'published', 'follows', 'likes', 'reports', 'visits', 'active'];
// Rows counted by the hour become Cairo days here, because SQLite does not know Egypt's summer time.
function table(from, days) {
  const list = Array.from({ length: days }, (_, i) => ({ day: dayText(from + i), ...Object.fromEntries(FIELDS.map(f => [f, 0])) }));
  return { list, add(day, field, n) { const row = list[day - from]; if (row) row[field] += n; } };
}
const hourly = (api, field, at, from, more = '') => api.q(`SELECT ${at}/3600 AS h,count(*) AS n${more} FROM ${field} WHERE ${at}>? GROUP BY h`, from);

export const overview = (api, span) => kept(api, 'overview:' + span, 300, async () => {
  // Twice the span, so each number can stand beside the same length of time before it.
  const today = dayOf(), first = today - 2 * span + 1, since = now() - (2 * span + 1) * DAY, start = today - span + 1, from = now() - span * DAY;
  const sets = await api.env.DB.batch([
    api.q(`SELECT created/3600 AS h,count(*) AS n FROM users WHERE created>? AND ${realOnly()} GROUP BY h`, since), hourly(api, 'messages', 'created', since), hourly(api, 'messages', 'replied', since, ',sum(reply_public) AS p'), hourly(api, 'follows', 'created', since),
    hourly(api, 'likes', 'created', since), hourly(api, 'reports', 'created', since),
    api.q('SELECT day,sum(n) AS n FROM visits WHERE day>=? GROUP BY day', first), api.q(`SELECT day,count(*) AS n FROM active WHERE day>=? AND uid NOT IN (SELECT id FROM users WHERE NOT ${realOnly()}) GROUP BY day`, first),
    api.q('SELECT count(*) AS total,coalesce(sum(replied IS NULL),0) AS waiting,coalesce(sum(replied IS NOT NULL AND reply_public=0),0) AS private,coalesce(sum(reply_public),0) AS public FROM messages WHERE created>?', from),
    api.q('SELECT reason,count(*) AS n FROM reports WHERE created>? GROUP BY reason ORDER BY n DESC', from),
    api.q('SELECT device,sum(n) AS n FROM sources WHERE day>=? GROUP BY device ORDER BY n DESC LIMIT 40', start),
    api.q('SELECT country,sum(n) AS n FROM sources WHERE day>=? GROUP BY country ORDER BY n DESC LIMIT 40', start),
    api.q(`SELECT u.id,${FACE},t.n AS messages,(SELECT coalesce(sum(n),0) FROM visits v WHERE v.uid=u.id AND v.day>=?2) AS visits FROM (SELECT uid,count(*) AS n FROM messages WHERE created>?1 GROUP BY uid ORDER BY n DESC LIMIT 8) t JOIN users u ON u.id=t.uid ORDER BY t.n DESC,u.handle`, from, start),
    api.q(`SELECT u.id,${FACE},u.email,u.created,u.status FROM users u ORDER BY u.rowid DESC LIMIT 6`),
    api.q(`SELECT count(DISTINCT CASE WHEN day=?1 THEN uid END) AS day,count(DISTINCT CASE WHEN day>?1-7 THEN uid END) AS week,count(DISTINCT uid) AS month FROM active WHERE day>?1-30 AND uid NOT IN (SELECT id FROM users WHERE NOT ${realOnly()})`, today),
    // People who joined one to two weeks ago, and how many of them came back during the past week.
    api.q(`SELECT count(*) AS joined,coalesce(sum(EXISTS(SELECT 1 FROM active a WHERE a.uid=u.id AND a.day>?3-7 AND a.day>u.created/86400)),0) AS stayed FROM users u WHERE u.created>?1 AND u.created<=?2 AND ${realOnly('u.email')}`, now() - 14 * DAY, now() - 7 * DAY, today),
    // Left out of the numbers, and the ones only shaped like Google's accounts, so staff can check both.
    api.q(`SELECT coalesce(sum(${isTest('u.email')}),0) AS left_out,coalesce(sum(u.test IS NULL AND coalesce(u.email,'') GLOB ${HINT} AND NOT (${isTest('u.email')})),0) AS maybe FROM users u`),
  ]);
  const r = sets.map(s => s.results), t = table(first, 2 * span);
  ['accounts', 'messages', 'replies', 'follows', 'likes', 'reports'].forEach((f, i) => { for (const x of r[i]) { const d = dayOf(x.h * 3600); t.add(d, f, x.n); if (f === 'replies') t.add(d, 'published', x.p); } });
  for (const x of r[6]) t.add(x.day, 'visits', x.n); for (const x of r[7]) t.add(x.day, 'active', x.n);
  const sum = rows => Object.fromEntries(FIELDS.map(f => [f, rows.reduce((a, d) => a + d[f], 0)]));
  return { span, days: t.list.slice(span), total: sum(t.list.slice(span)), before: sum(t.list.slice(0, span)), answered: r[8][0], reasons: r[9], devices: r[10], countries: r[11],
    pages: r[12].map(u => ({ ...face(api, u), messages: u.messages, visits: u.visits })), joined: r[13].map(u => ({ ...face(api, u), created: u.created, status: u.status })), people: r[14][0], returning: r[15][0], tests: { out: r[16][0].left_out, maybe: r[16][0].maybe },
    best: (await answers(api, { sort: 'top', size: 5 })).items };
});

export async function activity(api, u, span) {
  const today = dayOf(), first = today - span + 1, since = now() - (span + 1) * DAY, t = table(first, span);
  const sets = await api.env.DB.batch([
    ...[['messages', 'created', 'uid'], ['messages', 'replied', 'uid'], ['follows', 'created', 'followee']].map(([name, at, who]) => api.q(`SELECT ${at}/3600 AS h,count(*) AS n FROM ${name} WHERE ${who}=? AND ${at}>? GROUP BY h`, u.id, since)),
    api.q('SELECT day,n FROM visits WHERE uid=? AND day>=?', u.id, first), api.q('SELECT day,1 AS n FROM active WHERE uid=? AND day>=?', u.id, first),
  ]);
  ['messages', 'replies', 'follows'].forEach((f, i) => { for (const x of sets[i].results) t.add(dayOf(x.h * 3600), f, x.n); });
  ['visits', 'active'].forEach((f, i) => { for (const x of sets[i + 3].results) t.add(x.day, f, x.n); });
  return { days: t.list };
}
// Someone suspended together with their phones cannot come back from one of them with another Google account.
export async function bannedPhone(api) {
  const id = api.req.headers.get('X-Device') || (api.req.headers.get('Cookie') || '').match(/(?:^|;\s*)tmt_d=([\w-]{43})/)?.[1];
  return !!id && !!await api.q("SELECT 1 FROM bans WHERE key=? AND kind='owner-device' AND (until IS NULL OR until>?)", await api.keys.hash('owner-device', id), now()).first();
}
// Messages still without an answer. When they came and how they stand, never what they say.
export async function waiting(api, u) {
  const { results } = await api.q('SELECT id,created AS at,box,read,from_uid IS NOT NULL AS named FROM messages WHERE uid=? AND replied IS NULL AND id<? ORDER BY id DESC LIMIT 31', u.id, Number(api.url.searchParams.get('cursor')) || Number.MAX_SAFE_INTEGER).all();
  return { items: results.slice(0, 30).map(m => ({ ...m, read: !!m.read, named: !!m.named })), next: results.length > 30 ? results[29].id : null };
}
export async function devices(api, u) {
  const [mine, twins] = await api.env.DB.batch([
    api.q('SELECT rowid AS id,client,device,country,created,seen,app,model,trace FROM sessions WHERE uid=? AND expires>? ORDER BY coalesce(seen,0) DESC LIMIT 50', u.id, now()),
    api.q(`SELECT DISTINCT u.id,${FACE},u.status FROM owner_devices d JOIN owner_devices o ON o.dev=d.dev AND o.uid<>d.uid JOIN users u ON u.id=o.uid WHERE d.uid=? LIMIT 20`, u.id),
  ]);
  const items = await Promise.all(mine.results.map(async ({ trace: box, ...s }) => ({ ...s, ...{ ip: null, city: null, isp: null }, ...JSON.parse(await api.keys.open(box, 'owner-trace:' + u.id) || '{}') })));
  return { items, others: twins.results.map(x => ({ ...face(api, x), status: x.status })) };
}
