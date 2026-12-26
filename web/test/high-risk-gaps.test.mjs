// High-risk gaps: guest client transport, private-to-public projections,
// lab moderation decisions and rate-limit accounting. Synthetic data only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guestClient, guestPayload} from '../src/guest.mjs';
import {createLab, fixtures, overlayProjection, validateSubmission} from '../src/lab.mjs';
import {canExportAnswer} from '../src/share.mjs';

const lab = role => { const a = createLab(); a.signIn({eighteen: true, role}); return a; };
const req = (a, m, p, b = {}, key = crypto.randomUUID()) => a.request(m, '/v1' + p, b, key);

test('guest client validates receipt and profile before any fetch', async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push([String(url), init]);
    return {ok: true, json: async () => ({status: 'pending', published: null})};
  };
  try {
    const c = guestClient('http://127.0.0.1:8182/');
    assert.deepEqual(await c.receipt('A'.repeat(43)), {status: 'pending', published: null});
    assert.equal(calls[0][0], 'http://127.0.0.1:8182/v1/receipts/' + 'A'.repeat(43));
    assert.equal(calls[0][1].credentials, 'omit');
    assert.equal(calls[0][1].cache, 'no-store');
    for (const bad of ['short', '../etc', 'A'.repeat(42) + '/', 'A'.repeat(44), '']) {
      await assert.rejects(async () => c.receipt(bad), /invalid_receipt/);
    }
    await assert.rejects(async () => c.profile('../admin'), /invalid_profile/);
    await assert.rejects(async () => c.send('bad name', 'tok', {}, 'k'), /invalid_profile/);
    assert.equal(calls.length, 1); // invalid capabilities never reach the network
    await c.remove('B'.repeat(43), 'delete-key-01');
    assert.equal(calls[1][1].headers['Idempotency-Key'], 'delete-key-01');
    assert.deepEqual(JSON.parse(calls[1][1].body), {confirmation: 'DELETE_MESSAGE'});
  } finally { globalThis.fetch = original; }
});

test('guest client maps rate limit, network and bad JSON to honest errors', async () => {
  const original = globalThis.fetch;
  const c = guestClient('http://127.0.0.1:8182/');
  try {
    globalThis.fetch = async () => ({ok: false, status: 429,
      json: async () => ({error: 'quota_submit'})});
    await assert.rejects(c.receipt('A'.repeat(43)),
      e => e.code === 'quota_submit' && e.status === 429);
    globalThis.fetch = async () => { throw Error('down'); };
    await assert.rejects(c.receipt('A'.repeat(43)), e => e.code === 'network_error');
    globalThis.fetch = async () => ({ok: true, json: async () => { throw Error('x'); }});
    await assert.rejects(c.receipt('A'.repeat(43)), e => e.code === 'invalid_response');
  } finally { globalThis.fetch = original; }
});

test('guest payload never carries public consent for private or confession', () => {
  assert.deepEqual(
    guestPayload({text: 'x', kind: 'confession', visibility: 'private', consent: true}),
    {text: 'x', kind: 'confession', visibility: 'private', anonymous: true,
     consentToPublic: false});
  assert.equal(
    guestPayload({text: 'x', kind: 'question', visibility: 'private', consent: true})
      .consentToPublic, false);
  assert.equal(guestPayload({text: 'x', kind: 'question', visibility: 'public',
    consent: 'yes'}), null); // truthy is not explicit consent
  assert.ok(guestPayload({text: '😀'.repeat(500), kind: 'question',
    visibility: 'private', consent: false}));
  assert.equal(guestPayload({text: '😀'.repeat(501), kind: 'question',
    visibility: 'private', consent: false}), null);
});

test('submission validation rejects type-confused identity and consent', () => {
  const q = {recipientUsername: 'salma-demo', kind: 'question', text: 'x',
    anonymous: true, visibility: 'public', consentToPublic: true};
  assert.equal(validateSubmission({...q, anonymous: 'true'}), 'identity_required');
  assert.equal(validateSubmission({...q, anonymous: 1}), 'identity_required');
  assert.equal(validateSubmission({...q, consentToPublic: 'true'}), 'consent_required');
  assert.equal(validateSubmission({...q, visibility: 'private',
    consentToPublic: 'yes'}), 'invalid_consent');
  assert.equal(validateSubmission(q), null);
});

test('overlay projection excludes confession, private, held and review', () => {
  assert.equal(overlayProjection(fixtures[3]), null); // private confession
  assert.equal(overlayProjection(fixtures[4]), null); // private question
  assert.equal(overlayProjection({...fixtures[2], status: 'held'}), null);
  assert.equal(overlayProjection({...fixtures[2], status: 'review'}), null);
  assert.equal(overlayProjection({...fixtures[2], moderation: 'held'}), null);
  assert.equal(overlayProjection({...fixtures[2], kind: 'confession'}), null);
  assert.deepEqual(Object.keys(overlayProjection(fixtures[2])).sort(),
    ['answer', 'id', 'text']);
});

test('share export rejects whitespace-only question or answer', () => {
  assert.equal(canExportAnswer({...fixtures[0], text: '   '}), false);
  assert.equal(canExportAnswer({...fixtures[0], answer: '  '}), false);
  assert.equal(canExportAnswer({...fixtures[0], answer: 42}), false);
});

test('lab admin approving a report never publishes a private confession', async () => {
  const a = lab('member');
  await req(a, 'POST', '/reports', {targetId: 'in-2', reason: 'harassment'});
  a.signIn({eighteen: true, role: 'admin'});
  const rep = (await req(a, 'GET', '/admin/reports')).items
    .find(r => r.targetId === 'in-2');
  assert.equal(rep.kind, 'report');
  await req(a, 'POST', '/admin/reports/' + rep.id + '/decision',
    {decision: 'approve', note: 'synthetic review'});
  a.signIn({eighteen: true});
  assert.ok(!(await req(a, 'GET', '/feed')).items.some(q => q.id === 'in-2'));
  assert.deepEqual((await req(a, 'GET', '/profiles/nour-demo')).posts, []);
});

test('lab third party cannot report someone else private question', async () => {
  const a = lab('member');
  const sent = await req(a, 'POST', '/questions',
    {recipientUsername: 'salma-demo', kind: 'confession', text: 'مصارحة خاصة',
     anonymous: true, visibility: 'private', consentToPublic: false});
  await assert.rejects(
    req(a, 'POST', '/reports', {targetId: sent.item.id, reason: 'spam'}),
    /invalid_report/);
});

test('lab failed submissions do not consume the daily cap or burn the key', async () => {
  const a = lab('member');
  const good = {recipientUsername: 'salma-demo', kind: 'question',
    text: 'Fictional question', anonymous: true, visibility: 'private',
    consentToPublic: false};
  await assert.rejects(req(a, 'POST', '/questions',
    {...good, kind: 'confession', visibility: 'public', consentToPublic: true},
    'retry-key'), /confession_private/);
  assert.ok((await req(a, 'POST', '/questions', good, 'retry-key')).item.id);
  await req(a, 'POST', '/questions', good);
  await req(a, 'POST', '/questions', good);
  await assert.rejects(req(a, 'POST', '/questions', good), /rate_limited/);
});

test('lab double moderation decision is rejected and content unchanged', async () => {
  const a = lab('admin');
  const first = (await req(a, 'GET', '/admin/reports')).items[0];
  await req(a, 'POST', '/admin/reports/' + first.id + '/decision',
    {decision: 'dismiss', note: 'synthetic review'});
  await assert.rejects(req(a, 'POST', '/admin/reports/' + first.id + '/decision',
    {decision: 'hide', note: 'second decision'}), /invalid/);
  assert.ok((await req(a, 'GET', '/feed')).items.some(q => q.id === 'feed-2'));
});

test('lab publication rejection hides the question and blocks re-publish', async () => {
  const a = lab('member');
  await req(a, 'POST', '/questions/in-1/publish',
    {answer: 'Synthetic answer', confirmPublic: true});
  a.signIn({eighteen: true, role: 'admin'});
  const pub = (await req(a, 'GET', '/admin/reports')).items
    .find(r => r.kind === 'publication');
  await req(a, 'POST', '/admin/reports/' + pub.id + '/decision',
    {decision: 'reject', note: 'synthetic review'});
  a.signIn({eighteen: true});
  assert.ok(!(await req(a, 'GET', '/inbox')).items.some(q => q.id === 'in-1'));
  assert.deepEqual((await req(a, 'GET', '/profiles/nour-demo')).posts, []);
  await assert.rejects(req(a, 'POST', '/questions/in-1/publish',
    {answer: 'Second attempt', confirmPublic: true}), /publish_forbidden/);
});
