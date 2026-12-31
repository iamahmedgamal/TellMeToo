import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';
import { dayOf } from '../worker/insight.mjs';

const DESK = 'desk-tests', today = dayOf(), t = () => Math.floor(Date.now() / 1000);
let mf, db, idToken, desk, join, mona, omar, id, h;
before(async () => {
  ({ mf, db, idToken } = await start({ vars: { DESK_FIREBASE_PROJECT: DESK, DESK_UIDS: 'staff-1', DESK_ORIGINS: 'https://dash.example' } }));
  const token = await idToken('staff-1', { iss: 'https://securetoken.google.com/' + DESK, aud: DESK, firebase: { sign_in_provider: 'password' } });
  desk = async (method, path, body) => {
    const res = await mf.dispatchFetch('http://localhost/api/desk' + path, { method, headers: { Origin: 'https://dash.example', Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  join = async (handle, ip, more) => { const b = browser(mf, ip); assert.equal((await b('POST', '/api/signup', { idToken: await idToken('g-' + handle), handle, name: handle, birthYear: 1990, terms: true, ...more })).status, 200); return b; };
  mona = await join('mona', '10.4.0.1'); omar = await join('omar', '10.4.0.2');
  id = Object.fromEntries((await desk('GET', '/users')).data.items.map(u => [u.handle, u.id]));
});
after(() => mf.dispose());
const send = async (from, text, receipt = secret(), more) => { const r = await from('POST', '/api/p/mona', { text, receipt, ...more }); assert.equal(r.status, 200); return receipt; };
const answer = async (who, text = 'رد') => { const m = (await who('GET', '/api/messages')).data.items.find(x => !x.reply); assert.equal((await who('POST', `/api/messages/${m.id}/reply`, { text, public: true })).status, 200); return m.id; };

test('an insult waits for staff, the owner knows nothing of it, and the sender can still open or delete it', async () => {
  const anon = browser(mf, '10.4.1.1'), key = await send(anon, 'يا حمار'); await send(anon, 'يا حمار', key);
  const box = (await mona('GET', '/api/messages')).data; assert.equal(box.items.length, 0); assert.equal(box.filtered, 0);
  assert.equal((await anon('GET', '/api/r/' + key)).data.text, 'يا حمار');
  const { items } = (await desk('GET', '/held')).data; assert.equal(items.length, 1);
  assert.deepEqual([items[0].text, items[0].to.handle, items[0].sender.waiting, items[0].named], ['يا حمار', 'mona', 1, false]); assert.ok(!JSON.stringify(items).includes('10.4.1.1'));
  assert.equal((await desk('GET', '/summary')).data.held.open, 1);
  assert.equal((await anon('DELETE', '/api/r/' + key, {})).status, 200); assert.equal((await desk('GET', '/held')).data.items.length, 0);
});
test('staff let it through, leave it to the owner, delete it or stop the sender', async () => {
  const anon = browser(mf, '10.4.1.2'), bad = browser(mf, '10.4.1.3');
  for (const x of ['يا غبي 1', 'يا غبي 2', 'يا غبي 3']) await send(anon, x);
  await send(bad, 'يا كلب'); const other = await send(bad, 'يا كلب تاني');
  const ids = (await desk('GET', '/held')).data.items.map(x => x.id), go = (i, decision) => desk('POST', '/held/' + ids[i], { decision });
  assert.equal((await go(0, 'nope')).status, 400);
  for (const [i, d] of [[0, 'inbox'], [1, 'filtered'], [2, 'delete'], [3, 'ban']]) assert.equal((await go(i, d)).status, 200);
  assert.equal((await go(0, 'inbox')).status, 404);
  const box = (await mona('GET', '/api/messages')).data; assert.deepEqual(box.items.map(m => m.text), ['يا غبي 1']); assert.equal(box.filtered, 1);
  assert.equal((await bad('GET', '/api/r/' + other)).status, 404); assert.equal((await bad('POST', '/api/p/mona', { text: 'عادي', receipt: secret() })).status, 403);
  assert.deepEqual((await desk('GET', '/log')).data.items.slice(0, 4).map(l => l.action), ['held_ban', 'held_delete', 'held_filtered', 'held_inbox']);
});
test('nobody looked for a day: it goes to the filtered box, unless the owner blocked that sender', async () => {
  const anon = browser(mf, '10.4.1.4'), gone = browser(mf, '10.4.1.5');
  await send(anon, 'يا متخلف'); await send(gone, 'سؤال عادي'); await send(gone, 'يا حقير');
  const plain = (await mona('GET', '/api/messages')).data.items.find(m => m.text === 'سؤال عادي'); await mona('POST', `/api/messages/${plain.id}/block`, {});
  assert.equal((await desk('GET', '/held')).data.items.length, 1);
  await db.prepare('UPDATE held SET created=created-90000').run(); await (await mf.getWorker()).scheduled({});
  assert.equal((await desk('GET', '/held')).data.items.length, 0); assert.equal((await mona('GET', '/api/messages?box=filtered')).data.items[0].text, 'يا متخلف');
  await desk('PATCH', '/settings', { holdFlagged: false }); await send(browser(mf, '10.4.1.6'), 'يا غبيه');
  assert.equal((await desk('GET', '/held')).data.items.length, 0); await desk('PATCH', '/settings', { holdFlagged: true });
});

test('a notification can be planned, called off, and goes out once when its time comes', async () => {
  const plan = (title, at, uid = null) => desk('POST', '/notices', { uid, title, text: 'نص', at });
  assert.equal((await plan('قديم', t() - 5)).data.error, 'bad_time'); assert.equal((await plan('بعيد', t() + 70 * 86400)).data.error, 'bad_time');
  const one = await plan('بكرة', t() + 86400); assert.equal(one.status, 200); assert.equal((await plan('بكرة', one.data.at)).status, 409);
  const two = await plan('ليكي', t() + 3600, id.mona); assert.equal((await mona('GET', '/api/notices')).data.items.length, 0);
  assert.deepEqual((await desk('GET', '/notices')).data.planned.map(n => [n.title, n.to?.handle]), [['ليكي', 'mona'], ['بكرة', undefined]]);
  assert.equal((await desk('DELETE', '/planned/' + two.data.id)).status, 200); assert.equal((await desk('DELETE', '/planned/' + two.data.id)).status, 404);
  await db.prepare('UPDATE planned SET at=?').bind(t()).run();
  // The Worker looks once a minute; the same module is asked here directly.
  const { due } = await import('../worker/notices.mjs'); await due({ DB: db }); await due({ DB: db });
  const got = (await mona('GET', '/api/notices')).data.items; assert.deepEqual(got.map(n => n.title), ['بكرة']); assert.equal((await mona('GET', '/api/me')).data.notices, 1);
  const list = (await desk('GET', '/notices')).data; assert.equal(list.planned.length, 0); assert.equal(list.items[0].reach, 2);
});

test('one reaction for each person, shown as counts', async () => {
  await send(browser(mf, '10.4.2.1'), 'سؤال للرد'); const a = await answer(mona);
  assert.deepEqual((await omar('POST', `/api/answers/${a}/react`, { kind: 'fire' })).data, { reactions: { fire: 1 }, reaction: 'fire' });
  assert.deepEqual((await omar('POST', `/api/answers/${a}/react`, { kind: 'wow' })).data, { reactions: { wow: 1 }, reaction: 'wow' });
  assert.equal((await omar('POST', `/api/answers/${a}/react`, { kind: 'poo' })).status, 400); assert.equal((await browser(mf, '10.4.2.9')('POST', `/api/answers/${a}/react`, { kind: 'wow' })).status, 401);
  const seen = (await mona('GET', '/api/p/mona')).data.answers.find(x => x.id === a); assert.deepEqual(seen.reactions, { wow: 1 }); assert.equal(seen.reaction, undefined);
  assert.deepEqual((await omar('POST', `/api/answers/${a}/react`, { kind: null })).data, { reactions: {} });
});
test('badges come from what was really done; only the owner sees how far the next is', async () => {
  await db.prepare('UPDATE messages SET likes=60 WHERE uid=? AND reply_public=1').bind(id.mona).run(); await db.prepare('UPDATE users SET best_streak=8 WHERE id=?').bind(id.mona).run();
  assert.deepEqual((await omar('GET', '/api/p/mona')).data.badges, [{ kind: 'likes', level: 50 }, { kind: 'streak', level: 7 }]);
  assert.deepEqual((await mona('GET', '/api/me')).data.badges.find(b => b.kind === 'streak'), { kind: 'streak', level: 7, have: 8, next: 30 });
});
test('visitors: counted once a day each, a number only, and only for Plus', async () => {
  await db.prepare('DELETE FROM visits').run(); await db.prepare('DELETE FROM viewers').run();
  const guest = browser(mf, '10.4.3.1'); for (let i = 0; i < 3; i++) await guest('GET', '/api/p/mona'); await omar('GET', '/api/p/mona'); await mona('GET', '/api/p/mona');
  await new Promise(r => setTimeout(r, 100));
  assert.equal((await mona('GET', '/api/visitors')).data.error, 'plus_only'); await db.prepare('UPDATE users SET plus_until=9999999999 WHERE id=?').bind(id.mona).run();
  const v = (await mona('GET', '/api/visitors')).data; assert.deepEqual([v.today, v.week, v.month, v.days.length], [2, 2, 2, 30]);
  await db.prepare('UPDATE users SET plus_until=NULL WHERE id=?').bind(id.mona).run();
});
test('an invited friend counts after a first answer, and a second account on the same phone does not', async () => {
  const sara = await join('sara', '10.4.4.1', { invite: 'Mona' }); const mine = async () => (await mona('GET', '/api/invites')).data;
  assert.deepEqual(await mine(), { code: 'mona', joined: 1, counted: 0, freezes: 0, reward: { freezes: 1, plusDays: 0 } });
  await sara('POST', '/api/me/ask', { text: 'سؤالي' }); await answer(sara); await sara('POST', '/api/me/ask', { text: 'تاني' }); await answer(sara);
  assert.deepEqual([(await mine()).counted, (await mine()).freezes], [1, 1]);
  const token = await idToken('g-mona2'), r = await mona('POST', '/api/signup', { idToken: token, handle: 'mona2', name: 'm', birthYear: 1990, terms: true, invite: 'mona' }); assert.equal(r.status, 200);
  mona = browser(mf, '10.4.0.1'); await mona('POST', '/api/login', { idToken: await idToken('g-mona') }); assert.equal((await mine()).joined, 1);
  // The day earned that way fills a gap without Plus, and is then spent.
  await db.prepare('DELETE FROM streak_days WHERE uid=?').bind(id.mona).run(); for (const d of [0, 2, 3]) await db.prepare("INSERT INTO streak_days VALUES(?,?,'answered')").bind(id.mona, today - d).run();
  assert.deepEqual((await mona('GET', '/api/streak')).data, { days: 4, today: true, freezes: 0, lost: null }); assert.equal((await mine()).freezes, 0);
});
test('the week that ended, once', async () => {
  assert.equal((await mona('GET', '/api/me')).data.week, undefined);
  await db.prepare('UPDATE users SET created=created-2592000 WHERE id=?').bind(id.mona).run();
  const { from, to } = (await mona('GET', '/api/week')).data; assert.equal(new Date(from).getUTCDay(), 6); assert.equal(new Date(to).getUTCDay(), 5);
  const mid = Date.parse(from) / 1000 + 3 * 86400, a = (await mona('GET', '/api/p/mona')).data.answers[0].id;
  await db.prepare('UPDATE messages SET created=?,replied=? WHERE id=?').bind(mid, mid, a).run(); await db.prepare('INSERT INTO likes VALUES(?,?,?)').bind(a, id.omar, mid + 5).run();
  const w = (await mona('GET', '/api/week')).data; assert.deepEqual([w.questions, w.replies, w.published, w.likes, w.best.id], [1, 1, 1, 1, a]);
  assert.equal((await mona('GET', '/api/me')).data.week, true); await mona('POST', '/api/week/seen', {}); assert.equal((await mona('GET', '/api/me')).data.week, undefined);
});
test('staff see who liked an answer', async () => {
  const a = (await mona('GET', '/api/p/mona')).data.answers[0].id;
  const l = (await desk('GET', `/answers/${a}/likes`)).data; assert.deepEqual(l.items.map(u => u.handle), ['omar']); assert.ok(l.items[0].at);
});
test('usage: cohorts, steps and hours', async () => {
  const back = Math.floor(Date.now() / 1000) - 10 * 86400, d = Math.floor((back + 7200) / 86400);
  await db.batch([db.prepare("INSERT INTO users(id,fuid,handle,name,created) VALUES('u_back','f_back','came_back','x',?)").bind(back),
    db.prepare("INSERT INTO active VALUES(?,'u_back'),(?,'u_back')").bind(d + 1, d + 8)]);
  const u = (await desk('GET', '/usage')).data;
  await db.batch([db.prepare("DELETE FROM active WHERE uid='u_back'"), db.prepare("DELETE FROM users WHERE id='u_back'")]);
  const ten = u.days.find(x => x.day === new Date(d * 864e5).toISOString().slice(0, 10)); assert.deepEqual([ten.joined, ten.d1, ten.d7], [1, 1, 1]);
  assert.ok(u.days.every(x => x.day < new Date().toISOString().slice(0, 10) || x.d1 === null)); assert.equal(u.cohorts.length, 8); assert.equal(u.cohorts.at(-1).joined, 3); assert.deepEqual(u.cohorts.at(-1).weeks, [3]); assert.equal(u.cohorts[0].weeks.length, 8);
  assert.equal(u.steps.joined, 4); assert.equal(u.steps.shared, 1); assert.equal(u.hours.length, 24); assert.ok(u.hours.reduce((n, h) => n + h.messages, 0) > 3);
});
test('leaving takes all of it away', async () => {
  await send(browser(mf, '10.4.5.1'), 'يا غبي'); assert.equal((await mona('DELETE', '/api/me', { confirm: 'mona' })).status, 200);
  for (const table of ['held', 'reactions']) assert.equal(await db.prepare(`SELECT count(*) AS n FROM ${table}`).first('n'), 0);
  assert.equal(await db.prepare('SELECT count(*) AS n FROM invites WHERE by_uid=?').bind(id.mona).first('n'), 0);
});
test('staff can set named-only, and a voice reply reaches them as a link', async () => {
  assert.equal((await desk('PATCH', '/users/' + id.omar, { namedOnly: true })).data.namedOnly, true); assert.equal((await omar('GET', '/api/me')).data.namedOnly, true);
  await omar('POST', '/api/me/ask', { text: 'سؤال' }); const a = await answer(omar); await db.prepare("UPDATE messages SET voice='AAAAAAAAAAAAAAAAAAAAAA',voice_secs=7 WHERE id=?").bind(a).run();
  for (const path of ['/answers', `/users/${id.omar}/published`]) { const x = (await desk('GET', path)).data.items.find(i => i.id === a); assert.match(x.voice, /^http.*\/api\/voice\/A+$/); assert.equal(x.secs, 7); }
});
test('staff see polls with counts and no voters, and can close or remove one', async () => {
  const made = await omar('POST', '/api/polls', { title: 'أنهي أحلى؟', options: ['شاي', 'قهوة'] }); assert.equal(made.status, 200); const sara = await join('sara2', '10.4.6.1'); await sara('POST', `/api/polls/${made.data.id}/vote`, { choice: 1 });
  const [p] = (await desk('GET', '/polls?uid=' + id.omar)).data.items; assert.deepEqual([p.title, p.total, p.by.handle, p.options], ['أنهي أحلى؟', 1, 'omar', [{ text: 'شاي', n: 0 }, { text: 'قهوة', n: 1 }]]); assert.ok(!JSON.stringify(p).includes('sara'));
  assert.equal((await desk('POST', `/polls/${p.id}/close`, {})).status, 200); assert.equal((await desk('POST', `/polls/${p.id}/close`, {})).data.error, 'poll_closed'); assert.equal((await sara('POST', `/api/polls/${p.id}/vote`, { choice: 0 })).data.error, 'poll_closed');
  assert.equal((await desk('DELETE', '/polls/' + p.id)).status, 200); assert.equal((await desk('GET', '/polls')).data.items.length, 0); assert.equal(await db.prepare('SELECT count(*) AS n FROM poll_votes').first('n'), 0);
});
test('support: a person writes, staff answer, and only the two of them see it', async () => {
  const lina = await join('lina', '10.4.7.1'), omarId = id.omar, uid = await db.prepare("SELECT id FROM users WHERE handle='lina'").first('id');
  assert.equal((await lina('POST', '/api/support', { text: ' ' })).data.error, 'bad_support'); assert.deepEqual((await lina('GET', '/api/support')).data, { items: [], open: false });
  await lina('POST', '/api/support', { text: 'مش عارفة أغير الصورة' }); assert.equal((await desk('GET', '/summary')).data.support.open, 1);
  const [t] = (await desk('GET', '/support')).data.items; assert.deepEqual([t.id, t.last, t.waiting, t.by.handle], [uid, 'مش عارفة أغير الصورة', true, 'lina']);
  assert.equal(typeof (await db.prepare('SELECT text FROM support').first('text')), 'object');
  const after = await desk('POST', `/users/${uid}/support`, { text: 'من الإعدادات، دوسي على الصورة' }); assert.equal(after.data.items.length, 2);
  assert.equal((await desk('GET', '/support')).data.items.length, 0); assert.equal((await desk('GET', '/support?state=answered')).data.items.length, 1);
  const me = (await lina('GET', '/api/me')).data; assert.equal(me.support, 1); const [n] = (await lina('GET', '/api/notices')).data.items; assert.equal(n.link, '/support'); assert.ok(!n.text.includes('الإعدادات'));
  assert.ok(!(await desk('GET', '/notices')).data.items.some(x => x.link === '/support'));
  const seen = (await lina('GET', '/api/support')).data; assert.deepEqual(seen.items.map(m => m.mine), [true, false]); assert.ok(!JSON.stringify(seen).includes('staff-1')); assert.equal((await lina('GET', '/api/me')).data.support, undefined);
  assert.deepEqual((await omar('GET', '/api/support')).data.items, []); assert.equal((await desk('GET', `/users/${omarId}/support`)).data.items.length, 0);
  assert.equal((await desk('POST', `/users/${uid}/support`, { close: true })).data.open, false); assert.equal((await desk('POST', `/users/${uid}/support`, { close: true })).status, 409);
  await lina('POST', '/api/support', { text: 'لسه مش عارفة' }); assert.equal((await desk('GET', '/support')).data.items.length, 1);
  await lina('DELETE', '/api/me', { confirm: 'lina' }); for (const table of ['support', 'support_talks']) assert.equal(await db.prepare(`SELECT count(*) AS n FROM ${table}`).first('n'), 0);
});
test('the banner can lead somewhere in the app and ends by itself', async () => {
  const put = notice => desk('PATCH', '/settings', { notice }), now = async () => (await omar('GET', '/api/config')).data.notice, text = { ar: 'جديد', en: 'New' };
  assert.equal((await put({ ...text, link: 'https://evil.example' })).data.error, 'bad_link'); assert.equal((await put({ ...text, until: 5 })).data.error, 'bad_time');
  await put({ ...text, link: '/explore', until: t() + 1 }); assert.deepEqual(await now(), { ...text, link: '/explore' });
  await new Promise(r => setTimeout(r, 1500)); assert.equal(await now(), null); await put(null); assert.equal(await now(), null);
});

test('a message keeps the prompt link it came through, also after a review, and never one from another page', async () => {
  const farah = await join('farah', '10.4.9.0'), send = async (from, text, more) => assert.equal((await from('POST', '/api/p/farah', { text, receipt: secret(), ...more })).status, 200);
  const link = (await farah('POST', '/api/prompts', { text: 'إيه رأيك فيا؟' })).data, anon = browser(mf, '10.4.9.1'), find = async text => (await farah('GET', '/api/messages')).data.items.find(m => m.text === text);
  await send(anon, 'لطيفة', { prompt: link.id }); assert.deepEqual((await find('لطيفة')).prompt, { id: link.id, text: 'إيه رأيك فيا؟' });
  await send(anon, 'يا غبية جدا', { prompt: link.id }); const h = (await desk('GET', '/held')).data.items.at(-1); await desk('POST', '/held/' + h.id, { decision: 'inbox' }); assert.equal((await find('يا غبية جدا')).prompt.id, link.id);
  for (const [i, prompt] of ['x', {}, 1.5, 999].entries()) { await send(browser(mf, '10.4.9.' + (10 + i)), 'غلط ' + i, { prompt }); assert.equal((await find('غلط ' + i)).prompt, undefined); }
  await desk('PATCH', '/settings', { promptLinks: false }); assert.equal((await farah('POST', '/api/prompts', { text: 'تاني' })).data.error, 'feature_off');
  assert.equal((await anon('GET', '/api/p/farah?q=' + link.id)).data.asked, undefined); await desk('PATCH', '/settings', { promptLinks: true });
});

test('staff can close each of the newer features, and every client is told', async () => {
  const lamia = await join('lamia', '10.4.12.0'), anon = browser(mf, '10.4.12.1'), config = async () => (await anon('GET', '/api/config')).data, set = b => desk('PATCH', '/settings', b);
  const keys = ['undo', 'hiddenWords', 'selfAsk', 'cards', 'weekly', 'instagram', 'widget', 'appLock', 'ratePrompt'];
  let c = await config(); assert.ok(keys.every(k => c[k] === true)); assert.equal(c.undoSeconds, 5);
  assert.equal((await lamia('PATCH', '/api/me', { hiddenWords: ['بطيخ'] })).status, 200); await db.prepare("UPDATE users SET bday=strftime('%m-%d','now','+2 hours') WHERE handle='lamia'").run();
  assert.equal((await set({ undoSeconds: 2 })).data.error, 'bad_number'); assert.equal((await set({ undo: 'no' })).data.error, 'bad_value');
  await set({ ...Object.fromEntries(keys.map(k => [k, false])), undoSeconds: 8, birthdays: false }); c = await config(); assert.ok(keys.every(k => c[k] === false)); assert.equal(c.undoSeconds, 8);
  assert.equal((await lamia('POST', '/api/me/ask', { text: 'سؤال' })).data.error, 'feature_off'); assert.equal((await lamia('PATCH', '/api/me', { hiddenWords: [] })).data.error, 'feature_off');
  const me = (await lamia('GET', '/api/me')).data; assert.equal(me.week, undefined); assert.equal(me.birthdayToday, undefined);
  // Words hidden before still work, and a sender can still delete their own message from its page.
  const key = secret(); assert.equal((await anon('POST', '/api/p/lamia', { text: 'بتحب بطيخ', receipt: key })).status, 200); const box = (await lamia('GET', '/api/messages')).data; assert.deepEqual([box.items.length, box.filtered], [0, 1]);
  assert.equal((await anon('DELETE', '/api/r/' + key, {})).status, 200);
  await set({ ...Object.fromEntries(keys.map(k => [k, true])), undoSeconds: 5, birthdays: true }); assert.equal((await lamia('POST', '/api/me/ask', { text: 'سؤال' })).status, 200);
});

test('only the reactions staff offer are accepted or shown', async () => {
  const zed = await join('zed_r', '10.4.9.1');
  assert.equal((await zed('POST', '/api/me/ask', { text: 'سؤال' })).status, 200);
  const { id } = await db.prepare("SELECT id FROM messages WHERE sender='self' ORDER BY id DESC LIMIT 1").first();
  assert.equal((await zed('POST', `/api/messages/${id}/reply`, { text: 'رد', public: true })).status, 200);
  assert.equal((await zed('POST', `/api/answers/${id}/react`, { kind: 'laugh' })).status, 400);
  assert.equal((await zed('POST', `/api/answers/${id}/react`, { kind: 'clown' })).status, 400);
  assert.deepEqual((await zed('POST', `/api/answers/${id}/react`, { kind: 'heart' })).data, { reactions: { heart: 1 }, reaction: 'heart' });
  assert.deepEqual((await zed('GET', '/api/config')).data.reactionSet.map(x => x[0]), ['heart', 'fire', 'clap', 'touched', 'wow']);
});
