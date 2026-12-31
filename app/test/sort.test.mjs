import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';

let mf, db, idToken;
before(async () => { ({ mf, db, idToken } = await start()); });
after(() => mf.dispose());

const join = async (uid, handle, ip) => {
  const who = browser(mf, ip);
  assert.equal((await who('POST', '/api/signup', { idToken: await idToken(uid), handle, name: 'Test', birthYear: 1990, terms: true })).status, 200);
  return who;
};
const answer = async (who, handle, text, likes) => {
  assert.equal((await browser(mf, '10.9.9.' + likes)('POST', '/api/p/' + handle, { text, receipt: secret() })).status, 200);
  const id = (await who('GET', '/api/messages')).data.items.find(m => m.text === text).id;
  assert.equal((await who('POST', `/api/messages/${id}/reply`, { text: 'رد', public: true })).status, 200);
  await db.prepare('UPDATE messages SET likes=? WHERE id=?').bind(likes, id).run();
  return id;
};
const texts = r => r.data.answers.map(a => a.text);

test('answers sort by likes unless the owner or staff switched it off', async () => {
  const me = await join('g-sort', 'sort_me', '10.9.0.1'), other = browser(mf, '10.9.0.2');
  await answer(me, 'sort_me', 'اتنين', 2); await answer(me, 'sort_me', 'خمسة', 5); await answer(me, 'sort_me', 'واحد', 1);
  const r = await other('GET', '/api/p/sort_me?sort=likes');
  assert.equal(r.data.likesSort, true);
  assert.deepEqual(texts(r), ['خمسة', 'اتنين', 'واحد']);
  assert.deepEqual(texts(await other('GET', '/api/p/sort_me')), ['واحد', 'خمسة', 'اتنين']);
  assert.equal((await me('PATCH', '/api/me', { likesSort: false })).data.likesSort, false);
  const off = await other('GET', '/api/p/sort_me?sort=likes');
  assert.equal(off.data.likesSort, undefined);
  assert.deepEqual(texts(off), ['واحد', 'خمسة', 'اتنين']);
  assert.deepEqual(texts(await me('GET', '/api/p/sort_me?sort=likes')), ['خمسة', 'اتنين', 'واحد']);
});

test('not interested hides the answer, and the page after three', async () => {
  const a = await join('g-pass-a', 'pass_owner', '10.9.1.1'), b = await join('g-pass-b', 'pass_viewer', '10.9.1.2');
  const ids = [];
  for (const [i, t] of ['أولى', 'تانية', 'تالتة', 'رابعة'].entries()) ids.push(await answer(a, 'pass_owner', t, 20 + i));
  const seen = async who => (await who('GET', '/api/explore?tab=new')).data.items.filter(x => x.handle === 'pass_owner').map(x => x.text);
  assert.equal((await a('POST', `/api/answers/${ids[0]}/pass`, {})).status, 404);
  assert.equal((await b('POST', `/api/answers/${ids[0]}/pass`, {})).status, 200);
  assert.deepEqual(await seen(b), ['رابعة', 'تالتة', 'تانية']);
  assert.deepEqual(await seen(a), ['رابعة', 'تالتة', 'تانية', 'أولى']);
  await b('POST', `/api/answers/${ids[1]}/pass`, {}); await b('POST', `/api/answers/${ids[2]}/pass`, {});
  assert.deepEqual(await seen(b), []);
});

test('staff can switch both off', async () => {
  // Settings are cached for a minute, so this needs a server that has not read them yet.
  const fresh = await start(), was = [mf, db, idToken];
  ({ mf, db, idToken } = fresh);
  for (const k of ['likesSort', 'notInterested']) await db.prepare('INSERT INTO settings VALUES(?,?)').bind(k, 'false').run();
  const a = await join('g-off-a', 'off_owner', '10.9.2.1'), b = await join('g-off-b', 'off_viewer', '10.9.2.2');
  const id = await answer(a, 'off_owner', 'سؤال', 3);
  assert.equal((await a('GET', '/api/p/off_owner?sort=likes')).data.likesSort, undefined);
  assert.equal((await b('POST', `/api/answers/${id}/pass`, {})).status, 403);
  await mf.dispose(); [mf, db, idToken] = was;
});
