# TellMeToo — launch gates (exact)

Internal lab. No service is publicly deployed, no real user data, no secret,
no paid service. A gate is passed only by the evidence named for it, on the
exact tree being launched — proof from an older checkpoint (see the
historical reviews in `docs/README.md`) never transfers. `HANDOFF.md` holds
the current proof state; this file holds what still blocks launch.

## Checkpoint `d871e33`, 2026-12-27 (per HANDOFF.md round 6)

Proven on this tree, synthetic data only: web 108/108 Node tests + Vite
build; worker-d1 115/115; auth-verifier 102/102; backend discovery 328 ran
with 1 alias-assertion failure since fixed, targeted competitor suite 7/7
(full backend rerun owed for an exact claim); native textual checks pass.

Not proven on this tree: round-6 screenshots, APK compile (no
Java/Android SDK on the Muse VM), browser suites, anything hosted,
native-speaker review of the 14 added locales, moderation staffing per
language.
Identity is owner-approved: TellMeToo, cobalt `#2748CF`
([TELLMETOO-BRAND.md](TELLMETOO-BRAND.md)); approved identity is not a
launch claim.

## How a gate closes

Each P0 gate below needs: (1) the named evidence produced on the launch
candidate tree, (2) the result recorded in `HANDOFF.md` with commit hash,
and (3) Ahmed's explicit go for the step that exposes real users. A go for
one step (e.g. staging schema) is not a go for the next (e.g. public
route). If evidence and this checklist disagree, the gate is open.

## P0 — all must pass before any real user

### Identity, age, accounts
- [ ] Real Firebase sign-in wired per
  `../auth-verifier/STAGING-WIRING-CHECKLIST.md`, including its §2.8 smoke
  matrix with controlled test accounts (wrong aud/iss, expired, non-Google
  provider, suspended, re-auth before deletion/export, JWKS outage fails
  closed). Evidence: recorded matrix results, no UID/email in any response.
- [ ] Production identity mapping exists (unique provider identity → random
  internal ID, revocation cutoff, terms-version + age-eligibility state);
  synthetic-token and fixture-identity paths unreachable in staging/prod and
  fail closed when config is missing. Evidence: integration tests + a
  negative test proving synthetic auth is rejected on the staging build.
- [ ] Real 18+ age assurance, not a checkbox, with an under-18 discovery
  procedure (close, delete, child-safety escalation). Evidence: Ahmed's
  chosen mechanism recorded; gate test showing no content access before it
  passes. **Ahmed decision.**
- [ ] Account lifecycle end-to-end on staging: sign-in, profile, sign-out,
  revoke/suspend, export, deletion with re-authentication. Evidence: the
  two-account staging script in [STAGING-SETUP.md](STAGING-SETUP.md) §7.

### Safety and moderation
- [ ] Staffed moderation: named roster (no shared admin account), published
  coverage hours, on-call for public incidents, backlog threshold that
  triggers `publicationPaused`/`intakePaused`, second-person check for
  `suspend` and child-safety cases. Evidence: roster/hours recorded
  privately, hours published in the terms, pause drill done on staging.
  **Ahmed/operator decision.**
- [ ] Child-safety contact, lawful reporting route for the operating
  jurisdiction, and an evidence-preservation design that does not conflict
  with deletion code (today deletion purges content and closes cases; no
  preservation hold exists). Evidence: named contact + written procedure
  rehearsed on a synthetic case. **Ahmed/operator decision; no legal claim
  is made in these docs.**
- [ ] Crisis resources in-product and an imminent-threat procedure; staff
  welfare/rotation. Global fallback is prepared in code (Find A Helpline /
  IASP directory, verified 2026-12-27, AR+EN copy); verified local contacts
  per pilot jurisdiction are still Ahmed/operator-supplied. Evidence:
  resources visible in AR+EN staging build, procedure in the runbook.
  Never promise rescue or 24h monitoring that is not staffed.
- [ ] Support/appeal channel published (or an explicit no-appeal pilot
  statement in the terms), decision-notice wording AR/EN. Evidence: live
  contact tested with a synthetic request. **Ahmed decision.**
- [ ] Distributed abuse controls beyond per-isolate caps (edge rate limit /
  Turnstile or equivalent, zero-cost), guest admission limits, no
  unrestricted guest access, no identity-reveal hints anywhere. Evidence:
  load/abuse test on staging showing explicit 429/503, safety actions
  (report/block/delete) still working when the normal budget is exhausted.
- [ ] Runbook rehearsed end-to-end on synthetic cases: report → quarantine →
  decision → audit; publication pause → OBS selections cleared; guest pause;
  intake pause with safety budget intact. Evidence: dated drill record.

### Data, privacy, parity
- [ ] Serving stack chosen and re-verified on the launch tree. Lab parity
  for export masking, safety caps, retention sweep, independent reviewer,
  suspended/ineligible export+delete and delete-scrub landed in rounds 3–4
  on both stacks; that does not prove the hosted stack. Evidence: shared
  contract tests passing against the actual staging deployment.
  **Ahmed decision which stack serves.**
- [ ] Suspension survives deletion + re-registration: today account deletion
  removes the account's `blocked_principals` row on both stacks (only the
  inactive account tombstone and reserved username remain) and no provider
  identity exists yet, so a suspended person re-registering under real auth
  is **not** prevented by current code. Evidence: design (provider-keyed
  suspension tombstone vs privacy wording) decided by Ahmed, implemented,
  and tested delete→re-register→still suspended. Do not publish "deletion
  does not lift a suspension" until this passes.
- [ ] Retention periods decided and implemented for moderation cases, audit
  log and block/suspension tombstones (the current sweep covers only
  idempotency records, expired receipts/guest tokens and week-old usage
  counters), plus backup creation/deletion window if backups exist.
  Evidence: purge test with aged synthetic rows. **Ahmed decision.**
- [ ] Privacy, terms and deletion drafts: every TODO resolved, texts
  re-verified against the serving stack's actual behaviour, appropriately
  reviewed, published at stable URLs (deletion page reachable without
  installing the app), support contact live. Evidence: published URLs +
  TODO count zero in the published copies. **Ahmed decision on governing
  law/contact/final wording.**
- [ ] No lab artefacts in the launch build: lab copy, role switcher,
  localhost links, synthetic fixtures, fictional accounts. Evidence: string
  sweep of the launch build + screenshot set reviewed screen by screen.

### Platform, quota, cost
- [ ] Hosted staging proven isolated: deny-all until authorised, no public
  route/preview, migrations 0001–0007 applied exactly once and verified by
  `verify-staging-schema.sql`, rollback = provider disabled + Worker back to
  deny-all, test data deleted. Evidence: staging evidence record
  ([STAGING-SETUP.md](STAGING-SETUP.md) §8), no secrets in it.
- [ ] Free-tier quota measured on the real shared Cloudflare account and
  Firebase Spark project at pilot caps (≤20 open review cases, ≤80 public
  submissions/day, ≤200 guest sends/day in the prototype): headroom recorded,
  exhaustion behaviour explicit, zero billing attached anywhere. Evidence:
  dashboard readings dated and recorded; any paid upgrade is Ahmed's
  explicit decision, never incidental setup.
- [ ] Native APK built from the exact launch tree where JDK17+SDK exist;
  device matrix passed: AR/EN × light/dark × 320dp and a large width ×
  1.3/1.5/2.0 font × TalkBack, adaptive launcher icon, safety flow.
  Evidence: APK hash + screenshot set reviewed, not textual checks.
- [ ] Web matrix passed on the launch tree: 320/360/412/1440px, AR RTL +
  EN LTR, light/dark/system, 1.3/1.5/2.0 font, keyboard/focus/screen
  reader. Evidence: browser suite results + screenshots, including the owed
  guest-compose/profile/share-modal re-shoots.
- [ ] Creator OBS real flow on isolated staging: read-only revocable display
  capability, no admin/inbox credentials, consented + moderation-approved
  items only, immediate hide/close, stale/network-failure blanking, real
  OBS reload. Evidence: recorded OBS session with synthetic content.
- [ ] Share flow verified with approved test accounts only: preview/download
  separation, manual story link sticker, long answers not silently
  truncated, no automatic external posts, no private data in exports.

## P1 — before widening beyond a small pilot

- [ ] Guest receipt recovery after tab close (today: 7-day receipt, no
  self-service recovery after expiry) or an explicit accepted limitation in
  the published deletion page.
- [ ] Cross-client contract parity (web/native/worker) in CI on every push
  to the launch branch; test counts recorded per run, failures never
  silently skipped.
- [ ] Metrics that never expose private content: copy-link, first message,
  approved publication and report rates — only if they can be counted
  without analytics that contradict the privacy policy.
- [ ] Advanced filtering either built and proven or still honestly absent
  (`advancedFilterAvailable:false` must not be implied away in copy).

## Explicitly not launch evidence

Local test counts alone, textual/native static checks, screenshots of an
older tree, a merged branch, an approved brand, a staging schema with no
auth/moderation behind it, or silence from Ahmed. Main and production stay
untouched until a separate authorised release step.
