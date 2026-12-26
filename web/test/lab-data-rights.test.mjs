// Web parity lane: type coercion must never manufacture a username, a
// message, consent or a confirmation, and the in-memory lab implements
// export/deletion with backend/worker semantics (masked received rows in
// export, exact DELETE_ACCOUNT, admin separate, replay receipt, revoked
// sign-in). Synthetic data only; fetch is stubbed where used.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {composeHint, gateHint, guestVerifyHint} from '../src/compose.mjs';
import {guestClient, guestPayload, validUsername} from '../src/guest.mjs';
import {createLab, fixtures, normalizeUsername, overlayProjection,
  publicProjection, validateSubmission} from '../src/lab.mjs';

const lab = (role = 'member') => {
  const a = createLab(); a.signIn({eighteen: true, role}); return a;
};
const req = (a, m, p, b = {}, key = crypto.randomUUID()) =>
  a.request(m, '/v1' + p, b, key);
const send = (a, patch = {}) => req(a, 'POST', '/questions', {
  recipientUsername: 'salma-demo', kind: 'question', text: 'سؤال تجريبي',
  anonymous: true, visibility: 'private', consentToPublic: false, ...patch});

test('validUsername and guestPayload reject coerced non-strings', () => {
  for (const bad of [null, undefined, 123, ['creator'], {toString: () => 'creator'},
                     true, 'creator ']) {
    assert.equal(validUsername(bad), false, String(bad));
  }
  assert.equal(validUsername('creator_1'), true);
  const base = {kind: 'question', visibility: 'private', consent: false};
  for (const text of [123, true, ['hello'], {toString: () => 'hello'}, null]) {
    assert.equal(guestPayload({...base, text}), null, String(text));
  }
  for (const input of [null, undefined, 'text', 42, []]) {
    assert.equal(guestPayload(input), null, String(input));
  }
  assert.equal(guestPayload({...base, text: ' ok '}).text, 'ok');
});

test('guest client rejects coerced receipt/profile before any fetch', async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push([String(url), init]);
    return {ok: false, status: 500, json: async () => ({error: {code: 42}})};
  };
  try {
    const c = guestClient('http://127.0.0.1:8182/');
    await assert.rejects(async () => c.receipt(['A'.repeat(43)]), /invalid_receipt/);
    await assert.rejects(async () => c.receipt(123), /invalid_receipt/);
    await assert.rejects(async () => c.profile(['creator']), /invalid_profile/);
    await assert.rejects(async () => c.profile(null), /invalid_profile/);
    assert.equal(calls.length, 0);
    // A non-string error code is not String()-coerced into a fake code.
    await assert.rejects(c.receipt('A'.repeat(43)),
      e => e.code === 'request_failed' && e.status === 500);
  } finally { globalThis.fetch = original; }
});

test('compose hints fail closed on type-confused confirmations', () => {
  assert.equal(guestVerifyHint(null), 'adult');
  assert.equal(guestVerifyHint({adult: 1, rules: true, proof: 'x'}), 'adult');
  assert.equal(guestVerifyHint({adult: true, rules: 'yes', proof: 'x'}), 'rules');
  assert.equal(guestVerifyHint({adult: true, rules: true, proof: 123}), 'proof');
  assert.equal(guestVerifyHint({adult: true, rules: true, proof: ['x']}), 'proof');
  assert.equal(guestVerifyHint({adult: true, rules: true, proof: 'x', online: 1}),
    'offline');
  assert.equal(gateHint(null), 'adult');
  assert.equal(gateHint({checked: 'true', needsToken: true, token: 'x'}), 'adult');
  assert.equal(gateHint({checked: true, needsToken: true, token: 123}), 'token');
  assert.equal(composeHint(null), 'text'); // box-first form order (round-5 visual QA)
  assert.equal(composeHint({text: 123, kind: 'question', visibility: 'private',
    anonymous: true}), 'text');
  assert.equal(composeHint({text: 'x', kind: 'question', visibility: 'private',
    anonymous: 1}), 'identity');
});

test('lab pure validators reject coerced username, consent and text', () => {
  assert.equal(normalizeUsername(['nour_new']), '');
  assert.equal(normalizeUsername(123), '');
  assert.equal(normalizeUsername(' Nour_New '), 'nour_new');
  assert.equal(validateSubmission(null), 'invalid_kind');
  assert.equal(validateSubmission('x'), 'invalid_kind');
  const q = {kind: 'question', text: 'x', anonymous: true,
    visibility: 'private', consentToPublic: false};
  assert.equal(validateSubmission(q), null);
  const {consentToPublic, ...missingConsent} = q;
  assert.equal(validateSubmission(missingConsent), 'invalid_consent');
  // Truthy consent must never make a row public or overlay-eligible.
  for (const consentToPublic of [1, 'true', 'yes', {}]) {
    assert.equal(publicProjection({...fixtures[0], consentToPublic}), null);
  }
  assert.equal(publicProjection(fixtures[0]).sender, null);
  assert.equal(overlayProjection({...fixtures[2], text: 42}), null);
  assert.equal(overlayProjection({...fixtures[2], answer: 42}).answer, null);
});

test('lab routes reject type-confused bodies without side effects', async () => {
  const a = lab();
  await assert.rejects(req(a, 'POST', '/profiles/salma-demo/follow',
    {follow: 'false'}), /invalid_follow/);
  assert.equal((await req(a, 'GET', '/profiles/salma-demo')).following, true);
  await assert.rejects(req(a, 'POST', '/profiles/omar-demo/block',
    {blocked: 'false'}), /invalid_block/);
  assert.ok((await req(a, 'GET', '/feed')).items.length > 0);
  for (const body of [{username: ['nour_new'], displayName: 'Demo'},
                      {username: 12345, displayName: 'Demo'},
                      {username: 'nour_new', displayName: 123},
                      {username: 'nour_new', displayName: ['Demo']}]) {
    await assert.rejects(req(a, 'PATCH', '/me/profile', body), /invalid_profile/);
  }
  await assert.rejects(req(a, 'POST', '/questions/in-1/publish',
    {answer: 123, confirmPublic: true}), /publish_forbidden/);
  await assert.rejects(a.request('POST', '/v1/questions', null, 'k-null'),
    /invalid_body/);
  await assert.rejects(a.request('POST', '/v1/questions', [], 'k-array'),
    /invalid_body/);
  await assert.rejects(a.request('POST', '/v1/questions', 'x', 'k-string'),
    /invalid_body/);
  assert.throws(() => createLab().signIn(null), /adult_required/);
  assert.throws(() => createLab().signIn({eighteen: true, role: 'superadmin'}),
    /invalid_role/);
  assert.throws(() => createLab().signIn({eighteen: true, role: 123}),
    /invalid_role/);
  // Creator event title / admin note: numbers fail cleanly, never throw raw.
  const b = lab('admin');
  await req(b, 'PATCH', '/admin/config', {creatorEnabled: true});
  await assert.rejects(req(b, 'POST', '/admin/reports/report-demo-1/decision',
    {decision: 'dismiss', note: 123}), /invalid/);
  b.signIn({eighteen: true, role: 'creator'});
  await assert.rejects(req(b, 'POST', '/creator/events', {title: 123}), /closed/);
  assert.deepEqual((await req(b, 'GET', '/creator/events')).items, []);
});

test('lab export lists sent and received with direction, no third parties', async () => {
  const a = lab();
  const anon = await send(a, {text: 'رسالة مجهولة مني'});
  const named = await send(a, {recipientUsername: 'omar-demo',
    anonymous: false, text: 'رسالة باسمي'});
  const out = await req(a, 'GET', '/me/export');
  assert.equal(out.account.profile.username, 'nour-demo');
  assert.equal(out.account.role, 'member');
  assert.equal(out.account.profilePending, false);
  assert.equal(out.nextCursor, null);
  const byId = Object.fromEntries(out.items.map(x => [x.id, x]));
  assert.deepEqual(Object.keys(byId).sort(),
    ['in-1', 'in-2', 'in-3', anon.item.id, named.item.id].sort());
  assert.equal(byId['in-1'].direction, 'received');
  assert.equal(byId['in-2'].kind, 'confession'); // own private inbox copy
  assert.ok(byId['in-2'].text);
  assert.equal(byId['in-2'].sender, null); // anonymous stays anonymous
  assert.equal(byId['in-3'].sender.username, 'salma-demo');
  assert.equal(byId[anon.item.id].direction, 'sent');
  assert.equal(byId[anon.item.id].sender, null);
  assert.equal(byId[anon.item.id].text, 'رسالة مجهولة مني');
  assert.equal(byId[named.item.id].direction, 'sent');
  assert.equal(byId[named.item.id].sender.username, 'nour-demo');
  assert.ok(!('creatorApproved' in byId['in-1']));
  const signedOut = createLab();
  await assert.rejects(req(signedOut, 'GET', '/me/export'), /adult_required/);
});

test('lab export masks received rows the inbox hides, never resurrects them', async () => {
  const reported = lab();
  await req(reported, 'POST', '/reports', {targetId: 'in-3', reason: 'privacy'});
  let item = (await req(reported, 'GET', '/me/export')).items
    .find(x => x.id === 'in-3');
  assert.equal(item.direction, 'received'); // metadata remains
  assert.equal(item.text, null);
  assert.equal(item.sender, null);
  assert.equal(item.answer, null);

  const rejected = lab();
  await req(rejected, 'POST', '/questions/in-1/reject', {});
  item = (await req(rejected, 'GET', '/me/export')).items
    .find(x => x.id === 'in-1');
  assert.equal(item.status, 'rejected');
  assert.equal(item.text, null);

  const blockedPair = lab();
  await req(blockedPair, 'POST', '/profiles/salma-demo/block', {blocked: true});
  item = (await req(blockedPair, 'GET', '/me/export')).items
    .find(x => x.id === 'in-3');
  assert.equal(item.text, null);
  assert.equal(item.sender, null);
  // Sent rows are the author's own copy and stay readable.
  const sent = await send(blockedPair, {recipientUsername: 'omar-demo'});
  item = (await req(blockedPair, 'GET', '/me/export')).items
    .find(x => x.id === sent.item.id);
  assert.equal(item.direction, 'sent');
  assert.ok(item.text);
});

test('lab export pagination is bounded with opaque issued cursors', async () => {
  const a = lab();
  await send(a);
  await send(a, {recipientUsername: 'omar-demo'});
  const seen = [];
  let cursor = null;
  for (let i = 0; i < 5; i++) {
    const page = await req(a, 'GET',
      '/me/export?limit=2' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    assert.ok(page.items.length <= 2);
    seen.push(...page.items.map(x => x.id));
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  assert.equal(cursor, null);
  assert.equal(seen.length, 5);
  assert.equal(new Set(seen).size, 5);
  for (const bad of ['0', '21', 'abc', '2.5', '-1', '+2', ' 2', '2e1']) {
    await assert.rejects(req(a, 'GET', '/me/export?limit=' + encodeURIComponent(bad)),
      /invalid_limit/, bad);
  }
  assert.equal((await req(a, 'GET', '/me/export?limit=&cursor=')).items.length, 5);
  await assert.rejects(req(a, 'GET', '/me/export?cursor=forged'), /invalid_cursor/);
  const other = lab();
  const foreign = (await req(other, 'GET', '/me/export?limit=1')).nextCursor;
  await assert.rejects(
    req(a, 'GET', '/me/export?cursor=' + encodeURIComponent(foreign)),
    /invalid_cursor/);
});

test('lab message deletion is owner/recipient only with exact confirmation', async () => {
  const a = lab();
  const sent = await send(a);
  await assert.rejects(req(a, 'POST', '/questions/in-2/delete',
    {confirmation: 'DELETE'}), /explicit_delete_required/);
  await assert.rejects(req(a, 'POST', '/questions/in-2/delete',
    {confirmation: ['DELETE_MESSAGE']}), /explicit_delete_required/);
  await assert.rejects(req(a, 'POST', '/questions/in-2/delete',
    {confirmation: 'DELETE_MESSAGE', extra: true}), /invalid_body/);
  // A third party's published question cannot be deleted from here.
  await assert.rejects(req(a, 'POST', '/questions/feed-1/delete',
    {confirmation: 'DELETE_MESSAGE'}), /question_not_found/);
  assert.deepEqual(await req(a, 'POST', '/questions/in-2/delete',
    {confirmation: 'DELETE_MESSAGE'}), {deleted: true});
  assert.ok(!(await req(a, 'GET', '/inbox')).items.some(x => x.id === 'in-2'));
  assert.deepEqual(await req(a, 'POST', `/questions/${sent.item.id}/delete`,
    {confirmation: 'DELETE_MESSAGE'}), {deleted: true});
  const ids = (await req(a, 'GET', '/me/export')).items.map(x => x.id);
  assert.ok(!ids.includes('in-2') && !ids.includes(sent.item.id));
});

test('lab account deletion purges, revokes and replays its receipt exactly', async () => {
  const a = lab();
  const sent = await send(a, {text: 'هتتمسح مع الحساب'});
  await assert.rejects(req(a, 'POST', '/me/delete', {confirmation: 'no'}),
    /explicit_delete_required/);
  await assert.rejects(req(a, 'POST', '/me/delete',
    {confirmation: ['DELETE_ACCOUNT']}), /explicit_delete_required/);
  await assert.rejects(req(a, 'POST', '/me/delete',
    {confirmation: 'DELETE_ACCOUNT', extra: 1}), /invalid_body/);
  // Failed attempts do not burn the idempotency key.
  const out = await req(a, 'POST', '/me/delete',
    {confirmation: 'DELETE_ACCOUNT'}, 'delete-key-1');
  assert.deepEqual(out, {deleted: true, messagesDeleted: 4}); // in-1..3 + sent
  assert.deepEqual(await req(a, 'POST', '/me/delete',
    {confirmation: 'DELETE_ACCOUNT'}, 'delete-key-1'), out);
  await assert.rejects(req(a, 'POST', '/me/delete',
    {confirmation: 'DELETE_ACCOUNT'}, 'another-key'), /sign_in_required/);
  await assert.rejects(req(a, 'POST', '/me/delete',
    {confirmation: 'changed'}, 'delete-key-1'), /idempotency_conflict/);
  await assert.rejects(req(a, 'GET', '/me/export'), /sign_in_required/);
  await assert.rejects(req(a, 'GET', '/profiles/nour-demo'), /not_found/);
  assert.throws(() => a.signIn({eighteen: true}), /sign_in_required/);
  assert.equal(a.state().me.username, 'deleted_account');
  assert.equal(a.state().adult, false);
  // Other people's public content is untouched.
  const salma = await req(a, 'GET', '/profiles/salma-demo');
  assert.deepEqual(salma.posts.map(x => x.id), ['feed-1']);
  assert.ok(!JSON.stringify(salma).includes(sent.item.id));
});

test('lab admin account cannot delete itself through the member route', async () => {
  const a = lab('admin');
  await assert.rejects(req(a, 'POST', '/me/delete',
    {confirmation: 'DELETE_ACCOUNT'}), /admin_account_separate_deletion/);
  assert.equal((await req(a, 'GET', '/me')).profile.username, 'nour-demo');
  assert.ok((await req(a, 'GET', '/me/export')).items.length > 0);
});
