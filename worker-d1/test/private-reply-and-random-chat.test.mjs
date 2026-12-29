import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

async function setup() {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    scriptPath: 'worker.mjs',
    compatibilityDate: '2025-08-01',
    d1Databases: { DB: 'local-private-reply-chat-fixture' },
    bindings: {
      QNA_LOCAL_KEY: randomBytes(32).toString('hex'),
      QNA_LOCAL_SYNTHETIC_ONLY: 'explicit-local-test',
    },
  }));
  const db = await mf.getD1Database('DB');
  for (const file of (await readdir('migrations')).filter(f => f.endsWith('.sql')).sort()) {
    const source = await readFile('migrations/' + file, 'utf8');
    if (file.startsWith('0002-')) {
      await db.prepare(source).run();
      continue;
    }
    const sql = source.replace(/^--.*$/gm, '').split(';').map(x => x.trim()).filter(Boolean);
    await db.batch(sql.map(x => db.prepare(x)));
  }
  const now = Math.floor(Date.now() / 1000);
  const tokens = {};
  for (const [id, uname, name, role] of [
    ['u1', 'nour_one', 'Nour', 'user'],
    ['u2', 'salma_two', 'Salma', 'user'],
    ['u3', 'omar_three', 'Omar', 'user'],
    ['adm', 'mod_admin', 'Admin', 'admin'],
  ]) {
    tokens[id] = randomBytes(32).toString('base64url');
    await db.batch([
      db.prepare('INSERT INTO accounts VALUES(?,?,?,?,1)').bind(id, role, 1, 1),
      db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')").bind(id, uname, name),
      db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(tokens[id]).digest('hex'), id, now + 86400),
    ]);
  }
  async function api(who, method, p, body) {
    const headers = { Authorization: 'Bearer ' + tokens[who] };
    if (method !== 'GET') {
      headers['Content-Type'] = 'application/json';
      headers['Idempotency-Key'] = randomUUID();
    }
    const res = await mf.dispatchFetch('http://local.test' + p, {
      method,
      headers,
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
    return { status: res.status, data: await res.json() };
  }
  return { mf, db, api };
}

test('Private Reply: anonymous-safe 1:1 thread + strict sexual content blocking + zero leakage', async () => {
  const { mf, db, api } = await setup();
  try {
    const send = await api('u1', 'POST', '/v1/questions', {
      recipientUsername: 'salma_two',
      text: 'كلامك في آخر بوست كان ملهم جداً',
      kind: 'confession',
      visibility: 'private',
      anonymous: true,
      consentToPublic: false,
    });
    assert.equal(send.status, 200);
    const qid = send.data.id;

    // Sender cannot reply before recipient opens the private thread
    const earlySender = await api('u1', 'POST', `/v1/questions/${qid}/private-reply`, { text: 'مرحبا تاني' });
    assert.equal(earlySender.status, 403);
    assert.equal(earlySender.data.error, 'recipient_reply_first');

    // Recipient (u2) replies privately
    const r1 = await api('u2', 'POST', `/v1/questions/${qid}/private-reply`, { text: 'شكراً جداً على كلامك اللطيف!' });
    assert.equal(r1.status, 200);
    assert.equal(r1.data.blocked, false);
    assert.equal(r1.data.status, 'delivered');

    // Sender (u1) can read the reply and respond privately
    const listU1 = await api('u1', 'GET', `/v1/questions/${qid}/private-replies`);
    assert.equal(listU1.status, 200);
    assert.equal(listU1.data.items.length, 1);
    assert.equal(listU1.data.items[0].text, 'شكراً جداً على كلامك اللطيف!');
    assert.equal(listU1.data.items[0].fromMe, false);

    // Third party (u3) is denied
    const listU3 = await api('u3', 'GET', `/v1/questions/${qid}/private-replies`);
    assert.equal(listU3.status, 404);

    // Sexual content in private reply is blocked/held and flagged for moderation
    const badReply = await api('u1', 'POST', `/v1/questions/${qid}/private-reply`, { text: 'ابعتيلي نودز دلوقتي' });
    assert.equal(badReply.status, 200);
    assert.equal(badReply.data.blocked, true);
    assert.equal(badReply.data.status, 'held');
    assert.equal(badReply.data.reason, 'sexual');

    // Recipient never sees the held sexual reply
    const listU2 = await api('u2', 'GET', `/v1/questions/${qid}/private-replies`);
    assert.equal(listU2.data.items.length, 1);

    // High-priority moderation case was created
    const cases = await db.prepare("SELECT reason, priority FROM cases WHERE target_id=? AND reason='sexual'").bind(qid).all();
    assert.equal(cases.results.length, 1);
    assert.equal(cases.results[0].priority, 'high');
  } finally {
    await mf.dispose();
  }
});

test('Anonymous Random Chat: mutual anonymity, sexual filter blocking, and report+block isolation', async () => {
  const { mf, db, api } = await setup();
  try {
    // u1 joins queue -> waiting
    const j1 = await api('u1', 'POST', '/v1/random-chat/join', {});
    assert.equal(j1.status, 200);
    assert.equal(j1.data.status, 'waiting');

    // u2 joins -> matched anonymously with u1
    const j2 = await api('u2', 'POST', '/v1/random-chat/join', {});
    assert.equal(j2.status, 200);
    assert.equal(j2.data.status, 'active');
    assert.ok(j2.data.sessionId);
    assert.equal(JSON.stringify(j2.data).includes('nour_one'), false);
    assert.equal(JSON.stringify(j2.data).includes('u1'), false);

    // Clean message works
    const msg1 = await api('u1', 'POST', '/v1/random-chat/messages', { text: 'أهلاً! يومك عامل إيه؟' });
    assert.equal(msg1.status, 200);
    assert.equal(msg1.data.blocked, false);
    assert.equal(msg1.data.item.text, 'أهلاً! يومك عامل إيه؟');

    // u2 sees it with fromMe: false
    const s2 = await api('u2', 'GET', '/v1/random-chat/session');
    assert.equal(s2.status, 200);
    assert.equal(s2.data.messages.length, 1);
    assert.equal(s2.data.messages[0].fromMe, false);

    // Sexual message is blocked and never delivered to u2
    const badMsg = await api('u1', 'POST', '/v1/random-chat/messages', { text: 'send nudes' });
    assert.equal(badMsg.status, 200);
    assert.equal(badMsg.data.blocked, true);
    assert.equal(badMsg.data.reason, 'sexual');
    assert.equal(badMsg.data.flaggedForReview, true);

    const s2After = await api('u2', 'GET', '/v1/random-chat/session');
    assert.equal(s2After.data.messages.length, 1);

    // u2 reports partner -> ends session, blocks future matching, creates high-priority case
    const rep = await api('u2', 'POST', '/v1/random-chat/report', { reason: 'sexual' });
    assert.equal(rep.status, 200);
    assert.equal(rep.data.ok, true);
    assert.equal(rep.data.ended, true);

    // Both try to rejoin -> must NOT be matched with each other again
    const re1 = await api('u1', 'POST', '/v1/random-chat/join', {});
    const re2 = await api('u2', 'POST', '/v1/random-chat/join', {});
    assert.equal(re1.data.status, 'waiting');
    assert.equal(re2.data.status, 'waiting');

    // High priority report case exists for admin
    const repCase = await db.prepare('SELECT priority, reason FROM cases WHERE id=?').bind(rep.data.caseId).first();
    assert.equal(repCase.priority, 'high');
    assert.equal(repCase.reason, 'sexual');
  } finally {
    await mf.dispose();
  }
});

test('Notifications & Sent History: question and private reply trigger privacy-safe notifications and /v1/me/sent works', async () => {
  const { mf, api } = await setup();
  try {
    // u1 sends a private confession to u2 (salma_two)
    const sub = await api('u1', 'POST', '/v1/questions', {
      recipientUsername: 'salma_two',
      text: 'سؤال خاص للتأكد من وصول الإشعار',
      kind: 'confession',
      visibility: 'private',
      anonymous: true,
      consentToPublic: false
    });
    assert.equal(sub.status, 200);
    const qid = sub.data.id;

    // u1 sees their submitted copy in /v1/me/sent
    const sent = await api('u1', 'GET', '/v1/me/sent');
    assert.equal(sent.status, 200);
    assert.equal(sent.data.items.length, 1);
    assert.equal(sent.data.items[0].id, qid);
    assert.equal(sent.data.items[0].text, 'سؤال خاص للتأكد من وصول الإشعار');

    // u2 received a privacy-safe message notification (no sender identity exposed)
    const n2 = await api('u2', 'GET', '/v1/notifications');
    assert.equal(n2.status, 200);
    assert.equal(n2.data.unreadCount, 1);
    assert.equal(n2.data.items[0].kind, 'message');
    assert.equal(n2.data.items[0].targetId, qid);
    assert.equal(JSON.stringify(n2.data).includes('nour_one'), false);

    // u2 sends a private reply -> u1 receives a private_reply notification
    const rep = await api('u2', 'POST', `/v1/questions/${qid}/private-reply`, { text: 'أهلاً! شكراً على رسالتك.' });
    assert.equal(rep.status, 200);
    assert.equal(rep.data.blocked, false);

    const n1 = await api('u1', 'GET', '/v1/notifications');
    assert.equal(n1.status, 200);
    assert.equal(n1.data.unreadCount, 1);
    assert.equal(n1.data.items[0].kind, 'private_reply');
    assert.equal(n1.data.items[0].targetId, qid);

    // u1 marks notifications read
    const mr = await api('u1', 'POST', '/v1/notifications/read', {});
    assert.equal(mr.status, 200);
    assert.equal(mr.data.unreadCount, 0);
    const n1After = await api('u1', 'GET', '/v1/notifications');
    assert.equal(n1After.data.unreadCount, 0);

    // Inline pruning: seed 205 older rows for u2, then trigger one new follow notification -> capped at 200
    const db = await mf.getD1Database('DB');
    const stmts = [];
    for (let i = 0; i < 205; i++) {
      stmts.push(db.prepare('INSERT INTO notifications(id,uid,kind,target_id,read,created) VALUES(?,?,?,?,1,?)').bind(`seed-n-${i}`, 'u2', 'follow', null, 1000 + i));
    }
    await db.batch(stmts);
    const f = await api('u1', 'POST', '/v1/profiles/salma_two/follow', { follow: true });
    assert.equal(f.status, 200);
    const cnt = await db.prepare('SELECT count(*) AS c FROM notifications WHERE uid=?').bind('u2').first();
    assert.equal(cnt.c, 200);
    const oldest = await db.prepare('SELECT id FROM notifications WHERE uid=? AND id=?').bind('u2', 'seed-n-0').first();
    assert.equal(oldest, null);
  } finally {
    await mf.dispose();
  }
});
