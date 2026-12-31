import { dayOf } from './insight.mjs';
import { settings } from './desk.mjs';
// Days in a row with at least one answer, counted in Cairo days. A missed day can be filled in by staff, by an ad, or by
// one of the free days that come with Plus.
const now = () => Math.floor(Date.now() / 1000);
export const HOWS = ['answered', 'staff', 'ad', 'freeze', 'gift'];
const fill = (api, uid, day, how) => api.q('INSERT OR IGNORE INTO streak_days VALUES(?,?,?)', uid, day, how);
export const answered = (api, u) => fill(api, u.id, dayOf(), 'answered');

const run = (days, from) => { let n = 0; while (days.has(from - n)) n++; return n; };
// `gap` is what stands between the run going on now and the one before it.
function read(rows, today) {
  const days = new Set(rows.map(r => r.day)), end = days.has(today) ? today : today - 1, length = run(days, end), start = length ? end - length + 1 : today;
  const before = rows.find(r => r.day < start)?.day;
  return { days: length, today: days.has(today), end, start, gap: before === undefined ? null : { days: start - 1 - before, was: run(days, before) } };
}
const load = async (api, u) => read((await api.q('SELECT day FROM streak_days WHERE uid=? AND day<=? ORDER BY day DESC LIMIT 1100', u.id, dayOf()).all()).results, dayOf());

async function freezesLeft(api, u, s) {
  if (!(u.plus_until > now())) return 0;
  const today = dayOf(), first = today - new Date(today * 864e5).getUTCDate() + 1;
  return Math.max(0, s.plusFreezes - await api.q("SELECT count(*) AS n FROM streak_days WHERE uid=? AND how='freeze' AND day>=?", u.id, first).first('n'));
}
export async function status(api, u) {
  const s = await settings(api.env); if (!s.streak) return { days: 0, today: false, lost: null, freezes: 0 };
  // Plus days go first: they come back every month, and the ones earned by inviting people do not.
  const today = dayOf(); let now_ = await load(api, u), monthly = await freezesLeft(api, u, s), gifts = u.gift_freezes || 0;
  // An old gap is history; only one that has just happened can still be mended.
  const fresh = x => x.gap && x.start >= today - 2;
  if (fresh(now_) && now_.gap.days <= monthly + gifts) {
    const n = now_.gap.days, own = Math.min(monthly, n), start = now_.start;
    await api.env.DB.batch([...Array.from({ length: n }, (_, i) => fill(api, u.id, start - 1 - i, i < own ? 'freeze' : 'gift')), api.q('UPDATE users SET gift_freezes=max(gift_freezes-?,0) WHERE id=?', n - own, u.id)]);
    monthly -= own; gifts -= n - own; u.gift_freezes = gifts; now_ = await load(api, u);
  }
  if (now_.days > (u.best_streak || 0)) await api.q('UPDATE users SET best_streak=max(best_streak,?) WHERE id=?', now_.days, u.id).run();
  return { days: now_.days, today: now_.today, freezes: monthly + gifts, lost: fresh(now_) && now_.gap.days <= s.streakMaxDays ? now_.gap : null };
}
export async function brief(api, u) { const s = await status(api, u); return { streak: s.days, streakToday: s.today || undefined }; }
// Fills the newest missed day, so each ad brings back one. Returns the streak as it then stands.
export async function restore(api, u, how) {
  const { lost } = await status(api, u), at = lost && await load(api, u);
  if (at) await fill(api, u.id, at.start - 1, how).run();
  return status(api, u);
}
export const forget = (api, uid) => ['streak_days', 'user_questions'].map(t => api.q(`DELETE FROM ${t} WHERE uid=?`, uid));

// --- the dashboard's side ---
export async function forStaff(api, u) {
  const s = await settings(api.env), at = await load(api, u), kept = (await api.q("SELECT how,count(*) AS n FROM streak_days WHERE uid=? AND how<>'answered' GROUP BY how", u.id).all()).results;
  return { days: at.days, today: at.today, gap: at.gap, freezes: await freezesLeft(api, u, s) + (u.gift_freezes || 0), filled: Object.fromEntries(kept.map(r => [r.how, r.n])) };
}
export async function setByStaff(api, u, b, need, log) {
  const at = await load(api, u); let days = b.days;
  if (b.restore === true) { need(at.gap, 409, 'nothing_lost'); days = at.end - (at.start - at.gap.days - at.gap.was) + 1; }
  need(Number.isInteger(days) && days >= 0 && days <= 1000, 400, 'bad_number');
  const work = [api.q('DELETE FROM streak_days WHERE uid=? AND day<=?', u.id, days ? at.end - days : dayOf())];
  // One statement writes the whole stretch; days already there keep their own reason.
  if (days) work.push(api.q("WITH RECURSIVE d(x) AS (SELECT ?2 UNION ALL SELECT x+1 FROM d WHERE x<?3) INSERT OR IGNORE INTO streak_days SELECT ?1,x,'staff' FROM d", u.id, at.end - days + 1, at.end));
  await api.env.DB.batch([...work, log(api, 'streak', u.handle, `${at.days} > ${days}`, u.id)]);
  return forStaff(api, u);
}
