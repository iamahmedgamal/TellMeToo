import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser } from './harness.mjs';
import { RESERVED } from '../worker/reserved.mjs';

let mf, idToken;
before(async () => { ({ mf, idToken } = await start()); });
after(() => mf.dispose());
const signup = async (handle, n) => (await browser(mf, '10.8.0.' + n)('POST', '/api/signup', { idToken: await idToken('g-r' + n), handle, name: 'x', birthYear: 1990, terms: true }));

test('well-known names cannot be taken, and look-alikes of them neither', async () => {
  assert.ok(RESERVED.length > 150);
  for (const [i, h] of ['mohamedsalah', 'vodafone_cash', 'instagram', 'amr_diab', 'nancy_ajram', 'insta_gram'].entries()) {
    assert.equal((await signup(h, i + 1)).data.error, 'handle_taken', h);
  }
  assert.equal((await signup('mohamed_salah_fan', 9)).status, 200);
});
