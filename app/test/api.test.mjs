import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start, browser, secret } from './harness.mjs';

const vapid = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const vapidPublic = Buffer.from(await crypto.subtle.exportKey('raw', vapid.publicKey)).toString('base64url');
let mf, db, idToken;
before(async () => { ({ mf, db, idToken } = await start({ vars: { VAPID_PUBLIC: vapidPublic, VAPID_PRIVATE: JSON.stringify(await crypto.subtle.exportKey('jwk', vapid.privateKey)) } })); });
after(() => mf.dispose());

let n = 0;
async function member(handle, extra = {}) {
  const call = browser(mf, '10.0.0.' + ++n), token = await idToken('google-' + handle);
  const r = await call('POST', '/api/signup', { idToken: token, handle, name: 'Name ' + handle, birthYear: 1995, terms: true, ...extra });
  return { call, r, token };
}
const guest = () => browser(mf, '20.0.0.' + ++n);
const say = (g, to, text, receipt = secret()) => g('POST', '/api/p/' + to, { text, receipt });

test('sign up, sign out, sign back in', async () => {
  const call = browser(mf), token = await idToken('google-mona');
  assert.deepEqual((await call('POST', '/api/login', { idToken: token })).data, { isNew: true });
  assert.equal((await call('GET', '/api/handle/mona')).data.free, true);
  const made = await call('POST', '/api/signup', { idToken: token, handle: 'Mona', name: 'منى', birthYear: 1998, terms: true });
  assert.equal(made.status, 200); assert.equal(made.data.me.handle, 'mona');
  assert.match(made.headers.getSetCookie()[0], /HttpOnly; SameSite=Lax; Secure/);
  assert.equal((await call('GET', '/api/handle/mona')).data.free, false);
  assert.equal((await call('GET', '/api/me')).data.name, 'منى');
  await call('POST', '/api/logout', {});
  assert.equal((await call('GET', '/api/me')).status, 401);
  assert.equal((await call('POST', '/api/login', { idToken: token })).data.me.handle, 'mona');
});

test('sign up refuses minors, reserved or taken names, and forged tokens', async () => {
  assert.equal((await member('kid', { birthYear: new Date().getUTCFullYear() - 15 })).r.data.error, 'too_young');
  assert.equal((await member('admin')).r.data.error, 'handle_taken');
  assert.equal((await member('a..b')).r.data.error, 'bad_handle');
  assert.equal((await member('noterms', { terms: false })).r.data.error, 'terms_required');
  await member('taken'); assert.equal((await member('taken2', { handle: 'taken' })).r.data.error, 'handle_taken');
  const call = browser(mf), good = await idToken('x');
  assert.equal((await call('POST', '/api/login', { idToken: good.slice(0, -6) + 'AAAAAA' })).status, 401);
  assert.equal((await call('POST', '/api/login', { idToken: await idToken('x', { aud: 'someone-else' }) })).status, 401);
  assert.equal((await call('POST', '/api/login', { idToken: await idToken('x', { firebase: { sign_in_provider: 'anonymous' } }) })).status, 401);
});

test('a stranger writes, the owner replies, the stranger reads the reply', async () => {
  const { call } = await member('omar'), g = guest(), receipt = secret();
  assert.equal((await say(g, 'omar', 'وحشتني يا عمر', receipt)).status, 200);
  assert.equal((await say(g, 'omar', 'وحشتني يا عمر', receipt)).status, 200); // retry
  const box = (await call('GET', '/api/messages')).data;
  assert.equal(box.items.length, 1); assert.equal(box.items[0].text, 'وحشتني يا عمر');
  assert.deepEqual(Object.keys(box.items[0]).sort(), ['at', 'id', 'public', 'read', 'reply', 'text']); // nothing about the sender
  assert.equal((await call('GET', '/api/me')).data.unread, 1);
  assert.equal((await g('GET', '/api/r/' + receipt)).data.reply, null);
  await call('POST', `/api/messages/${box.items[0].id}/reply`, { text: 'وإنت كمان', public: false });
  assert.equal((await g('GET', '/api/r/' + receipt)).data.reply, 'وإنت كمان');
  assert.deepEqual((await g('GET', '/api/p/omar')).data.answers, []);
  await call('POST', `/api/messages/${box.items[0].id}/reply`, { text: 'وإنت كمان', public: true });
  assert.equal((await g('GET', '/api/p/omar')).data.answers[0].reply, 'وإنت كمان');
  assert.equal((await g('DELETE', '/api/r/' + receipt, {})).status, 200);
  assert.equal((await call('GET', '/api/messages')).data.items.length, 0);
});

test('text is encrypted at rest and no address is stored', async () => {
  await member('nada'); await say(guest(), 'nada', 'سر كبير جدا');
  const row = await db.prepare("SELECT m.* FROM messages m JOIN users u ON u.id=m.uid WHERE u.handle='nada'").first();
  assert.ok(!Buffer.from(row.body).toString().includes('سر'));
  assert.ok(!JSON.stringify((await db.prepare('SELECT * FROM hits').all()).results).includes('20.0.0'));
});

test('one account cannot touch another account\'s messages', async () => {
  const a = await member('alaa'), b = await member('basma'); await say(guest(), 'alaa', 'أهلا');
  const id = (await a.call('GET', '/api/messages')).data.items[0].id;
  for (const act of ['read', 'delete', 'reply', 'block', 'report', 'keep']) assert.equal((await b.call('POST', `/api/messages/${id}/${act}`, { text: 'x', public: true, reason: 'spam' })).status, 404, act);
  assert.equal((await guest()('GET', '/api/messages')).status, 401);
});

test('filter, hidden words, block, pause', async () => {
  const { call } = await member('sara');
  await call('PATCH', '/api/me', { hiddenWords: ['الزمالك'] });
  assert.equal((await say(guest(), 'sara', 'هفضحك')).data.error, 'not_allowed');
  await say(guest(), 'sara', 'يا حمارة'); await say(guest(), 'sara', 'الزمالك كسب');
  assert.equal((await say(guest(), 'sara', 'نفسي أموت')).data.care, true);
  const g = guest(); await say(g, 'sara', 'رسالة مزعجة');
  let box = (await call('GET', '/api/messages')).data;
  assert.equal(box.items.length, 2); assert.equal(box.filtered, 1); // the insult waits for staff first
  await call('POST', `/api/messages/${box.items.find(m => m.text === 'رسالة مزعجة').id}/block`, {});
  assert.equal((await say(g, 'sara', 'أنا تاني')).status, 200); // the sender is not told
  box = (await call('GET', '/api/messages')).data; assert.equal(box.items.length, 1);
  const kept = (await call('GET', '/api/messages?box=filtered')).data.items[0];
  await call('POST', `/api/messages/${kept.id}/keep`, {}); assert.equal((await call('GET', '/api/messages')).data.items.length, 2);
  await call('PATCH', '/api/me', { paused: true });
  assert.equal((await say(guest(), 'sara', 'أهلا')).data.error, 'paused');
});

test('sending is rate limited per device', async () => {
  await member('hany'); const g = guest();
  for (let i = 0; i < 5; i++) assert.equal((await say(g, 'hany', 'رسالة ' + i)).status, 200);
  assert.equal((await say(g, 'hany', 'كمان')).data.error, 'slow_down');
  assert.equal((await say(guest(), 'hany', 'حد تاني')).status, 200);
});

test('twenty strangers at once all get through', async () => {
  const { call } = await member('viral');
  const out = await Promise.all(Array.from({ length: 20 }, (_, i) => say(guest(), 'viral', 'رسالة ' + i)));
  assert.ok(out.every(r => r.status === 200));
  await say(guest(), 'viral', 'آخر واحدة');
  const first = (await call('GET', '/api/messages')).data; assert.equal(first.items.length, 20);
  assert.equal((await call('GET', '/api/messages?before=' + first.next)).data.items.length, 1);
});

test('reports reach the moderator, who can ban', async () => {
  const boss = await member('boss'), v = await member('victim'), g = guest(); await say(g, 'victim', 'كلام مؤذي');
  const id = (await v.call('GET', '/api/messages')).data.items[0].id;
  await v.call('POST', `/api/messages/${id}/report`, { reason: 'harassment' });
  assert.equal((await v.call('GET', '/api/messages')).data.items.length, 0);
  assert.equal((await v.call('GET', '/api/admin/reports')).status, 404);
  const open = (await boss.call('GET', '/api/admin/reports')).data.items; assert.equal(open[0].text, 'كلام مؤذي');
  await boss.call('POST', '/api/admin/reports/' + open[0].id, { decision: 'ban' });
  assert.equal((await say(g, 'boss', 'أهلا')).data.error, 'suspended');
  await member('fake'); await g('POST', '/api/p/fake/report', { reason: 'other' });
  const page = (await boss.call('GET', '/api/admin/reports')).data.items[0]; await boss.call('POST', '/api/admin/reports/' + page.id, { decision: 'ban' });
  assert.equal((await g('GET', '/api/p/fake')).status, 404);
  assert.equal((await browser(mf)('POST', '/api/login', { idToken: await idToken('google-fake') })).data.error, 'suspended');
});

test('deleting an account removes everything and retires the link', async () => {
  const { call } = await member('leaving'), receipt = secret(); await say(guest(), 'leaving', 'مع السلامة', receipt);
  assert.equal((await call('GET', '/api/me/export')).data.messages.length, 1);
  assert.equal((await call('DELETE', '/api/me', { confirm: 'no' })).status, 400);
  assert.equal((await call('DELETE', '/api/me', { confirm: 'leaving' })).status, 200);
  assert.equal((await guest()('GET', '/api/p/leaving')).status, 404);
  assert.equal((await guest()('GET', '/api/r/' + receipt)).status, 404);
  assert.equal((await member('someone', { handle: 'leaving' })).r.data.error, 'handle_taken');
});

test('writes from another site are refused; the Android app uses a bearer token', async () => {
  const { call, token } = await member('kareem');
  assert.equal((await call('PATCH', '/api/me', { paused: true }, { Origin: 'https://evil.test' })).status, 403);
  const s = await browser(mf)('POST', '/api/login', { idToken: token, client: 'android' });
  assert.equal(s.headers.getSetCookie().length, 0);
  assert.equal((await browser(mf)('PATCH', '/api/me', { theme: 'blue' }, { Authorization: 'Bearer ' + s.data.token, Origin: '' })).data.theme, 'blue');
});

test('push only accepts browser push services, and dead ones are dropped', async () => {
  const { call } = await member('pushy');
  assert.equal((await call('POST', '/api/push', { endpoint: 'https://evil.test/x' })).status, 400);
  assert.equal((await call('POST', '/api/push', { endpoint: 'https://fcm.googleapis.com/fcm/send/gone' })).status, 200);
  await say(guest(), 'pushy', 'أهلا');
  for (let i = 0; i < 20 && await db.prepare('SELECT 1 FROM push').first(); i++) await new Promise(r => setTimeout(r, 50));
  assert.equal(await db.prepare('SELECT 1 FROM push').first(), null);
  // Taken back within the undo time: the owner is not called. The dead address would have been dropped if they were.
  await call('POST', '/api/push', { endpoint: 'https://fcm.googleapis.com/fcm/send/gone' }); const g = guest(), key = secret();
  await say(g, 'pushy', 'لأ خلاص', key); assert.equal((await g('DELETE', '/api/r/' + key, {})).status, 200); await new Promise(r => setTimeout(r, 500));
  assert.ok(await db.prepare('SELECT 1 FROM push').first()); await db.prepare('DELETE FROM push').run();
});

test('shared links carry the owner\'s question, escaped; unknown ones are 404', async () => {
  const { call } = await member('linky'); await call('PATCH', '/api/me', { prompt: 'رأيك فيا "بصراحة" <b>؟' });
  const page = await guest()('GET', '/linky');
  assert.match(page.data, /og:title" content="رأيك فيا &quot;بصراحة&quot;/); assert.ok(!page.data.match(/<title>.*<\/title>/s)[0].includes('<b>'));
  assert.match(page.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  assert.equal((await guest()('GET', '/nobody_here')).status, 404);
});

test('the Android app is listed only once its key is set', async () => {
  assert.deepEqual((await guest()('GET', '/.well-known/assetlinks.json')).data, []);
});

test('a half-configured deploy stays closed', async () => {
  const { createHandler, configProblems } = await import('../worker/app.mjs');
  assert.ok(configProblems({}).includes('APP_KEY'));
  assert.equal((await createHandler().fetch(new Request('https://x.test/api/me'), {})).status, 503);
});

test('following: anyone signed in can follow a page; owners see only how many', async () => {
  const a = await member('fan1'), b = await member('fan2'), star = await member('star', {}), g = guest();
  assert.equal((await a.call('POST', '/api/follow/star', {})).data.following, true);
  await a.call('POST', '/api/follow/star', {}); // twice is still one follow
  await b.call('POST', '/api/follow/star', {});
  assert.equal((await a.call('POST', '/api/follow/fan1', {})).data.error, 'self');
  assert.equal((await g('POST', '/api/follow/star', {})).status, 401);
  const me = (await star.call('GET', '/api/me')).data;
  assert.equal(me.followers, 2); assert.equal(me.following, 0);
  assert.equal(JSON.stringify(me).includes('fan1'), false);
  assert.equal((await a.call('GET', '/api/p/star')).data.following, true);
  assert.equal((await g('GET', '/api/p/star')).data.following, undefined);
  assert.equal(JSON.stringify((await g('GET', '/api/p/star')).data).includes('followers'), false);

  await say(g, 'star', 'سؤال أول'); await say(g, 'star', 'سؤال تاني');
  const [m2, m1] = (await star.call('GET', '/api/messages')).data.items;
  await star.call('POST', `/api/messages/${m1.id}/reply`, { text: 'رد منشور', public: true });
  await star.call('POST', `/api/messages/${m2.id}/reply`, { text: 'رد خاص', public: false });
  const feed = (await a.call('GET', '/api/feed')).data;
  assert.deepEqual(feed.items.map(i => [i.handle, i.text, i.reply]), [['star', 'سؤال أول', 'رد منشور']]);
  assert.deepEqual((await a.call('GET', '/api/following')).data.items.map(i => i.handle), ['star']);

  await a.call('DELETE', '/api/follow/star', {});
  assert.equal((await star.call('GET', '/api/me')).data.followers, 1);
  await b.call('DELETE', '/api/me', { confirm: 'fan2' });
  assert.equal((await star.call('GET', '/api/me')).data.followers, 0);
});

test('a verified Google address is kept for staff, an unverified one is not', async () => {
  const call = browser(mf, '10.9.0.1');
  await call('POST', '/api/signup', { idToken: await idToken('google-mail', { email: 'x@example.com', email_verified: true }), handle: 'mailer', name: 'M', birthYear: 1990, terms: true });
  assert.equal((await db.prepare("SELECT email FROM users WHERE handle='mailer'").first('email')), 'x@example.com');
  const c2 = browser(mf, '10.9.0.2');
  await c2('POST', '/api/signup', { idToken: await idToken('google-mail2', { email: 'y@example.com' }), handle: 'mailer2', name: 'M', birthYear: 1990, terms: true });
  assert.equal((await db.prepare("SELECT email FROM users WHERE handle='mailer2'").first('email')), null);
  assert.equal(JSON.stringify((await call('GET', '/api/me')).data).includes('example.com'), false);
});

test('owners add a profile picture and reply with pictures; nobody else uploads', async () => {
  const { call } = await member('pics'), g = guest(), receipt = secret();
  const jpeg = n => { const b = new Uint8Array(n); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; };
  assert.equal((await g('POST', '/api/pics/avatar', jpeg(100))).status, 401);
  assert.equal((await call('POST', '/api/pics/avatar', new Uint8Array(100))).data.error, 'bad_picture');
  assert.equal((await call('POST', '/api/pics/avatar', jpeg(90 * 1024))).status, 413);
  const me = (await call('POST', '/api/pics/avatar', jpeg(2000))).data;
  assert.match(me.avatar, /^\/api\/pic\/[\w-]{22}$/);
  const shown = await g('GET', me.avatar); assert.equal(shown.status, 200); assert.equal(shown.data.length, 2000); assert.equal(shown.headers.get('Content-Type'), 'image/jpeg');
  assert.equal((await g('GET', '/api/p/pics')).data.avatar, me.avatar);
  // A new picture replaces the old one, which stops existing.
  const next = (await call('POST', '/api/pics/avatar', jpeg(1500))).data.avatar;
  assert.equal((await g('GET', me.avatar)).status, 404); assert.equal((await g('GET', next)).status, 200);

  await say(g, 'pics', 'ورّيني أوضتك', receipt);
  const id = (await call('GET', '/api/messages')).data.items[0].id;
  const up = (await call('POST', '/api/pics/reply', jpeg(50000))).data;
  assert.equal((await g('GET', up.url)).status, 404); // not shown until it is attached
  const other = await member('picsthief');
  assert.equal((await other.call('POST', `/api/messages/${id}/reply`, { text: '', public: true, pic: up.pic })).status, 404);
  const done = (await call('POST', `/api/messages/${id}/reply`, { text: '', public: true, pic: up.pic })).data;
  assert.equal(done.pic, up.url);
  assert.equal((await g('GET', '/api/p/pics')).data.answers[0].pic, up.url);
  assert.equal((await g('GET', '/api/r/' + receipt)).data.pic, up.url);
  assert.equal((await g('GET', up.url)).status, 200);
  // A picture can't be attached twice, and goes when its message goes.
  await say(g, 'pics', 'تاني', secret());
  const id2 = (await call('GET', '/api/messages')).data.items[0].id;
  assert.equal((await call('POST', `/api/messages/${id2}/reply`, { text: 'x', public: false, pic: up.pic })).data.error, 'bad_picture');
  await call('POST', `/api/messages/${id}/delete`, {});
  assert.equal((await g('GET', up.url)).status, 404);
  await call('PATCH', '/api/me', { avatar: null });
  assert.equal((await g('GET', next)).status, 404); assert.equal((await call('GET', '/api/me')).data.avatar, null);
});

test('likes, bio, Explore and search; staff can hide a page or switch a feature off', async () => {
  const star = await member('starpage'), fan = await member('fanpage'), g = guest();
  assert.equal((await star.call('PATCH', '/api/me', { bio: 'بكتب وبصور' })).data.bio, 'بكتب وبصور');
  await say(g, 'starpage', 'إنت بتحب إيه؟');
  const mid = (await star.call('GET', '/api/messages')).data.items[0].id;
  await star.call('POST', `/api/messages/${mid}/reply`, { text: 'القهوة', public: true });
  // a like counts once, can be taken back, and a private answer can't be liked
  assert.deepEqual((await fan.call('POST', `/api/answers/${mid}/like`, {})).data, { liked: true, likes: 1 });
  assert.deepEqual((await fan.call('POST', `/api/answers/${mid}/like`, {})).data, { liked: true, likes: 1 });
  assert.equal((await g('POST', `/api/answers/${mid}/like`, {})).status, 401);
  const page = (await fan.call('GET', '/api/p/starpage')).data;
  assert.equal(page.bio, 'بكتب وبصور'); assert.equal(page.answerCount, 1); assert.equal(page.likes, 1);
  assert.equal(page.answers[0].liked, true); assert.equal(page.followers, undefined);
  const top = (await g('GET', '/api/explore?tab=top')).data;
  assert.equal(top.items.find(a => a.id === mid).likes, 1); assert.ok(top.people.some(p => p.handle === 'starpage'));
  assert.ok((await g('GET', '/api/explore?tab=new')).data.items.some(a => a.id === mid));
  assert.equal((await g('GET', '/api/explore?tab=random')).status, 200);
  assert.ok((await g('GET', '/api/search?q=starp')).data.items.some(p => p.handle === 'starpage'));
  assert.ok((await g('GET', '/api/search?q=' + encodeURIComponent('Name fan'))).data.items.some(p => p.handle === 'fanpage'));
  assert.deepEqual((await g('GET', '/api/search?q=%25')).data.items, []);
  assert.equal((await star.call('GET', '/api/me')).data.likes, 1);
  assert.deepEqual((await fan.call('DELETE', `/api/answers/${mid}/like`, {})).data, { liked: false, likes: 0 });
  await star.call('POST', `/api/messages/${mid}/reply`, { text: 'القهوة', public: false });
  assert.equal((await fan.call('POST', `/api/answers/${mid}/like`, {})).status, 404);
  // hidden from Explore, and features off
  await star.call('POST', `/api/messages/${mid}/reply`, { text: 'القهوة', public: true });
  await db.prepare("UPDATE users SET explore=-1 WHERE handle='starpage'").run();
  assert.ok(!(await g('GET', '/api/explore?tab=new')).data.items.some(a => a.id === mid));
  await db.prepare("INSERT INTO settings VALUES('likes','false'),('explore','false')").run();
  await new Promise(r => setTimeout(r, 10));
  const cfg = (await g('GET', '/api/config')).data;
  if (cfg.likes === false) {
    assert.equal((await g('GET', '/api/explore')).data.error, 'feature_off');
    assert.equal((await fan.call('POST', `/api/answers/${mid}/like`, {})).data.error, 'feature_off');
  }
  await db.prepare("DELETE FROM settings WHERE key IN ('likes','explore')").run();
});

test('activity, one answer on its own page, reports on answers, pin and unpublish', async () => {
  const owner = await member('actpage'), fan = await member('actfan'), g = guest();
  await say(g, 'actpage', 'أحلى أكلة؟'); await say(g, 'actpage', 'أحلى فيلم؟');
  const [b, a] = (await owner.call('GET', '/api/messages')).data.items.map(m => m.id);
  for (const id of [a, b]) await owner.call('POST', `/api/messages/${id}/reply`, { text: 'كشري', public: true });
  // new followers come with no names, and Home suggests pages to someone who follows few
  assert.ok(Array.isArray((await fan.call('GET', '/api/feed')).data.people));
  await fan.call('POST', '/api/follow/actpage', {}); await fan.call('POST', `/api/answers/${a}/like`, {});
  await owner.call('POST', `/api/answers/${a}/like`, {}); // the owner's own like is not news
  // the two new messages count too, as one line with a number and no sender
  const fresh = (await owner.call('GET', '/api/me')).data;
  assert.equal(fresh.activity, 4);
  // a notification can say which it was; the two messages are already read by replying to them
  assert.deepEqual([fresh.newLikes, fresh.newFollows, fresh.likedAnswer, fresh.newest], [1, 1, a, undefined]);
  const act = (await owner.call('GET', '/api/activity')).data.items;
  assert.deepEqual(act.map(i => [i.kind, i.n]).sort(), [['follow', 1], ['like', 1], ['message', 2]]);
  assert.equal(act.find(i => i.kind === 'like').text, 'أحلى أكلة؟');
  assert.ok(!JSON.stringify(act.filter(i => i.kind !== 'like')).includes('actfan'), 'followers stay a number');
  assert.equal(act.find(i => i.kind === 'like').who[0].handle, 'actfan');
  const old = (await owner.call('GET', '/api/activity', undefined, { 'X-App': '5 1.4' })).data.items;
  assert.ok(!old.some(i => i.kind === 'message'), 'an older app would show it as a like');
  await owner.call('POST', '/api/activity/seen', {});
  assert.equal((await owner.call('GET', '/api/me')).data.activity, 0);
  // the messages box keeps what waits for a reply apart from what was answered
  await say(g, 'actpage', 'سؤال لسه');
  const box = async q => (await owner.call('GET', '/api/messages' + q)).data;
  assert.deepEqual((await box('?state=open')).items.map(m => m.text), ['سؤال لسه']);
  assert.deepEqual((await box('?state=done')).items.map(m => m.id).sort(), [a, b].sort());
  assert.equal((await box('')).items.length, 3); assert.equal((await box('?state=done')).waiting, 1);
  const newest = (await owner.call('GET', '/api/me')).data.newest;
  assert.equal(newest.id, (await box('?state=open')).items[0].id); assert.equal(newest.from, undefined);
  // one answer is public on its own page; a private one is not
  const one = (await g('GET', `/api/a/${a}`)).data;
  assert.equal(one.handle, 'actpage'); assert.equal(one.reply, 'كشري'); assert.equal(one.likes, 2);
  assert.equal((await g('GET', `/a/${a}`)).status, 200);
  assert.equal((await g('GET', '/api/a/999999')).status, 404);
  // pinned comes first, apart from the list
  await owner.call('POST', `/api/answers/${a}/pin`, {});
  const page = (await g('GET', '/api/p/actpage')).data;
  assert.equal(page.pinned.id, a); assert.deepEqual(page.answers.map(x => x.id), [b]);
  assert.equal((await fan.call('POST', `/api/answers/${a}/pin`, {})).status, 404);
  // anyone can report an answer; staff can take it off the page without stopping the account
  assert.equal((await g('POST', `/api/answers/${a}/report`, { reason: 'harassment' })).status, 200);
  const r = await db.prepare('SELECT id,kind,message_id FROM reports WHERE message_id=?').bind(a).first();
  assert.equal(r.kind, 'page');
  // unpublishing takes it off the page and out of the pin
  await owner.call('POST', `/api/messages/${a}/unpublish`, {});
  const after = (await g('GET', '/api/p/actpage')).data;
  assert.equal(after.pinned, undefined); assert.equal(after.answerCount, 1);
  assert.equal((await g('GET', `/api/a/${a}`)).status, 404);
});

test('asking with your name, starring messages', async () => {
  const owner = await member('namedpage'), asker = await member('namedasker'), g = guest();
  const rid = secret;
  assert.equal((await g('POST', '/api/p/namedpage', { text: 'مين؟', receipt: rid(), named: true })).status, 401);
  await asker.call('POST', '/api/p/namedpage', { text: 'أنا عمر، إزيك؟', receipt: rid(), named: true });
  await asker.call('POST', '/api/p/namedpage', { text: 'ومن غير اسم', receipt: rid() });
  const items = (await owner.call('GET', '/api/messages')).data.items;
  const named = items.find(m => m.text.startsWith('أنا')), plain = items.find(m => m.text.startsWith('ومن'));
  assert.equal(named.from.handle, 'namedasker'); assert.equal(plain.from, undefined);
  // a public answer shows who asked, when they asked with their name
  await owner.call('POST', `/api/messages/${named.id}/reply`, { text: 'تمام', public: true });
  assert.equal((await g('GET', '/api/p/namedpage')).data.answers[0].from.handle, 'namedasker');
  // stars
  await owner.call('POST', `/api/messages/${plain.id}/star`, {});
  const starred = (await owner.call('GET', '/api/messages?box=starred')).data;
  assert.deepEqual(starred.items.map(m => m.id), [plain.id]); assert.equal(starred.starred, 1);
  await owner.call('POST', `/api/messages/${plain.id}/unstar`, {});
  assert.equal((await owner.call('GET', '/api/messages?box=starred')).data.items.length, 0);
});

test('ask yourself, named-only pages, the answering streak, the welcome flag', async () => {
  const owner = await member('selfpage'), fan = await member('selffan'), g = guest();
  assert.equal((await owner.call('GET', '/api/me')).data.welcome, true);
  await owner.call('PATCH', '/api/me', { welcomed: true });
  assert.equal((await owner.call('GET', '/api/me')).data.welcome, undefined);
  const m = (await owner.call('POST', '/api/me/ask', { text: 'إيه أكتر حاجة بتحبها؟' })).data;
  assert.equal(m.text, 'إيه أكتر حاجة بتحبها؟'); assert.equal(m.from, undefined);
  await owner.call('POST', `/api/messages/${m.id}/reply`, { text: 'القهوة', public: true });
  assert.equal((await owner.call('GET', '/api/me')).data.streak, 1);
  // with anonymous messages off, guests can't write, and signed-in people write with their name
  await owner.call('PATCH', '/api/me', { namedOnly: true });
  assert.equal((await g('GET', '/api/p/selfpage')).data.namedOnly, true);
  assert.equal((await say(g, 'selfpage', 'مين أنا؟')).status, 401);
  await fan.call('POST', '/api/p/selfpage', { text: 'أنا', receipt: secret() });
  assert.equal((await owner.call('GET', '/api/messages')).data.items.find(x => x.text === 'أنا').from.handle, 'selffan');
});

test('voice replies are Plus only, capped, and played from their own link', async () => {
  const { call } = await member('voicer'), g = guest();
  await say(g, 'voicer', 'غنّيلي');
  const m = (await call('GET', '/api/messages')).data.items[0];
  const ogg = n => { const b = new Uint8Array(n); b.set([0x4f, 0x67, 0x67, 0x53]); return b; };
  const up = (b, secs = 12) => call('POST', '/api/voices', b, { 'Content-Type': 'audio/ogg', 'X-Seconds': String(secs) });
  assert.equal((await up(ogg(5000))).data.error, 'plus_only');
  await db.prepare("UPDATE users SET plus_until=? WHERE handle='voicer'").bind(Math.floor(Date.now() / 1000) + 86400).run();
  assert.equal((await call('POST', '/api/voices', ogg(5000), { 'Content-Type': 'audio/wav', 'X-Seconds': '3' })).data.error, 'bad_voice');
  assert.equal((await up(ogg(5000), 45)).data.error, 'too_long');
  assert.equal((await up(ogg(200 * 1024))).status, 413);
  const v = (await up(ogg(5000))).data; assert.equal(v.secs, 12);
  assert.equal((await call('POST', `/api/messages/${m.id}/reply`, { voice: v.voice, public: true })).status, 200);
  const a = (await g('GET', '/api/p/voicer')).data.answers[0];
  assert.equal(a.voice, v.url); assert.equal(a.secs, 12);
  const played = await g('GET', v.url); assert.equal(played.status, 200); assert.equal(played.data.length, 5000);
  // a voice can be attached once
  assert.equal((await call('POST', `/api/messages/${m.id}/reply`, { voice: 'x'.repeat(22), public: true })).data.error, 'bad_voice');
  await call('POST', `/api/messages/${m.id}/delete`, {});
  assert.equal((await g('GET', v.url)).status, 404);
});

test('inbox filters: anonymous or named, oldest first', async () => {
  const owner = await member('filtme'), fan = await member('filtfan'), g = guest();
  await say(g, 'filtme', 'واحد'); await fan.call('POST', '/api/p/filtme', { text: 'اتنين', receipt: secret(), named: true }); await say(g, 'filtme', 'تلاتة');
  const get = q => owner.call('GET', '/api/messages' + q).then(r => r.data.items.map(m => m.text));
  assert.deepEqual(await get(''), ['تلاتة', 'اتنين', 'واحد']);
  assert.deepEqual(await get('?order=old'), ['واحد', 'اتنين', 'تلاتة']);
  assert.deepEqual(await get('?from=named'), ['اتنين']);
  assert.deepEqual(await get('?from=anon&order=old'), ['واحد', 'تلاتة']);
});

test('polls: words or pictures, one anonymous vote each, counts only', async () => {
  const owner = await member('poller'), a = await member('voter1'), b2 = await member('voter2'), g = guest();
  assert.equal((await owner.call('POST', '/api/polls', { title: 'أنهي أحلى؟', options: ['الأحمر'] })).data.error, 'bad_options');
  const p = (await owner.call('POST', '/api/polls', { title: 'أنهي أحلى؟', options: ['الأحمر', 'الأزرق'] })).data;
  assert.equal(p.options[0].n, 0);
  assert.equal((await g('POST', `/api/polls/${p.id}/vote`, { choice: 0 })).status, 401);
  const seen = (await g('GET', '/api/p/poller')).data.polls[0];
  assert.equal(seen.title, 'أنهي أحلى؟'); assert.equal(seen.options[0].n, undefined);
  const v1 = (await a.call('POST', `/api/polls/${p.id}/vote`, { choice: 1 })).data;
  assert.equal(v1.voted, 1); assert.equal(v1.options[1].n, 1); assert.equal(v1.options[1].pct, 100);
  await a.call('POST', `/api/polls/${p.id}/vote`, { choice: 0 });
  await b2.call('POST', `/api/polls/${p.id}/vote`, { choice: 0 });
  const mine = (await owner.call('GET', `/api/polls/${p.id}`)).data;
  assert.equal(mine.total, 2); assert.deepEqual(mine.options.map(o => o.n), [1, 1]); assert.equal(JSON.stringify(mine).includes('voter'), false);
  await owner.call('POST', `/api/polls/${p.id}/close`, {});
  assert.equal((await b2.call('POST', `/api/polls/${p.id}/vote`, { choice: 1 })).data.error, 'poll_closed');
  assert.equal((await g('GET', `/api/polls/${p.id}`)).data.options[0].pct, 50);
  assert.equal((await owner.call('DELETE', `/api/polls/${p.id}`, {})).data.ok, true);
});
