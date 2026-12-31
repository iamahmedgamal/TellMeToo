import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser } from './harness.mjs';
import { dayOf } from '../worker/insight.mjs';

const DESK = 'desk-tests', today = dayOf();
let mf, db, idToken, desk, mona, omar, id;
before(async () => {
  ({ mf, db, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1', DESK_ORIGINS: 'https://dash.example' } }));
  const token = await idToken('staff-1', { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, firebase: { sign_in_provider: 'password' } });
  desk = async (method, path, body) => {
    const res = await mf.dispatchFetch('http://localhost/api/desk' + path, { method, headers: { Origin: 'https://dash.example', Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  const join = async (handle, ip) => { const b = browser(mf, ip); assert.equal((await b('POST', '/api/signup', { idToken: await idToken('g-' + handle), handle, name: handle, birthYear: 1990, terms: true })).status, 200); return b; };
  mona = await join('mona', '10.3.0.1'); omar = await join('omar', '10.3.0.2');
  id = Object.fromEntries((await desk('GET', '/users')).data.items.map(u => [u.handle, u.id]));
});
after(() => mf.dispose());
const days = async (uid, list) => { await db.prepare('DELETE FROM streak_days WHERE uid=?').bind(uid).run(); for (const d of list) await db.prepare("INSERT INTO streak_days VALUES(?,?,'answered')").bind(uid, today - d).run(); };
const now = async () => (await mona('GET', '/api/streak')).data;

test('one question a day, kept until answered or skipped, and drawn apart for each person', async () => {
  const [first] = (await mona('GET', '/api/questions')).data.items; assert.ok(first.ar && first.en);
  assert.equal((await mona('GET', '/api/questions')).data.items.length, 1);
  await db.prepare('UPDATE user_questions SET day=day-2,at=at-172800').run();
  const three = (await mona('GET', '/api/questions')).data.items; assert.equal(three.length, 3); assert.equal(three.at(-1).id, first.id);
  // A long absence brings a few, not a wall of them.
  await db.prepare('UPDATE user_questions SET day=day-40').run(); assert.equal((await mona('GET', '/api/questions')).data.items.length, 6);
  const extra = (await mona('POST', '/api/questions/more', {})).data.item; assert.ok(extra.id); assert.equal((await mona('GET', '/api/questions')).data.items.length, 7);
  assert.equal((await mona('POST', `/api/questions/${extra.id}/skip`, {})).status, 200); assert.equal((await mona('POST', `/api/questions/${extra.id}/skip`, {})).status, 404);
  assert.equal((await omar('POST', `/api/questions/${first.id}/skip`, {})).status, 404);
  const drawn = new Set(); for (let i = 0; i < 12; i++) drawn.add((await omar('POST', '/api/questions/more', {})).data.item.id); assert.equal(drawn.size, 12);
});

test('answering one publishes it like any answer and starts the streak; a refused answer leaves nothing', async () => {
  const [q] = (await mona('GET', '/api/questions')).data.items;
  assert.equal((await mona('POST', `/api/questions/${q.id}/answer`, { lang: 'ar', text: '', public: true })).status, 400);
  assert.equal((await mona('GET', '/api/messages')).data.items.length, 0);
  const done = await mona('POST', `/api/questions/${q.id}/answer`, { lang: 'en', text: 'رد', public: true }); assert.equal(done.status, 200); assert.equal(done.data.text, q.en);
  assert.ok(!(await mona('GET', '/api/questions')).data.items.some(x => x.id === q.id));
  assert.equal((await mona('GET', '/api/me')).data.streak, 1); assert.deepEqual(await now(), { days: 1, today: true, freezes: 0, lost: null });
});

test('when the bank runs out, finished questions come round again', async () => {
  await db.prepare('UPDATE questions SET live=0 WHERE id>3').run(); await db.prepare('DELETE FROM user_questions').run();
  for (let i = 0; i < 5; i++) { const r = await omar('POST', '/api/questions/more', {}); assert.equal(r.status, 200); await omar('POST', `/api/questions/${r.data.item.id}/skip`, {}); }
  await db.prepare('UPDATE questions SET live=1').run();
});

test('a recent gap can be mended, an old or long one cannot', async () => {
  await days(id.mona, [3, 4, 5]); assert.deepEqual(await now(), { days: 0, today: false, freezes: 0, lost: { days: 2, was: 3 } });
  await days(id.mona, [0, 2, 3]); assert.deepEqual((await now()).lost, { days: 1, was: 2 });
  await days(id.mona, [5, 6]); assert.equal((await now()).lost, null);
  await days(id.mona, [0, 1, 2, 3, 5, 6]); assert.deepEqual(await now(), { days: 4, today: true, freezes: 0, lost: null });
});

test('Plus fills a missed day by itself until the month runs out', async () => {
  await db.prepare('UPDATE users SET plus_until=9999999999 WHERE id=?').bind(id.mona).run();
  await days(id.mona, [2, 3]); const s = await now(); assert.equal(s.days, 3); assert.equal(s.lost, null);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM streak_days WHERE how='freeze'").first()).n, 1);
  await desk('PATCH', '/settings', { plusFreezes: 0 }); await days(id.mona, [2, 3]); assert.equal((await now()).days, 0);
});

test('staff bring a streak back, set it, and end it, and each is logged', async () => {
  await days(id.mona, [9, 10, 11]);
  assert.equal((await desk('POST', `/users/${id.mona}/streak`, { restore: true })).data.streak.days, 11); // three, the gap of seven, and yesterday
  assert.equal((await now()).days, 11);
  assert.equal((await desk('POST', `/users/${id.mona}/streak`, { days: 40 })).data.streak.days, 40);
  assert.equal((await desk('POST', `/users/${id.mona}/streak`, { days: 5 })).data.streak.days, 5); assert.equal((await now()).lost, null);
  assert.equal((await desk('POST', `/users/${id.mona}/streak`, { days: 0 })).data.streak.days, 0);
  assert.equal((await desk('POST', `/users/${id.mona}/streak`, { restore: true })).data.error, 'nothing_lost');
  assert.equal((await desk('POST', `/users/${id.mona}/streak`, { days: 1001 })).data.error, 'bad_number');
  assert.deepEqual((await desk('GET', '/log')).data.items.filter(l => l.action === 'streak').map(l => l.detail), ['5 > 0', '40 > 5', '11 > 40', '0 > 11']);
  await desk('PATCH', '/settings', { streak: false }); await days(id.mona, [0]); assert.equal((await mona('GET', '/api/me')).data.streak, 0); assert.equal((await mona('GET', '/api/config')).data.streak, false);
});

test('staff add, edit, hide and delete questions', async () => {
  const total = async () => (await desk('GET', '/questions')).data.counts.reduce((n, c) => n + c.n, 0), was = await total(); assert.ok(was >= 200);
  assert.deepEqual((await desk('POST', '/questions', { items: [{ kind: 'fun', ar: 'سؤال جديد؟', en: 'A new one?' }, { kind: 'fun', ar: 'سؤال جديد؟', en: 'Again?' }] })).data, { added: 1, repeated: 1 });
  const [q] = (await desk('GET', '/questions?q=' + encodeURIComponent('سؤال جديد'))).data.items; assert.equal(q.en, 'A new one?');
  assert.equal((await desk('PATCH', '/questions/' + q.id, { en: 'Edited?', live: false })).status, 200);
  assert.deepEqual((await desk('GET', '/questions?live=0')).data.items.map(x => [x.en, x.live]), [['Edited?', false]]);
  assert.equal((await desk('PATCH', '/questions/' + q.id, { ar: (await desk('GET', '/questions?live=1')).data.items[0].ar })).data.error, 'question_exists');
  assert.equal((await desk('POST', '/questions', { items: [{ kind: 'nope', ar: 'x', en: 'x' }] })).status, 400);
  assert.equal((await desk('DELETE', '/questions/' + q.id)).status, 200); assert.equal(await total(), was);
});
