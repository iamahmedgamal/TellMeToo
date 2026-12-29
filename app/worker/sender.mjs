// Anonymous senders: what is kept about them, and how one is stopped without knowing who they are.
const HOUR = 3600, DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);

// An IPv6 home or phone owns a whole /64 and moves around inside it, so that is what counts as one network.
export function network(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::'), a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  const all = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return all.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
export function deviceName(ua) {
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  const inside = /Instagram/.test(ua) ? 'Instagram' : /FBAN|FBAV/.test(ua) ? 'Facebook' : /Snapchat/.test(ua) ? 'Snapchat' : /EdgA?\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return [os, inside].filter(Boolean).join(', ') || null;
}
export function trace(req) {
  const cf = req.cf || {}, cut = v => v ? String(v).slice(0, 80) : null;
  return { ip: req.headers.get('CF-Connecting-IP') || null, device: deviceName(req.headers.get('User-Agent') || ''), city: cut(cf.city), country: cut(cf.country), isp: cut(cf.asOrganization) };
}
export const networkKey = (keys, ip) => keys.hash('network', network(ip));

const AUTO = "INSERT INTO bans(key,created,kind,until,note) VALUES(?1,?2,'sender',?3,?4) ON CONFLICT(key) DO UPDATE SET until=max(until,excluded.until),note=excluded.note WHERE until IS NOT NULL";
const pause = (api, sender, seconds, note) => [api.q(AUTO, sender, now(), now() + seconds, note), api.q("INSERT INTO desk_log(at,staff,action,detail) VALUES(?,'auto','sender_pause',?)", now(), note)];

export async function stopped(api, sender) {
  const row = await api.q('SELECT 1 FROM bans WHERE key IN (?,?) AND (until IS NULL OR until>?)', sender, await networkKey(api.keys, api.net()), now()).first();
  return !!row;
}
// Several refused messages in a day is someone looking for a way around the filter, not an accident.
export async function strike(api, sender, max) {
  const slot = Math.floor(now() / DAY), k = await api.keys.hash('hit', `strike:${sender}:${slot}`);
  const { n } = await api.q('INSERT INTO hits VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n', k, (slot + 1) * DAY).first();
  if (n === max) await api.env.DB.batch(pause(api, sender, DAY, 'refused'));
}
// Several different people reporting one sender within a month stops them for a week, or until staff decide.
export async function manyReports(api, sender, max) {
  const n = await api.q("SELECT count(DISTINCT uid) AS n FROM reports WHERE sender=? AND created>? AND coalesce(decision,'')<>'dismiss'", sender, now() - 30 * DAY).first('n');
  if (n >= max && !await api.q('SELECT 1 FROM bans WHERE key=? AND (until IS NULL OR until>?)', sender, now()).first()) await api.env.DB.batch(pause(api, sender, 7 * DAY, 'reports'));
}
// Staff's own decision outranks a temporary pause.
export const ban = (api, sender) => api.q("INSERT INTO bans(key,created) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET until=NULL,note=NULL", sender, now());
export async function pauseNetwork(api, box, uid) {
  const { ip } = JSON.parse(await api.keys.open(box, 'trace:' + uid) || '{}'); if (!ip) return [];
  return [api.q("INSERT INTO bans(key,created,kind,until) VALUES(?1,?2,'network',?3) ON CONFLICT(key) DO UPDATE SET until=max(until,excluded.until)", await networkKey(api.keys, ip), now(), now() + 24 * HOUR)];
}
// What staff see beside a reported message.
export async function about(api, r) {
  const seen = JSON.parse(await api.keys.open(r.trace, 'trace:' + r.uid) || '{}');
  const [sent, reports, bans] = await api.env.DB.batch([
    api.q('SELECT count(*) AS n, count(DISTINCT uid) AS pages FROM messages WHERE sender=?', r.sender),
    api.q('SELECT count(*) AS n FROM reports WHERE sender=?', r.sender),
    api.q('SELECT until,note FROM bans WHERE key=? AND (until IS NULL OR until>?)', r.sender, now()),
  ]);
  const b = bans.results[0];
  return { ip: seen.ip ?? null, device: seen.device ?? null, city: seen.city ?? null, country: seen.country ?? null, isp: seen.isp ?? null,
    messages: sent.results[0].n, pages: sent.results[0].pages, reports: reports.results[0].n, stopped: b ? { until: b.until, note: b.note } : null };
}
