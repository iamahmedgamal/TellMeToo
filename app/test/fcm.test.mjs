import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';

// Phones get an empty knock through Firebase Cloud Messaging; a token Google no longer knows is dropped.
let mf, db, idToken;
before(async () => {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
  const FCM_KEY = JSON.stringify({ project_id: 'p', client_email: 'x@p.iam.gserviceaccount.com', private_key: `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n` });
  ({ mf, db, idToken } = await start({ vars: { FCM_KEY } }));
});
after(() => mf.dispose());

test('a phone token is kept, knocked on for a new message, and dropped once Google says it is gone', async () => {
  const me = browser(mf, '10.9.0.1');
  assert.equal((await me('POST', '/api/signup', { idToken: await idToken('g-phone'), handle: 'phone_a', name: 'Phone', birthYear: 1990, terms: true })).status, 200);
  assert.equal((await me('POST', '/api/push', { fcm: 'short' })).status, 400);
  assert.equal((await me('POST', '/api/push', { fcm: 'gone-' + 'a'.repeat(40) })).status, 200);
  assert.equal((await db.prepare("SELECT count(*) n FROM push WHERE endpoint LIKE 'fcm:%'").first()).n, 1);
  const anon = browser(mf, '10.9.1.1');
  assert.equal((await anon('POST', '/api/p/phone_a', { text: 'أهلا', receipt: secret() })).status, 200);
  for (let i = 0; i < 40 && (await db.prepare("SELECT count(*) n FROM push WHERE endpoint LIKE 'fcm:%'").first()).n; i++) await new Promise(r => setTimeout(r, 100));
  assert.equal((await db.prepare("SELECT count(*) n FROM push WHERE endpoint LIKE 'fcm:%'").first()).n, 0);
  assert.equal((await me('POST', '/api/push', { fcm: 'b'.repeat(40) })).status, 200);
  assert.equal((await me('DELETE', '/api/push', { fcm: 'b'.repeat(40) })).status, 200);
});

test('a new follower and a like each knock on the phone at once', async () => {
  const owner = browser(mf, '10.9.2.1'), fan = browser(mf, '10.9.3.1');
  for (const [b, sub, handle] of [[owner, 'g-own', 'phone_own'], [fan, 'g-fan', 'phone_fan']]) assert.equal((await b('POST', '/api/signup', { idToken: await idToken(sub), handle, name: 'P', birthYear: 1990, terms: true })).status, 200);
  const tokens = async () => (await db.prepare("SELECT count(*) n FROM push WHERE endpoint LIKE 'fcm:gone-%'").first()).n;
  const gone = async () => { for (let i = 0; i < 40 && await tokens(); i++) await new Promise(r => setTimeout(r, 100)); return await tokens() === 0; };
  const listen = () => owner('POST', '/api/push', { fcm: 'gone-' + 'c'.repeat(40) });
  assert.equal((await listen()).status, 200);
  assert.equal((await fan('POST', '/api/follow/phone_own', {})).status, 200);
  assert.ok(await gone(), 'follow');
  assert.equal((await owner('POST', '/api/me/ask', { text: 'سؤال' })).status, 200);
  const { id } = await db.prepare("SELECT id FROM messages WHERE sender='self' ORDER BY id DESC LIMIT 1").first();
  assert.equal((await owner('POST', `/api/messages/${id}/reply`, { text: 'رد', public: true })).status, 200);
  assert.equal((await listen()).status, 200);
  assert.equal((await fan('POST', `/api/answers/${id}/like`, {})).status, 200);
  assert.ok(await gone(), 'like');
});

test('someone who sent from the app hears about the reply once, and nothing links the phone to an account', async () => {
  const owner = browser(mf, '10.9.4.1'), phone = browser(mf, '10.9.5.1'), receipt = secret(), fcm = 'sender-' + 'd'.repeat(40);
  assert.equal((await owner('POST', '/api/signup', { idToken: await idToken('g-ans'), handle: 'phone_ans', name: 'P', birthYear: 1990, terms: true })).status, 200);
  assert.equal((await phone('POST', '/api/p/phone_ans', { text: 'إزيك', receipt })).status, 200);
  assert.equal((await phone('POST', `/api/r/${receipt}/notify`, { fcm: 'short' })).status, 400);
  assert.equal((await phone('POST', `/api/r/${receipt}/notify`, { fcm })).status, 200);
  assert.ok(!JSON.stringify(await db.prepare('SELECT * FROM reply_watch').all()).includes(fcm));
  assert.deepEqual((await phone('POST', '/api/reply-news', { fcm })).data.items, []);
  const id = (await owner('GET', '/api/messages')).data.items[0].id;
  assert.equal((await owner('POST', `/api/messages/${id}/reply`, { text: 'تمام', public: false })).status, 200);
  assert.deepEqual((await phone('POST', '/api/reply-news', { fcm })).data.items, [{ path: '/r/' + receipt }]);
  assert.deepEqual((await phone('POST', '/api/reply-news', { fcm })).data.items, []);
  assert.equal((await phone('GET', `/api/r/${receipt}`)).data.reply, 'تمام');
});
