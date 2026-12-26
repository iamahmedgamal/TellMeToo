import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLab} from '../src/lab.mjs';
import {
  POLL_RESULTS_MIN, validatePollInput, pollResultsVisible, pollPercent,
  nextObsDelay, obsCleanUrl, eventStatus, OBS_POLL_BASE_MS, OBS_POLL_MAX_MS,
} from '../src/creator.mjs';
import {PROMPT_PACKS} from '../src/prompts.mjs';
import {CARD_SIZES, renderCard, shareCard} from '../src/share.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const main = read('src/main.jsx'), ux = read('src/ux.jsx'), guest = read('src/guest.jsx'),
  creatorUi = read('src/creator.jsx'), theme = read('src/theme.css');
const lab = role => { const a = createLab(); a.signIn({eighteen: true, role}); return a; };
const req = (a, m, p, b = {}) => a.request(m, '/v1' + p, b, crypto.randomUUID());
async function creatorWithRoom() {
  const a = lab('admin');
  await req(a, 'PATCH', '/admin/config', {creatorEnabled: true});
  a.signIn({eighteen: true, role: 'creator'});
  return a;
}

test('poll input: 2-4 distinct non-empty options and a real question', () => {
  assert.equal(validatePollInput({question: 'أ ولا ب؟', options: ['أ', 'ب']}), null);
  assert.equal(validatePollInput({question: 'أ؟', options: ['أ', 'ب', 'ج', 'د']}), null);
  assert.equal(validatePollInput({question: 'أ؟', options: ['أ']}), 'invalid_poll_options');
  assert.equal(validatePollInput({question: 'أ؟', options: ['أ', 'ب', 'ج', 'د', 'ه']}), 'invalid_poll_options');
  assert.equal(validatePollInput({question: 'أ؟', options: ['أ', ' أ ']}), 'duplicate_poll_option');
  assert.equal(validatePollInput({question: 'أ؟', options: ['أ', '  ']}), 'invalid_poll_options');
  assert.equal(validatePollInput({question: ' ', options: ['أ', 'ب']}), 'invalid_poll_question');
  assert.equal(validatePollInput({question: 'أ؟', options: ['أ', 2]}), 'invalid_poll_options');
  assert.equal(validatePollInput(null), 'invalid_poll');
});

test('results threshold: hidden below 5 votes, shown at 5 or when closed', () => {
  assert.equal(POLL_RESULTS_MIN, 5);
  assert.equal(pollResultsVisible({status: 'open', totalVotes: 4}), false);
  assert.equal(pollResultsVisible({status: 'open', totalVotes: 5}), true);
  assert.equal(pollResultsVisible({status: 'closed', totalVotes: 0}), true);
  assert.equal(pollPercent(1, 3), 33.3);
  assert.equal(pollPercent(0, 0), 0);
});

test('lab polls: create, vote once, breakdown withheld in the payload until close', async () => {
  const a = lab('creator');
  const seeded = (await req(a, 'GET', '/creator/polls')).items;
  assert.equal(seeded.length, 1);
  assert.equal(seeded[0].resultsVisible, true, 'seed poll already has 6 votes');
  assert.deepEqual(seeded[0].options.map(o => o.votes), [4, 2]);

  const {poll} = await req(a, 'POST', '/creator/polls', {question: 'نتكلم عن إيه؟', options: ['شغل', 'حكايات', 'أسئلة خفيفة']});
  assert.equal(poll.status, 'open');
  assert.equal(poll.totalVotes, 0);
  assert.ok(poll.options.every(o => o.votes === null && o.percent === null), 'no breakdown leaks early');

  const voted = (await req(a, 'POST', '/polls/' + poll.id + '/vote', {optionId: poll.options[1].id})).poll;
  assert.equal(voted.totalVotes, 1);
  assert.equal(voted.myVoteOptionId, poll.options[1].id);
  assert.ok(voted.options.every(o => o.votes === null), 'still hidden at 1 vote');

  // Same choice again is a no-op; changing it is refused, not double-counted.
  const again = (await req(a, 'POST', '/polls/' + poll.id + '/vote', {optionId: poll.options[1].id})).poll;
  assert.equal(again.totalVotes, 1);
  await assert.rejects(req(a, 'POST', '/polls/' + poll.id + '/vote', {optionId: poll.options[0].id}), /already_voted/);
  await assert.rejects(req(a, 'POST', '/polls/' + poll.id + '/vote', {optionId: 'nope'}), /invalid_option/);
  await assert.rejects(req(a, 'POST', '/polls/nope/vote', {optionId: poll.options[0].id}), /not_found/);

  const closed = (await req(a, 'POST', '/creator/polls/' + poll.id + '/close')).poll;
  assert.equal(closed.status, 'closed');
  assert.equal(closed.resultsVisible, true);
  assert.deepEqual(closed.options.map(o => o.votes), [0, 1, 0]);
  assert.deepEqual(closed.options.map(o => o.percent), [0, 100, 0]);
  const reclosed = (await req(a, 'POST', '/creator/polls/' + poll.id + '/close')).poll;
  assert.equal(reclosed.status, 'closed', 'close is idempotent');
  await assert.rejects(req(a, 'POST', '/polls/' + poll.id + '/vote', {optionId: poll.options[0].id}), /poll_closed/);
});

test('lab polls: only creators create/list/close; members may vote', async () => {
  const a = lab('member');
  await assert.rejects(req(a, 'GET', '/creator/polls'), /forbidden/);
  await assert.rejects(req(a, 'POST', '/creator/polls', {question: 'س؟', options: ['أ', 'ب']}), /forbidden/);
  await assert.rejects(req(a, 'POST', '/creator/polls/poll-demo-1/close'), /forbidden/);
  const voted = (await req(a, 'POST', '/polls/poll-demo-1/vote', {optionId: 'poll-demo-1-a'})).poll;
  assert.equal(voted.totalVotes, 7);
  const guest = createLab();
  await assert.rejects(req(guest, 'POST', '/polls/poll-demo-1/vote', {optionId: 'poll-demo-1-a'}), /adult_required/);
});

test('creator stats are honest counts derived from actual state', async () => {
  const a = lab('creator');
  assert.deepEqual((await req(a, 'GET', '/creator/stats')).stats, {
    messagesWithYou: 3, publishableQuestions: 1, publishedAnswers: 0,
    heartsReceived: 0, sessionsCreated: 0, pollsCreated: 1, openPolls: 1, pollVotes: 6,
  });
  await req(a, 'POST', '/polls/poll-demo-1/vote', {optionId: 'poll-demo-1-b'});
  const {poll} = await req(a, 'POST', '/creator/polls', {question: 'س؟', options: ['أ', 'ب']});
  await req(a, 'POST', '/creator/polls/' + poll.id + '/close');
  await req(a, 'POST', '/questions/in-3/reject', {});
  const stats = (await req(a, 'GET', '/creator/stats')).stats;
  assert.equal(stats.pollVotes, 7);
  assert.equal(stats.pollsCreated, 2);
  assert.equal(stats.openPolls, 1);
  assert.equal(stats.messagesWithYou, 2, 'rejected message no longer counts as with you');
  const member = lab('member');
  await assert.rejects(req(member, 'GET', '/creator/stats'), /forbidden/);
});

test('scheduled session: opens-at is stored, queue and OBS stay shut until then', async () => {
  const a = await creatorWithRoom();
  const startsAt = new Date(Date.now() + 3600_000).toISOString();
  const endsAt = new Date(Date.now() + 7200_000).toISOString();
  const {event} = await req(a, 'POST', '/creator/events', {title: 'جلسة بكرة', startsAt, endsAt});
  assert.equal(event.status, 'scheduled');
  assert.equal(event.active, false);
  assert.equal(event.startsAt, startsAt);
  assert.equal(eventStatus(event), 'scheduled');
  assert.equal(eventStatus(event, Date.parse(startsAt) + 1), 'open');
  assert.equal(eventStatus(event, Date.parse(endsAt) + 1), 'ended', 'close time really closes it');

  const queue = await req(a, 'GET', '/creator/events/' + event.id + '/queue');
  assert.deepEqual(queue.items, [], 'no queue before it opens');
  const obs = await req(a, 'GET', '/obs/' + event.publicSlug);
  assert.deepEqual(
    {active: obs.active, status: obs.status, startsAt: obs.startsAt, item: obs.item},
    {active: false, status: 'scheduled', startsAt, item: null},
  );
  await assert.rejects(
    req(a, 'POST', '/creator/events/' + event.id + '/questions/in-1/decision', {decision: 'approve'}),
    /forbidden/, 'no decisions before it opens');

  await assert.rejects(req(a, 'POST', '/creator/events', {title: 'x', startsAt, endsAt: startsAt}), /invalid_schedule/);
  await assert.rejects(req(a, 'POST', '/creator/events', {title: 'x', startsAt: 'not-a-date'}), /invalid_schedule/);
  await assert.rejects(req(a, 'POST', '/creator/events', {title: 'x', endsAt: new Date(Date.now() - 1000).toISOString()}), /invalid_schedule/);

  const now = (await req(a, 'POST', '/creator/events', {title: 'دلوقتي'})).event;
  assert.equal(now.status, 'open', 'no schedule still opens immediately');
  assert.equal(now.startsAt, null);
});

test('OBS clean mode: backoff, clean URL, transparent and free of lab chrome', () => {
  assert.equal(nextObsDelay(0, true), OBS_POLL_BASE_MS);
  assert.equal(nextObsDelay(OBS_POLL_BASE_MS, false), OBS_POLL_BASE_MS * 2);
  assert.equal(nextObsDelay(OBS_POLL_MAX_MS, false), OBS_POLL_MAX_MS, 'backoff is capped');
  assert.equal(nextObsDelay(OBS_POLL_MAX_MS, true), OBS_POLL_BASE_MS, 'success resets');
  assert.equal(obsCleanUrl('https://example.test', 'slug 1'), 'https://example.test/obs/slug%201?obs=1');
  assert.equal(obsCleanUrl('https://example.test', 's', true), 'https://example.test/obs/s?obs=1&api=local');

  const clean = creatorUi.slice(creatorUi.indexOf('export function ObsClean'));
  assert.ok(!clean.includes('t.lab') && !clean.includes('تجربة داخلية'), 'no lab label on the stream source');
  assert.ok(!/<button/.test(clean), 'no refresh (or any) button in clean mode');
  assert.ok(clean.includes('nextObsDelay'), 'auto-refresh uses backoff');
  assert.ok(clean.includes('الأسئلة هتفتح'), 'scheduled opens-at copy in clean mode');
  assert.ok(theme.includes('html.obs-clean-mode') && theme.includes('background:transparent!important'));
  assert.ok(main.includes("get('obs')==='1'"), 'clean mode is ?obs=1');
  assert.ok(main.includes('انسخ رابط OBS') && main.includes('Copy OBS link'), 'copy OBS URL in creator page');
  assert.ok(main.includes('copyObsUrl(detail)'), 'copy clean OBS URL from preview too');
});

test('prompt packs: original kind prompts, labelled, in compose and invitation', () => {
  assert.ok(PROMPT_PACKS.length >= 3);
  const ar = PROMPT_PACKS.flatMap(p => p.prompts.ar);
  const en = PROMPT_PACKS.flatMap(p => p.prompts.en);
  assert.equal(new Set(ar).size, ar.length, 'Arabic prompts are distinct');
  assert.equal(ar.length, en.length);
  assert.ok(ar.every(p => [...p].length <= 120), 'every prompt fits the invitation card');
  assert.ok(PROMPT_PACKS.every(p => p.label.ar && p.label.en));
  assert.ok(ux.includes('اقتراح من TellMeToo') && ux.includes('A suggestion from TellMeToo'),
    'labelled as a TellMeToo suggestion, never as a person');
  assert.ok(main.includes('<PromptSuggestions') && guest.includes('<PromptSuggestions'),
    'packs in member and guest compose');
  assert.ok(ux.includes('onPick={setPrompt}'), 'packs in the invitation card');
});

function fakeCanvas() {
  const ctx = {
    measureText: s => ({width: [...String(s)].length * 18}),
    fillRect() {}, fillText() {}, save() {}, restore() {}, translate() {},
    scale() {}, fill() {}, stroke() {}, beginPath() {}, arc() {}, setLineDash() {},
  };
  return {width: 0, height: 0, getContext: () => ctx};
}

test('share card: square 1:1 renders for invitation and answer', () => {
  assert.deepEqual(CARD_SIZES.square, [1080, 1080]);
  globalThis.Path2D = class { constructor() {} };
  const invitation = renderCard(fakeCanvas(), {
    type: 'invitation', format: 'square', lang: 'ar', handle: '@nour', prompt: 'إيه حاجة نفسك تسألني عنها؟',
  });
  assert.deepEqual([invitation.width, invitation.height], [1080, 1080]);
  const answer = renderCard(fakeCanvas(), {
    type: 'answer', format: 'square', lang: 'en', handle: '@nour',
    question: 'What helps when you feel stuck?', answer: 'Start smaller than feels necessary.',
  });
  assert.deepEqual([answer.width, answer.height], [1080, 1080]);
  assert.ok(ux.includes("setFormat('square')") && ux.includes('1:1') && ux.includes('مربع'));
});

test('navigator.share: file first, link second, cancel is not a fallback', async () => {
  const calls = [];
  const fileNav = {
    canShare: d => Array.isArray(d.files),
    share: async d => { calls.push(d); },
  };
  assert.equal(await shareCard(fileNav, {file: {name: 'x.png'}, link: 'https://example.test/u/nour'}), 'shared');
  assert.ok(calls[0].files, 'PNG file is shared when supported');

  const linkNav = {share: async d => { calls.push(d); }};
  assert.equal(await shareCard(linkNav, {link: 'https://example.test/u/nour'}), 'shared');
  assert.equal(calls.at(-1).url, 'https://example.test/u/nour');

  assert.equal(await shareCard(null, {link: 'x'}), 'fallback');
  assert.equal(await shareCard({}, {link: 'x'}), 'fallback');
  const cancelNav = {share: async () => { throw Object.assign(Error('x'), {name: 'AbortError'}); }};
  assert.equal(await shareCard(cancelNav, {link: 'x'}), 'cancelled');
  const brokenNav = {share: async () => { throw Error('nope'); }};
  assert.equal(await shareCard(brokenNav, {link: 'x'}), 'fallback');
  assert.ok(ux.includes('shareCard(navigator') && ux.includes('المشاركة المباشرة مش متاحة هنا'),
    'UI falls back to download + copy link');
});

test('creator page wires polls, stats, schedule fields and opens-at copy', () => {
  for (const needle of [
    "req('GET','/v1/creator/polls')", "req('GET','/v1/creator/stats')",
    "req('POST','/v1/creator/polls',body)", "'/vote',{optionId}",
    "'/close',{})", '<CreatorPolls', '<CreatorStats',
    'type="datetime-local"', 'الأسئلة هتفتح', 'Questions open',
    'الأسئلة تفتح إمتى؟', 'Questions open at (optional)',
  ]) assert.ok(main.includes(needle), 'main.jsx missing: ' + needle);
  assert.ok(creatorUi.includes('النتيجة بتظهر بعد') && creatorUi.includes('Results appear after'));
  assert.ok(creatorUi.includes('أعداد حسابك الفعلية') && creatorUi.includes('no estimates'));
});
