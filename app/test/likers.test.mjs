import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';

let mf, db, idToken;
before(async () => { ({ mf, db, idToken } = await start()); });
after(() => mf.dispose());

const join = async (uid, handle, ip) => {
  const who = browser(mf, ip);
  assert.equal((await who('POST', '/api/signup', { idToken: await idToken(uid), handle, name: handle, birthYear: 1990, terms: true })).status, 200);
  return who;
};

test('only the owner sees who liked, and likes from before stay a number', async () => {
  const me = await join('g-l-own', 'liked_one', '10.11.0.1'), fan = await join('g-l-fan', 'a_fan_one', '10.11.0.2'), old = await join('g-l-old', 'old_fan_one', '10.11.0.3');
  assert.equal((await browser(mf, '10.11.1.1')('POST', '/api/p/liked_one', { text: 'سؤال', receipt: secret() })).status, 200);
  const id = (await me('GET', '/api/messages')).data.items[0].id;
  assert.equal((await me('POST', `/api/messages/${id}/reply`, { text: 'رد', public: true })).status, 200);
  await old('POST', `/api/answers/${id}/like`, {});
  await db.prepare('UPDATE likes SET created=1798000000').run();
  await fan('POST', `/api/answers/${id}/like`, {});
  const r = await me('GET', `/api/answers/${id}/likes`);
  assert.deepEqual(r.data.items.map(x => x.handle), ['a_fan_one']);
  assert.equal(r.data.others, 1);
  assert.equal((await fan('GET', `/api/answers/${id}/likes`)).status, 404);
  const like = (await me('GET', '/api/activity')).data.items.find(i => i.kind === 'like');
  assert.deepEqual(like.who.map(x => x.handle), ['a_fan_one']);
  assert.equal((await me('GET', '/api/me')).data.likedBy, 'a_fan_one');
});
