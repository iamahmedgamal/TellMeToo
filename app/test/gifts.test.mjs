import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';

const DESK = 'desk-tests';
let mf, db, idToken, desk, join, mona, omar;
before(async () => {
  ({ mf, db, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1', DESK_ORIGINS: 'https://dash.example' } }));
  const token = await idToken('staff-1', { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, firebase: { sign_in_provider: 'password' } });
  desk = async (method, path, body) => {
    const res = await mf.dispatchFetch('http://localhost/api/desk' + path, { method, headers: { Origin: 'https://dash.example', Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  join = async (handle, ip) => { const b = browser(mf, ip); assert.equal((await b('POST', '/api/signup', { idToken: await idToken('g-' + handle), handle, name: handle, birthYear: 1990, terms: true })).status, 200); return b; };
  mona = await join('mona_a', '10.7.0.1'); omar = await join('omar_b', '10.7.0.2');
});
after(() => mf.dispose());
const answer = async who => {
  const anon = browser(mf, '10.7.1.' + Math.floor(Math.random() * 200));
  assert.equal((await anon('POST', '/api/p/mona_a', { text: 'سؤال عادي', receipt: secret() })).status, 200);
  const m = (await who('GET', '/api/messages')).data.items.find(x => !x.reply);
  assert.equal((await who('POST', `/api/messages/${m.id}/reply`, { text: 'رد', public: true })).status, 200); return m.id;
};

test('gifts and boosts stay locked until staff turn them on, and cost coins nobody sells yet', async () => {
  const mid = await answer(mona);
  assert.equal((await omar('GET', '/api/gifts')).data.error, 'feature_off');
  assert.equal((await mona('POST', '/api/boosts', { answer: mid, hours: 2 })).data.error, 'feature_off');
  assert.equal((await desk('PATCH', '/settings', { gifts: true, boosts: true })).status, 200);
  assert.equal((await omar('POST', `/api/answers/${mid}/gift`, { kind: 'rose' })).data.error, 'no_coins');
  await db.prepare("UPDATE users SET coins=100").run();
  assert.equal((await omar('POST', `/api/answers/${mid}/gift`, { kind: 'nope' })).status, 400);
  assert.equal((await mona('POST', `/api/answers/${mid}/gift`, { kind: 'rose' })).data.error, 'own_answer');
  assert.deepEqual((await omar('POST', `/api/answers/${mid}/gift`, { kind: 'coffee' })).data, { ok: true, coins: 90 });
  const w = (await mona('GET', '/api/gifts')).data; assert.deepEqual([w.received, w.fresh], [{ coffee: 1 }, 1]); assert.ok(!JSON.stringify(w).includes('omar'));
  await mona('POST', '/api/gifts/seen', {}); assert.equal((await mona('GET', '/api/gifts')).data.fresh, 0);
  assert.equal((await mona('POST', '/api/boosts', { answer: mid, hours: 99 })).status, 400);
  assert.equal((await mona('POST', '/api/boosts', { answer: mid, hours: 3 })).status, 200);
  assert.equal((await mona('POST', '/api/boosts', { answer: mid, hours: 1 })).data.error, 'already_boosted');
  assert.equal((await mona('GET', '/api/me')).data.coins, 70);
  const top = (await omar('GET', '/api/explore?tab=top')).data.items; assert.equal(top[0].id, mid); assert.equal(top[0].promoted, true);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM coin_log').first('n')), 2);
});

test('a birthday is month and day only, and the greeting shows on the day', async () => {
  assert.equal((await mona('PATCH', '/api/me', { birthday: '13-01' })).data.error, 'bad_birthday');
  const day = new Date(Date.now() + 2 * 3600e3).toISOString().slice(5, 10);
  const me = (await mona('PATCH', '/api/me', { birthday: day })).data; assert.deepEqual([me.birthday, me.birthdayToday], [day, true]);
  assert.equal((await omar('GET', '/api/p/mona_a')).data.birthday, undefined);
  assert.equal((await mona('PATCH', '/api/me', { birthday: null })).data.birthday, undefined);
});

test('a random page to write to is never your own', async () => {
  for (let i = 0; i < 5; i++) assert.notEqual((await mona('GET', '/api/random-person')).data.handle, 'mona_a');
  assert.equal((await omar('GET', '/api/random-person')).data.handle, 'mona_a');
});

test('prompt links: the owner makes them, the page shows the question, deleted ones stop showing', async () => {
  const p = (await mona('POST', '/api/prompts', { text: 'قولي رأيك فيّا' })).data; assert.equal(p.text, 'قولي رأيك فيّا');
  assert.equal((await mona('POST', '/api/prompts', { text: '' })).status, 400);
  const guest = browser(mf, '10.7.9.9');
  assert.deepEqual((await guest('GET', '/api/p/mona_a?q=' + p.id)).data.asked, { id: p.id, text: 'قولي رأيك فيّا' });
  assert.equal((await guest('GET', '/api/p/omar_b?q=' + p.id)).data.asked, undefined);
  assert.equal((await omar('GET', '/api/prompts')).data.items.length, 0);
  assert.equal((await mona('GET', '/api/prompts')).data.items[0].messages, 0);
  assert.equal((await mona('DELETE', '/api/prompts/' + p.id, {})).status, 200);
  assert.equal((await guest('GET', '/api/p/mona_a?q=' + p.id)).data.asked, undefined);
});
