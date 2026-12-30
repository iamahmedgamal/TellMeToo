import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser } from './harness.mjs';

// Plus comes only from a purchase Google confirms, and ads and sales stay closed until staff open them.
let mf, db, idToken;
before(async () => {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
  const PLAY_KEY = JSON.stringify({ project_id: 'p', client_email: 'x@p.iam.gserviceaccount.com', private_key: `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n` });
  ({ mf, db, idToken } = await start({ vars: { PLAY_KEY } }));
});
after(() => mf.dispose());

const member = async (handle, ip) => {
  const call = browser(mf, ip);
  assert.equal((await call('POST', '/api/signup', { idToken: await idToken('g-' + handle), handle, name: handle, birthYear: 1990, terms: true })).status, 200);
  return call;
};
const token = tail => 'purchase-token-' + 'x'.repeat(30) + tail;

test('a confirmed purchase gives Plus to one account only', async () => {
  const a = await member('buyer', '10.8.0.1'), b = await member('other', '10.8.0.2');
  assert.equal((await a('POST', '/api/plus/play', { token: token('forged') })).status, 400);
  assert.equal((await a('POST', '/api/plus/play', { token: token('expired') })).status, 400);
  assert.equal((await a('GET', '/api/me')).data.plus, undefined);
  const got = await a('POST', '/api/plus/play', { token: token('one') });
  assert.equal(got.status, 200);
  assert.ok(got.data.plusUntil > Date.now() / 1000 + 29 * 86400);
  assert.equal((await a('GET', '/api/me')).data.plus, true);
  // the app sends it again on every start
  assert.equal((await a('POST', '/api/plus/play', { token: token('one') })).status, 200);
  assert.equal((await b('POST', '/api/plus/play', { token: token('one') })).data.error, 'purchase_used');
  assert.equal((await b('GET', '/api/me')).data.plus, undefined);
});

test('ads and selling start closed, with test ad units, and no ad can mend a day while they are', async () => {
  const c = (await (await member('adless', '10.8.0.3'))('GET', '/api/config')).data;
  assert.equal(c.ads, false); assert.equal(c.plusSale, false); assert.match(c.adBanner, /^ca-app-pub-3940256099942544\//);
  const d = await member('streaker', '10.8.0.4');
  assert.equal((await d('POST', '/api/streak/restore', {})).data.error, 'feature_off');
});
