import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';

const DESK = 'desk-tests';
let mf, db, idToken, desk, owner, id;
before(async () => {
  ({ mf, db, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1', DESK_ORIGINS: 'https://dash.example' } }));
  const token = await idToken('staff-1', { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, firebase: { sign_in_provider: 'password' } });
  desk = async (method, path, body) => {
    const res = await mf.dispatchFetch('http://localhost/api/desk' + path, { method, headers: { Origin: 'https://dash.example', Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  owner = browser(mf, '41.40.7.7');
  await owner('POST', '/api/signup', { idToken: await idToken('g-1'), handle: 'shopper', name: 'Owner', birthYear: 1990, terms: true }, { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Safari/605' });
  id = (await desk('GET', '/users')).data.items[0].id;
});
after(() => mf.dispose());
const login = async (b, who, more = {}, headers = {}) => b('POST', '/api/login', { idToken: await idToken(who), ...more }, headers);

test('staff see the address, phone and app version of each sign-in; the database holds the address encrypted', async () => {
  await login(browser(mf, '41.40.8.8'), 'g-1', { client: 'android' }, { 'X-Device': secret(), 'X-App': '3 1.2', 'X-Phone': 'Samsung SM-A155F, Android 15' });
  const { items } = (await desk('GET', `/users/${id}/devices`)).data, phone = items.find(d => d.client === 'android'), web = items.find(d => d.client === 'web');
  assert.deepEqual([phone.ip, phone.app, phone.model], ['41.40.8.8', '3 1.2', 'Samsung SM-A155F, Android 15']);
  assert.deepEqual([web.ip, web.device, web.app], ['41.40.7.7', 'iPhone, Safari', null]); assert.ok(!('trace' in web));
  const raw = (await db.prepare('SELECT trace FROM sessions').all()).results.map(r => Buffer.from(r.trace).toString('latin1')).join();
  assert.ok(!raw.includes('41.40'));
  // A header that is not plain text is not kept.
  await login(browser(mf, '41.40.8.9'), 'g-1', { client: 'android' }, { 'X-App': 'x'.repeat(61) });
  assert.equal((await desk('GET', `/users/${id}/devices`)).data.items.find(d => d.ip === '41.40.8.9').app, null);
});

test('waiting messages are listed without a word of what they say', async () => {
  const g = browser(mf, '20.1.0.1'); for (const text of ['سؤال سري', 'سؤال تاني']) await g('POST', '/api/p/shopper', { text, receipt: secret() });
  const first = (await owner('GET', '/api/messages')).data.items[0]; await owner('POST', `/api/messages/${first.id}/reply`, { text: 'رد', public: false });
  const { data } = await desk('GET', `/users/${id}/waiting`);
  assert.equal(data.items.length, 1); assert.deepEqual(Object.keys(data.items[0]).sort(), ['at', 'box', 'id', 'named', 'read']);
  assert.ok(!JSON.stringify(data).includes('سؤال'));
});

test('a suspension with an end lifts itself, and its phones are held for as long', async () => {
  assert.equal((await desk('PATCH', '/users/' + id, { days: 3 })).status, 400);
  const u = (await desk('PATCH', '/users/' + id, { status: 'suspended', days: 3, phones: true })).data;
  assert.equal(u.status, 'suspended'); assert.ok(Math.abs(u.suspendedUntil - Date.now() / 1000 - 3 * 86400) < 60);
  assert.equal((await owner('GET', '/api/me')).status, 401); assert.equal((await login(owner, 'g-1')).data.error, 'suspended');
  // Another Google account on the same phone is refused too; on any other phone it is not.
  assert.equal((await login(owner, 'g-2')).data.error, 'suspended'); assert.equal((await login(browser(mf, '41.40.7.7'), 'g-2')).data.isNew, true);
  await db.prepare('UPDATE users SET suspended_until=1').run(); await db.prepare('UPDATE bans SET until=1').run();
  assert.equal((await login(owner, 'g-1')).data.me.handle, 'shopper');
  assert.deepEqual([(await desk('GET', '/users/' + id)).data].map(x => [x.status, x.suspendedUntil]), [['active', null]]);
});

test('restoring an account frees its phones', async () => {
  await db.prepare('DELETE FROM bans').run();
  assert.equal((await desk('PATCH', '/users/' + id, { status: 'suspended', phones: true })).data.suspendedUntil, null);
  assert.equal((await login(owner, 'g-2')).data.error, 'suspended');
  assert.ok((await desk('GET', '/bans')).data.items.some(b => b.kind === 'owner-device'));
  await desk('PATCH', '/users/' + id, { status: 'active' });
  assert.equal((await db.prepare('SELECT count(*) AS n FROM bans').first()).n, 0); assert.equal((await login(owner, 'g-1')).status, 200);
});
