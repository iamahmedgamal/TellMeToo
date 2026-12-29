import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';
import { deviceName, network } from '../worker/sender.mjs';

// The project dashboard on another site, signing its staff in with another Firebase project.
const DASH = 'https://dash.example', DESK = 'desk-tests';
let mf, idToken;
before(async () => { ({ mf, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1, staff-2', DESK_EMAILS: 'desk@example.com', DESK_ORIGINS: DASH } })); });
after(() => mf.dispose());

const staff = async sub => idToken(sub, { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, firebase: { sign_in_provider: 'password' } });
async function desk(method, path, token, body, origin = DASH) {
  const res = await mf.dispatchFetch('http://localhost' + path, { method, headers: { Origin: origin, ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  return { status: res.status, cors: res.headers.get('Access-Control-Allow-Origin'), data: method === 'OPTIONS' ? null : await res.json() };
}

test('only listed staff from the dashboard project get in', async () => {
  const pre = await desk('OPTIONS', '/api/desk/summary');
  assert.equal(pre.status, 204); assert.equal(pre.cors, DASH);
  assert.equal((await desk('OPTIONS', '/api/desk/summary', null, null, 'https://evil.example')).status, 403);
  assert.equal((await desk('GET', '/api/desk/summary')).data.error, 'sign_in');
  assert.equal((await desk('GET', '/api/desk/summary', await staff('someone'))).data.error, 'not_staff');
  // A TellMeToo sign-in token is from the wrong project.
  assert.equal((await desk('GET', '/api/desk/summary', await idToken('staff-1'))).data.error, 'sign_in');
  // A listed address counts only once it has been verified.
  const mail = (email, email_verified) => idToken('mail', { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, email, email_verified });
  assert.equal((await desk('GET', '/api/desk/reports', await mail('Desk@example.com', true))).status, 200);
  assert.equal((await desk('GET', '/api/desk/reports', await mail('desk@example.com', false))).data.error, 'not_staff');
  assert.equal((await desk('GET', '/api/desk/reports', await mail('other@example.com', true))).data.error, 'not_staff');
  // (reports, not summary: the summary is kept for a minute and the next test counts it)
  const ok = await desk('GET', '/api/desk/reports', await staff('staff-1'), null, 'https://evil.example');
  assert.equal(ok.status, 200); assert.equal(ok.cors, null);
});

test('summary counts, reports list oldest first, and a decision closes the report', async () => {
  const owner = browser(mf, '10.1.0.1'), g = browser(mf, '20.1.0.1'), token = await staff('staff-2');
  await owner('POST', '/api/signup', { idToken: await idToken('google-owner'), handle: 'shopper', name: 'Owner', birthYear: 1990, terms: true });
  for (const text of ['أول رسالة', 'تانية', 'كلام مؤذي']) await g('POST', '/api/p/shopper', { text, receipt: secret() });
  const items = (await owner('GET', '/api/messages')).data.items;
  await owner('POST', `/api/messages/${items[0].id}/report`, { reason: 'harassment' });
  await g('POST', '/api/p/shopper/report', { reason: 'spam' });

  const s = (await desk('GET', '/api/desk/summary', token)).data;
  assert.equal(s.accounts.total, 1); assert.equal(s.accounts.week, 1); assert.equal(s.accounts.suspended, 0);
  assert.equal(s.messages.total, 2); assert.equal(s.reports.open, 2); assert.ok(s.reports.oldest > 0 && s.at > 0);

  const open = (await desk('GET', '/api/desk/reports?status=open', token)).data;
  assert.deepEqual(open.items.map(r => r.kind), ['message', 'page']); assert.equal(open.next, null);
  assert.equal(open.items[0].text, 'كلام مؤذي'); assert.equal(open.items[0].handle, 'shopper');
  assert.equal(open.items[1].name, 'Owner'); assert.equal(open.items[1].text, null);
  assert.deepEqual((await desk('GET', '/api/desk/reports?reason=spam', token)).data.items.map(r => r.kind), ['page']);
  assert.equal((await desk('GET', '/api/desk/reports?reason=nope', token)).data.error, 'bad_reason');

  assert.deepEqual((await desk('POST', `/api/desk/reports/${open.items[0].id}`, token, { decision: 'dismiss' })).data, { ok: true });
  assert.equal((await desk('POST', `/api/desk/reports/${open.items[0].id}`, token, { decision: 'dismiss' })).data.error, 'not_found');
  await desk('POST', `/api/desk/reports/${open.items[1].id}`, token, { decision: 'ban' });
  const closed = (await desk('GET', '/api/desk/reports?status=closed', token)).data.items;
  assert.deepEqual(closed.map(r => r.decision), ['ban', 'dismiss']); assert.equal(closed[0].suspended, true); assert.ok(closed[0].closed > 0);
  const after = (await desk('GET', '/api/desk/summary', token)).data;
  assert.equal(after.reports.open, 0); assert.equal(after.accounts.suspended, 1);
});

test('with no staff listed the dashboard is closed', async () => {
  const m = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_ORIGINS: DASH } });
  const res = await m.mf.dispatchFetch('http://localhost/api/desk/summary', { headers: { Authorization: 'Bearer ' + await m.idToken('staff-1', { iss: 'https://securetoken.google.com/' + DESK, aud: DESK }) } });
  assert.equal((await res.json()).error, 'not_staff'); await m.mf.dispose();
});

test('people: search, details, edit, suspend, restore, sign out, delete', async () => {
  const token = await staff('staff-1'), go = (m, p, b) => desk(m, '/api/desk' + p, token, b), g = browser(mf, '20.2.0.1');
  const mona = browser(mf, '10.2.0.1'), sign = async () => ({ idToken: await idToken('google-mona') });
  await mona('POST', '/api/signup', { ...await sign(), handle: 'mona', name: 'منى 100%', birthYear: 1995, terms: true });
  for (const text of ['سر محدش يعرفه', 'سؤال للنشر']) await g('POST', '/api/p/mona', { text, receipt: secret() });
  const pub = (await mona('GET', '/api/messages')).data.items[0]; await mona('POST', `/api/messages/${pub.id}/reply`, { text: 'رد', public: true });

  assert.deepEqual((await go('GET', '/users?q=mon')).data.items.map(u => u.handle), ['mona']);
  assert.equal((await go('GET', '/users?q=' + encodeURIComponent('100%'))).data.items.length, 1);
  assert.equal((await go('GET', '/users?q=_')).data.items.length, 0);
  const { id } = (await go('GET', '/users?q=mona')).data.items[0], u = (await go('GET', '/users/' + id)).data;
  assert.deepEqual([u.messages.total, u.messages.unread, u.messages.replied, u.messages.published, u.sessions], [2, 1, 1, 1, 1]);
  assert.equal(u.fuid, undefined);

  // Only what is already public comes back, and staff can take it down without erasing it.
  const shown = await go('GET', `/users/${id}/published`);
  assert.deepEqual(shown.data.items.map(m => m.text), ['سؤال للنشر']); assert.ok(!JSON.stringify([u, shown.data]).includes('سر محدش'));
  assert.equal((await go('POST', `/messages/${pub.id - 1}/unpublish`, {})).status, 404);
  assert.equal((await go('POST', `/messages/${pub.id}/unpublish`, {})).status, 200);
  assert.equal((await g('GET', '/api/p/mona')).data.answers.length, 0); assert.equal((await mona('GET', '/api/messages')).data.items.length, 2);

  assert.equal((await go('PATCH', '/users/' + id, { handle: 'shopper' })).data.error, 'handle_taken');
  assert.equal((await go('PATCH', '/users/' + id, { handle: 'mona.new', prompt: 'سؤال', paused: true })).data.handle, 'mona.new');
  assert.equal((await g('GET', '/api/p/mona')).status, 404); assert.equal((await g('GET', '/api/p/mona.new')).data.paused, true);

  assert.equal((await go('PATCH', '/users/' + id, { status: 'suspended' })).data.status, 'suspended');
  assert.equal((await mona('GET', '/api/me')).status, 401); assert.equal((await mona('POST', '/api/login', await sign())).data.error, 'suspended');
  assert.deepEqual((await go('GET', '/bans')).data.items, []); // a suspended account is not a banned sender
  await go('PATCH', '/users/' + id, { status: 'active' }); assert.equal((await mona('POST', '/api/login', await sign())).status, 200);
  await go('POST', `/users/${id}/signout`, {}); assert.equal((await mona('GET', '/api/me')).status, 401);

  assert.equal((await go('DELETE', '/users/' + id, { confirm: 'x' })).data.error, 'confirm_handle');
  assert.deepEqual((await go('DELETE', '/users/' + id, { confirm: 'mona.new' })).data, { ok: true });
  assert.equal((await go('GET', '/users/' + id)).status, 404);
  assert.deepEqual((await go('GET', '/log')).data.items.slice(0, 6).map(r => r.action), ['user_delete', 'user_signout', 'user_restore', 'user_suspend', 'user_edit', 'unpublish']);
});

test('app switches, word lists, unban, daily numbers', async () => {
  const token = await staff('staff-1'), go = (m, p, b) => desk(m, '/api/desk' + p, token, b);
  const nour = browser(mf, '10.3.0.1'), g = browser(mf, '20.3.0.1'), say = text => g('POST', '/api/p/nour', { text, receipt: secret() });
  const join = async (b, who) => b('POST', '/api/signup', { idToken: await idToken('google-' + who), handle: who, name: who, birthYear: 1995, terms: true });
  await go('PATCH', '/settings', { signups: false }); assert.equal((await join(nour, 'nour')).data.error, 'signups_closed');
  await go('PATCH', '/settings', { signups: true }); assert.equal((await join(nour, 'nour')).status, 200);

  await go('PATCH', '/settings', { sending: false, notice: { ar: 'صيانة', en: 'Maintenance' } });
  assert.equal((await say('هاي')).data.error, 'sending_closed');
  const c = (await g('GET', '/api/config')).data; assert.deepEqual([c.sending, c.signups, c.notice.en], [false, true, 'Maintenance']); assert.equal(c.blockWords, undefined);
  assert.equal((await go('PATCH', '/settings', { notice: { ar: 'بس' } })).data.error, 'bad_notice');
  await go('PATCH', '/settings', { sending: true, notice: null, blockWords: ['بطاطس'], filterWords: ['طماطم'], holdFlagged: false });
  assert.equal((await say('عايز بطاطس')).data.error, 'not_allowed'); assert.equal((await say('عايز طماطم')).status, 200);
  assert.equal((await nour('GET', '/api/messages')).data.filtered, 1);

  await say('رسالة'); const m = (await nour('GET', '/api/messages')).data.items[0]; await nour('POST', `/api/messages/${m.id}/report`, { reason: 'threat' });
  const mine = (await go('GET', '/users?q=nour')).data.items[0].id, r = (await go('GET', '/reports?uid=' + mine)).data.items; assert.equal(r.length, 1);
  await go('POST', '/reports/' + r[0].id, { decision: 'ban' }); assert.equal((await say('تاني')).data.error, 'suspended');
  const ban = (await go('GET', '/bans')).data.items[0]; assert.deepEqual([ban.reason, ban.handle], ['threat', 'nour']);
  await go('DELETE', '/bans/' + ban.id); assert.equal((await go('GET', '/bans')).data.items.length, 0);
  assert.notEqual((await say('تاني')).data.error, 'suspended');

  const d = (await go('GET', '/daily?days=7')).data.days; assert.equal(d.length, 7); assert.ok(d.at(-1).accounts >= 1);
  assert.equal(d.at(-1).day, new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date()));
  assert.equal((await desk('PATCH', '/api/desk/settings', await staff('someone'), { sending: false })).data.error, 'not_staff');
});

test('anonymous senders: traced on a report, stopped by device, network paused for a day', async () => {
  const token = await staff('staff-1'), go = (m, p, b) => desk(m, '/api/desk' + p, token, b), say = (g, who) => g('POST', '/api/p/' + who, { text: 'كلام', receipt: secret() }, { 'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) Chrome/140' });
  const own = {}; for (const h of ['aya', 'bassem', 'dina']) { own[h] = browser(mf, '10.4.0.1'); await own[h]('POST', '/api/signup', { idToken: await idToken('google-' + h), handle: h, name: h, birthYear: 1995, terms: true }); }
  const inbox = async h => (await own[h]('GET', '/api/messages')).data.items, report = async h => own[h]('POST', `/api/messages/${(await inbox(h))[0].id}/report`, { reason: 'threat' });
  const bad = browser(mf, '20.4.0.9'), cafe = browser(mf, '20.4.0.9');
  await say(bad, 'aya'); assert.ok(!JSON.stringify(await own.aya('GET', '/api/messages')).includes('20.4')); assert.ok(!JSON.stringify(await own.aya('GET', '/api/me/export')).includes('20.4'));
  await report('aya');
  const id = (await go('GET', '/users?q=aya')).data.items[0].id, r = (await go('GET', '/reports?uid=' + id)).data.items[0];
  assert.deepEqual([r.sender.ip, r.sender.device, r.sender.reports, r.sender.stopped], ['20.4.0.9', 'Android, Chrome', 1, null]);

  // Two more people report the same device: it stops by itself, and nobody beside it is touched.
  await say(bad, 'bassem'); await report('bassem'); assert.equal((await say(bad, 'dina')).status, 200); await report('dina');
  assert.equal((await say(bad, 'aya')).data.error, 'suspended'); assert.equal((await say(cafe, 'aya')).status, 200);
  let b = (await go('GET', '/bans')).data.items; assert.deepEqual([b[0].kind, b[0].note], ['sender', 'reports']); assert.ok(b[0].until > Date.now() / 1000 + 6 * 86400);

  // Staff make it permanent and pause the network too.
  await go('POST', '/reports/' + r.id, { decision: 'ban', network: true });
  assert.equal((await say(cafe, 'aya')).data.error, 'suspended'); assert.equal((await say(browser(mf, '20.4.0.10'), 'aya')).status, 200);
  b = (await go('GET', '/bans')).data.items; const net = b.find(x => x.kind === 'network'); assert.ok(net.until < Date.now() / 1000 + 86401); assert.equal(b.find(x => x.kind === 'sender').until, null);
  await go('DELETE', '/bans/' + net.id); assert.equal((await say(cafe, 'dina')).status, 200);
});

test('five refused messages pause a device; old traces are emptied', async () => {
  const g = browser(mf, '20.5.0.1'), say = (text, to = 'dina') => g('POST', '/api/p/' + to, { text, receipt: secret() });
  for (let i = 0; i < 5; i++) assert.equal((await say('هقتلك', i % 2 ? 'aya' : 'dina')).data.error, 'not_allowed');
  assert.equal((await say('أهلا')).data.error, 'suspended');
  const db = await mf.getD1Database('DB'), left = () => db.prepare('SELECT count(*) AS n FROM messages WHERE trace IS NOT NULL').first('n');
  assert.ok(await left() > 0); await db.prepare('UPDATE messages SET created=created-91*86400').run(); await (await mf.getWorker()).scheduled({}); assert.equal(await left(), 0);
});

test('one network, however it is written', () => {
  assert.equal(network('41.40.1.2'), '41.40.1.2'); assert.equal(network('2A00:1450::1'), '2a00:1450:0:0::/64'); assert.equal(network('2a00:1450:0000:0:9:8:7:6'), network('2a00:1450::9'));
  assert.equal(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile Instagram 300'), 'iPhone, Instagram');
});

test('staff see who follows whom', async () => {
  const token = await staff('staff-1'), go = p => desk('GET', '/api/desk' + p, token), db = await mf.getD1Database('DB');
  const id = async h => (await go('/users?q=' + h)).data.items[0].id, [a, b, c] = [await id('aya'), await id('bassem'), await id('dina')];
  for (const [x, y, t] of [[b, a, 1], [c, a, 2], [a, c, 3]]) await db.prepare('INSERT INTO follows(follower,followee,created) VALUES(?,?,?)').bind(x, y, t).run();
  assert.deepEqual((await go(`/users/${a}/followers`)).data.items.map(u => u.handle), ['dina', 'bassem']);
  assert.deepEqual((await go(`/users/${a}/following`)).data.items.map(u => u.handle), ['dina']);
  const u = (await go('/users/' + a)).data; assert.deepEqual([u.followers, u.following], [2, 1]);
});

test('staff verify a page, give Plus, and take a picture down', async () => {
  const owner = browser(mf, '10.9.0.1'), g = browser(mf, '20.9.0.1'), token = await staff('staff-1');
  await owner('POST', '/api/signup', { idToken: await idToken('google-marked'), handle: 'marked', name: 'Marked', birthYear: 1990, terms: true });
  const jpeg = new Uint8Array(500); jpeg.set([0xff, 0xd8, 0xff]);
  const pic = (await owner('POST', '/api/pics/avatar', jpeg)).data.avatar;
  const id = (await desk('GET', '/api/desk/users?q=marked', token)).data.items[0].id;
  assert.equal((await g('GET', '/api/p/marked')).data.verified, undefined);
  const later = Math.floor(Date.now() / 1000) + 86400;
  const d = (await desk('PATCH', '/api/desk/users/' + id, token, { verified: true, plusUntil: later })).data;
  assert.equal(d.verified, true); assert.equal(d.plusUntil, later); assert.match(d.avatar, /\/api\/pic\//);
  const page = (await g('GET', '/api/p/marked')).data; assert.equal(page.verified, true); assert.equal(page.plus, true);
  await desk('PATCH', '/api/desk/users/' + id, token, { plusUntil: 1000 });
  assert.equal((await g('GET', '/api/p/marked')).data.plus, undefined);
  assert.equal((await desk('PATCH', '/api/desk/users/' + id, token, { avatar: null })).data.avatar, null);
  assert.equal((await g('GET', pic)).status, 404);
  const log = (await desk('GET', '/api/desk/log', token)).data.items.map(r => r.action);
  assert.ok(log.includes('avatar_remove'));
});

test('staff close picture uploads, set the question of the day, and see pictures, marks, top pages and space', async () => {
  const token = await staff('staff-1'), go = (m, p, b) => desk(m, '/api/desk' + p, token, b), owner = browser(mf, '10.10.0.1'), g = browser(mf, '20.10.0.1');
  await owner('POST', '/api/signup', { idToken: await idToken('google-pics'), handle: 'pics', name: 'Pics', birthYear: 1990, terms: true });
  const jpeg = new Uint8Array(500); jpeg.set([0xff, 0xd8, 0xff]);
  await go('PATCH', '/settings', { pictures: false, question: { ar: 'مين قدوتك؟', en: 'Who do you look up to?' } });
  assert.equal((await owner('POST', '/api/pics/avatar', jpeg)).data.error, 'pictures_closed');
  const c = (await g('GET', '/api/config')).data; assert.deepEqual([c.pictures, c.question.en], [false, 'Who do you look up to?']);
  assert.equal((await go('PATCH', '/settings', { question: { ar: 'بس' } })).data.error, 'bad_question');
  await go('PATCH', '/settings', { pictures: true, question: null });

  await owner('POST', '/api/pics/avatar', jpeg); const { pic } = (await owner('POST', '/api/pics/reply', jpeg)).data;
  await g('POST', '/api/p/pics', { text: 'صورة؟', receipt: secret() });
  await owner('POST', `/api/messages/${(await owner('GET', '/api/messages')).data.items[0].id}/reply`, { text: '', public: true, pic });
  const u = (await go('GET', '/users?q=pics')).data.items[0]; assert.match(u.avatar, /^http.*\/api\/pic\//); assert.deepEqual([u.verified, u.plus], [false, false]);
  assert.match((await go('GET', `/users/${u.id}/published`)).data.items[0].pic, /^http.*\/api\/pic\//);
  await go('PATCH', '/users/' + u.id, { verified: true, plusUntil: Math.floor(Date.now() / 1000) + 999 });
  for (const s of ['verified', 'plus']) assert.ok((await go('GET', '/users?status=' + s)).data.items.some(x => x.handle === 'pics'));
  assert.ok(!(await go('GET', '/users?status=plus')).data.items.some(x => x.handle === 'nour'));
  const d = (await go('GET', '/daily?days=8')).data; assert.ok(d.top.some(x => x.handle === 'pics' && x.messages === 1)); assert.ok(d.days.at(-1).replies >= 1);
  const { space } = (await go('GET', '/summary')).data; assert.ok(space.data > 0 && space.pictures > 0 && space.limit === 500e6);
});

test('the overview, a person’s activity, devices, notes and warnings', async () => {
  const token = await staff('staff-1'), go = (m, p, b) => desk(m, '/api/desk' + p, token, b), g = browser(mf, '20.9.0.1');
  const rana = browser(mf, '10.9.0.1'), twin = async sub => ({ idToken: await idToken(sub), birthYear: 1995, terms: true });
  await rana('POST', '/api/signup', { ...await twin('google-rana'), handle: 'rana', name: 'Rana' });
  await g('GET', '/api/p/rana'); await rana('GET', '/api/p/rana');
  for (const text of ['سؤال علني', 'سر خاص جدا']) await g('POST', '/api/p/rana', { text, receipt: secret() }, { 'User-Agent': 'iPhone Instagram' });
  const [, first] = (await rana('GET', '/api/messages')).data.items; await rana('POST', `/api/messages/${first.id}/reply`, { text: 'رد علني', public: true });
  await rana('POST', '/api/logout', {}); await rana('POST', '/api/signup', { ...await twin('google-rana2'), handle: 'rana2', name: 'Rana 2' });
  await rana('POST', '/api/login', { idToken: await idToken('google-rana') });
  const { id } = (await go('GET', '/users?q=rana&sort=messages')).data.items[0];

  const o = (await go('GET', '/overview?days=7')).data, day = o.days.at(-1);
  assert.equal(o.days.length, 7); assert.ok(day.messages >= 2 && day.replies >= 1 && day.published >= 1 && day.active >= 2 && day.visits >= 1);
  assert.equal(o.answered.total, o.answered.waiting + o.answered.private + o.answered.public);
  assert.ok(o.devices.some(d => d.device === 'iPhone, Instagram')); assert.ok(o.best.some(m => m.text === 'سؤال علني'));
  assert.equal((await go('GET', '/overview?days=8')).data.error, 'bad_value');

  // Nothing the dashboard returns about a person holds a private message.
  const all = await Promise.all(['', '/published', '/activity', '/devices', '/notes'].map(p => go('GET', `/users/${id}${p}`)));
  const feed = await go('GET', '/answers?sort=top'); assert.ok(!JSON.stringify([all, feed, o]).includes('سر خاص'));
  const [who, , act, dev] = all.map(r => r.data);
  assert.equal(who.visits, 1); assert.equal(who.sameDevice, 1); assert.ok(who.seen > 0);
  assert.deepEqual([act.days.length, act.days.at(-1).messages, act.days.at(-1).replies, act.days.at(-1).active], [30, 2, 1, 1]);
  assert.deepEqual(dev.others.map(x => x.handle), ['rana2']); assert.equal(dev.items.length, 1);

  await go('POST', `/users/${id}/notes`, { kind: 'note', text: 'اتكلمت معاها' });
  assert.equal((await rana('GET', '/api/me')).data.warning, undefined);
  await go('POST', `/users/${id}/notes`, { kind: 'warning', text: 'شيلي الكلام ده' });
  const { warning } = (await rana('GET', '/api/me')).data; assert.equal(warning.text, 'شيلي الكلام ده');
  assert.equal((await rana('POST', '/api/me/warning/' + warning.id, {})).data.warning, undefined);
  const notes = (await go('GET', `/users/${id}/notes`)).data.items; assert.deepEqual(notes.map(n => n.kind), ['warning', 'note']); assert.ok(notes[0].seen > 0);
  assert.deepEqual((await go('DELETE', '/notes/' + notes[1].id)).data, { ok: true });

  await go('PATCH', '/users/' + id, { explore: -1, bio: 'أهلا' }); await go('PATCH', '/users/' + id, { status: 'suspended', reason: 'انتحال شخصية' });
  const log = (await go('GET', '/log?uid=' + id)).data.items; assert.deepEqual(log.map(l => l.action), ['user_suspend', 'explore', 'user_edit', 'note_remove', 'warn', 'note_add']); assert.equal(log[0].detail, 'انتحال شخصية');
  assert.equal((await go('GET', '/users?status=hidden')).data.items[0].handle, 'rana');
  for (const sort of ['seen', 'followers', 'reports']) assert.equal((await go('GET', '/users?sort=' + sort)).status, 200);
  await go('PATCH', '/users/' + id, { status: 'active' }); await rana('POST', '/api/login', { idToken: await idToken('google-rana') });
  const [one] = (await go('GET', `/users/${id}/devices`)).data.items; await go('DELETE', `/users/${id}/devices/${one.id}`);
  assert.equal((await rana('GET', '/api/me')).status, 401);
  assert.equal((await go('DELETE', '/users/' + id, { confirm: 'rana' })).data.ok, true);
  for (const t of ['notes', 'visits', 'active', 'owner_devices']) assert.equal(await (await mf.getD1Database('DB')).prepare(`SELECT count(*) AS n FROM ${t} WHERE uid=?`).bind(id).first('n'), 0);
});

test('app settings: features, words, colours and limits', async () => {
  const token = await staff('staff-1'), save = b => desk('PATCH', '/api/desk/settings', token, b), g = browser(mf, '20.10.0.1');
  // An app signed in with this version, so asking for it locks nobody out.
  const app = browser(mf, '20.10.0.2'); assert.equal((await app('POST', '/api/signup', { idToken: await idToken('google-v3'), handle: 'version3', name: 'v', birthYear: 1990, terms: true, client: 'android' }, { 'X-App': '3 1.2' })).status, 200);
  await save({ likes: false, headline: { ar: 'اسأل', en: 'Ask' }, themes: ['blue', 'yellow'], minAndroid: 3, maxMessage: 200, autoStrikes: 7 });
  const c = (await g('GET', '/api/config')).data;
  assert.deepEqual([c.likes, c.headline.en, c.themes, c.minAndroid, c.maxMessage, c.autoStrikes], [false, 'Ask', ['yellow', 'blue'], 3, 200, undefined]);
  for (const bad of [{ themes: [] }, { themes: ['black'] }, { maxMessage: 10 }, { autoStrikes: 1 }, { likes: 'no' }]) assert.equal((await save(bad)).status, 400);
  await save({ likes: true, headline: null, themes: ['yellow', 'red', 'green', 'blue', 'pink'], minAndroid: 0, maxMessage: 500, autoStrikes: 5 });
});
