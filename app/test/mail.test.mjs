import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser } from './harness.mjs';

const DESK = 'desk-tests';
let mf, db, idToken, desk, mona;
before(async () => {
  ({ mf, db, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1', DESK_ORIGINS: 'https://dash.example', PUBLIC_HOST: 'tellmetoo.pages.dev' } }));
  const token = await idToken('staff-1', { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, firebase: { sign_in_provider: 'password' } });
  desk = async (method, path, body) => {
    const res = await mf.dispatchFetch('http://localhost/api/desk' + path, { method, headers: { Origin: 'https://dash.example', Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  mona = browser(mf, '10.6.0.1');
  assert.equal((await mona('POST', '/api/signup', { idToken: await idToken('g-mona', { email: 'mona.k@gmail.com', email_verified: true }), handle: 'mona_k', name: 'Mona', birthYear: 1990, terms: true })).status, 200);
});
after(() => mf.dispose());
const back = async query => { const r = await mf.dispatchFetch('http://localhost/api/desk/mail/back?' + query, { redirect: 'manual' }); return r.headers.get('Location'); };
const link = async code => { const { url } = (await desk('POST', '/mail/start')).data; return back(`code=${code}&state=${new URL(url).searchParams.get('state')}`); };

test('only the app address can be linked, and the secret never comes back', async () => {
  assert.equal((await desk('POST', '/mail/start')).data.error, 'no_client');
  assert.equal((await desk('POST', '/mail/client', { id: 'nope', secret: 'x' })).data.error, 'bad_client');
  const s = (await desk('POST', '/mail/client', { id: '123-abc.apps.googleusercontent.com', secret: 'GOCSPX-secret-value' })).data;
  assert.deepEqual(s.client, { id: '123-abc.apps.googleusercontent.com' }); assert.equal(s.linked, null); assert.equal(s.redirect, 'https://tellmetoo.pages.dev/api/desk/mail/back');
  assert.ok(!JSON.stringify(s).includes('secret-value'));
  const { url } = (await desk('POST', '/mail/start')).data; const q = new URL(url).searchParams;
  assert.equal(q.get('login_hint'), 'tellmetoo.app@gmail.com'); assert.equal(q.get('access_type'), 'offline');
  assert.match(await back('code=x&state=forged'), /mail=expired$/);
  assert.match(await link('wrong'), /mail=wrong_account$/);
  assert.equal((await desk('GET', '/mail')).data.linked, null);
  assert.match(await link('good'), /#controls\/mail\?mail=ok$/);
  assert.ok((await desk('GET', '/mail')).data.linked);
  assert.match(await back('code=good&state=' + q.get('state')), /mail=expired$/);
});

test('sending: to a person, to typed addresses, a support answer, and the daily allowance', async () => {
  const uid = (await db.prepare("SELECT id FROM users WHERE handle='mona_k'").first()).id;
  const one = (await desk('POST', '/mail/send', { uid, subject: 'أهلاً', text: 'رسالة تجربة' })).data; assert.equal(one.sent, 1);
  assert.equal((await desk('POST', '/mail/send', { handle: '@Mona_K', subject: 'x', text: 'y' })).data.sent, 1);
  assert.equal((await desk('POST', '/mail/send', { handle: '@nobody_here', subject: 'x', text: 'y' })).data.error, 'not_found');
  assert.equal((await desk('POST', '/mail/send', { addresses: ['not an email'], subject: 'x', text: 'y' })).data.error, 'bad_address');
  assert.equal((await desk('POST', '/mail/send', { addresses: ['a@x.com', 'B@x.com'], subject: 'x', text: 'y' })).data.sent, 2);
  assert.equal((await mona('POST', '/api/support', { text: 'محتاجة مساعدة' })).status, 200);
  const r = (await desk('POST', `/users/${uid}/support`, { text: 'تمام اتحلت', email: true })).data; assert.equal(r.mailed, true); assert.equal(r.canMail, true);
  const s = (await desk('GET', '/mail')).data; assert.equal(s.today, 5); assert.deepEqual(s.recent.map(m => m.kind), ['support', 'typed', 'typed', 'person', 'person']);
  assert.equal((await desk('PATCH', '/settings', { mailPerDay: 5 })).status, 200);
  assert.equal((await desk('POST', '/mail/send', { uid, subject: 'x', text: 'y' })).data.error, 'mail_limit');
  assert.equal((await desk('DELETE', '/mail')).data.client, null);
  assert.equal((await desk('PATCH', '/settings', { mailPerDay: 300 })).status, 200);
});
