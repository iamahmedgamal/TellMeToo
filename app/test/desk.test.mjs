import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';

// The project dashboard on another site, signing its staff in with another Firebase project.
const DASH = 'https://dash.example', DESK = 'desk-tests';
let mf, idToken;
before(async () => { ({ mf, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1, staff-2', DESK_ORIGINS: DASH } })); });
after(() => mf.dispose());

const staff = async sub => idToken(sub, { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, firebase: { sign_in_provider: 'password' } });
async function desk(method, path, token, body, origin = DASH) {
  const res = await mf.dispatchFetch('http://localhost' + path, { method, headers: { Origin: origin, ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  return { status: res.status, cors: res.headers.get('Access-Control-Allow-Origin'), data: method === 'OPTIONS' ? null : await res.json() };
}

test('only listed staff from the dashboard project get in', async () => {
  const pre = await desk('OPTIONS', '/api/desk/summary');
  assert.equal(pre.status, 204); assert.equal(pre.cors, DASH);
  assert.equal((await desk('OPTIONS', '/api/desk/summary', null, null, 'https://evil.example')).status, 403);
  assert.equal((await desk('GET', '/api/desk/summary')).data.error, 'sign_in');
  assert.equal((await desk('GET', '/api/desk/summary', await staff('someone'))).data.error, 'not_staff');
  // A TellMeToo sign-in token is from the wrong project.
  assert.equal((await desk('GET', '/api/desk/summary', await idToken('staff-1'))).data.error, 'sign_in');
  // (reports, not summary: the summary is kept for a minute and the next test counts it)
  const ok = await desk('GET', '/api/desk/reports', await staff('staff-1'), null, 'https://evil.example');
  assert.equal(ok.status, 200); assert.equal(ok.cors, null);
});

test('summary counts, reports list oldest first, and a decision closes the report', async () => {
  const owner = browser(mf, '10.1.0.1'), g = browser(mf, '20.1.0.1'), token = await staff('staff-2');
  await owner('POST', '/api/signup', { idToken: await idToken('google-owner'), handle: 'owner', name: 'Owner', birthYear: 1990, terms: true });
  for (const text of ['أول رسالة', 'تانية', 'كلام مؤذي']) await g('POST', '/api/p/owner', { text, receipt: secret() });
  const items = (await owner('GET', '/api/messages')).data.items;
  await owner('POST', `/api/messages/${items[0].id}/report`, { reason: 'harassment' });
  await g('POST', '/api/p/owner/report', { reason: 'spam' });

  const s = (await desk('GET', '/api/desk/summary', token)).data;
  assert.equal(s.accounts.total, 1); assert.equal(s.accounts.week, 1); assert.equal(s.accounts.suspended, 0);
  assert.equal(s.messages.total, 2); assert.equal(s.reports.open, 2); assert.ok(s.reports.oldest > 0 && s.at > 0);

  const open = (await desk('GET', '/api/desk/reports?status=open', token)).data;
  assert.deepEqual(open.items.map(r => r.kind), ['message', 'page']); assert.equal(open.next, null);
  assert.equal(open.items[0].text, 'كلام مؤذي'); assert.equal(open.items[0].handle, 'owner');
  assert.equal(open.items[1].name, 'Owner'); assert.equal(open.items[1].text, null);
  assert.deepEqual((await desk('GET', '/api/desk/reports?reason=spam', token)).data.items.map(r => r.kind), ['page']);
  assert.equal((await desk('GET', '/api/desk/reports?reason=nope', token)).data.error, 'bad_reason');

  assert.deepEqual((await desk('POST', `/api/desk/reports/${open.items[0].id}`, token, { decision: 'dismiss' })).data, { ok: true });
  assert.equal((await desk('POST', `/api/desk/reports/${open.items[0].id}`, token, { decision: 'dismiss' })).data.error, 'not_found');
  await desk('POST', `/api/desk/reports/${open.items[1].id}`, token, { decision: 'ban' });
  const closed = (await desk('GET', '/api/desk/reports?status=closed', token)).data.items;
  assert.deepEqual(closed.map(r => r.decision), ['ban', 'dismiss']); assert.equal(closed[0].suspended, true); assert.ok(closed[0].closed > 0);
  const after = (await desk('GET', '/api/desk/summary', token)).data;
  assert.equal(after.reports.open, 0); assert.equal(after.accounts.suspended, 1);
});

test('with no staff listed the dashboard is closed', async () => {
  const m = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_ORIGINS: DASH } });
  const res = await m.mf.dispatchFetch('http://localhost/api/desk/summary', { headers: { Authorization: 'Bearer ' + await m.idToken('staff-1', { iss: 'https://securetoken.google.com/' + DESK, aud: DESK }) } });
  assert.equal((await res.json()).error, 'not_staff'); await m.mf.dispose();
});
