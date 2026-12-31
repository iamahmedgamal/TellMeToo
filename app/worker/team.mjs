// Moderators: people the owner lets into parts of the dashboard. Owners are set on the server and are not in this table.
const now = () => Math.floor(Date.now() / 1000), HOUR = 3600;
export const PARTS = ['numbers', 'people', 'content', 'safety', 'support', 'notices', 'app'];

// Which part an address belongs to. Anything that is not here, the log and the team included, is for owners only.
const RULES = [
  // Coins are worth money, so they are not part of looking after people.
  [/^\/desk\/users\/[\w-]+\/coins$/, 'owner'],
  [/^\/desk\/(overview|daily|usage|testing)$/, 'numbers'],
  [/^\/desk\/users\/[\w-]+\/support$|^\/desk\/support$/, 'support'],
  [/^\/desk\/users(\/|$)|^\/desk\/notes\//, 'people'],
  [/^\/desk\/(answers$|answers\/\d+\/likes$|questions|polls|messages\/)/, 'content'],
  [/^\/desk\/(reports|held|bans|pics)/, 'safety'],
  [/^\/desk\/(notices|planned)/, 'notices'],
  [/^\/desk\/(settings$|versions$|crashes)/, 'app'],
];
export const allowed = (api, m, p) => {
  if (!api.can || p === '/desk/summary' || p === '/desk/search') return true;
  // An account can only be deleted by an owner, whatever else a moderator may do with it.
  if (m === 'DELETE' && /^\/desk\/users\/[\w-]+$/.test(p)) return false;
  return api.can.includes(RULES.find(([shape]) => shape.test(p))?.[1]);
};

export async function moderator(api, who) {
  if (!who.email) return null;
  const r = await api.q('SELECT * FROM moderators WHERE email=? AND gone IS NULL', who.email.toLowerCase()).first(); if (!r) return null;
  if (r.uid !== who.uid || !(r.seen > now() - HOUR)) await api.q('UPDATE moderators SET uid=?,seen=? WHERE email=?', who.uid, now(), r.email).run();
  return { name: r.name, can: JSON.parse(r.can) };
}

const view = ({ email, name, can, created, uid, seen }) => ({ email, name, can: JSON.parse(can), created, id: uid, seen });
export const list = async api => ({ parts: PARTS, items: (await api.q('SELECT * FROM moderators WHERE gone IS NULL ORDER BY created').all()).results.map(view) });
export async function save(api, b, { need, line }, log, isOwner) {
  const email = String(b.email || '').trim().toLowerCase(); need(/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email) && email.length <= 254, 400, 'bad_email'); need(!isOwner(email), 409, 'is_owner');
  const name = line(b.name, 40, 'bad_name'); need(Array.isArray(b.can) && b.can.length && b.can.every(c => PARTS.includes(c)), 400, 'bad_parts');
  const can = JSON.stringify(PARTS.filter(c => b.can.includes(c)));
  await api.env.DB.batch([api.q('INSERT INTO moderators(email,name,can,created) VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name,can=excluded.can,gone=NULL', email, name, can, now()), log(api, 'team_save', null, name.replace(/,/g, ' '))]);
  return list(api);
}
export async function remove(api, b, need, log) {
  // The row stays, so the log can still say who did what.
  const r = await api.q('UPDATE moderators SET gone=? WHERE email=? AND gone IS NULL RETURNING name', now(), String(b.email || '').toLowerCase()).first(); need(r, 404, 'not_found');
  await log(api, 'team_remove', null, r.name.replace(/,/g, ' ')).run(); return list(api);
}
