import { dayOf, dayText } from './insight.mjs';
import { settings } from './desk.mjs';
// Badges, the week in numbers, visitor counts, invites and reactions.
const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);
const later = (api, work) => { const p = Promise.resolve().then(work).catch(e => console.error('extras error', e?.name)); api.ctx?.waitUntil?.(p); };

// --- badges: worked out from what the page has done, so none can be lost or handed out twice ---
const LEVELS = { answers: [10, 50, 200, 1000], likes: [50, 500, 5000], streak: [7, 30, 100, 365], invites: [3, 10, 50] };
export async function badges(api, u, have, own) {
  if (!(await settings(api.env)).badges) return undefined;
  const invites = (await api.q('SELECT count(*) AS n FROM invites WHERE by_uid=? AND paid IS NOT NULL', u.id).first()).n;
  const at = { ...have, streak: u.best_streak || 0, invites }, list = [];
  for (const [kind, levels] of Object.entries(LEVELS)) {
    const level = levels.filter(n => at[kind] >= n).at(-1) || 0;
    // Visitors see what was earned. Only the owner sees how far the next one is.
    if (own) list.push({ kind, level, have: at[kind], next: levels.find(n => n > at[kind]) ?? null }); else if (level) list.push({ kind, level });
  }
  return list;
}

// --- the week that just ended, Saturday to Friday ---
const startOf = day => { const t = day * DAY - 3 * 3600; return dayOf(t) === day ? t : t + 3600; };
const lastWeek = () => { const today = dayOf(), saturday = today - (new Date(today * 864e5).getUTCDay() + 1) % 7; return saturday - 7; };
export async function weekly(api, u, one) {
  const from = lastWeek(), a = startOf(from), b = startOf(from + 7);
  const [q, r, l, f, v, best] = (await api.env.DB.batch([
    api.q("SELECT count(*) AS n FROM messages WHERE uid=? AND box='inbox' AND sender<>'self' AND created>=? AND created<?", u.id, a, b),
    api.q('SELECT count(*) AS n,coalesce(sum(reply_public),0) AS public FROM messages WHERE uid=? AND replied>=? AND replied<?', u.id, a, b),
    api.q('SELECT count(*) AS n FROM likes l JOIN messages m ON m.id=l.mid WHERE m.uid=?1 AND l.uid<>?1 AND l.created>=?2 AND l.created<?3', u.id, a, b),
    api.q('SELECT count(*) AS n FROM follows WHERE followee=? AND created>=? AND created<?', u.id, a, b),
    api.q('SELECT coalesce(sum(people),0) AS n FROM visits WHERE uid=? AND day>=? AND day<?', u.id, from, from + 7),
    api.q(`SELECT m.id,m.uid,m.body,m.reply,m.replied,m.pic,m.voice,m.voice_secs,m.likes,m.from_uid,(SELECT count(*) FROM likes l WHERE l.mid=m.id AND l.uid<>?1 AND l.created>=?2 AND l.created<?3) AS won
      FROM messages m WHERE m.uid=?1 AND m.reply_public=1 AND m.replied>=?2-2592000 AND m.replied<?3 ORDER BY won DESC,m.replied DESC LIMIT 1`, u.id, a, b),
  ])).map(x => x.results[0]);
  return { from: dayText(from), to: dayText(from + 6), questions: q.n, replies: r.n, published: r.public, likes: l.n, followers: f.n, visitors: u.plus_until > now() ? v.n : undefined, best: best?.won ? await one(best) : null };
}
// True until this week's summary is opened. Nobody gets one for a week they were not here for.
export const weekReady = u => (u.week_seen < lastWeek() && dayOf(u.created) < lastWeek() + 7) || undefined;
export const weekSeen = async (api, u) => { await api.q('UPDATE users SET week_seen=? WHERE id=?', lastWeek(), u.id).run(); return { ok: true }; };

// --- visitors: a number for Plus owners, never who ---
export function sawViewer(api, uid) {
  if (/bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram/i.test(api.req.headers.get('User-Agent') || '')) return;
  later(api, async () => {
    const day = dayOf(), known = api.req.headers.get('X-Device') || (api.req.headers.get('Cookie') || '').match(/(?:^|;\s*)tmt_d=([\w-]{43})/)?.[1];
    // The page and the day are part of the key, so two visits cannot be tied together from here.
    const who = await api.keys.hash('viewer', `${day}:${uid}:${known || api.net() + '|' + (api.req.headers.get('User-Agent') || '')}`);
    const first = await api.q('INSERT OR IGNORE INTO viewers VALUES(?,?)', day, who).run();
    if (first.meta.changes) await api.q('INSERT INTO visits(day,uid,n,people) VALUES(?,?,0,1) ON CONFLICT(day,uid) DO UPDATE SET people=people+1', day, uid).run();
  });
}
export async function visitors(api, u, need) {
  need((await settings(api.env)).visitors, 403, 'feature_off'); need(u.plus_until > now(), 403, 'plus_only');
  const today = dayOf(), { results } = await api.q('SELECT day,people AS n FROM visits WHERE uid=? AND day>?', u.id, today - 30).all(), by = new Map(results.map(r => [r.day, r.n]));
  const days = Array.from({ length: 30 }, (_, i) => ({ day: dayText(today - 29 + i), n: by.get(today - 29 + i) || 0 })), sum = list => list.reduce((a, d) => a + d.n, 0);
  return { today: days.at(-1).n, week: sum(days.slice(-7)), month: sum(days), days };
}

// --- invites: the page's own link is the code ---
const MONTHLY = 30;
export async function joined(api, uid, by) {
  if (typeof by !== 'string' || !/^[a-z0-9_.]{3,24}$/i.test(by) || !(await settings(api.env)).invites) return;
  // A second account made on the inviter's own phone is not an invitation.
  await api.q(`INSERT OR IGNORE INTO invites(uid,by_uid,at) SELECT ?1,u.id,?2 FROM users u WHERE u.handle=?3 AND u.status='active' AND u.id<>?1
    AND NOT EXISTS(SELECT 1 FROM owner_devices a JOIN owner_devices b ON b.dev=a.dev WHERE a.uid=?1 AND b.uid=u.id)`, uid, now(), by.toLowerCase()).run();
}
// The reward waits for the newcomer's first answer, so empty accounts earn nothing.
export async function settled(api, u) {
  const mine = await api.q('SELECT by_uid FROM invites WHERE uid=? AND paid IS NULL', u.id).first(); if (!mine) return;
  const s = await settings(api.env), t = now(), n = (await api.q('SELECT count(*) AS n FROM invites WHERE by_uid=? AND paid>?', mine.by_uid, t - 30 * DAY).first()).n;
  const mark = api.q('UPDATE invites SET paid=? WHERE uid=? AND paid IS NULL RETURNING uid', t, u.id);
  if (!(await mark.all()).results.length || n >= MONTHLY) return;
  await api.q('UPDATE users SET gift_freezes=min(gift_freezes+?1,30),plus_until=CASE WHEN ?2>0 THEN max(coalesce(plus_until,0),?3)+?2*86400 ELSE plus_until END WHERE id=?4', s.inviteFreezes, s.invitePlusDays, t, mine.by_uid).run();
}
export async function invites(api, u, need) {
  const s = await settings(api.env); need(s.invites, 403, 'feature_off');
  const r = await api.q('SELECT count(*) AS joined,count(paid) AS counted FROM invites WHERE by_uid=?', u.id).first();
  return { code: u.handle, ...r, freezes: u.gift_freezes || 0, reward: { freezes: s.inviteFreezes, plusDays: s.invitePlusDays } };
}

// --- reactions ---
// Apps before build 15 can only draw these five.
const OLD = ['laugh', 'wow', 'touched', 'fire', 'clap'];
const offered = async api => { const { reactions, reactionSet } = await settings(api.env); if (!reactions) return []; const app = parseInt(api.req.headers.get('X-App'), 10); return app < 15 ? reactionSet.filter(k => OLD.includes(k)) : reactionSet; };
export async function reactionsOn(api, rows, v) {
  const by = new Map(rows.map(m => [m.id, {}])), set = rows.length ? await offered(api) : []; if (!set.length) return by;
  const list = rows.map(() => '?').join(',');
  const { results } = await api.q(`SELECT mid,kind,count(*) AS n,max(uid=?) AS mine FROM reactions WHERE mid IN (${list}) GROUP BY mid,kind`, v?.id || '', ...rows.map(m => m.id)).all();
  for (const r of results.filter(r => set.includes(r.kind))) { const x = by.get(r.mid); (x.reactions ??= {})[r.kind] = r.n; if (r.mine) x.reaction = r.kind; }
  return by;
}
export async function react(api, u, id, kind, need) {
  need((await settings(api.env)).reactions, 403, 'feature_off'); need(kind === null || (await offered(api)).includes(kind), 400, 'bad_value');
  const m = await api.q("SELECT m.id FROM messages m JOIN users u ON u.id=m.uid AND u.status='active' WHERE m.id=? AND m.reply_public=1", id).first(); need(m, 404, 'no_message');
  if (kind) { await api.limit('react', u.id, 1000, DAY); await api.q('INSERT INTO reactions VALUES(?,?,?,?) ON CONFLICT(mid,uid) DO UPDATE SET kind=excluded.kind,at=excluded.at', m.id, u.id, kind, now()).run(); }
  else await api.q('DELETE FROM reactions WHERE mid=? AND uid=?', m.id, u.id).run();
  return { reactions: {}, ...(await reactionsOn(api, [m], u)).get(m.id) };
}

export const forget = (api, uid) => [
  api.q('DELETE FROM reactions WHERE uid=?1 OR mid IN (SELECT id FROM messages WHERE uid=?1)', uid),
  // Someone who left still counts for whoever invited them, but not by name.
  api.q("UPDATE OR REPLACE invites SET uid='gone-'||lower(hex(randomblob(12))) WHERE uid=?", uid), api.q('DELETE FROM invites WHERE by_uid=?', uid)];
export const cleanup = (run, t) => [run('DELETE FROM viewers WHERE day<?', dayOf(t) - 1),
  run('DELETE FROM reactions WHERE mid IN (SELECT r.mid FROM reactions r LEFT JOIN messages m ON m.id=r.mid WHERE m.id IS NULL LIMIT 500)')];
