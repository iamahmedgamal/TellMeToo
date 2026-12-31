import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';

const DESK = 'desk-tests', jpg = mark => new Uint8Array([0xff, 0xd8, 0xff, 0, ...crypto.getRandomValues(new Uint8Array(20)), mark]);
let mf, db, idToken, desk, sara, id = {};
const join = async (handle, ip) => { const b = browser(mf, ip); const r = await b('POST', '/api/signup', { idToken: await idToken('g-' + handle), handle, name: handle, birthYear: 1990, terms: true }); assert.equal(r.status, 200, r.data.error); return b; };
const wait = async (want, look) => { for (let i = 0; i < 40; i++) { if (await look() === want) return; await new Promise(r => setTimeout(r, 25)); } assert.equal(await look(), want); };
before(async () => {
  ({ mf, db, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1', DESK_ORIGINS: 'https://dash.example' } }));
  const as = async (sub, more = {}) => {
    const token = await idToken(sub, { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, ...more });
    return async (method, path, body) => {
      const raw = body instanceof Uint8Array, res = await mf.dispatchFetch('http://localhost/api/desk' + path, { method, headers: { Origin: 'https://dash.example', Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': raw ? 'image/jpeg' : 'application/json' } : {}) }, body: raw ? body : body && JSON.stringify(body) });
      return { status: res.status, data: await res.json() };
    };
  };
  desk = await as('staff-1'); sara = await as('sara', { email: 'sara@example.com', email_verified: true });
  await desk('POST', '/team', { email: 'sara@example.com', name: 'سارة', can: ['people'] }); await desk('PATCH', '/settings', { handleMin: 5 });
});
after(() => mf.dispose());
const people = async () => { id = Object.fromEntries((await desk('GET', '/users')).data.items.map(u => [u.handle, u.id])); };

test('a new name is 5 to 20 letters, digits and underscores, and nobody can pass for the app', async () => {
  const b = browser(mf, '10.6.0.1'), ask = async h => (await b('GET', '/api/handle/' + h)).data, bad = ['mona', 'mona.samy', 'a'.repeat(21), '12345', 'mo na1'];
  for (const h of bad) assert.equal((await ask(encodeURIComponent(h))).error, 'bad_handle', h); for (const h of ['settings', 'admin', 'support']) assert.equal((await ask(h)).free, false, h);
  for (const h of ['official', 'TellMeToo', 'tellmetoo_support', 'te11metoo', 'tell_me_t00', 'm0derator', 'adm1n', 'support_team', 'ali_admin']) assert.equal((await ask(h)).free, false, h);
  for (const h of ['mona_samy', '_mona_', 'mona1', 'teammate']) assert.equal((await ask(h)).free, true, h);
  assert.equal((await b('POST', '/api/signup', { idToken: await idToken('g-x'), handle: 'supporter', name: 'x', birthYear: 1990, terms: true })).status, 200); assert.equal((await browser(mf, '10.6.0.9')('POST', '/api/signup', { idToken: await idToken('g-y'), handle: '0fficial', name: 'x', birthYear: 1990, terms: true })).data.error, 'handle_taken');
  await desk('PATCH', '/settings', { reservedNames: ['vodafone'], handleMin: 6 }); assert.equal((await ask('v0dafone')).free, false); assert.equal((await ask('mona1')).error, 'bad_handle');
  assert.deepEqual((await b('GET', '/api/config')).data.handle, { min: 6, max: 20, dots: false, days: 30 }); await desk('PATCH', '/settings', { handleMin: 5 }); assert.equal((await b('GET', '/api/config')).data.reservedNames, undefined);
});

test('staff take a name from one person and give it to another', async () => {
  const karim = await join('karim_h', '10.6.1.1'), other = await join('fake_karim', '10.6.1.2'); await people();
  const edit = (who, b, as = desk) => as('PATCH', '/users/' + id[who], b);
  assert.equal((await edit('fake_karim', { handle: 'karim_h' })).data.error, 'handle_taken'); assert.equal((await edit('fake_karim', { handle: 'karim_h', take: true }, sara)).data.error, 'owner_only');
  assert.equal((await edit('fake_karim', { handle: 'official' }, sara)).data.error, 'owner_only'); assert.equal((await edit('fake_karim', { handle: 'kh' }, sara)).data.handle, 'kh'); assert.equal((await edit('fake_karim', { handle: 'k.h' })).data.handle, 'k.h');
  assert.equal((await edit('fake_karim', { handle: 'settings' })).data.error, 'bad_handle');
  assert.equal((await edit('fake_karim', { handle: 'karim_h', take: true })).data.handle, 'karim_h'); assert.equal((await other('GET', '/api/me')).data.handle, 'karim_h');
  const now = (await karim('GET', '/api/me')).data; assert.match(now.handle, /^karim_h_\d{4}$/); assert.ok((await karim('GET', '/api/notices')).data.items[0].text.includes(now.handle));
  assert.equal((await desk('GET', '/log?action=handle_take')).data.items[0].detail, 'karim_h');
});

test('the app has its own account, and only people the owner chose can act as it', async () => {
  const ali = await join('ali_hassan', '10.6.2.1'), nora = await join('nora_adel', '10.6.2.2'); await people(); const app = { 'X-Act-As': 'official' };
  assert.equal((await ali('GET', '/api/me', undefined, app)).data.error, 'not_allowed'); assert.equal((await sara('POST', '/official', { handle: 'tellmetoo', name: 'x' })).data.error, 'not_allowed');
  assert.equal((await desk('POST', '/official', { handle: 'tellmetoo', name: 'TellMeToo' })).data.mark, 'official'); assert.equal((await desk('POST', '/official', { handle: 'another1', name: 'x' })).data.error, 'official_exists');
  assert.equal((await desk('PATCH', '/users/' + id.nora_adel, { mark: 'official' })).data.error, 'official_exists'); for (const b of [{ mark: 'staff' }, { actAs: true }]) assert.equal((await sara('PATCH', '/users/' + id.ali_hassan, b)).data.error, 'owner_only');
  assert.equal((await ali('GET', '/api/me', undefined, app)).data.error, 'not_allowed');
  const d = (await desk('PATCH', '/users/' + id.ali_hassan, { mark: 'staff', actAs: true })).data; assert.deepEqual([d.mark, d.actAs, d.verified], ['staff', true, false]);
  let page = (await nora('GET', '/api/p/ali_hassan')).data; assert.deepEqual([page.staff, page.verified, page.official], [true, undefined, undefined]); page = (await nora('GET', '/api/p/tellmetoo')).data; assert.equal(page.official, true);
  const me = (await ali('GET', '/api/me', undefined, app)).data; assert.deepEqual([me.handle, me.acting, me.actAs], ['tellmetoo', 'official', 'official']); assert.deepEqual([(await ali('GET', '/api/me')).data.handle, (await ali('GET', '/api/me')).data.actAs], ['ali_hassan', 'official']);
  assert.equal((await ali('POST', '/api/p/nora_adel', { text: 'إيه أحلى حاجة حصلتلك النهارده؟', receipt: secret(), named: true }, app)).status, 200);
  const [m] = (await nora('GET', '/api/messages')).data.items; assert.deepEqual([m.from.handle, m.from.official], ['tellmetoo', true]);
  // Never quietly anonymous: someone who may not act as the app is told so.
  assert.equal((await nora('POST', '/api/p/ali_hassan', { text: 'أهلا', receipt: secret(), named: true }, app)).data.error, 'not_allowed');
  await nora('POST', `/api/messages/${m.id}/reply`, { text: 'قابلت صاحبتي', public: true }); await ali('POST', `/api/answers/${m.id}/like`, {}, app); assert.equal((await nora('GET', '/api/p/nora_adel')).data.answers[0].likes, 1);
  for (const [method, path] of [['DELETE', '/api/me'], ['POST', '/api/logout'], ['POST', '/api/push'], ['GET', '/api/me/export']]) assert.equal((await ali(method, path, method === 'GET' ? undefined : { confirm: 'tellmetoo' }, app)).data.error, 'not_as_official', path);
  assert.deepEqual((await desk('GET', '/log?action=official_act')).data.items.map(r => [r.staff, r.detail, r.handle]), [['@ali_hassan', 'like', null], ['@ali_hassan', 'ask', 'nora_adel']]);
  await desk('PATCH', '/users/' + id.ali_hassan, { actAs: false }); assert.equal((await ali('GET', '/api/me', undefined, app)).data.error, 'not_allowed');
});

test('a public picture that looks wrong is hidden until staff decide', async () => {
  const hana = await join('hana_ali', '10.6.3.1'), guest = browser(mf, '10.6.3.2'); await people();
  const put = (kind, mark) => hana('POST', '/api/pics/' + kind, jpg(mark), { 'Content-Type': 'image/jpeg', Origin: 'https://tmt.test' }), queue = async () => (await desk('GET', '/pics')).data.items, open = async url => (await guest('GET', url)).status;
  let me = (await put('avatar', 0)).data; assert.equal(await open(me.avatar), 200); assert.equal((await queue()).length, 0);
  me = (await put('avatar', 1)).data; await wait(404, () => open(me.avatar)); assert.equal((await hana('GET', '/api/me')).data.avatarHeld, true);
  const [q] = await queue(); assert.deepEqual([q.kind, q.reason, q.by.handle], ['avatar', 'sexual', 'hana_ali']); assert.ok(q.src.startsWith('data:image/jpeg;base64,/9j/')); assert.equal((await desk('GET', '/summary')).data.pics.open, 1);
  assert.equal((await sara('GET', '/pics')).data.error, 'not_allowed'); await desk('POST', '/pics/' + q.id, { decision: 'keep' }); assert.equal(await open(me.avatar), 200); assert.equal((await desk('POST', '/pics/' + q.id, { decision: 'keep' })).status, 404);
  // A private reply is between two people, so its picture is looked at only once it is published.
  for (const text of ['١', '٢']) await guest('POST', '/api/p/hana_ali', { text, receipt: secret() });
  const [a, b] = (await hana('GET', '/api/messages')).data.items, bad = (await put('reply', 1)).data; await hana('POST', `/api/messages/${a.id}/reply`, { text: '', pic: bad.pic, public: false }); await new Promise(r => setTimeout(r, 100)); assert.equal((await queue()).length, 0);
  await hana('POST', `/api/messages/${a.id}/reply`, { text: '', pic: bad.pic, public: true }); await wait(1, async () => (await queue()).length);
  await desk('POST', '/pics/' + bad.pic, { decision: 'remove' }); assert.equal((await guest('GET', '/api/p/hana_ali')).data.answers.length, 0);
  // Staff can also take one down that nothing flagged, and the words stay.
  const fine = (await put('reply', 0)).data; await hana('POST', `/api/messages/${b.id}/reply`, { text: 'كلام', pic: fine.pic, public: true }); assert.equal((await desk('DELETE', `/messages/${a.id}/pic`, {})).status, 404); assert.equal((await desk('DELETE', `/messages/${b.id}/pic`, {})).status, 200);
  const [left] = (await guest('GET', '/api/p/hana_ali')).data.answers; assert.deepEqual([left.reply, left.pic], ['كلام', null]);
  // A look that fails hides nothing, and is tried again later.
  const down = (await put('avatar', 9)).data; await wait(1, () => db.prepare("SELECT tries FROM pic_checks WHERE state='wait'").first('tries')); assert.equal(await open(down.avatar), 200);
  const set = await desk('POST', `/users/${id.hana_ali}/avatar`, jpg(1)); assert.equal(set.status, 200); assert.equal(await open(new URL(set.data.avatar).pathname), 200); assert.equal((await db.prepare('SELECT count(*) AS n FROM pic_checks').first('n')), 0);
  await desk('PATCH', '/settings', { photoCheck: false }); await put('avatar', 1); assert.equal((await db.prepare('SELECT count(*) AS n FROM pic_checks').first('n')), 0);
});

test('a person changes their page name once a month, and the old one waits for them', async () => {
  const b = await join('nada_ali', '10.6.2.1'), other = await join('omar_zed', '10.6.2.2'), change = h => b('PATCH', '/api/me', { handle: h }), later = () => db.prepare("UPDATE users SET handle_at=1 WHERE handle_at IS NOT NULL").run();
  assert.equal((await change('nada.ali')).data.error, 'bad_handle'); assert.equal((await change('omar_zed')).data.error, 'handle_taken'); assert.equal((await change('tellmetoo')).data.error, 'handle_taken');
  assert.equal((await change('nada_ali')).data.handleNext, undefined, 'the same name is not a change');
  const done = (await change('Nada_New')).data; assert.equal(done.handle, 'nada_new'); assert.ok(done.handleNext > Date.now() / 1000 + 29 * 86400);
  assert.equal((await b('GET', '/api/p/nada_ali')).data.error, 'no_page'); assert.equal((await change('nada_two')).data.error, 'handle_wait');
  assert.equal((await other('PATCH', '/api/me', { handle: 'nada_ali' })).data.error, 'handle_taken');
  await later(); assert.equal((await change('nada_ali')).data.handle, 'nada_ali', 'only they can take it back');
  await later(); await desk('PATCH', '/settings', { handleDays: 0 });
  assert.equal((await change('nada_three')).data.error, 'handle_fixed'); assert.equal((await b('GET', '/api/me')).data.handleFixed, true);
  await desk('PATCH', '/settings', { handleDays: 30 });
});
