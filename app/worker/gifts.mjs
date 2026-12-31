// Gifts on answers and paid Explore boosts. Both stay behind the staff switches 'gifts' and 'boosts', which are off
// until Play billing exists. Coins only come from staff for now; every change is written to coin_log.
export const CATALOG = [
  { kind: 'rose', coins: 5 }, { kind: 'coffee', coins: 10 }, { kind: 'star', coins: 20 }, { kind: 'crown', coins: 50 },
];
const prices = s => ({ items: Array.isArray(s?.giftItems) && s.giftItems.length ? s.giftItems : CATALOG, hour: s?.boostHour || 10, max: s?.boostMaxHours || 24 });

export async function wallet(api, u, s) {
  const p = prices(s);
  const got = await api.q('SELECT kind, count(*) AS n FROM gifts WHERE to_uid=? GROUP BY kind', u.id).all();
  const fresh = await api.q('SELECT count(*) AS n FROM gifts WHERE to_uid=? AND seen=0', u.id).first('n');
  const boost = await api.q('SELECT mid, ends FROM boosts WHERE uid=? AND ends>? ORDER BY ends DESC LIMIT 1', u.id, Math.floor(Date.now() / 1000)).first();
  return { coins: u.coins || 0, catalog: p.items, boostHour: p.hour, boostMaxHours: p.max,
    received: Object.fromEntries(got.results.map(r => [r.kind, r.n])), fresh, boost: boost ? { answer: boost.mid, ends: boost.ends } : null };
}

async function spend(api, u, coins, why, ref, { need, now }) {
  const r = await api.q('UPDATE users SET coins=coins-? WHERE id=? AND coins>=?', coins, u.id, coins).run();
  need(r.meta.changes === 1, 402, 'no_coins');
  await api.q('INSERT INTO coin_log(uid,delta,why,ref,created) VALUES(?,?,?,?,?)', u.id, -coins, why, ref, now()).run();
}

export async function give(api, u, mid, b, s, h) {
  const { need, now } = h;
  const item = prices(s).items.find(c => c.kind === b.kind); need(item, 400, 'bad_value');
  const m = await api.q("SELECT m.id, m.uid FROM messages m JOIN users o ON o.id=m.uid AND o.status='active' WHERE m.id=? AND m.reply_public=1", Number(mid)).first();
  need(m, 404, 'no_message'); need(m.uid !== u.id, 400, 'own_answer');
  await spend(api, u, item.coins, 'gift', m.id, h);
  await api.q('INSERT INTO gifts(from_uid,to_uid,mid,kind,coins,created) VALUES(?,?,?,?,?,?)', u.id, m.uid, m.id, item.kind, item.coins, now()).run();
  return { ok: true, coins: (u.coins || 0) - item.coins };
}

export async function seen(api, u) { await api.q('UPDATE gifts SET seen=1 WHERE to_uid=? AND seen=0', u.id).run(); return { ok: true }; }

export async function boost(api, u, b, s, h) {
  const { need, now } = h, { hour, max } = prices(s);
  const hours = Number(b.hours); need(Number.isInteger(hours) && hours >= 1 && hours <= max, 400, 'bad_value');
  const m = await api.q('SELECT id FROM messages WHERE id=? AND uid=? AND reply_public=1', Number(b.answer), u.id).first(); need(m, 404, 'no_message');
  const t = now(), live = await api.q('SELECT 1 FROM boosts WHERE uid=? AND ends>?', u.id, t).first(); need(!live, 409, 'already_boosted');
  await spend(api, u, hours * hour, 'boost', m.id, h);
  await api.q('INSERT INTO boosts(uid,mid,coins,starts,ends,created) VALUES(?,?,?,?,?,?)', u.id, m.id, hours * hour, t, t + hours * 3600, t).run();
  return { ok: true, ends: t + hours * 3600, coins: (u.coins || 0) - hours * hour };
}

// Up to two promoted answers for the top of Explore, picked at random among the live ones.
export async function promoted(api, cols, t) {
  const { results } = await api.q(`SELECT ${cols} FROM boosts b JOIN messages m ON m.id=b.mid AND m.reply_public=1 JOIN users u ON u.id=m.uid AND u.status='active' AND u.explore>=0
    WHERE b.starts<=?1 AND b.ends>?1 ORDER BY random() LIMIT 2`, t).all();
  return results;
}

export const forget = (api, uid) => [api.q('DELETE FROM gifts WHERE from_uid=?1 OR to_uid=?1', uid), api.q('DELETE FROM boosts WHERE uid=?', uid), api.q('DELETE FROM coin_log WHERE uid=?', uid)];

// --- birthday: month and day only, private ---
export const BDAY = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const cairoDay = (t = Date.now()) => new Date(t + 2 * 3600e3).toISOString().slice(5, 10);
