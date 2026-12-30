import { dayOf, dayText } from './insight.mjs';
import { picUrl } from './pics.mjs';
// Coins on the staff side: what they buy, who has them, and what was spent. Buying them comes with Play billing.
const now = () => Math.floor(Date.now() / 1000), DAY = 86400, SPAN = 30, PAGE = 50;
const KINDS = ['rose', 'coffee', 'star', 'crown'];
// A coin pack is only the product's name in Google Play and the coins it gives: its price in money lives in Google Play.
export const SHOP = { giftItems: [{ kind: 'rose', coins: 5 }, { kind: 'coffee', coins: 10 }, { kind: 'star', coins: 20 }, { kind: 'crown', coins: 50 }], boostHour: 10, boostMaxHours: 24, coinPacks: [] };
// Only an owner touches anything to do with money, the ad codes above all: whoever sets them is who Google pays.
export const MONEY = ['gifts', 'boosts', 'ads', 'plusSale', 'adBanner', 'adRewarded', ...Object.keys(SHOP)];

const whole = (v, low, high) => Number.isInteger(v) && v >= low && v <= high;
const LISTS = {
  giftItems: ['kind', 1, KINDS.length, g => ({ kind: g.kind, coins: g.coins }), g => KINDS.includes(g.kind) && whole(g.coins, 1, 10000)],
  coinPacks: ['id', 0, 8, p => ({ id: p.id, coins: p.coins }), p => /^[a-z0-9][a-z0-9_.]{1,39}$/.test(p.id) && whole(p.coins, 1, 100000)],
};
export function prices(b, need) {
  const put = {};
  for (const [k, [key, least, most, shape, ok]] of Object.entries(LISTS)) if (k in b) {
    need(Array.isArray(b[k]) && b[k].length >= least && b[k].length <= most && b[k].every(x => x && typeof x === 'object' && ok(x)) && new Set(b[k].map(x => x[key])).size === b[k].length, 400, 'bad_' + k);
    put[k] = b[k].map(shape).sort((x, y) => x.coins - y.coins);
  }
  for (const [k, high] of [['boostHour', 1000], ['boostMaxHours', 168]]) if (k in b) { need(whole(b[k], 1, high), 400, 'bad_number'); put[k] = b[k]; }
  return put;
}

const page = api => Number(api.url.searchParams.get('cursor')) || Number.MAX_SAFE_INTEGER;
const cut = rows => ({ items: rows.slice(0, PAGE), next: rows.length > PAGE ? rows[PAGE - 1].id : null });
async function moves(api, uid = null) {
  return cut((await api.q('SELECT c.id,c.delta,c.why,c.created AS at,c.uid,u.handle FROM coin_log c JOIN users u ON u.id=c.uid WHERE c.id<? AND (?2 IS NULL OR c.uid=?2) ORDER BY c.id DESC LIMIT ?3', page(api), uid, PAGE + 1).all()).results);
}
// Who gave a gift to whom is not shown here: the app promises that the giver stays unnamed.
export async function overview(api) {
  const from = now() - SPAN * DAY, today = dayOf(), days = new Map(Array.from({ length: SPAN }, (_, i) => [today - SPAN + 1 + i, { gift: 0, boost: 0 }]));
  const [held, sums, hours, kinds, live] = await api.env.DB.batch([
    api.q('SELECT coalesce(sum(coins),0) AS coins,count(*) AS people FROM users WHERE coins>0'),
    api.q('SELECT why,sum(delta) AS coins,count(*) AS n FROM coin_log WHERE created>? GROUP BY why', from),
    api.q("SELECT created/3600 AS h,why,-sum(delta) AS coins FROM coin_log WHERE created>? AND why IN ('gift','boost') GROUP BY h,why", from),
    api.q('SELECT kind,count(*) AS n,sum(coins) AS coins FROM gifts WHERE created>? GROUP BY kind ORDER BY n DESC', from),
    api.q('SELECT b.id,b.coins,b.starts,b.ends,b.uid,u.handle,m.id AS mid,m.body,m.reply,m.pic,m.reply_public AS shown FROM boosts b JOIN users u ON u.id=b.uid LEFT JOIN messages m ON m.id=b.mid WHERE b.ends>? ORDER BY b.ends LIMIT 50', now())]);
  for (const r of hours.results) { const d = days.get(dayOf(r.h * 3600)); if (d) d[r.why] += r.coins; }
  return { held: held.results[0], sums: sums.results, kinds: kinds.results, days: [...days].map(([d, n]) => ({ day: dayText(d), ...n })),
    boosts: await Promise.all(live.results.map(async b => ({ id: b.id, coins: b.coins, starts: b.starts, ends: b.ends, uid: b.uid, handle: b.handle, ...(b.shown ? { text: await api.keys.open(b.body, 'msg:' + b.uid), reply: await api.keys.open(b.reply, 'reply:' + b.uid), pic: b.pic ? api.url.origin + picUrl(b.pic) : null } : {}) }))), moves: await moves(api) };
}
export const more = moves;
export async function wallet(api, u) {
  const [me, got] = await api.env.DB.batch([api.q('SELECT coins FROM users WHERE id=?', u.id), api.q('SELECT kind,count(*) AS n FROM gifts WHERE to_uid=? GROUP BY kind ORDER BY n DESC', u.id)]);
  return { coins: me.results[0].coins, gifts: got.results, ...await moves(api, u.id) };
}
// The line in the coin log and the new balance are written together, and neither is written if it would go below zero.
export async function give(api, u, b, need, log) {
  need(whole(b.delta, -100000, 100000) && b.delta, 400, 'bad_number'); const why = b.delta > 0 ? 'grant' : 'take';
  const [line] = await api.env.DB.batch([
    api.q('INSERT INTO coin_log(uid,delta,why,created) SELECT id,?1,?2,?3 FROM users WHERE id=?4 AND coins+?1>=0', b.delta, why, now(), u.id),
    api.q('UPDATE users SET coins=coins+?1 WHERE id=?2 AND coins+?1>=0', b.delta, u.id)]);
  need(line.meta.changes, 409, 'not_enough'); await log(api, 'coins_' + why, u.handle, String(Math.abs(b.delta)), u.id).run(); return wallet(api, u);
}
export async function stopBoost(api, id, b, need, log) {
  need(typeof b.refund === 'boolean', 400, 'bad_value'); const t = now();
  const boost = await api.q('SELECT b.*,u.handle FROM boosts b JOIN users u ON u.id=b.uid WHERE b.id=? AND b.ends>?', id, t).first(); need(boost, 404, 'not_found');
  // The boost is ended last, so two people pressing at once cannot both give the coins back.
  const live = 'EXISTS(SELECT 1 FROM boosts WHERE id=?1 AND ends>?2)', done = await api.env.DB.batch([
    ...(b.refund ? [api.q(`INSERT INTO coin_log(uid,delta,why,ref,created) SELECT ?3,?4,'refund',?1,?2 WHERE ${live}`, id, t, boost.uid, boost.coins), api.q(`UPDATE users SET coins=coins+?4 WHERE id=?3 AND ${live}`, id, t, boost.uid, boost.coins)] : []),
    api.q('UPDATE boosts SET ends=?2 WHERE id=?1 AND ends>?2', id, t)]);
  need(done.at(-1).meta.changes, 404, 'not_found'); await log(api, 'boost_stop', boost.handle, b.refund ? 'refund' : null, boost.uid).run(); return overview(api);
}
