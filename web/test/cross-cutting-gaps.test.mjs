// Cross-cutting gaps (lane G): age-gate revocation, consent/identity type
// confusion, private/public separation in projections, and guest transport
// capability handling. Synthetic data only; no network (fetch is stubbed).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {composeHint} from '../src/compose.mjs';
import {canGuestSend, guestClient, guestPayload, stableDraft, validUsername}
  from '../src/guest.mjs';
import {createLab, fixtures} from '../src/lab.mjs';
import {canExportAnswer, creatorState, isPublicPermitted, splitInbox}
  from '../src/share.mjs';

const req = (a, m, p, b = {}, key = crypto.randomUUID()) =>
  a.request(m, '/v1' + p, b, key);

test('compose hint treats truthy non-boolean consent as missing consent', () => {
  const base = {text: 'x', kind: 'question', visibility: 'public', anonymous: true};
  for (const consent of [1, 'true', 'yes', {}, []]) {
    assert.equal(composeHint({...base, consent}), 'consent');
  }
  assert.equal(composeHint({...base, consent: true}), null);
  // Identity is a choice, not a truthiness check: named (false) is chosen,
  // only an unmade choice (null/undefined) blocks, and it blocks first.
  assert.equal(composeHint({...base, consent: true, anonymous: false}), null);
  assert.equal(composeHint({text: '', kind: 'question', visibility: 'public',
    consent: false, anonymous: undefined}), 'identity');
  // An event binding forces the public path even for a confession draft.
  assert.equal(composeHint({text: 'x', kind: 'confession',
    visibility: 'private', anonymous: true, eventId: 'e1'}), 'eventPublic');
  assert.equal(composeHint(), 'identity');
  // composeHint(null) currently throws (default only covers undefined);
  // deliberately not locked in here - see lane G remains.
});

test('guest payload cannot be made named or mass-assigned into public state', () => {
  const payload = guestPayload({
    text: '  سؤال تجريبي  ', kind: 'question', visibility: 'private',
    consent: false, anonymous: false, senderId: 'someone', sender: {username: 'x'},
    status: 'published', moderation: 'approved', eventId: 'e1', id: 'q1',
  });
  assert.deepEqual(payload, {text: 'سؤال تجريبي', kind: 'question',
    visibility: 'private', anonymous: true, consentToPublic: false});
  // Kind/visibility are exact enums, not case-insensitive or truthy.
  for (const patch of [{kind: 'Question'}, {kind: 'confession '},
                       {visibility: 'Public'}, {visibility: 'PUBLIC'},
                       {visibility: true}, {kind: null}]) {
    assert.equal(guestPayload({text: 'x', kind: 'question',
      visibility: 'private', consent: false, ...patch}), null, JSON.stringify(patch));
  }
  // Private/confession consent is normalised away, never carried through.
  assert.equal(guestPayload({text: 'x', kind: 'confession',
    visibility: 'private', consent: 1}).consentToPublic, false);
  assert.equal(guestPayload({text: 'x', kind: 'question',
    visibility: 'public', consent: 1}), null);
});

test('guest eligibility flags and usernames reject type confusion', () => {
  const ok = {allowGuest: true, allowAnonymous: true, acceptQuestions: true};
  assert.equal(canGuestSend(ok), true);
  for (const k of Object.keys(ok)) {
    for (const v of [1, 'true', 'yes', {}, undefined, null]) {
      assert.equal(canGuestSend({...ok, [k]: v}), false, `${k}=${String(v)}`);
    }
  }
  assert.equal(canGuestSend(null), false);
  assert.equal(canGuestSend(undefined), false);
  assert.equal(validUsername('abc'), true);
  assert.equal(validUsername('a'.repeat(24)), true);
  // Non-string inputs are deliberately not asserted: RegExp.test coerces
  // them, so validUsername(null/undefined/123/['creator']) currently
  // returns true. Known defect for the web lane, not locked in here.
  for (const bad of ['ab', 'a'.repeat(25), 'Upper', 'a-b', 'a b', 'a.b',
                     '', 42, {}]) {
    assert.equal(validUsername(bad), false, String(bad));
  }
});

test('guest client token cannot be overridden and sends no credentials', async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push([String(url), init]);
    return {ok: true, json: async () => ({id: 'q1', status: 'pending'})};
  };
  try {
    const c = guestClient('http://127.0.0.1:8182/');
    await c.send('creator', 'real-guest-token',
      {text: 'x', kind: 'question', visibility: 'private', anonymous: true,
       consentToPublic: false, guestToken: 'attacker-token'}, 'send-key-01');
    const [url, init] = calls[0];
    assert.equal(url, 'http://127.0.0.1:8182/v1/guest/creator');
    assert.equal(JSON.parse(init.body).guestToken, 'real-guest-token');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.referrerPolicy, 'no-referrer');
    assert.equal(init.headers.Authorization, undefined);
    assert.equal(init.headers['Idempotency-Key'], 'send-key-01');
    // Challenge carries exactly the adult proof, nothing else.
    await c.challenge('creator', 'adult-proof', 'challenge-key-01');
    assert.deepEqual(JSON.parse(calls[1][1].body), {adultProof: 'adult-proof'});
    assert.equal(calls[1][0], 'http://127.0.0.1:8182/v1/guest/creator/challenge');
    // Invalid usernames are rejected before any fetch, on every route.
    for (const attempt of [() => c.challenge('../admin', 'p', 'k'),
                           () => c.profile('Bad Name'),
                           () => c.send('a/b', 't', {}, 'k')]) {
      await assert.rejects(async () => attempt(), /invalid_profile/);
    }
    assert.equal(calls.length, 2);
  } finally { globalThis.fetch = original; }
});

test('guest client surfaces nested error codes without inventing success', async () => {
  const original = globalThis.fetch;
  const c = guestClient('http://127.0.0.1:8182/');
  try {
    globalThis.fetch = async () => ({ok: false, status: 403,
      json: async () => ({error: {code: 'adult_and_rules_required'}})});
    await assert.rejects(c.receipt('A'.repeat(43)),
      e => e.code === 'adult_and_rules_required' && e.status === 403);
    globalThis.fetch = async () => ({ok: false, status: 500,
      json: async () => ({})});
    await assert.rejects(c.receipt('A'.repeat(43)),
      e => e.code === 'request_failed' && e.status === 500);
  } finally { globalThis.fetch = original; }
});

test('lab age gate rejects truthy sign-in and sign-out revokes every private surface', async () => {
  const a = createLab();
  for (const eighteen of [1, 'true', 'yes', undefined, null]) {
    assert.throws(() => a.signIn({eighteen}), /adult_required/);
  }
  await assert.rejects(req(a, 'GET', '/feed'), /adult_required/);
  a.signIn({eighteen: true});
  assert.ok((await req(a, 'GET', '/inbox')).items.length > 0);
  a.signOut();
  for (const path of ['/me', '/feed', '/inbox', '/discover',
                      '/creator/events', '/admin/reports', '/admin/config']) {
    await assert.rejects(req(a, 'GET', path), /adult_required/, path);
  }
  await assert.rejects(req(a, 'POST', '/questions',
    {recipientUsername: 'salma-demo', kind: 'question', text: 'x',
     anonymous: true, visibility: 'private', consentToPublic: false}),
    /adult_required/);
  // Signed-out profile reads expose only published public answers: the
  // private inbox fixtures never appear as profile posts.
  assert.deepEqual((await req(a, 'GET', '/profiles/nour-demo')).posts, []);
  const salma = await req(a, 'GET', '/profiles/salma-demo');
  assert.deepEqual(salma.posts.map(q => q.id), ['feed-1']);
  assert.equal(salma.posts[0].sender, null);
});

test('lab reported published answer leaves profile posts, not only the feed', async () => {
  const a = createLab();
  a.signIn({eighteen: true});
  assert.deepEqual(
    (await req(a, 'GET', '/profiles/salma-demo')).posts.map(q => q.id),
    ['feed-1']);
  await req(a, 'POST', '/reports', {targetId: 'feed-1', reason: 'privacy'});
  assert.deepEqual((await req(a, 'GET', '/profiles/salma-demo')).posts, []);
  assert.ok(!(await req(a, 'GET', '/feed')).items.some(q => q.id === 'feed-1'));
  // A private confession submitted to another profile is invisible in that
  // profile's posts and cannot be reported by its own author as a third party.
  const sent = await req(a, 'POST', '/questions',
    {recipientUsername: 'salma-demo', kind: 'confession', text: 'مصارحة خاصة',
     anonymous: true, visibility: 'private', consentToPublic: false});
  assert.deepEqual((await req(a, 'GET', '/profiles/salma-demo')).posts, []);
  await assert.rejects(
    req(a, 'POST', '/reports', {targetId: sent.item.id, reason: 'spam'}),
    /invalid_report/);
});

test('public projections reject type-confused consent and casing', () => {
  const published = fixtures[0];
  assert.equal(isPublicPermitted(published), true);
  for (const patch of [{consentToPublic: 1}, {consentToPublic: 'true'},
                       {visibility: 'Public'}, {kind: 'Question'},
                       {kind: 'confession', consentToPublic: true}]) {
    assert.equal(isPublicPermitted({...published, ...patch}), false,
      JSON.stringify(patch));
    assert.equal(canExportAnswer({...published, ...patch}), false,
      JSON.stringify(patch));
  }
  for (const patch of [{status: 'Published'}, {moderation: 'Approved'},
                       {status: 'review'}, {moderation: 'screened'}]) {
    assert.equal(canExportAnswer({...published, ...patch}), false,
      JSON.stringify(patch));
  }
  assert.equal(isPublicPermitted(null), false);
  assert.equal(canExportAnswer(undefined), false);
  // Anything not explicitly public-permitted lands in the private section,
  // including malformed rows: fail-closed, never public by default.
  const groups = splitInbox([published, {...published, id: 'x', consentToPublic: 1},
                             null, fixtures[3]]);
  assert.deepEqual(groups.public.map(q => q.id), [published.id]);
  assert.equal(groups.private.length, 3);
  // Creator state honours the selectedId spelling used by the HTTP API.
  assert.equal(creatorState({id: '1'}, {selectedId: '1'}), 'published');
  assert.equal(creatorState({id: '1'}, {selectedId: '2'}), 'pending');
});

test('changing consent or visibility mints a new idempotency key', () => {
  const ref = {current: null};
  let i = 0;
  const gen = () => String(++i);
  const priv = {text: 'x', kind: 'question', visibility: 'private',
                anonymous: true, consentToPublic: false};
  assert.equal(stableDraft(ref, priv, gen), '1');
  assert.equal(stableDraft(ref, {...priv}, gen), '1'); // retry reuses
  // Flipping to public with consent is a different submission, not a retry
  // of the private one, and must not replay under the private key.
  assert.equal(stableDraft(ref, {...priv, visibility: 'public',
    consentToPublic: true}, gen), '2');
  assert.equal(stableDraft(ref, {...priv, kind: 'confession'}, gen), '3');
  assert.equal(stableDraft(ref, {confirmation: 'DELETE_MESSAGE'}, gen), '4');
  assert.equal(stableDraft(ref, {confirmation: 'DELETE_MESSAGE'}, gen), '4');
});
