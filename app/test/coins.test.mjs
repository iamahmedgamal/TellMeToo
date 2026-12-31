import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser } from './harness.mjs';

const DESK = 'desk-tests', t = () => Math.floor(Date.now() / 1000), DAY = 86400;
let mf, db, idToken, desk, as, mona, id;
before(async () => {
  ({ mf, db, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1', DESK_ORIGINS: 'https://dash.example' } }));
  as = async (sub, more = {}) => {
    const token = await idToken(sub, { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, email: undefined, ...more });
    return async (method, path, body) => {
      const res = await mf.dispatchFetch('http://localhost/api/desk' + path, { method, headers: { Origin: 'https://dash.example', Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
      return { status: res.status, data: await res.json() };
    };
  };
  desk = await as('staff-1');
  const join = async (handle, ip) => { const b = browser(mf, ip); assert.equal((await b('POST', '/api/signup', { idToken: await idToken('g-' + handle), handle, name: handle, birthYear: 1990, terms: true })).status, 200); return b; };
  mona = await join('mona', '10.8.0.1'); await join('omar', '10.8.0.2');
  id = Object.fromEntries((await desk('GET', '/users')).data.items.map(u => [u.handle, u.id]));
});
after(() => mf.dispose());

test('prices are staff settings that every app reads', async () => {
  const set = async b => (await desk('PATCH', '/settings', b)).data, config = async () => (await mona('GET', '/api/config')).data, rose = { kind: 'rose', coins: 7 };
  let c = await config(); assert.deepEqual([c.giftItems.length, c.boostHour, c.boostMaxHours, c.coinPacks, c.randomAsk, c.storyTemplates, c.birthdays, c.gifts, c.boosts], [4, 10, 24, [], true, true, true, false, false]);
  for (const giftItems of [[], [rose, rose], [{ kind: 'car', coins: 1 }], [{ kind: 'rose', coins: 0 }], [null], 'rose']) assert.equal((await set({ giftItems })).error, 'bad_giftItems');
  assert.equal((await set({ coinPacks: [{ id: 'a b', coins: 5 }] })).error, 'bad_coinPacks'); assert.equal((await set({ boostHour: 0 })).error, 'bad_number');
  await set({ giftItems: [{ kind: 'crown', coins: 90, extra: 1 }, rose], boostHour: 15, coinPacks: [{ id: 'coins_100', coins: 100 }], birthdays: false }); c = await config();
  assert.deepEqual([c.giftItems, c.boostHour, c.coinPacks, c.birthdays], [[rose, { kind: 'crown', coins: 90 }], 15, [{ id: 'coins_100', coins: 100 }], false]);
});

test('staff give and take coins, never below zero, and each change is logged', async () => {
  const give = (who, delta) => desk('POST', `/users/${id[who]}/coins`, { delta });
  for (const bad of [0, 1.5, '5', 1e6]) assert.equal((await give('mona', bad)).data.error, 'bad_number');
  assert.equal((await give('mona', 100)).data.coins, 100); assert.equal((await give('mona', -30)).data.coins, 70); assert.equal((await give('mona', -71)).data.error, 'not_enough');
  const w = (await desk('GET', `/users/${id.mona}/coins`)).data; assert.equal(w.coins, 70); assert.deepEqual(w.items.map(i => [i.delta, i.why]), [[-30, 'take'], [100, 'grant']]);
  assert.deepEqual((await desk('GET', '/log')).data.items.filter(l => l.action.startsWith('coins_')).map(l => [l.action, l.detail]), [['coins_take', '30'], ['coins_grant', '100']]);
});

test('a boost can be stopped once, with or without its coins back', async () => {
  const boost = async () => (await db.prepare('INSERT INTO boosts(uid,mid,coins,starts,ends,created) VALUES(?,1,40,?,?,?) RETURNING id').bind(id.mona, t(), t() + DAY, t()).first()).id;
  await db.batch([db.prepare("INSERT INTO gifts(from_uid,to_uid,mid,kind,coins,created) VALUES(?,?,1,'rose',7,?)").bind(id.omar, id.mona, t()), db.prepare("INSERT INTO coin_log(uid,delta,why,ref,created) VALUES(?,-7,'gift',1,?)").bind(id.omar, t())]);
  const first = await boost(), all = (await desk('GET', '/coins')).data; assert.equal(all.boosts[0].id, first); assert.equal(all.days.length, 30); assert.deepEqual(all.days.at(-1).gift, 7); assert.deepEqual(all.kinds, [{ kind: 'rose', n: 1, coins: 7 }]);
  assert.ok(!('from_uid' in all.kinds[0])); assert.deepEqual((await desk('GET', `/users/${id.mona}/coins`)).data.gifts, [{ kind: 'rose', n: 1 }]);
  const stop = (b, refund) => desk('POST', `/boosts/${b}/stop`, { refund }); assert.equal((await stop(first)).data.error, 'bad_value');
  const twice = await Promise.all([stop(first, true), stop(first, true)]); assert.deepEqual(twice.map(r => r.status).sort(), [200, 404]);
  assert.equal((await desk('GET', `/users/${id.mona}/coins`)).data.coins, 110); await stop(await boost(), false); const w = (await desk('GET', '/coins')).data;
  assert.deepEqual([w.held.coins, w.boosts.length], [110, 0]); assert.equal((await desk('GET', '/coins/moves?cursor=' + w.moves.items[0].id)).data.items.length, w.moves.items.length - 1);
});

test('coins and prices are for owners only', async () => {
  await desk('POST', '/team', { email: 'sara@example.com', name: 'سارة', can: ['numbers', 'people', 'content', 'safety', 'support', 'notices', 'app'] });
  const sara = await as('sara', { email: 'sara@example.com', email_verified: true });
  for (const [m, p, b] of [['GET', '/coins'], ['GET', '/coins/moves'], ['GET', `/users/${id.mona}/coins`], ['POST', `/users/${id.mona}/coins`, { delta: 5 }], ['POST', '/boosts/1/stop', { refund: true }], ['PATCH', '/settings', { gifts: true }], ['PATCH', '/settings', { boostHour: 1 }], ['PATCH', '/settings', { ads: true }], ['PATCH', '/settings', { plusSale: true }], ['PATCH', '/settings', { adBanner: 'ca-app-pub-1111111111111111/2222222222' }], ['PATCH', '/settings', { adRewarded: 'ca-app-pub-1111111111111111/2222222222' }]]) assert.equal((await sara(m, p, b)).status, 403, p);
  assert.equal((await sara('PATCH', '/settings', { birthdays: true })).status, 200);
});
