import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser } from './harness.mjs';

const DESK = 'desk-tests';
let mf, db, idToken, desk, mona, omar, id;
before(async () => {
  ({ mf, db, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1', DESK_ORIGINS: 'https://dash.example' } }));
  const token = await idToken('staff-1', { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, firebase: { sign_in_provider: 'password' } });
  desk = async (method, path, body) => {
    const res = await mf.dispatchFetch('http://localhost/api/desk' + path, { method, headers: { Origin: 'https://dash.example', Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  const join = async (handle, ip) => { const b = browser(mf, ip); assert.equal((await b('POST', '/api/signup', { idToken: await idToken('g-' + handle), handle, name: handle, birthYear: 1990, terms: true })).status, 200); return b; };
  mona = await join('mona', '10.2.0.1'); omar = await join('omar', '10.2.0.2');
  id = Object.fromEntries((await desk('GET', '/users')).data.items.map(u => [u.handle, u.id]));
});
after(() => mf.dispose());
const all = (title, more) => ({ uid: null, title, text: 'نص الإشعار', ...more });

test('one to everyone reaches both, one to a person reaches only them', async () => {
  const sent = await desk('POST', '/notices', all('للكل', { link: '/explore' }));
  assert.equal(sent.status, 200); assert.equal(sent.data.reach, 2);
  assert.equal((await desk('POST', '/notices', { uid: id.mona, title: 'ليكي', text: 'أهلا' })).data.reach, 1);
  assert.deepEqual((await mona('GET', '/api/notices')).data.items.map(n => [n.title, n.link, n.seen]), [['ليكي', null, false], ['للكل', '/explore', false]]);
  assert.deepEqual((await omar('GET', '/api/notices')).data.items.map(n => n.title), ['للكل']);
  assert.equal((await mona('GET', '/api/me')).data.notices, 2); assert.equal((await omar('GET', '/api/me')).data.notices, 1);
  assert.equal((await browser(mf, '10.2.0.9')('GET', '/api/notices')).status, 401);
});

test('seen and opened count each person once', async () => {
  const [first, second] = (await mona('GET', '/api/notices')).data.items;
  for (let i = 0; i < 2; i++) { await mona('POST', '/api/notices/seen', { id: 1e9 }); await mona('POST', '/api/notices/opened', { id: second.id }); }
  assert.equal((await mona('GET', '/api/me')).data.notices, 0);
  assert.equal((await omar('POST', '/api/notices/opened', { id: first.id })).status, 404);
  const rows = (await desk('GET', '/notices')).data.items;
  assert.deepEqual(rows.map(n => [n.title, n.to?.handle ?? null, n.reach, n.seen, n.opened]), [['ليكي', 'mona', 1, 1, 0], ['للكل', null, 2, 1, 1]]);
  assert.deepEqual((await desk('GET', '/notices?uid=' + id.mona)).data.items.map(n => n.title), ['ليكي']);
  // An id from the future did not hide what comes next.
  await desk('POST', '/notices', all('بعدها')); assert.equal((await mona('GET', '/api/me')).data.notices, 1);
});

test('a repeat, an outside link and a bad text are refused', async () => {
  assert.equal((await desk('POST', '/notices', all('بعدها'))).data.error, 'sent_already');
  for (const link of ['https://evil.example', '//evil.example', '/\\evil.example', '/a/../x?y', 'javascript:1']) assert.equal((await desk('POST', '/notices', all('لينك', { link }))).data.error, 'bad_link', link);
  assert.equal((await desk('POST', '/notices', all(' '))).data.error, 'bad_title');
  assert.equal((await desk('POST', '/notices', all('x', { text: 'x'.repeat(201) }))).data.error, 'bad_text');
  assert.equal((await desk('POST', '/notices', { title: 'x', text: 'x' })).data.error, 'bad_value');
  assert.equal((await desk('POST', '/notices', { uid: 'nobody', title: 'x', text: 'x' })).status, 404);
});

test('taking one back hides it, and the log says both', async () => {
  const n = (await desk('GET', '/notices')).data.items[0];
  assert.equal((await desk('DELETE', '/notices/' + n.id)).status, 200); assert.equal((await desk('DELETE', '/notices/' + n.id)).status, 404);
  assert.ok(!(await omar('GET', '/api/notices')).data.items.some(x => x.id === n.id));
  assert.ok((await desk('GET', '/notices')).data.items[0].gone > 0);
  assert.deepEqual((await desk('GET', '/log')).data.items.slice(0, 2).map(l => [l.action, l.detail]), [['notice_remove', 'بعدها'], ['notice_send', 'بعدها']]);
});

test('someone new does not get old ones, and a deleted account leaves none behind', async () => {
  await db.prepare('UPDATE notices SET at=at-100').run(); await db.prepare('UPDATE users SET created=created-200').run();
  const late = browser(mf, '10.2.0.3'); await late('POST', '/api/signup', { idToken: await idToken('g-late'), handle: 'late', name: 'late', birthYear: 1990, terms: true });
  assert.deepEqual((await late('GET', '/api/notices')).data.items, []); assert.equal((await late('GET', '/api/me')).data.notices, 0);
  assert.equal((await desk('DELETE', '/users/' + id.mona, { confirm: 'mona' })).status, 200);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM notices WHERE uid=?').bind(id.mona).first()).n + (await db.prepare('SELECT count(*) AS n FROM notice_opens WHERE uid=?').bind(id.mona).first()).n, 0);
});
