// High-risk gaps on the local Worker/D1 port: private-to-public leaks,
// deletion cascade, guest receipt lifecycle, rate limits, moderation queue.
// Synthetic local fixtures only; no deployment, bindings or real identities.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare, convertV4MiniflareOptions} from 'miniflare';
import {randomBytes, createHash, createHmac, randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';

const local = opts => new Miniflare(convertV4MiniflareOptions(opts));
const key = randomBytes(32).toString('hex');
const mf = local({modules: true, scriptPath: 'worker.mjs', compatibilityDate: '2025-08-01',
  d1Databases: {DB: 'local-synthetic-qna-gaps'},
  bindings: {QNA_LOCAL_KEY: key, QNA_LOCAL_SYNTHETIC_ONLY: 'explicit-local-test'}});
const db = await mf.getD1Database('DB');
const apply = async file => {
  const sql = (await readFile(file, 'utf8')).replace(/^--.*$/gm, '')
    .split(';').map(s => s.trim()).filter(Boolean);
  await db.batch(sql.map(s => db.prepare(s)));
};
await apply('migrations/0001-core.sql');
await db.prepare(await readFile('migrations/0002-usage-guard.sql', 'utf8')).run();
await apply('migrations/0003-recipient-safety.sql');
await db.prepare(await readFile('migrations/0004-admin-overview-index.sql', 'utf8')).run();

let tokens = {}, ids = {};
for (const [name, role] of [['alice','user'],['bob','user'],['carol','user'],
    ['admin','admin'],['ian','user'],['gail','user'],['victim','user'],['henry','user']]) {
  const id = 'fixture-' + name; ids[name] = id;
  tokens[name] = randomBytes(32).toString('base64url');
  await db.batch([
    db.prepare('INSERT INTO accounts VALUES(?,?,?,?,1)').bind(id, role, 1, 1),
    db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')")
      .bind(id, name, 'Synthetic ' + name),
    db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(
      createHash('sha256').update(tokens[name]).digest('hex'), id,
      Math.floor(Date.now() / 1000) + 3600)]);
}
let counter = 0;
async function call(who, path, method = 'GET', body, idem) {
  const headers = {};
  if (who) headers.Authorization = 'Bearer ' + (tokens[who] || who);
  if (method !== 'GET') {
    headers['Idempotency-Key'] = idem || 'gaps-fixture-' + (++counter);
    headers['Content-Type'] = 'application/json';
  }
  const res = await mf.dispatchFetch('http://local.test' + path,
    {method, headers, body: method === 'GET' ? undefined : JSON.stringify(body ?? {})});
  return {status: res.status, body: await res.json()};
}
async function ok(...args) {
  const r = await call(...args);
  assert.equal(r.status, 200, JSON.stringify(r));
  return r.body;
}
const question = (recipientUsername, text = 'اختبار اصطناعي', kind = 'question',
  visibility = 'public', anonymous = true) =>
  ({recipientUsername, text, kind, visibility, anonymous,
    consentToPublic: visibility === 'public'});
const get = (who, path) => ok(who, path);
function proof(handle = 'synthetic-adult-' + randomUUID()) {
  const capKey = createHmac('sha256', Buffer.from(key, 'hex')).update('qna-d1-cap-v1').digest();
  const body = Buffer.from(JSON.stringify({purpose: 'adult_guest', adult: true,
    terms: true, handle, jti: randomUUID(),
    exp: Math.floor(Date.now() / 1000) + 300})).toString('base64url');
  return body + '.' + createHmac('sha256', capKey).update(body).digest('base64url');
}
async function publishCase(owner, qid) {
  const c = await ok(owner, `/v1/questions/${qid}/publish`, 'POST',
    {answer: 'إجابة تجريبية', confirmPublic: true});
  assert.equal(c.status, 'review');
  return c.caseId;
}
const decide = (caseId, decision) =>
  call('admin', `/v1/admin/reports/${caseId}/decision`, 'POST', {decision});

try {
await test('mass assignment cannot set status, visibility or role', async () => {
  const r = await call('bob', '/v1/questions', 'POST',
    {...question('alice'), status: 'published', moderation: 'approved'});
  assert.equal(r.status, 400);
  assert.equal((await db.prepare('SELECT count(*) n FROM questions').first()).n, 0);
  assert.equal((await call('alice', '/v1/me/settings', 'PATCH',
    {allowGuest: true, role: 'admin'})).status, 400);
  assert.equal((await get('alice', '/v1/me')).role, 'user');
});

await test('private confession cannot enter event decision, OBS or report approval', async () => {
  const q = await ok('bob', '/v1/questions', 'POST',
    question('alice', 'مصارحة خاصة للجلسة', 'confession', 'private'));
  const ev = await ok('alice', '/v1/creator/events', 'POST', {title: 'Synthetic session'});
  const route = `/v1/creator/events/${ev.id}/questions/${q.id}/decision`;
  assert.equal((await call('alice', route, 'POST', {decision: 'approve'})).status, 404);
  assert.equal((await call('alice', route, 'POST',
    {decision: 'publish', confirmPublic: true})).status, 404);
  assert.deepEqual(await get(null, '/v1/obs/' + ev.publicSlug), {question: null});
  const report = await ok('alice', '/v1/reports', 'POST',
    {targetId: q.id, reason: 'harassment'});
  assert.equal((await decide(report.caseId, 'approve')).status, 400);
  assert.equal((await get('carol', '/v1/profiles/alice/answers')).items.length, 0);
});

await test('stale publication case cannot resurrect; double decision cannot flip', async () => {
  const q1 = await ok('bob', '/v1/questions', 'POST', question('alice', 'سؤال سيترفض'));
  const case1 = await publishCase('alice', q1.id);
  await ok('alice', `/v1/questions/${q1.id}/reject`, 'POST', {});
  assert.equal((await decide(case1, 'approve')).status, 409);
  const q2 = await ok('carol', '/v1/questions', 'POST', question('alice', 'سؤال سينشر'));
  const case2 = await publishCase('alice', q2.id);
  assert.equal((await decide(case2, 'approve')).status, 200);
  assert.equal((await decide(case2, 'reject')).status, 404);
  assert.equal((await decide(case2, 'approve')).status, 404);
  const answers = (await get('carol', '/v1/profiles/alice/answers')).items;
  assert.deepEqual(answers.map(x => x.id), [q2.id]);
  assert.equal(answers[0].sender, null);
});

await test('guest receipt tracks publication and withdrawal removes public copy', async () => {
  await ok('ian', '/v1/me/settings', 'PATCH', {allowGuest: true});
  const tok = (await ok(null, '/v1/guest/ian/challenge', 'POST',
    {adultProof: proof()})).guestToken;
  const body = {...question('ian', 'سؤال ضيف للنشر'), guestToken: tok};
  delete body.recipientUsername;
  const sent = await ok(null, '/v1/guest/ian', 'POST', body);
  const caseId = await publishCase('ian', sent.id);
  assert.deepEqual(await get(null, '/v1/receipts/' + sent.receiptToken),
    {status: 'review', published: null});
  assert.equal((await decide(caseId, 'approve')).status, 200);
  const rec = await get(null, '/v1/receipts/' + sent.receiptToken);
  assert.equal(rec.status, 'published');
  assert.equal(rec.published.sender, null);
  assert.equal((await get('carol', '/v1/profiles/ian/answers')).items.length, 1);
  await ok(null, '/v1/receipts/' + sent.receiptToken + '/delete', 'POST',
    {confirmation: 'DELETE_MESSAGE'});
  assert.equal((await get('carol', '/v1/profiles/ian/answers')).items.length, 0);
  assert.equal((await call(null, '/v1/receipts/' + sent.receiptToken)).status, 404);
});

await test('guest challenge replay and refreshed-token replay create one question', async () => {
  const handle = 'synthetic-adult-' + randomUUID();
  const adultProof = proof(handle);
  const ch1 = await ok(null, '/v1/guest/ian/challenge', 'POST',
    {adultProof}, 'gaps-challenge-key');
  const ch2 = await ok(null, '/v1/guest/ian/challenge', 'POST',
    {adultProof}, 'gaps-challenge-key');
  assert.deepEqual(ch1, ch2);
  const body = {...question('ian', 'سؤال ضيف مكرر'), guestToken: ch1.guestToken};
  delete body.recipientUsername;
  const sent = await ok(null, '/v1/guest/ian', 'POST', body, 'gaps-guest-send-key');
  const refreshed = (await ok(null, '/v1/guest/ian/challenge', 'POST',
    {adultProof: proof(handle)})).guestToken;
  const replay = await ok(null, '/v1/guest/ian', 'POST',
    {...body, guestToken: refreshed}, 'gaps-guest-send-key');
  assert.deepEqual(replay, sent);
  const n = (await db.prepare(
    'SELECT count(*) n FROM questions WHERE recipient=?').bind(ids.ian).first()).n;
  assert.equal(n, 1);
});

await test('moderation priority filter, invalid decisions and note non-retention', async () => {
  await ok('carol', '/v1/questions', 'POST',
    question('gail', 'doxx synthetic fixture', 'question', 'private'));
  await ok('bob', '/v1/questions', 'POST',
    question('gail', 'غبي synthetic fixture', 'question', 'private'));
  const high = (await get('admin', '/v1/admin/reports?priority=high')).items;
  const normal = (await get('admin', '/v1/admin/reports?priority=normal')).items;
  assert.ok(high.length >= 1 && high.every(c => c.priority === 'high'));
  assert.ok(normal.length >= 1 && normal.every(c => c.priority === 'normal'));
  assert.equal((await call('admin', '/v1/admin/reports?priority=urgent')).status, 400);
  const screen = high.find(c => c.kind === 'screen');
  assert.ok(screen);
  assert.equal((await call('gail', `/v1/admin/reports/${screen.id}/decision`, 'POST',
    {decision: 'reject'})).status, 403);
  assert.equal((await call('admin', `/v1/admin/reports/${screen.id}/decision`, 'POST',
    {decision: 'reject', note: 'x'.repeat(201)})).status, 400);
  const secretNote = 'SECRET-NOTE-TEXT-12345';
  assert.equal((await call('admin', `/v1/admin/reports/${screen.id}/decision`, 'POST',
    {decision: 'reject', note: secretNote})).status, 200);
  const audit = await get('admin', '/v1/admin/audit');
  assert.ok(!JSON.stringify(audit).includes(secretNote));
});

await test('hourly send limit applies across recipients', async () => {
  for (const name of ['alice', 'carol', 'ian', 'gail', 'victim']) {
    await ok('henry', '/v1/questions', 'POST',
      question(name, 'رسالة خاصة تجريبية', 'question', 'private'));
  }
  const sixth = await call('henry', '/v1/questions', 'POST',
    question('admin', 'رسالة سادسة', 'question', 'private'));
  assert.equal(sixth.status, 429);
  const n = (await db.prepare(
    'SELECT count(*) n FROM questions WHERE sender=?').bind('u:' + ids.henry).first()).n;
  assert.equal(n, 5);
});

await test('guest challenge cap is per handle', async () => {
  const handle = 'synthetic-adult-' + randomUUID();
  for (let i = 0; i < 10; i++) {
    await ok(null, '/v1/guest/ian/challenge', 'POST', {adultProof: proof(handle)});
  }
  assert.equal((await call(null, '/v1/guest/ian/challenge', 'POST',
    {adultProof: proof(handle)})).status, 429);
  assert.ok((await ok(null, '/v1/guest/ian/challenge', 'POST',
    {adultProof: proof()})).guestToken);
});

await test('public daily cap does not block a private confession', async () => {
  const day = Math.floor(Date.now() / 86400000);
  await db.prepare("INSERT OR REPLACE INTO usage VALUES(?,?,?,?)")
    .bind(day, 'global', 'public_submit', 80).run();
  try {
    assert.equal((await call('carol', '/v1/questions', 'POST',
      question('gail', 'سؤال عام عند السقف'))).status, 429);
    const priv = await ok('carol', '/v1/questions', 'POST',
      question('gail', 'مصارحة رغم سقف العام', 'confession', 'private'));
    assert.equal(priv.status, 'pending');
  } finally {
    await db.prepare("DELETE FROM usage WHERE bucket='public_submit'").run();
  }
});

await test('recipient account deletion cascades and tombstones the username', async () => {
  assert.equal((await call('admin', '/v1/me/delete', 'POST',
    {confirmation: 'DELETE_ACCOUNT'})).status, 409);
  const q = await ok('bob', '/v1/questions', 'POST', question('victim', 'سؤال سينشر ثم يحذف'));
  const caseId = await publishCase('victim', q.id);
  assert.equal((await decide(caseId, 'approve')).status, 200);
  assert.equal((await get('carol', '/v1/profiles/victim/answers')).items.length, 1);
  // Rename through real moderation so a username_history row exists to tombstone
  // (direct fixture seeding does not create one, unlike backend seed()).
  await ok('victim', '/v1/me/profile', 'PATCH',
    {username: 'victim_new', displayName: 'Synthetic Victim', avatar: 'teal', bio: ''});
  const profileCase = (await get('admin', '/v1/admin/reports')).items
    .find(c => c.kind === 'profile');
  assert.ok(profileCase);
  assert.equal((await decide(profileCase.id, 'approve')).status, 200);
  assert.equal((await get('carol', '/v1/profiles/victim_new/answers')).items.length, 1);
  const out = await ok('victim', '/v1/me/delete', 'POST',
    {confirmation: 'DELETE_ACCOUNT'});
  assert.equal(out.deleted, true);
  assert.equal((await call('victim', '/v1/me')).status, 401);
  assert.equal((await call('carol', '/v1/profiles/victim_new/answers')).status, 404);
  assert.equal((await call('carol', '/v1/profiles/victim_new')).status, 404);
  assert.ok(!(await get('bob', '/v1/me/export')).items.some(x => x.id === q.id));
  assert.equal((await call('carol', '/v1/me/profile', 'PATCH',
    {username: 'victim_new', displayName: 'Synthetic Carol', avatar: 'teal', bio: ''})).status,
    409);
});
} finally { await mf.dispose(); }
