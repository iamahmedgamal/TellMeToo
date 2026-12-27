# TellMeToo — staging gates checklist (owners + zero-cost routes)

Internal lab, tree `d871e33` (`muse/working`), re-verified 2026-12-27
(round 6 + staging-prep lane: migration blob IDs 0001-0008, schema counts
26 tables/13 indexes/1 trigger, code caps and TODO counts 11/16/14 checked
against the tree; hosted facts remain unverified). This is the
consolidated gate board for the staging blockers. It does not replace
[STAGING-SETUP.md](STAGING-SETUP.md) (operator sequence),
`../auth-verifier/STAGING-WIRING-CHECKLIST.md` (auth smoke matrix),
[PRODUCT-LAUNCH-CHECKLIST.md](PRODUCT-LAUNCH-CHECKLIST.md) (P0/P1 gates) or
[MODERATION-SAFETY-RUNBOOK.md](MODERATION-SAFETY-RUNBOOK.md) (queue workflow);
where they disagree, the stricter text wins and the disagreement is a stop.

**Nothing in this file authorises account creation, console changes, a
deploy, a public route, or spending.** Every remote step needs Ahmed's
explicit go for that exact step and resource; a go for one gate is not a go
for the next. Zero cost is a hard invariant: Firebase Spark $0, Cloudflare
Workers Free, no billing account attached anywhere, no paid API/plugin. If a
step turns out to need payment, stop and bring Ahmed the numbers — never
attach billing as incidental setup.

Owner key: **Ahmed** = only Ahmed can decide/supply it. **Muse** = Muse
prepares/builds/tests and brings evidence. **Both** = Muse prepares the
exact artefact, Ahmed approves before it touches a real resource or user.

## Gate board (all must pass before any real user)

| # | Gate | Owner | Pass evidence (on the launch-candidate tree) |
|---|------|-------|----------------------------------------------|
| 1 | Firebase + isolated staging wired | Both | §1 smoke matrix recorded; deny-all until authorised; no UID/email in any response |
| 2 | Real 18+ age proof (not a checkbox) | Ahmed decides, Muse builds | §2 mechanism recorded + gate test: no content access before it passes |
| 3 | Staffed human moderation | Ahmed staffs, Muse drills | §3 roster/hours privately recorded, hours published, pause drill dated |
| 4 | Cloudflare free-tier quota measured | Both | §4 dated dashboard readings + headroom at pilot caps; exhaustion = explicit 429/503 |
| 5 | Privacy / terms / deletion pages live | Both | §5 TODO count zero in published copies; stable URLs; deletion reachable without the app |
| 6 | Automations + in-app AI running zero-cost | Both | §5b dry-run + one real cron tick recorded; AI off or free-tier key as secret; crisis directory present |

A gate with no recorded evidence is open. Local test counts, an approved
brand, a merged branch, or silence from Ahmed are not evidence.

## 1. Firebase + staging (Spark $0, deny-all first)

Ahmed supplies (private channel only, never in repo/chat): confirmation the
Firebase project and the Cloudflare Worker/D1 are dedicated to TellMeToo
(never Rafeeq/another app), exact Android application ID, controlled website
origin, public project support email, and the controlled test Google
accounts. Muse must not invent or guess any of these, and must not register
apps/providers before they arrive.

1. [ ] **Both** — Preflight per STAGING-SETUP.md: Workers Free + Spark $0
   confirmed in dashboards, no billing attached, Worker deny-all/off
   (workers.dev OFF, previews OFF, no route/domain/trigger), source frozen
   at a named commit, migration blob IDs 0001–0008 match (STAGING-SETUP §1).
2. [ ] **Both** — Schema only, only if Ahmed authorises that exact step:
   apply migrations 0001–0008 exactly once via the official CLI, verify with
   `verify-staging-schema.sql` (26 app tables, 13 explicit indexes, 1
   trigger). 0003 is not idempotent; partial/error = stop, no blind rerun,
   no drop/recreate. Route stays OFF afterwards.
3. [ ] **Both** — Register Android/web apps in the dedicated Spark project
   (approved app ID/origin/support email, SHA-1/SHA-256 of the actual test
   build). Google sign-in only: no phone/SMS, no Identity Platform upgrade,
   no Firebase Storage/Functions/Firestore duplication. Authorised domains =
   exact approved origin (+ loopback for debug), no wildcards.
4. [ ] **Muse** — Wire clients + serving stack to the tested auth-verifier
   boundary: verify aud/iss/signature/expiry/provider, map provider identity
   → random internal ID, revocation cutoff, terms-version + age state,
   re-auth before export/deletion. Revocation cutoff (0006) and the 300s
   fresh-auth gate are wired in the synthetic fixture assembly, but the
   default Worker export injects no Firebase verifier and runs only behind
   the synthetic lab gate — a production entrypoint + identity mapping
   (replacing `firebase_fixture_identities`) is part of this item, not
   assumed done. Synthetic-token/fixture paths must be unreachable in
   staging and fail closed when config is missing.
4b. [ ] **Both** — Suspension-survives-deletion design: current deletion
   removes the account's `blocked_principals` row on both stacks, so
   delete→re-register escapes a suspension once real auth exists. Ahmed
   decides the provider-keyed tombstone (what is kept, how long, privacy
   wording); Muse implements + tests it before any real identity.
5. [ ] **Muse** — Run the auth smoke matrix with controlled test accounts
   (wrong aud/iss, expired, non-Google provider, suspended, JWKS outage
   fails closed) and the two-account staging script (STAGING-SETUP.md §7).
   Record pass/fail per line; never record tokens, UIDs, emails or message
   text.
6. [ ] **Ahmed** — Go/no-go on exposing staging to test identities. Teardown
   plan agreed before start: provider disabled, Worker back to deny-all,
   test data deleted, not kept "just in case".

Zero-cost route: Spark Auth (Google provider) + Workers Free/D1 as above.
Anything needing Blaze, SMS, Functions or a paid Cloudflare plan is out of
scope until Ahmed explicitly decides otherwise.

## 2. Age proof (18+ pilot; a checkbox is not proof)

Current state, honestly: the lab has an 18+ checkbox and a synthetic signed
guest proof. Neither is age assurance. No real user may enter on either.

1. [ ] **Ahmed** — Choose the mechanism. Zero-cost candidates Muse can
   evaluate on request (verify current terms/pricing at decision time; do
   not sign up for anything in this lane):
   - Platform age signals where available (e.g. store/OS age-band APIs):
     $0, no documents handled by us, but coverage/accuracy varies by
     country/device and may not exist for web guests.
   - A third-party age-verification provider's free tier, if one genuinely
     covers pilot volume at $0: strongest proof, but adds a processor,
     privacy-policy disclosure, and a hard stop when the free tier ends.
   - Manual document review by a named moderator: $0 in fees, highest
     privacy burden (we would hold ID images) — only with a written
     retention/deletion procedure; not recommended as the default.
   Rejected: self-declared birthdate/checkbox alone; inferring age from
   behaviour; paid sender/age reveals of any kind.
2. [ ] **Ahmed** — Under-18 discovery procedure: immediate close, delete,
   child-safety escalation, what (if anything) is preserved and for how
   long. No legal claim is made in these docs; jurisdiction duties are an
   Ahmed/operator decision with appropriate review.
3. [ ] **Muse** — Build the gate so no content (feed, inbox, guest send,
   OBS) is reachable before proof passes; guests included. Evidence: gate
   tests on the staging build + a negative test with an ineligible test
   identity. Age state is server-side; never trust a client-sent age flag.
4. [ ] **Both** — Copy AR+EN explaining what is checked, what is stored
   (ideally only an 18+ boolean + method + date, never the document), and
   the appeal route for a wrongly rejected adult.

## 3. Human moderation (staffed, or the pilot does not open)

Current state: runbook + queues exist in the lab; nobody is staffed.

1. [ ] **Ahmed** — Named roster (no shared admin account), coverage hours,
   on-call for public incidents, backlog threshold that triggers
   `publicationPaused`/`intakePaused`. Hours get published in the terms;
   never promise 24h monitoring that is not staffed. Minimum is **two**
   named moderators (independent-reviewer rule + second-person check make
   solo operation impossible); proposed triggers/targets are in the runbook
   §6 for Ahmed to confirm or change.
2. [ ] **Ahmed** — Child-safety contact + lawful reporting route for the
   operating jurisdiction, crisis resources (AR+EN), imminent-threat
   procedure, staff welfare/rotation, support/appeal channel (or an explicit
   no-appeal pilot statement). Evidence-preservation design must be decided
   before launch because today's deletion purges content and closes cases.
3. [ ] **Muse** — Rehearse on synthetic cases and date the drill:
   report → quarantine → decision → audit; publication pause clears OBS
   selections immediately; guest/intake pause keeps report/block/delete
   working on the safety budget; second-person check for `suspend` and
   child-safety cases (independent reviewer, no self-review).
4. [ ] **Both** — Decision-notice wording AR/EN, appeal handling, and the
   rule that a private confession can never become public/OBS content —
   moderation approval never overrides that boundary.

Zero-cost route: Ahmed + named volunteers/operator time; the product caps
(pilot limits in §4) are sized so a small roster can actually cover them.
If coverage cannot be staffed, the honest lever is smaller pilot caps or
paused intake — never unmoderated publication.

## 4. Cloudflare quota (shared free account; measure, don't assume)

Current state: local Worker/D1 only; hosted quota on the real shared
account is unmeasured. Quotas are shared across everything on that account,
so TellMeToo headroom depends on the other apps too.

1. [ ] **Both** — Read current Workers Free / D1 limits in the dashboard
   (official limits pages are linked in STAGING-SETUP.md §2) and record
   dated readings before any remote step. Confirm Free plan, no billing.
2. [ ] **Muse** — Load/abuse-test staging at pilot caps (prototype caps:
   ≤20 open review cases, ≤80 public submissions/day, ≤200 guest
   sends/day) and record headroom. Distributed abuse controls beyond
   per-isolate caps (edge rate limit / Turnstile or equivalent, zero-cost)
   must show explicit 429/503, with safety actions still working when the
   normal budget is exhausted.
3. [ ] **Muse** — Exhaustion behaviour is explicit everywhere: 429/503
   with honest copy, never fake success, never silent drops. Guest
   admission limits on; no unrestricted guest access.
4. [ ] **Ahmed** — Decide pilot cap numbers against measured headroom and
   moderation coverage (§3). Any paid upgrade is Ahmed's explicit decision
   with numbers in front of him, never incidental setup.

Zero-cost route: stay inside Workers Free + D1 free allowances by capping
the pilot, caching static web assets, and keeping per-request D1 work
bounded (indexes 0004/0005 exist for exactly this). If measured headroom
cannot cover the caps, shrink the caps — do not attach billing.

## 5. Privacy / terms / deletion pages (drafts today, live before users)

Current state: AR+EN drafts in this folder — `PRIVACY.md`,
`TERMS-18PLUS-PILOT.md`, `ACCOUNT-DELETION.md` — with 11/16/14 TODO markers
respectively, re-counted at `d871e33` (2026-12-27; unchanged). They are internal
drafts, not published policy. Round 5 honesty fixes already in the drafts:
source-digest usage counters disclosed, screenshot/copy outside the app
cannot be prevented (privacy §4 + terms §5, AR+EN), no absolute anonymity
promise, suspension-after-deletion gap stated instead of the previous
incorrect "block identifier remains".

1. [ ] **Ahmed** — Resolve every TODO: retention periods (cases/audit/
   tombstones, backup window), deletion immediate vs cancellable grace,
   re-authentication, out-of-app deletion channel, published support/
   privacy contact, governing law, policy-change notice, final wording.
2. [ ] **Muse** — Re-verify each published sentence against the serving
   stack's actual behaviour (export masking, safety caps, retention sweep,
   delete-scrubs-uid, guest receipt limits). A sentence the code cannot
   prove does not ship. TODO count in the published copies must be zero.
3. [ ] **Both** — Publish at stable URLs on the approved origin; deletion
   page reachable without installing the app or signing in (store
   requirement); AR + EN, real RTL/LTR, no mixed-language page. Appropriate
   review before publishing; these docs make no legal claim.
4. [ ] **Muse** — String-sweep the launch build for lab artefacts (lab
   copy, role switcher, localhost links, synthetic fixtures) and prove the
   published pages match the build a user actually gets.

Zero-cost route: static pages on the same free hosting as the web app; no
paid CMS, analytics or consent tooling that would contradict the policy.

## 5b. Automations + in-app AI (self-running, zero-cost; Ahmed key/cron go)

Current state: `scheduled()` cron handler + Python mirror exist and are
tested locally (retention sweep, queue ageing, AI/rule triage escalating
priority only, `cron_run` audit counters); nothing runs hosted. AI is off
by default and rules-only mode is fully functional at $0. Crisis copy now
carries the verified global directory (Find A Helpline, IASP partner,
150+ countries, checked 2026-12-27) as fallback; verified **local**
contacts for pilot jurisdictions are still Ahmed/operator-supplied.

1. [ ] **Ahmed** — Pick a free-tier AI provider/model or explicitly stay
   rules-only; if AI: create the key in his account, confirm free quota +
   data-retention terms, set it only via `wrangler secret put
   AI_TRIAGE_API_KEY`. Decide private-text-to-provider opt-in
   (`AI_TRIAGE_INCLUDE_PRIVATE`, default off = private stays local).
2. [ ] **Both** — Cron slot check on the shared Cloudflare account before
   adding anything: Workers Free allows 5 Cron Triggers **per account**
   (all apps combined; other Ahmed apps already use slots). TellMeToo
   needs exactly one hourly trigger (`0 * * * *`); if no slot is free,
   Ahmed decides what consolidates — never a second account, never paid.
3. [ ] **Muse** — Staging tick evidence: dry-run (`QNA_CRON_DRY_RUN=1`,
   counters only, no provider quota) then one real tick with a `cron_run`
   audit row, inside free limits (50 subrequests/invocation — AI batch is
   hard-capped at 10/tick in code for exactly this; 10ms CPU/invocation
   on Free must be measured on staging, not assumed).
4. [ ] **Ahmed** — Verified local crisis contacts per pilot jurisdiction +
   child-safety contact (gate 3); global directory alone does not close
   the local-contact item.

## 6. Quota / cost guardrails (code caps today; hosted limits unmeasured)

In-code daily caps (worker `BUDGET` and backend mirror each other; UTC
day): normal requests 6000 global / 160 per actor, unauthenticated public
reads 6000 global (`public_read`, isolated from normal), safety 1500
global / 500 per actor, public submissions 80, guest sends 200, guest
challenges 400 (10 per principal), review backlog 20 open cases, stored
questions 5000, cases 10000 (15000 safety). These are product caps, **not**
Cloudflare/Firebase quota measurements — hosted headroom is still unknown.

Guardrail procedure (owner: Muse measures, Ahmed decides caps):
1. Before any remote step, record dated dashboard readings: plan (Free /
   Spark), billing attached? (must be no), current-period Workers requests,
   D1 rows read/written + storage, Firebase Auth users — including usage by
   other apps on the shared account, since quota is account-shared.
2. During staging load test at pilot caps, record the same readings after;
   headroom % = 1 − (projected pilot day ÷ free allowance). Proposed stop
   lines for Ahmed to confirm: projected use >50% of any free allowance =
   shrink pilot caps before inviting; >80% = do not open, pause intake.
3. Exhaustion must stay explicit: 429/503 with honest copy, safety actions
   (report/block/delete/export) still working on the safety budget, never
   fake success or silent drops. Verify by driving one budget to its cap on
   staging, not by reading code.
4. Hard prohibitions: no billing attachment, no paid plan/API, no second
   account to bypass quota, no raising caps to "fix" exhaustion without a
   new measurement + Ahmed decision. If free headroom cannot cover the
   pilot, the pilot shrinks — cost stays zero.

## 7. Rollback matrix (per stage; rollback never deletes evidence silently)

| Stage | Trigger | Action (owner) | Data handling | Evidence |
|---|---|---|---|---|
| Schema applied, nothing else | verify SQL mismatch / partial migration | Stop; Worker stays deny-all; no blind rerun (0003 not idempotent), no drop/recreate, no hand-edited `d1_migrations` (Muse records, Ahmed decides) | Isolated DB left untouched/unused; no down-migration exists | Exact error + schema state recorded (§8) |
| Auth provider enabled | smoke matrix failure, wrong project/origin | Disable Google provider; Worker back to deny-all (Both) | Test identities removed per Ahmed; no real users exist yet | Matrix line that failed + disable timestamp |
| Worker route exposed to testers | abuse, quota burn, privacy defect | Route/preview OFF first, then diagnose (Muse); `publicationPaused`/`guestsPaused`/`intakePaused` for content incidents before full shutdown if safety actions must stay up | Preserve cases/audit for review; do not purge to hide the incident | Pause flags + times in handover record |
| Pilot live (future) | child-safety, doxxing wave, moderation unstaffed | `publicationPaused` (clears OBS) → `guestsPaused` → `intakePaused`; report/block/delete stay up on safety budget (on-call moderator) | Quarantine, never auto-restore; deletion still honoured except any Ahmed-decided lawful preservation hold | Incident log + post-incident review date |
| Pages published | wording found false vs code | Correct or unpublish the page same day; in-app copy must not keep promising it (Both) | No user data involved | Diff + republication date; TODO count rechecked |

Rollback of code = previous named commit redeployed only under a fresh
Ahmed go for that deploy; `main` is never a rollback target from this lane.

## 8. Evidence record template (one per gate step; private, no secrets)

```
Gate/step:            Date/time (Africa/Cairo):
Frozen commit:        Operator:
Ahmed go-ahead (exact wording, private channel ref):
Resource matched to private inventory? yes/no (never paste IDs/UUIDs)
Pre-state readings:   (plan/billing/quota/pause flags)
Actions taken:        (commands redacted; no tokens/UIDs/emails/message text)
Expected vs observed: (counts, matrix lines, status codes)
Result: pass / fail / stopped-at:
Rollback used?        Follow-ups + owner:
HANDOFF.md updated in same push? yes/no
```
A step with no completed record did not happen; a record containing a secret
is itself an incident — rotate/remove per Ahmed's instruction, do not just
delete the line and move on.

## Order of operations (each step separately authorised)

1. Ahmed decisions that block everything else: serving stack, age mechanism,
   moderation roster/SLA, child-safety/crisis contacts, retention, deletion
   grace, legal wording, pilot caps, staging inventory/app ID/origin/support
   email (private channel).
2. Muse closes serving-stack parity debts and prepares evidence packs.
3. Staging schema → auth wiring → smoke matrix → quota measurement, each
   with its own Ahmed go and evidence record (STAGING-SETUP.md §8).
4. Moderation drill + published pages + real screenshots/device matrix.
5. Ahmed go/no-go for a capped pilot. Production and `main` stay untouched
   until a separate authorised release step.
