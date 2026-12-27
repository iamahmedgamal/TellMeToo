# Automations + in-app AI — TellMeToo (round 5, lane 7)

Ahmed's architecture principle (2026-12-27): work must run as
**automations/APIs, not agents at request time**. If Muse disappears, the app
and its automations keep running, and there is always **AI inside the
application** (a server-side API call the app makes itself), never an
external agent babysitting the queue.

Status: synthetic lab only, not a launch. Everything below is fail-closed
behind the existing lab gates, costs nothing by default (AI off until an
operator enables a free-tier key), and never touches production, accounts,
money or secrets in the repo. No new migration: counters reuse `audit` +
`usage`, escalation reuses `cases.priority` (`high|normal` only). (Migration
`0007` was later used by round-6 polls/event-window, unrelated to cron.)

## What runs by itself

Worker: `scheduled()` Cron Trigger handler in `worker-d1/worker.mjs`
(`runScheduledAutomations`). Python mirror: `backend/automations.py` CLI
entrypoint for cron/systemd-timer, sharing the AI contract in
`backend/ai_triage.py`. Both run the same jobs, each isolated (one job
failing is counted in `jobErrors` and never blocks the others), idempotent
(rerunning immediately changes nothing), and bounded-batch:

| Job | What it does | Bounds |
|---|---|---|
| Health / self-check | Config pause switches, open/high case counts, oldest open age, overdue-high count | reads only |
| Retention sweep | Deletes expired idempotency receipts (7 d), guest receipts, used guest tokens, week-old usage counters, expired synthetic tokens | `QNA_CRON_BATCH` rows/table/run (default 200, hard cap 500) |
| AI/rule triage backlog | Oldest normal moderation cases: deterministic rules always, provider AI only if enabled; **escalates priority only** | `QNA_CRON_AI_BATCH` cases/run (default 10, hard cap 10 — Workers Free 50-subrequest limit) |
| Queue ageing | Normal cases open longer than `QNA_CRON_ESCALATE_AFTER_SECONDS` (default 24 h) become `high` so a human sees them first | same batch cap |
| Audit counters | One `audit` row per real run, actor `automation`, action `cron_run`, target `cron:v1:ret=…,aged=…,aiEsc=…,crisis=…,open=…,high=…,overdue=…,err=…` | no text, no ids |

Deliberately **not** swept: moderation cases, audit, blocks — safety records
with no lab retention period decided yet (same stance as the in-request
`purgeExpired`). The cron writes are idempotent predicates and do not bump
the fetch revision, so a cron tick cannot 409 an in-flight user mutation.

Dry-run/lab gate: without `QNA_LOCAL_SYNTHETIC_ONLY=explicit-local-test`
(Worker) / `TELLMETOO_AUTOMATIONS=explicit-lab` (Python) nothing runs at
all. `QNA_CRON_DRY_RUN=1` / `--dry-run` counts only — no writes, no audit
row, and **no provider quota spent**.

## AI inside the app (triage only, human decides)

`aiTriage` (Worker) / `ai_triage` (Python): provider-agnostic,
OpenAI-compatible chat-completions shape (the shape free tiers such as
Groq / OpenRouter / Gemini-compat expose — operator picks, see checklist).
Server-side only; the key is read from the `AI_TRIAGE_API_KEY` **secret env
var**, never sent to a client, never committed.

Hard rules enforced in code and tests:

- Output is queue **priority + labels for a human reviewer** only
  (`humanReviewRequired:true`). It can only *raise* priority, never lower a
  deterministic rule hit, never publish, never close/approve a case, never
  change visibility. Private can never become public here
  (`autoPublish:false`, `visibilityChange:null`, `decision:null` — whatever
  the provider returns, including invalid labels/priorities, which are
  rejected into the fallback).
- **Deterministic fallback**: AI disabled, unconfigured, bad URL, budget
  exhausted, HTTP error/429, timeout, or invalid response ⇒ rule-based
  triage (existing lexical `triage()` + crisis/spam labels). The queue works
  at zero cost with no key at all.
- **PII minimisation**: only redacted, ≤500-char text is sent — links,
  emails, phone-like digit runs and @handles become `[link]`/`[email]`/
  `[phone]`/`[handle]` tokens; no ids, no sender/recipient.
- **Private stays local by default**: private-visibility text is *not* sent
  to an external provider (rules still run on it locally) unless the
  operator explicitly sets `AI_TRIAGE_INCLUDE_PRIVATE=1`. That opt-in is an
  Ahmed privacy decision, not a default.
- **Crisis routing**: crisis phrases (AR/EN) or a provider `crisis` label ⇒
  high priority for a human + resources copy (AR/EN) carrying the verified
  global directory (`globalDirectory`: Find A Helpline
  https://findahelpline.com/ , IASP partner, 150+ countries, checked
  2026-12-27). No local hotline number is invented in code:
  `verifiedLocalContacts:null` until Ahmed/operator inserts verified local
  crisis contacts for pilot jurisdictions before any launch.
- **Cost caps**: `AI_TRIAGE_DAILY_LIMIT` provider calls/day (default 200,
  hard cap 1000, counted in the `usage` table *before* the call so failures
  also count), timeout `AI_TRIAGE_TIMEOUT_MS` (default 3000, hard cap
  5000), `max_tokens:120`, temperature 0, one case per call, no retries.

## Deployment example (staging, operator-owned; not deployable as-is)

```jsonc
// wrangler.jsonc — copy the shape into the private staging config only.
// Keep workers_dev/preview_urls false and the deny-all posture of
// docs/wrangler-staging.example.jsonc until Ahmed authorises a staging
// Worker deploy as its own step.
{
  "triggers": { "crons": ["0 * * * *"] },          // hourly; enough for 24h ageing
  "vars": {
    "QNA_LOCAL_SYNTHETIC_ONLY": "explicit-local-test",
    "QNA_CRON_BATCH": "200",
    "QNA_CRON_AI_BATCH": "10",
    "AI_TRIAGE_ENABLED": "0",                      // flip to "1" only with a key set
    "AI_TRIAGE_URL": "https://<free-tier-provider>/v1/chat/completions",
    "AI_TRIAGE_MODEL": "<free-tier-model>",
    "AI_TRIAGE_DAILY_LIMIT": "200"
    // AI_TRIAGE_INCLUDE_PRIVATE stays unset (private text stays local).
  }
  // Secrets are NOT vars: set them with the CLI, never commit them:
  //   wrangler secret put AI_TRIAGE_API_KEY
  //   wrangler secret put QNA_LOCAL_KEY
}
```

Python backend equivalent (any scheduler):

```cron
0 * * * *  TELLMETOO_AUTOMATIONS=explicit-lab QNA_LAB_KEY=<server-secret> \
  python3 backend/automations.py --db /path/to/lab.sqlite3 >> automations.log 2>&1
```

## Zero-cost guardrails

- AI off by default; rules-only mode costs nothing and is fully functional.
- Operator must choose a **free tier** and confirm its current quota/terms
  before enabling; this code assumes no specific provider quota. The local
  daily cap (default 200) is the real guardrail: set it *below* the free
  quota so the app can never drift into paid usage. On 429/quota the
  fallback takes over automatically — no retry storms, no bill.
- Cron hourly = ~720 runs/month, each bounded (≤500-row sweeps, ≤10 triage
  cases/provider calls per tick). Workers Free limits that bind here:
  5 Cron Triggers **per account** (shared with Ahmed's other apps — count
  existing triggers before adding TellMeToo's one), 50 subrequests and
  10ms CPU per invocation (measure CPU on staging; do not assume). Check
  current plan limits at staging time; nothing needs a paid plan by design.
- No paid anything is required: no new tables, no queues, no external
  monitoring. Health is the `cron_run` audit counters + admin overview.

## Ahmed / operator checklist (account steps only Ahmed can do)

1. Pick a free-tier AI provider + model; create the API key in *his*
   account. Confirm the free quota and the provider's data-retention terms
   (redacted public-queue text only, unless he opts private in).
2. Set secrets server-side only: `wrangler secret put AI_TRIAGE_API_KEY`
   (and `QNA_LOCAL_KEY`); never paste keys into chat/repo/client code.
3. Fill the private staging wrangler config from the example above
   (`AI_TRIAGE_URL`, `AI_TRIAGE_MODEL`, daily limit below free quota),
   keep `AI_TRIAGE_ENABLED=0` first, deploy to staging only when he
   authorises that step, run one dry-run tick
   (`QNA_CRON_DRY_RUN=1` / `wrangler dev --test-scheduled`), check the
   counters, then enable cron + flip `AI_TRIAGE_ENABLED=1`.
4. Decide: verified local crisis contacts (pilot jurisdictions) to replace
   `verifiedLocalContacts:null` (global Find A Helpline/IASP directory is
   already in code as fallback); whether private text may ever go to a
   provider (`AI_TRIAGE_INCLUDE_PRIVATE`); moderation roster/SLA that the
   ageing thresholds (24 h escalate / 4 h overdue-high) should match.
5. Watch the first days of `cron_run` audit counters (ret/aged/aiEsc/
   crisis/overdue/err) and provider usage vs the daily cap.

## Failure modes

| Failure | Behaviour |
|---|---|
| Lab gate closed / bindings missing | `skipped:'gate_closed'`, zero writes (fail-closed, like fetch 404) |
| One job throws (e.g. missing table) | Counted in `jobErrors`, other jobs + audit still run, `ok:false` |
| AI key missing/disabled/quota/429/timeout/garbage | Rule fallback per case, `fallbacks` counter, queue unaffected |
| Provider tries to lower priority / publish / relabel | Merge only raises; invariants fixed in code; invalid enum/labels rejected |
| Decrypt failure on a case body | That case counted in `ai.errors`, skipped, never escalated blind |
| Cron overlaps a user mutation | Idempotent predicates only; no revision bump, no 409 for the user |
| Backlog larger than batch | Oldest first, remainder next tick; ageing still escalates the oldest |
| Audit growth | 1 row/run (~720/month hourly); audit retention period still an open Ahmed decision |

## Proven / not proven

Proven on this tree (synthetic data, mocked provider, no network):
`worker-d1/test/automations.test.mjs` 12/12 (real migrations + real SQL via
a D1-shaped wrapper over `node:sqlite`; no miniflare on this VM) and
`backend/test_automations.py` 12/12, plus miniflare regression
`core.test.mjs` + `automations.test.mjs` 40/40 and `http-edges` 2/2
(full worker suite first failed on a full `/tmp` tmpfs from other lanes —
`SQLITE_FULL` in workerd — not on this code; rerun with `TMPDIR` on disk).
Not proven: real Cron Trigger firing on Cloudflare, a real provider
call/quota, the remaining miniflare files, staging behaviour. Those need Ahmed's
staging step above — they are not claimed here.
