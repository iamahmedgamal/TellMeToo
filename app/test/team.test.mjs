import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';

const DESK = 'desk-tests', t = () => Math.floor(Date.now() / 1000), DAY = 86400;
let mf, db, idToken, desk, as, mona, omar, id;
before(async () => {
  ({ mf, db, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1', DESK_EMAILS: 'desk@example.com', DESK_ORIGINS: 'https://dash.example' } }));
  as = async (sub, more = {}) => {
    const token = await idToken(sub, { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, email: undefined, ...more });
    return async (method, path, body) => {
      const res = await mf.dispatchFetch('http://localhost/api/desk' + path, { method, headers: { Origin: 'https://dash.example', Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
      return { status: res.status, error: null, data: await res.json() };
    };
  };
  desk = await as('staff-1');
  const join = async (handle, ip, more = {}, headers = {}) => { const b = browser(mf, ip); assert.equal((await b('POST', '/api/signup', { idToken: await idToken('g-' + handle), handle, name: handle, birthYear: 1990, terms: true, ...more }, headers)).status, 200); return b; };
  mona = await join('mona', '10.5.0.1'); omar = await join('omar', '10.5.0.2');
  id = Object.fromEntries((await desk('GET', '/users')).data.items.map(u => [u.handle, u.id]));
});
after(() => mf.dispose());

test('a moderator gets the parts they were given and nothing else', async () => {
  const mail = { email: 'Sara@example.com', email_verified: true }, sara = await as('sara', mail);
  assert.equal((await sara('GET', '/summary')).data.error, 'not_staff');
  const save = b => desk('POST', '/team', b);
  assert.equal((await save({ email: 'nope', name: 'x', can: ['people'] })).data.error, 'bad_email'); assert.equal((await save({ email: 'desk@example.com', name: 'x', can: ['people'] })).data.error, 'is_owner');
  assert.equal((await save({ email: 'a@b.co', name: 'x', can: ['team'] })).data.error, 'bad_parts'); assert.equal((await save({ email: 'a@b.co', name: 'x', can: [] })).data.error, 'bad_parts');
  assert.deepEqual((await save({ email: 'sara@example.com', name: 'سارة', can: ['support', 'people'] })).data.items[0].can, ['people', 'support']);
  const s = (await sara('GET', '/summary')).data; assert.deepEqual(s.me, { name: 'سارة', can: ['people', 'support'] }); assert.ok(s.support); for (const k of ['accounts', 'reports', 'held', 'messages', 'space', 'crashes']) assert.equal(s[k], undefined, k);
  assert.equal((await (await as('sara', { ...mail, email_verified: false }))('GET', '/summary')).data.error, 'not_staff');
  for (const p of ['/users', '/users/' + id.mona, `/users/${id.mona}/devices`, '/support', `/users/${id.mona}/support`]) assert.equal((await sara('GET', p)).status, 200, p);
  for (const p of ['/reports', '/held', '/bans', '/overview', '/daily', '/usage', '/answers', '/questions', '/polls', '/notices', '/notices/groups', '/settings', '/crashes', '/versions', '/log', '/team', '/nowhere']) assert.equal((await sara('GET', p)).data.error, 'not_allowed', p);
  for (const [m, p, b] of [['PATCH', '/settings', { sending: false }], ['POST', '/team', { email: 'sara@example.com', name: 's', can: ['app'] }], ['DELETE', '/users/' + id.mona, { confirm: 'mona' }], ['POST', '/notices', { uid: null, title: 'x', text: 'x' }]]) assert.equal((await sara(m, p, b)).data.error, 'not_allowed', p);
  assert.equal((await sara('PATCH', '/users/' + id.mona, { verified: true })).data.error, 'owner_only'); assert.equal((await sara('PATCH', '/users/' + id.mona, { plusUntil: null })).data.error, 'owner_only');
  assert.equal((await sara('PATCH', '/users/' + id.mona, { bio: 'نبذة' })).status, 200); await sara('POST', `/users/${id.mona}/notes`, { kind: 'note', text: 'ملاحظة' });
  // The log names them, shows the pages they opened once, and can be narrowed to one person or one kind of action.
  const log = (await desk('GET', '/log?staff=sara')).data.items; assert.deepEqual(log.map(r => r.action).sort(), ['note_add', 'user_edit', 'user_view']); assert.ok(log.every(r => r.name === 'سارة'));
  assert.deepEqual((await desk('GET', '/log?action=user_view')).data.items.map(r => r.handle), ['mona']); assert.ok((await desk('GET', '/log')).data.items.some(r => r.action === 'team_save'));
  assert.ok((await desk('GET', '/team')).data.items[0].seen); await desk('DELETE', '/team', { email: 'sara@example.com' });
  assert.equal((await sara('GET', '/users')).data.error, 'not_staff'); assert.equal((await desk('GET', '/log?staff=sara')).data.items[0].name, 'سارة'); assert.equal((await desk('GET', '/team')).data.items.length, 0);
});

test('a notification for a group reaches the people who were in it', async () => {
  await db.prepare('UPDATE users SET seen=? WHERE id=?').bind(t() - 8 * DAY, id.omar).run();
  const news = async who => (await who('GET', '/api/notices')).data.items.map(n => n.title), note = { uid: null, text: 'وحشتنا' };
  const g = (await desk('GET', '/notices/groups')).data; assert.deepEqual([g.everyone, g.groups.away7, g.groups.away30, g.groups.plus, g.groups.free], [2, 1, 0, 0, 2]);
  assert.equal((await desk('POST', '/notices', { ...note, title: 'x', group: 'toString' })).data.error, 'bad_group'); assert.equal((await desk('POST', '/notices', { ...note, uid: id.mona, title: 'x', group: 'new' })).data.error, 'bad_group');
  const sent = (await desk('POST', '/notices', { ...note, title: 'ارجع', group: 'away7' })).data; assert.equal(sent.reach, 1);
  assert.deepEqual(await news(omar), ['ارجع']); assert.deepEqual(await news(mona), []); assert.equal((await mona('POST', '/api/notices/opened', { id: sent.id })).status, 404); assert.equal((await omar('POST', '/api/notices/opened', { id: sent.id })).status, 200);
  assert.deepEqual((await desk('GET', '/notices')).data.items.map(n => [n.group, n.reach, n.opened, n.to]), [['away7', 1, 1, null]]);
  // One planned for later picks its people when it goes, not when it was written.
  await db.prepare('INSERT INTO planned(uid,at,staff,title,text,grp) VALUES(NULL,?,?,?,?,?)').bind(t() - 1, 'staff-1', 'لاحقًا', 'x', 'free').run();
  await db.prepare('UPDATE users SET plus_until=? WHERE id=?').bind(t() + DAY, id.mona).run();
  const { notices } = { notices: await import('../worker/notices.mjs') }; await notices.due({ DB: db }, null);
  assert.deepEqual(await news(omar), ['لاحقًا', 'ارجع']); assert.deepEqual(await news(mona), []); assert.equal((await desk('GET', '/notices')).data.items[0].reach, 1);
});

test('crashes are grouped, cleaned of anything personal, and come back only in a newer version', async () => {
  const phone = browser(mf, '10.5.1.1'), send = more => phone('POST', '/api/crash', { app: 'android', version: 3, title: 'IllegalStateException', stack: 'at com.tellmetoo.app.Inbox.open(Inbox.kt:41)\nat android.os.Handler', os: 'Android 15', device: 'Samsung A15', ...more });
  assert.equal((await send({ app: 'ios' })).data.error, 'bad_value'); assert.equal((await send({ version: '3' })).data.error, 'bad_value');
  await send({ title: 'IllegalStateException' }); await send({ stack: 'at com.tellmetoo.app.Inbox.open(Inbox.kt:47)\nat android.os.Handler' });
  await send({ app: 'web', version: 0, title: 'Error: بحبك mona@example.com 01012345678', stack: 'at https://tellmetoo.pages.dev/assets/index-Ab12Cd34.js?key=abc:1:2\nBearer ' + secret() });
  const list = async (state = '') => (await desk('GET', '/crashes' + state)).data, all = await list(); assert.equal(all.items.length, 2); assert.deepEqual([all.days.at(-1).android, all.days.at(-1).web, all.days.length], [2, 1, 30]);
  const web = all.items.find(c => c.app === 'web'), app = all.items.find(c => c.app === 'android'); assert.equal(app.hits, 2); assert.equal(web.title, 'Error: … … …'); assert.ok(!/key=|[\w-]{43}/.test(web.stack));
  const fix = fixed => desk('PATCH', '/crashes/' + app.id, { fixed }); assert.equal((await fix(true)).status, 200);
  await send({}); assert.equal((await list()).items.length, 1); await send({ version: 4 }); const back = (await list()).items.find(c => c.app === 'android'); assert.deepEqual([back.back, back.version, back.since], [true, 4, 3]);
  assert.equal((await desk('GET', '/summary')).data.crashes.open, 2); await desk('PATCH', '/settings', { crashes: false }); await send({ version: 5 }); assert.equal((await list()).items.find(c => c.app === 'android').version, 4);
});

test('an update can be required only to a version that exists, and the background check is not a visit', async () => {
  const set = b => desk('PATCH', '/settings', b), config = async () => (await mona('GET', '/api/config')).data;
  assert.equal((await set({ minAndroid: 1 })).data.error, 'no_such_version');
  const lina = browser(mf, '10.5.2.1'), { data } = await lina('POST', '/api/signup', { idToken: await idToken('g-lina'), handle: 'lina', name: 'lina', birthYear: 1990, terms: true, client: 'android' }, { 'X-App': '5 1.4' });
  assert.deepEqual((await desk('GET', '/versions')).data.items, [{ version: 5, name: '1.4', people: 1 }]);
  assert.equal((await set({ minAndroid: 6 })).data.error, 'no_such_version'); await set({ minAndroid: 5, updateText: { ar: 'حدّث', en: 'Update' } });
  let c = await config(); assert.deepEqual([c.minAndroid, c.updateText.ar, c.gifts, c.boosts], [5, 'حدّث', false, false]); await set({ minAndroid: 0, updateText: null }); c = await config(); assert.deepEqual([c.minAndroid, c.updateText], [0, null]);
  const old = t() - 8 * DAY, seen = () => db.prepare("SELECT seen FROM users WHERE handle='lina'").first('seen'); await db.batch([db.prepare("UPDATE users SET seen=? WHERE handle='lina'").bind(old), db.prepare("UPDATE sessions SET seen=? WHERE client='android'").bind(old)]);
  const me = headers => browser(mf, '10.5.2.1')('GET', '/api/me', undefined, { Authorization: 'Bearer ' + data.token, ...headers });
  assert.equal((await me({ 'X-Background': '1' })).status, 200); await new Promise(r => setTimeout(r, 200)); assert.equal(await seen(), old);
  await me({}); await new Promise(r => setTimeout(r, 200)); assert.ok(await seen() > old);
});
