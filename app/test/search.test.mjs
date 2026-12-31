import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';
import { fold } from '../worker/search.mjs';

const DESK = 'desk-tests';
let mf, idToken, as, desk;
before(async () => {
  ({ mf, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1', DESK_ORIGINS: 'https://dash.example' } }));
  as = async (sub, more = {}) => {
    const token = await idToken(sub, { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, ...more });
    return async (method, path, body) => {
      const res = await mf.dispatchFetch('http://localhost/api/desk' + path, { method, headers: { Origin: 'https://dash.example', Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
      return { status: res.status, data: await res.json() };
    };
  };
  desk = await as('staff-1', { email: undefined });
});
after(() => mf.dispose());

const join = async (handle, ip, email) => { const b = browser(mf, ip); assert.equal((await b('POST', '/api/signup', { idToken: await idToken('g-' + handle, email ? { email, email_verified: true } : {}), handle, name: handle === 'sara_1' ? 'سارة أحمد' : handle, birthYear: 1990, terms: true })).status, 200); return b; };

test('Arabic spellings of one word fold together', () => {
  assert.equal(fold('أحمد'), fold('احمد')); assert.equal(fold('سارة'), fold('ساره')); assert.equal(fold('مُصطفى'), fold('مصطفي')); assert.equal(fold('٢٠٢٦'), '2026');
});

test('one search finds people, answers, reports and support, by close meaning too, and hides private messages', async () => {
  const sara = await join('sara_1', '10.12.0.1', 'sara.find@example.com'), omar = await join('omar_2', '10.12.0.2');
  const anon = browser(mf, '10.12.1.1');
  await anon('POST', '/api/p/sara_1', { text: 'إيه رأيك في القهوة؟', receipt: secret() });
  await anon('POST', '/api/p/sara_1', { text: 'سر القهوة الخاص', receipt: secret() });
  await anon('POST', '/api/p/omar_2', { text: 'ده سب صريح', receipt: secret() });
  const [pub] = (await sara('GET', '/api/messages')).data.items.filter(m => m.text.includes('رأيك'));
  assert.equal((await sara('POST', `/api/messages/${pub.id}/reply`, { text: 'بحب القهوه جدا', public: true })).status, 200);
  const bad = (await omar('GET', '/api/messages')).data.items[0];
  assert.equal((await omar('POST', `/api/messages/${bad.id}/report`, { reason: 'harassment' })).status, 200);
  await omar('POST', '/api/support', { text: 'محتاج مساعدة في الإشعارات' });

  assert.equal((await desk('GET', '/search?q=a')).data.error, 'too_short');
  const byName = (await desk('GET', '/search?q=ساره')).data; assert.deepEqual(byName.people.items.map(u => u.handle), ['sara_1']);
  assert.deepEqual((await desk('GET', '/search?q=sara.find')).data.people.items.map(u => u.handle), ['sara_1']);
  const coffee = (await desk('GET', '/search?q=قهوة')).data;
  assert.deepEqual(coffee.answers.items.map(a => a.id), [pub.id]); assert.equal(coffee.answers.items[0].by.handle, 'sara_1');
  assert.ok(!JSON.stringify(coffee).includes('سر القهوة'), 'a private message is never searched');
  assert.equal((await desk('GET', '/search?q=اشعارات')).data.support.items[0].by.handle, 'omar_2');
  // The model widens "شتيمة" to "سب", which finds the reported words.
  const near = (await desk('GET', '/search?q=شتيمة')).data; assert.deepEqual(near.terms, ['insult', 'سب']); assert.equal(near.reports.items[0].handle, 'omar_2');
  assert.equal((await desk('GET', '/search?q=شتيمة&smart=0')).data.reports.total, 0);

  // A moderator gets only the parts they were given.
  await desk('POST', '/team', { email: 'mod@example.com', name: 'م', can: ['support'] });
  const mod = await as('mod-1', { email: 'mod@example.com', email_verified: true }), seen = (await mod('GET', '/search?q=قهوة')).data;
  assert.equal(seen.people, undefined); assert.equal(seen.answers, undefined); assert.equal(seen.reports, undefined); assert.ok(seen.support);
});
