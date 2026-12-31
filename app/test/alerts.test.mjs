import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser } from './harness.mjs';

const DESK = 'desk-tests';
let mf, db, idToken, desk, join, jimmy, mona, robot;
before(async () => {
  ({ mf, db, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1', DESK_ORIGINS: 'https://dash.example' } }));
  const token = await idToken('staff-1', { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, firebase: { sign_in_provider: 'password' } });
  desk = async (method, path, body) => {
    const res = await mf.dispatchFetch('http://localhost/api/desk' + path, { method, headers: { Origin: 'https://dash.example', Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  join = async (handle, ip, email) => { const b = browser(mf, ip); assert.equal((await b('POST', '/api/signup', { idToken: await idToken('g-' + handle, email ? { email, email_verified: true } : {}), handle, name: handle, birthYear: 1990, terms: true })).status, 200); return b; };
  jimmy = await join('jimmy', '10.9.0.1'); mona = await join('mona', '10.9.0.2'); robot = await join('robot', '10.9.0.3', 'almabecker.44442@gmail.com');
});
after(() => mf.dispose());
const alerts = async () => (await jimmy('GET', '/api/notices')).data.items.filter(n => n.title === 'TellMeToo' && /dashboard/.test(n.text));

test('the team hears about a support message and a report on their own phones, once every 15 minutes', async () => {
  assert.equal((await desk('PATCH', '/settings', { alertTo: ['nobody_here'] })).data.error, 'no_such_user');
  assert.equal((await desk('PATCH', '/settings', { alertTo: ['@Jimmy'] })).status, 200);
  assert.deepEqual((await desk('GET', '/settings')).data.alertTo, ['jimmy']);
  assert.equal((await mona('POST', '/api/support', { text: 'محتاج مساعدة' })).status, 200);
  await mona('POST', '/api/support', { text: 'تاني' });
  let got = await alerts(); assert.equal(got.length, 1); assert.match(got[0].text, /دعم/); assert.ok(!got[0].text.includes('محتاج'));
  assert.equal((await browser(mf, '10.9.1.1')('POST', '/api/p/mona/report', { reason: 'spam' })).status, 200);
  got = await alerts(); assert.equal(got.length, 2); assert.match(got[0].text, /بلاغ/);
  // Not a notice the team sent, so it stays off the dashboard's list of sent notices.
  assert.equal((await desk('GET', '/notices')).data.items.length, 0);
  await desk('PATCH', '/settings', { alertSupport: false }); await db.prepare("UPDATE notices SET at=at-1000 WHERE staff='alert'").run();
  await mona('POST', '/api/support', { text: 'تالت' }); assert.equal((await alerts()).length, 2);
  await desk('PATCH', '/settings', { alertSupport: true }); await mona('POST', '/api/support', { text: 'رابع' }); assert.equal((await alerts()).length, 3);
});

test("Google's test accounts are marked, can be listed, and stay out of the numbers about people", async () => {
  const people = (await desk('GET', '/users')).data.items;
  assert.equal(people.find(u => u.handle === 'robot').googleTest, true); assert.equal(people.find(u => u.handle === 'mona').googleTest, undefined);
  assert.deepEqual((await desk('GET', '/users?status=googleTest')).data.items.map(u => u.handle), ['robot']);
  const o = (await desk('GET', '/overview?days=7')).data; assert.equal(o.total.accounts, 2);
  assert.equal(o.joined.find(u => u.handle === 'robot').googleTest, true);
  const robotId = people.find(u => u.handle === 'robot').id; assert.equal((await desk('GET', '/users/' + robotId)).data.googleTest, true);
});

test('the closed test counts who signed in on Android since it started, without Google', async () => {
  assert.deepEqual((await desk('GET', '/testing')).data, { start: null, goal: 12, days: 14, testers: [] });
  assert.equal((await desk('PATCH', '/settings', { testStart: 5 })).data.error, 'bad_time');
  const start = Math.floor(Date.now() / 1000) - 60; assert.equal((await desk('PATCH', '/settings', { testStart: start, testGoal: 20 })).status, 200);
  for (const h of ['mona', 'robot']) assert.equal((await browser(mf, '10.9.2.' + h.length)('POST', '/api/login', { idToken: await idToken('g-' + h, h === 'robot' ? { email: 'almabecker.44442@gmail.com', email_verified: true } : {}), client: 'android' })).status, 200);
  const t = (await desk('GET', '/testing')).data; assert.deepEqual([t.start, t.goal, t.days, t.testers.map(u => u.handle)], [start, 20, 14, ['mona']]);
});

test('one device can ask only so many questions an hour, across every page together', async () => {
  const { secret } = await import('./harness.mjs');
  assert.equal((await desk('PATCH', '/settings', { sendsPerHour: 0 })).data.error, 'bad_number');
  assert.equal((await desk('PATCH', '/settings', { sendsPerHour: 2 })).status, 200);
  const guest = browser(mf, '10.9.7.7'), ask = handle => guest('POST', '/api/p/' + handle, { text: 'سؤال عادي', receipt: secret() });
  assert.equal((await ask('jimmy')).status, 200); assert.equal((await ask('mona')).status, 200);
  const third = await ask('robot'); assert.equal(third.status, 429); assert.equal(third.data.error, 'slow_down');
  assert.equal((await desk('PATCH', '/settings', { sendsPerHour: 20 })).status, 200);
});
