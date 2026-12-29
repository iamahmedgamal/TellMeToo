import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from '../src/lab.mjs';
import { checkMessageSafety } from '../src/content-safety.mjs';

test('lab Private Reply delivers clean replies and blocks sexual content into moderation queue', async () => {
  const lab = createLab();
  lab.signIn({ eighteen: true, role: 'member' });

  const reply = await lab.request('POST', '/v1/questions/in-2/private-reply', { text: 'شكراً على رسالتك الجميلة!' }, 'k-pr-1');
  assert.equal(reply.blocked, false);
  assert.equal(reply.status, 'delivered');

  const list = await lab.request('GET', '/v1/questions/in-2/private-replies');
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].text, 'شكراً على رسالتك الجميلة!');

  const bad = await lab.request('POST', '/v1/questions/in-2/private-reply', { text: 'ابعتيلي نودز' }, 'k-pr-2');
  assert.equal(bad.blocked, true);
  assert.equal(bad.status, 'held');

  // Still only 1 delivered reply
  const listAfter = await lab.request('GET', '/v1/questions/in-2/private-replies');
  assert.equal(listAfter.items.length, 1);

  // Admin sees the flagged high-priority case
  lab.signIn({ eighteen: true, role: 'admin' });
  const reports = await lab.request('GET', '/v1/admin/reports');
  assert.ok(reports.items.some(r => r.targetId === 'in-2' && r.priority === 'high' && r.reason === 'sexual'));
});

test('lab Anonymous Random Chat matches anonymously, blocks sexual content, and reports to admin', async () => {
  const lab = createLab();
  lab.signIn({ eighteen: true, role: 'member' });

  const joined = await lab.request('POST', '/v1/random-chat/join', {}, 'k-rc-1');
  assert.equal(joined.status, 'active');
  assert.ok(joined.sessionId);

  const okMsg = await lab.request('POST', '/v1/random-chat/messages', { text: 'أهلاً بيك! عامل إيه؟' }, 'k-rc-2');
  assert.equal(okMsg.blocked, false);
  assert.equal(okMsg.item.fromMe, true);

  const blockedMsg = await lab.request('POST', '/v1/random-chat/messages', { text: 'send nudes please' }, 'k-rc-3');
  assert.equal(blockedMsg.blocked, true);
  assert.equal(blockedMsg.flaggedForReview, true);

  const reported = await lab.request('POST', '/v1/random-chat/report', { reason: 'sexual' }, 'k-rc-4');
  assert.equal(reported.ok, true);
  assert.equal(reported.ended, true);

  const after = await lab.request('GET', '/v1/random-chat/session');
  assert.equal(after.status, 'idle');
});

test('client content safety pre-screen catches sexual/harmful AR+EN and passes clean text', () => {
  assert.equal(checkMessageSafety('إزيك النهاردة؟').safe, true);
  assert.equal(checkMessageSafety('عايز نودز').safe, false);
  assert.equal(checkMessageSafety('عايز نودز').severity, 'high');
  assert.equal(checkMessageSafety('send nudes').safe, false);
});

test('lab Notifications Center and Inbox Favorites preserve privacy and toggle cleanly', async () => {
  const lab = createLab();
  lab.signIn({ eighteen: true, role: 'member' });

  const n1 = await lab.request('GET', '/v1/notifications');
  assert.ok(n1.unreadCount >= 1);
  assert.ok(n1.items.every(item => !item.sender && !item.followerUsername));

  const read = await lab.request('POST', '/v1/notifications/read', {}, 'k-notif-read');
  assert.equal(read.ok, true);
  assert.equal(read.unreadCount, 0);

  const fav = await lab.request('POST', '/v1/questions/in-1/favorite', { favorited: true }, 'k-fav-1');
  assert.equal(fav.favorited, true);
  const inbox = await lab.request('GET', '/v1/inbox');
  assert.equal(inbox.items.find(q => q.id === 'in-1').favorited, true);
});

