// Creator-room rules shared by the lab fixture and the UI, so the numbers
// and thresholds a creator sees are the ones the (mock) API enforces.
//
// API contract (lab implements it; a real backend must match):
//   POST /v1/creator/polls            {question, options:[label, ...]}  2-4 options
//   GET  /v1/creator/polls            -> {items:[poll]}
//   POST /v1/creator/polls/{id}/close -> {poll}
//   POST /v1/polls/{id}/vote          {optionId} -> {poll}
//   GET  /v1/creator/stats            -> {stats:{...counts}}
// A poll DTO is {id, question, status:'open'|'closed', totalVotes,
// resultsVisible, myVoteOptionId, createdAt, closedAt,
// options:[{id, label, votes, percent}]}. While results are hidden,
// votes/percent are null in the DTO itself — the breakdown never leaves
// the API early, it is not merely hidden by CSS.
export const POLL_RESULTS_MIN = 5;
export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 4;

const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);

// Returns a stable error code, or null when the create-poll body is valid.
export function validatePollInput(body) {
  if (!plain(body)) return 'invalid_poll';
  if (Object.keys(body).some(k => !['question', 'options', 'idempotencyKey'].includes(k))) return 'invalid_poll';
  if (typeof body.question !== 'string' || !body.question.trim() || [...body.question.trim()].length > 140) return 'invalid_poll_question';
  if (!Array.isArray(body.options) || body.options.length < POLL_MIN_OPTIONS || body.options.length > POLL_MAX_OPTIONS) return 'invalid_poll_options';
  const labels = body.options.map(o => typeof o === 'string' ? o.trim() : '');
  if (labels.some(l => !l || [...l].length > 60)) return 'invalid_poll_options';
  const seen = new Set(labels.map(l => l.toLocaleLowerCase()));
  if (seen.size !== labels.length) return 'duplicate_poll_option';
  return null;
}

// Results show once at least POLL_RESULTS_MIN people voted, or as soon as
// the creator closes the poll — whichever comes first. Below that, a
// breakdown would let early voters be singled out.
export function pollResultsVisible(poll) {
  if (!plain(poll)) return false;
  return poll.status === 'closed' || (Number.isFinite(poll.totalVotes) && poll.totalVotes >= POLL_RESULTS_MIN);
}

export function pollPercent(votes, total) {
  if (!Number.isFinite(votes) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.round((votes / total) * 1000) / 10;
}

// OBS clean source (?obs=1): poll gently, back off on failure so a dead
// server is not hammered from a live stream, reset after a good fetch.
export const OBS_POLL_BASE_MS = 5000;
export const OBS_POLL_MAX_MS = 60000;
export function nextObsDelay(currentMs, ok) {
  if (ok) return OBS_POLL_BASE_MS;
  const current = Number.isFinite(currentMs) && currentMs > 0 ? currentMs : OBS_POLL_BASE_MS;
  return Math.min(current * 2, OBS_POLL_MAX_MS);
}

export function obsCleanUrl(origin, slug, httpMode = false) {
  return origin + '/obs/' + encodeURIComponent(slug) + '?obs=1' + (httpMode ? '&api=local' : '');
}

// A session is scheduled until its start time, then open, then ended.
// Events without a start time open immediately (the original behaviour).
export function eventStatus(event, nowMs = Date.now()) {
  if (!plain(event)) return 'ended';
  if (event.ended === true || event.status === 'ended' || event.status === 'closed') return 'ended';
  const ends = typeof event.endsAt === 'string' ? Date.parse(event.endsAt) : NaN;
  if (Number.isFinite(ends) && ends <= nowMs) return 'ended';
  const starts = typeof event.startsAt === 'string' ? Date.parse(event.startsAt) : NaN;
  if (Number.isFinite(starts) && starts > nowMs) return 'scheduled';
  if (event.status === 'scheduled' && !Number.isFinite(starts)) return 'scheduled';
  return 'open';
}
