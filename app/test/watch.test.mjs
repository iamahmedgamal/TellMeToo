import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';

// Someone without an account asks to be told when their message is answered.
let mf, db, idToken;
before(async () => { ({ mf, db, idToken } = await start()); });
after(() => mf.dispose());

test('a web sender is told once, only about their own message, and nothing names them', async () => {
  const me = browser(mf, '10.8.0.1');
  assert.equal((await me('POST', '/api/signup', { idToken: await idToken('g-watch'), handle: 'watch_a', name: 'Watch', birthYear: 1990, terms: true })).status, 200);
  const g = browser(mf, '10.8.1.1'), receipt = secret(), endpoint = 'https://fcm.googleapis.com/fcm/send/sender-one';
  assert.equal((await g('POST', '/api/p/watch_a', { text: 'ازيك', receipt })).status, 200);
  assert.equal((await g('POST', `/api/r/${receipt}/notify`, { endpoint: 'https://evil.test/x' })).status, 400);
  assert.equal((await g('POST', `/api/r/${secret()}/notify`, { endpoint })).status, 404);
  assert.equal((await g('POST', `/api/r/${receipt}/notify`, { endpoint })).status, 200);
  const row = await db.prepare('SELECT * FROM reply_watch').first();
  assert.ok(!JSON.stringify(row).includes('sender-one') && !JSON.stringify(row).includes(receipt));
  assert.deepEqual((await g('POST', '/api/reply-news', { endpoint })).data.items, []);
  const id = (await me('GET', '/api/messages')).data.items[0].id;
  assert.equal((await me('POST', `/api/messages/${id}/reply`, { text: 'تمام', public: false })).status, 200);
  assert.deepEqual((await g('POST', '/api/reply-news', { endpoint })).data.items, [{ path: '/r/' + receipt }]);
  assert.deepEqual((await g('POST', '/api/reply-news', { endpoint })).data.items, []);
  // the dashboard's switch closes it
  await db.prepare("INSERT OR REPLACE INTO settings VALUES('replyPush','false')").run();
  assert.equal((await g('GET', '/api/config')).data.appPrompt, false);
});
