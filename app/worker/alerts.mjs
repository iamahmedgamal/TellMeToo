import { announce } from './push.mjs';
import { settings } from './desk.mjs';
// The team hears about new support messages and reports on their own phones, through their own TellMeToo accounts,
// so nobody has to keep the dashboard open to know something is waiting. The notification only says what kind of thing
// arrived: what was written stays in the dashboard. One of each kind per person every 15 minutes, so a busy hour is
// one notification and not fifty.
const QUIET = 15 * 60;
const now = () => Math.floor(Date.now() / 1000);
const WORDS = {
  support: 'رسالة دعم جديدة مستنية رد في الداشبورد\nA new support message is waiting in the dashboard',
  report: 'بلاغ جديد مستني قرار في الداشبورد\nA new report is waiting in the dashboard',
};
export const STAFF = 'alert';

export async function alertTeam(api, kind) {
  const s = await settings(api.env), on = kind === 'support' ? s.alertSupport : s.alertReports, to = s.alertTo || [];
  if (!on || !to.length) return;
  const text = WORDS[kind], t = now();
  const { results } = await api.q(`SELECT id FROM users WHERE status='active' AND handle IN (${to.map(() => '?').join(',')})`, ...to).all();
  for (const u of results) {
    if (await api.q('SELECT 1 FROM notices WHERE uid=? AND staff=? AND text=? AND at>?', u.id, STAFF, text, t - QUIET).first()) continue;
    const made = await api.q('INSERT INTO notices(uid,at,staff,title,text,link,reach) VALUES(?,?,?,?,?,NULL,1) RETURNING id', u.id, t, STAFF, 'TellMeToo', text).first();
    await announce(api.env, { id: made.id, uid: u.id, title: 'TellMeToo', text }, api.pushFetcher);
  }
}
// Never in the way of the person who wrote: it runs after the answer has gone back to them.
export const later = (api, kind) => {
  const work = alertTeam(api, kind).catch(e => console.error('alert error', e?.name));
  if (api.ctx?.waitUntil) api.ctx.waitUntil(work); return work;
};
