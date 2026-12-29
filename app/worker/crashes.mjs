import { settings } from './desk.mjs';
import { dayOf, dayText } from './insight.mjs';
// Crashes the apps report about themselves. What arrives is only code: anything that could be a person's words,
// address or number is taken out before it is kept, and nothing says whose phone it was.
const DAY = 86400, HOUR = 3600, KEEP = 90, MOST = 500;
const now = () => Math.floor(Date.now() / 1000);
const clean = (v, max) => (typeof v === 'string' ? v : '').slice(0, max * 2).replace(/[^\x20-\x7e\n]+/g, '…').replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '…').replace(/\?[^\s:)]+/g, '').replace(/\b[\w-]{22,}\b/g, w => /\d/.test(w) ? '…' : w).replace(/\d{6,}/g, '…').trim().slice(0, max);

export async function report(api, b, need) {
  if (!(await settings(api.env)).crashes) return { ok: true };
  await api.limit('crash', api.net(), 20, HOUR);
  const title = clean(b.title, 160), stack = clean(b.stack, 4000), version = b.version;
  need(['android', 'web'].includes(b.app) && title && Number.isInteger(version) && version >= 0 && version <= 1e6, 400, 'bad_value');
  // The same fault keeps its name when line numbers move between versions. A bundled file's name changes with every build.
  const frames = stack.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 4).join('\n').replace(/-[\w-]{8}\.js/g, '.js').replace(/:\d+/g, '');
  const id = (await api.keys.hash('crash', [b.app, title, frames].join('\n'))).slice(0, 22), t = now();
  // A flood of made-up crashes stops at a fixed number of rows.
  const full = (await api.q('SELECT count(*) AS n FROM crashes WHERE id<>?', id).first()).n >= MOST;
  if (!full) await api.env.DB.batch([
    // One marked as fixed comes back only from a version newer than the fix.
    api.q(`INSERT INTO crashes(id,app,title,stack,os,device,first,last,since,version) VALUES(?1,?2,?3,?4,?5,?6,?7,?7,?8,?8)
      ON CONFLICT(id) DO UPDATE SET hits=hits+1,last=excluded.last,stack=excluded.stack,os=excluded.os,device=excluded.device,back=CASE WHEN fixed<excluded.version THEN 1 ELSE back END,fixed=CASE WHEN fixed<excluded.version THEN NULL ELSE fixed END,version=max(version,excluded.version)`,
    id, b.app, title, stack, clean(b.os, 40) || null, clean(b.device, 60) || null, t, version),
    api.q('INSERT INTO crash_days VALUES(?,?,1) ON CONFLICT(day,app) DO UPDATE SET n=n+1', dayOf(), b.app)]);
  return { ok: true };
}
export const cleanup = (run, t) => [run('DELETE FROM crashes WHERE last<?', t - KEEP * DAY), run('DELETE FROM crash_days WHERE day<?', dayOf(t) - KEEP)];

// --- the dashboard's side ---
export const counts = api => api.q('SELECT count(*) AS open,max(last) AS last FROM crashes WHERE fixed IS NULL');
export async function list(api) {
  const fixed = api.url.searchParams.get('state') === 'fixed', today = dayOf();
  const [rows, days] = await api.env.DB.batch([api.q(`SELECT * FROM crashes WHERE fixed IS ${fixed ? 'NOT ' : ''}NULL ORDER BY last DESC LIMIT 200`), api.q('SELECT * FROM crash_days WHERE day>?', today - 30)]);
  const of = (day, app) => days.results.find(d => d.day === day && d.app === app)?.n || 0;
  return { next: null, items: rows.results.map(r => ({ ...r, back: !!r.back })), days: Array.from({ length: 30 }, (_, i) => today - 29 + i).map(day => ({ day: dayText(day), android: of(day, 'android'), web: of(day, 'web') })) };
}
export async function mark(api, id, b, need, log) {
  need(typeof b.fixed === 'boolean', 400, 'bad_value');
  const r = await api.q(`UPDATE crashes SET fixed=${b.fixed ? 'version' : 'NULL'},back=0 WHERE id=? RETURNING title`, id).first(); need(r, 404, 'not_found');
  await log(api, b.fixed ? 'crash_fixed' : 'crash_open', null, r.title.replace(/,/g, ' ')).run(); return { ok: true };
}

// Android versions people are signed in with, newest first.
export const versions = async api => (await api.q("SELECT CAST(app AS INTEGER) AS version,max(app) AS name,count(DISTINCT uid) AS people FROM sessions WHERE client='android' AND expires>? GROUP BY version HAVING version>0 ORDER BY version DESC LIMIT 20", now()).all()).results
  .map(v => ({ ...v, name: v.name.split(' ')[1] || null }));
