# TellMeToo — Muse handoff (branch `muse/working`)

Last updated: 2026-12-27 night (Africa/Cairo), by Muse at Ahmed's direct instruction.
Ahmed's standing instruction: keep this branch on GitHub always up to date, with this
note saying exactly where work stopped. `main` is never touched from here.

## Identity (do not reinvent)
TellMeToo, cobalt `#2748CF`, ink `#12151C`, warm off-white `#F7F7F2`, cool grey
`#E4E8F0`; two overlapping speech bubbles with `?`; tagline «اسأل. صارح. اتواصل.» /
"Ask. Tell. Connect." Full rules: `docs/TELLMETOO-BRAND.md`.
Core promise: «اسأل براحتك، والمصارحة الخاصة تفضل خاصة.» Private confessions can
never become public/OBS content. No fake messages, no paid sender reveal, 18+ pilot.

## Where things stand
- Live `main`: `02c1c64aeee5594e50c333bc5b24eaa6548642a6` (verified 2026-12-26).
- This branch integrates the four post-main review branches that were stranded:
  canonical README `fc932d3`, local Auth/D1 lab `f8a790c`, premium web visual
  `e1e4f2e`, native premium `21b3875`, all on integrated-brand base `cb42981`.
  No file overlap; merged clean (local merge `cf02809`, pushed as snapshot commit).
- Muse polish on top (Ahmed gave latitude for improvements, identity preserved):
  1. Guest compose: message textarea now comes before type/visibility choices;
     the two alarm-brown panels became a collapsed lab note + one quiet privacy
     line, so the composer is reachable without scrolling past warnings at 320px.
  2. Mobile dock clearance: `scroll-padding` + safe-area bottom padding so the
     fixed nav no longer clips profile/inbox content at scroll end.
  3. Share modal sits above the dock (`z-index:20`), respects safe area, and the
     story preview is larger on mobile (320px max-height) so users can verify
     what they export.

## Proven on this exact tree (2026-12-26, Muse's VM, synthetic data only)
- Backend Python: **212 tests OK** (`backend/`, unittest, ~108s).
- Web: **24/24 Node tests pass**, Vite production build succeeds.
- Worker/D1 local: **37/37 tests pass**. Auth verifier: **30/30 pass**.
- Native static checks pass: brand contrast, entry (15), safety UI (11), UX (11).
  No Java/Android SDK on this VM, so **no APK build or native screenshot proof**
  for the merged native premium source. Textual checks are not a compile gate.
- Visual evidence zip (14 before/after Chromium shots) inspected; residual
  defects found there are the ones fixed above. New screenshots of the fix were
  NOT taken (no Chromium on this VM) — re-shoot guest compose 320 dark AR,
  profile 320 EN, share modal 320 before claiming visual closure.

- Docs de-staled after branch audit: README test count/checkpoint, TellMeToo
  titles (was Masaha/Q&A Social), launch-checklist identity line + literal
  `\n` escapes, staging guide now includes migration `0004` (blob
  `506867f…`, 7 explicit indexes, 4 migration files) so an operator cannot
  under-apply schema.

## Not done / launch gates (do not fake)
Real Firebase sign-in + staging, real age assurance (not a checkbox), staffed
moderation, hosted Worker/D1 quota measurement on the shared Cloudflare account,
Turnstile, privacy/terms/deletion pages live, native APK + device matrix
(AR/EN, light/dark, 320dp, large font, TalkBack), creator OBS real flow.
See `docs/PRODUCT-LAUNCH-CHECKLIST.md`. This is still an internal lab with
fictional data; lab copy/role switcher/localhost links must never ship.

## Next step for whoever continues
1. Re-shoot the three fixed screens (above) and close or reopen defects honestly.
2. Build native debug APK where JDK17+SDK exist; screenshot AR/EN light/dark.
3. Then staging auth handshake (auth-verifier is tested but unwired to clients).
Update this file in every push.

## Update 2026-12-26 late night — 8 parallel lanes integrated
Ahmed ordered maximum workers divided across both projects. Eight TellMeToo lanes
ran in parallel, one writer per file area, patches integrated sequentially here:
backend privacy/security, worker-d1 parity, auth hardening + staging checklist,
docs privacy/deletion/terms/moderation drafts (AR+EN, internal drafts not live),
native-android textual fixes, web UX/a11y/i18n, visual polish in identity,
70 high-risk tests. Also fixed guestClient token spread order.
Key fixes: export no longer resurrects hidden private content (backend);
worker rate-limit/privacy parity; auth lifetime cap, duplicate-key and JOSE
allowlist; modal focus trap; Arabic letter-spacing/leading; 48dp targets.
Proven on integrated tree: backend 43+10+7+29=89 OK; web 43/43 + Vite build;
worker-d1 62/62; auth node tests 43 pass (subtest counting differs from lane
reports); native textual checks PASS (brand/entry15/safety11/ux11).
Not proven: screenshots (no Chromium), APK compile (no Java/SDK), browser suites.
Owed next: port backend export-masking/safety-cap/retention to worker-d1 for
parity; re-sync worker auth fixture copy; re-shoot screens; staging gates in
auth-verifier/STAGING-WIRING-CHECKLIST.md (Ahmed/operator inputs listed there).

## Update 2026-12-26 late night round 3 — 8 lanes integrated
Ahmed: max workers, own improvements, push incrementally, nothing local.
Lanes: A worker parity, B auth resync, C backend, D web a11y/i18n, E native,
F docs/staging, G cross-cutting tests, H visual tokens. Integrated sequentially,
theme.css D+H appends merged, G tests updated to C data-rights contract.
Key: worker export-masking/safety-cap 500/day/retention sweep + migration 0005
(10 indexes)/per-source unauth budgets; auth fixture byte-identical + drift
guard; backend independent-reviewer (no self-review), suspended/ineligible
export+delete data rights, delete scrubs raw uid; web disabled-reason hints,
focus, dir=auto, inbox SR headings, bilingual noscript; native zero `!!`,
private draft state keyed by event; docs launch gates/staging/privacy honesty
(0005 counts fixed); visual control-line contrast 3.27/5.69, 48px targets.
Proven integrated tree: backend discovery 282 ran, 2 G-vs-C contract failures
fixed then cross+high-risk 50/50 OK (full rerun owed for exact count);
web 57/57 + Vite build; worker 70/70; auth 91/91; native textual PASS
(brand/entry15/safety11/ux11), zero `!!`.
Not proven: screenshots/browser suites (no Chromium), APK (no Java/SDK).
Owed: port C independent-reviewer/data-rights/delete-scrub to worker-d1;
web validUsername/guestPayload type coercion + lab deletion/export parity;
backend 501/slow-loris/non-string id 500s; re-shoot 320 AR/EN; staging gates.
Ahmed decisions: age assurance, serving stack, moderation roster/SLA,
child-safety/crisis contacts, retention periods, deletion grace, legal wording,
pilot limits, staging inventory/app ID/origin/support email (private channel).

## Update 2026-12-27 round 4 — 5 lanes integrated
Ahmed: max workers, own improvements, identity preserved, push incrementally,
nothing local only. Base e35bd7c, main 02c1c64 untouched.
Lanes: A worker-d1 port of independent-reviewer/data-rights/delete-scrub
(caseConflict hides conflicted cases, 403 independent_reviewer_required;
export/delete survive suspension/ineligibility; delete scrubs cases to
deleted_account, actor = account-delete:<digest>, exact replay; deviations:
replay with another token 401, expired synthetic token may replay inside
7-day receipt, two-key race may 409 once); B web type-coercion fixes
(username/payload/consent strict types, truthy consent no longer public) +
lab export/delete/message-delete parity with masked hidden rows, bounded
cursor export, exact DELETE_ACCOUNT, UI works in lab mode; C backend HTTP
hardening (501→405 JSON + Allow, malformed 400/431/414/505, no fingerprint,
10s total read deadline slow-loris, 128 bounded threads 503, non-string ids
mask as 404 not 500); D reshoot attempted honestly — only
/opt/meta-chromium/chrome, headless exit 13 Hatch WebGL policy, no PNG;
labelled DOM snapshots in docs/visual-proof/ (NOT screenshots) +
docs/STAGING-GATES-CHECKLIST.md owner-tagged; E auth JWKS cap counts bytes
not characters + worker fixture re-synced byte-identical by coordinator.
Proven integrated tree (coordinator rerun): backend FULL discovery
299 ran / 299 OK (closes owed exact recount; baseline 282); web 68/68 +
Vite build; worker-d1 78/78; auth 92/92; native textual PASS
(brand/entry15/safety11/ux11), no APK (no Java/SDK).
Not proven: real screenshots (renderer blocked), APK/device, staging/prod,
hosted D1 under load, browser suites.
Owed next: real 320 AR/EN reshoot where Chromium works; worker 405/408/
id-masking parity check vs backend; auth production identity mapping +
revocation/fresh-auth wiring (worker never calls assertAuthNotRevoked/
assertFreshAuth yet); staging gates per docs/STAGING-GATES-CHECKLIST.md.
Ahmed decisions: age assurance, moderation roster/SLA, staging inventory/
app ID/origin/support email, retention/deletion grace, legal wording.

## Update 2026-12-27 round 5 lane 5/6 — staging gates package (docs only)
Base 2fef20d. STAGING-GATES-CHECKLIST gained quota/cost guardrails (code
caps verified: normal 6000/160, safety 1500/500, public 80, guest 200,
challenges 400, backlog 20), rollback matrix per stage, evidence-record
template, two-moderator minimum; runbook §6 minimum roster proposal.
Stale/dangerous docs fixed: launch checklist migrations 0001–0004→0005 and
e94a25a counts→299/68/78/92 (README, staging setup, docs index too);
AR privacy/deletion parity text aligned with EN (sweep/masking landed);
privacy now discloses persisted HMAC source-digest usage counters (raw IP
not stored); terms §5 screenshot/copy disclosure AR+EN.
FALSE CLAIM CORRECTED: deletion docs/terms said a suspended block
identifier remains — code+tests on both stacks delete `blocked_principals`
for the account; only inactive tombstone + reserved username remain, and
delete→re-register escape is now an explicit P0 gate (provider-keyed
suspension tombstone = Ahmed decision) in launch + gates checklists.
Verified vs code: migration blob IDs 0001–0005 unchanged, 22 tables / 10
explicit indexes / 1 trigger, TODO counts 11/16/14, worker never calls
assertAuthNotRevoked/assertFreshAuth. Not verified: anything hosted
(Firebase, quota, age proof, moderation staffing) — gates remain open.
Docs only, no code/tests run in this lane; local commit, coordinator pushes.
## Update 2026-12-27 round 5 — visual QA lane (local commit, integrator pushes)
Real screenshots finally taken: /opt/meta-chromium still exit 13 (WebGL
policy, not bypassed); Chrome for Testing 159 headless-shell downloaded to
VM cache rendered the Vite build (synthetic lab; guest API mocked in the
shot harness). 320/390, AR RTL + EN LTR, light/dark: gate, feed, inbox,
discover, safety, profile scroll-end, share modal, compose modal, guest
verify (18+) + compose + confession lock, focus outline. Evidence:
docs/visual-proof/round5/ (before/after PNGs + README with measurements).
Defects fixed: heading-focus scroll clipped theme/lang row under sticky
sidebar at 320 (scroll-padding-block-start 76→112px; after scrollY=0, row
y=79 vs sidebar 71); member compose box first like guest (dialog
1108→993px, textarea y=133; composeHint names empty box before identity —
3 older assertions updated to the new form order); 2-button .choices pairs
share the row at ≤350px instead of stacking; RTL gate arrow mirrored;
read-only lab-link input 14px so the full URL is visible. Share modal above
dock and dock scroll-end clearance pixel-proven, unchanged.
Proven: web 70/70 (68+2 new) + Vite build; no horizontal overflow and no
<44px target on audited screens. Not proven: native/device, real-phone
fonts, large-font/TalkBack hardware, staging. Note: /tmp filled to 100%
by parallel lanes mid-task; commit made from an identical copy in VM cache.
## Update 2026-12-27 round 5 lane 3 — fresh-auth wiring readiness
Base 2fef20d, main 02c1c64 untouched, local commit only (coordinator pushes).
Sensitive actions now require recent sign-in (auth_time within 300s,
FRESH_AUTH_MAX_AGE_SECONDS): GET /v1/me/export, POST /v1/me/delete,
PATCH /v1/me/profile|settings|safety, PATCH /v1/admin/config,
POST /v1/admin/reports/{id}/decision. Stale/missing/malformed/future
auth_time fails closed 401 {error:'fresh_auth_required'} with no mutation;
ordinary routes accept a refreshed session (current iat/exp, old auth_time).
Verifier throws distinct 'fresh-auth-required' (never invalid-token);
worker fixture assembly enforces it for Firebase identities and a synthetic
opaque token cannot satisfy it once a verifier is wired (synthetic path
remains lab-only/staging-forbidden); Python backend mirrors route set,
window and error (seed tokens carry auth_time). Web copy (AR/EN, phrase
style) + native debug copy ask for sign-in again; silent refresh does not
update auth_time. Staging contract in auth-verifier/README +
STAGING-WIRING-CHECKLIST (incl. export pagination crossing the window).
Proven: auth 93/93; worker-d1 80/80; web 71/71 + Vite build; backend 303/303 full discovery. Native textual PASS
(brand/entry15/safety11/ux11); native copy textual only, no APK proof.
Still owed: revocation wiring (assertAuthNotRevoked/tokensValidAfterMs),
production identity mapping, real Firebase re-auth flow in clients,
synthetic-path removal in staging, staging gates per checklist.
## Update 2026-12-27 round 5 lane 7 — self-running automations + in-app AI (local commit, integrating)
Ahmed architecture: automations/APIs not agents at request time; app keeps
running if Muse disappears; always AI inside the application. Base 2fef20d,
main 02c1c64 untouched, muse/working only.
Worker `scheduled()` Cron handler (`runScheduledAutomations` in
worker-d1/worker.mjs) + Python mirror (`backend/automations.py` CLI for
cron/systemd, `backend/ai_triage.py`): health/self-check, bounded retention
sweep, stale guest/token cleanup, moderation ageing escalation (24h normal
-> high, overdue-high counted), AI/rule triage backlog, one audit counter
row/run (no text/ids). Idempotent, bounded batches, dry-run + lab gate
fail-closed, per-job isolation, no revision bump (cron cannot 409 users).
AI triage: provider-agnostic OpenAI-compatible free-tier shape, server
secret env only (`AI_TRIAGE_API_KEY`), timeout/daily-budget/max-tokens caps
counted in `usage` before the call, PII-redacted minimal text, private
visibility NEVER sent externally by default (`AI_TRIAGE_INCLUDE_PRIVATE=1`
is Ahmed opt-in), deterministic rule fallback (disabled/no key/quota/
429/timeout/garbage), output priority+labels for HUMAN review only — can
only raise priority, never publish/close/change visibility; crisis ->
high + AR/EN resources copy, verifiedLocalContacts still null (Ahmed to
insert real contacts, none invented). No new migration (reuses audit/
usage/cases.priority; no clash with revocation 0006, no 0007 needed).
Docs: docs/AUTOMATIONS-AI.md (wrangler cron example, zero-cost guardrails,
Ahmed account checklist, failure modes).
Proven synthetic/mocked: worker automations tests 12/12 (real migrations +
SQL via node:sqlite D1-shaped wrapper), backend automations tests 12/12,
miniflare core+automations 40/40 + http-edges 2/2 (full suite first hit
full /tmp tmpfs SQLITE_FULL from other lanes; TMPDIR-on-disk rerun clean
for those files, remaining miniflare files not rerun).
Not proven: real Cloudflare cron firing, real provider call/quota, staging.
Ahmed steps: pick free-tier provider+key in his account, set secrets
server-side, fill private staging config, dry-run tick, enable cron/AI,
crisis contacts + private-to-provider decision. Overlaps: worker.mjs tail
(export default + appended section) may need a trivial merge with worker
parity/fresh-auth lanes; no other lane files touched.
## Round 5 integration status (2026-12-27, coordinator)
Integrated 7 lanes on muse/working: staging gates, visual reshoot+fixes,
worker 405/408/id-mask, revocation cutoff (migration 0006), hardening,
fresh-auth, self-running automations + in-app AI triage.
Pushed incrementally: batch1 9d0379c, batch2 82ccfc6 (GitHub snapshot
commits; local lane commits differ). Batch3 = automations + this note.
Integrated tests on this tree: web 79/79, auth 102/102, worker 104/104,
backend targeted fresh+hardening+http 27/27 + automations 12/12;
backend full discovery running at push time (lane-proven 305 hardening
tree + 303 fresh tree; do not quote full integrated count until it lands).
Visual PNG proof (14 shots): connector push is UTF-8 only, so PNGs are on
GitHub as docs/visual-proof/round5/*.png.b64 + SHA256SUMS (restore command
in that README, byte-exact). Nothing round5 is local-only.
Humanized audit (copy/visual/flows, Ahmed: not AI-looking, no filler)
running as next slice on top of this head.
Remains: staging gates (Firebase, age, moderation roster, quota, live
privacy/deletion), Ahmed AI provider key + cron enable + crisis contacts,
worker ports of hardening items (uid projection, reported exclusion,
public_read bucket), native APK proof, PNG push route.
## Round 5 final + humanized slice (2026-12-27)
Backend full discovery integrated: 321/321 OK. Web 83/83 + Vite build.
Humanized (Ahmed: not AI-looking, no filler): copy lane (Egyptian human
copy, lab jargon off user face, screenshot disclosure added, copy.test
guards promises), visual lane (eyebrow/hero/explainer/card-in-card filler
removed, quiet secondary actions, segmented inbox filters, reshot), flows
lane (single intake control, dead options removed, not-available filler
gone, message-delete one confirm, modal verbs). Integration kept flows
structure + copy wording; conflicts resolved and retested.
Pushed in ONE batch per Ahmed (no drip approvals). GitHub muse/working
head after this batch is the successor start point; main 02c1c64 untouched.
Exact remains: staging gates (real Firebase, age proof, >=2 moderators,
Cloudflare quota, live privacy/deletion pages, suspension tombstone),
Ahmed AI provider key/secret + cron enable + verified crisis contacts +
private-to-provider opt-in, worker ports of hardening (uid projection,
reported exclusion publish/event/OBS, public_read bucket, filtered screen
cases, malformed Authorization), native APK/device proof, real-phone
fonts/TalkBack, mod-approval-after-report lifecycle decision.

## Round 6 competitor + global (2026-12-27, Ahmed blanket approval, one batch)
Research: 6 parallel lanes (NGL/Sendit/YOLO, Ask.fm/Sarahah, Arab صارحني
variants, Tellonym/CuriousCat/Monkey/Whisper/Gas/Poparazzi, safety/regulation,
repo gap audit) + 5 implementation lanes. Matrix: docs/COMPETITOR-MATRIX.md.
Implemented original: creator polls (2-4 options web, safety-screened, one
changeable account vote, owner cannot vote, aggregate results hidden until
>=5 votes or closed incl. creator/stats), scheduled event window
opensAt/closesAt (=startsAt/endsAt aliases) enforced submit/OBS/publish,
creator stats counts-only (filtered excluded, visible poll votes only),
clean OBS ?obs=1 transparent auto-refresh + copy link, Arabic/English prompt
packs labelled TellMeToo suggestion, square share + navigator.share.
Global: 16-locale i18n registry/catalog (ar en es fr de pt tr id hi ja ko
zh-Hans ru ur fa he), RTL ar/he/fa/ur, BCP47 negotiation, Intl date/number/
plural/timezone, no default currency, whole-screen fallback with notice,
no mixed screens; gate+guest full all 16, app/admin/safety/share ar/en only
(fallback whole-screen English + notice). Docs: docs/I18N-GLOBAL.md.
Rejected unsafe: fake messages, paid/free sender hints/reveal, teen/school
targeting, stranger discovery/random video, public confession feed, paid
coins/gifts/leaderboards, contact upload, anonymous image/voice before
media safety gates, punitive streaks, absolute anonymity claims.
Proof integrated: web 108/108 + Vite build; worker 115/115; backend full
discovery 328 ran with 1 alias-assertion failure, fixed and targeted
competitor suite 7/7 (full rerun owed for exact claim); auth unchanged 102.
Not proven: screenshots round6, native APK, staging, native-speaker review
of 14 core locales, moderation staffing per language. Still lab, not launch.
Ahmed decisions remain staging/age/moderation/AI key/cron/crisis contacts.

## Round 6 screenshot review (2026-12-27, lane patch)
Real Chromium shots (headless-shell cache, live browser untouched): 48 PNGs
gate/feed/inbox/discover/profile/guest/fallback, AR/EN 320/390/1280
light+dark + ur/he/fa/de/ja/hi/es/zh-Hans/ru sample; no horizontal
overflow anywhere. Evidence: docs/visual-proof/round6-shots/ (before/after
.png.b64 + audit). Fixed: guest header wordmark overlap at 320, Urdu/
Persian leading, fallback notice now quiet + in requested language,
safety shield icon, "Publishable" filter label, dock active clipping,
gate Start below fold at 320, avatar descender clipping, header select
bulk. Web 113/113 (108+5 guards) + Vite build. Remains: lab chrome before
content, desktop rail filler, pale disabled primaries, native/device/
staging/native-speaker proof.
Recovery lane B re-review same day: 9 key screens re-shot real Chromium
(no overflow), disabled-primary/fallback-margin/profile-actions/Urdu-
underline fixes, web 115/115 + Vite. Lab chrome + feed hero stacking +
long non-EN fallback notices remain the top visual debts.


## Recovery integration (2026-12-27, after d871e33)

- Previous coordinator ended without final answer; recovery verified
  `muse/working` still exactly `d871e33`, `main` untouched `02c1c64`,
  nothing pushed since round 6. Local unintegrated lanes were recovered,
  cross-checked and integrated in one batch: round-6 screenshots/visual
  fixes, worker hardening ports, staging-prep de-staling.
- Backend full discovery on exact d871e33 tree: **328/328 OK** (closes the
  owed rerun). Integrated proof on this tree: web **115/115**, worker **122/122**,
  auth **102/102**, backend automations 12/12; backend full 328/328 was
  on exact d871e33 base (backend hardening suite needs cryptography env).
- Screenshots: real Chromium PNG evidence in
  `docs/visual-proof/round6-shots/` (.png.b64 + audit), AR/EN + locale
  samples, fixes for disabled primary, fallback notice, profile actions,
  Urdu underline. Remaining visual defects: lab chrome top third, feed
  hero stack, German fallback length, Urdu density, localhost profile URL,
  desktop rail filler; native/device/TalkBack unproven.
- Worker hardening ports landed: uid projection, reported exclusion,
  public_read bucket, filtered screen-case leak, malformed Authorization
  fail-closed, filtered/private AI local-only by default.
- Staging prep landed: migrations 0001-0007 / 25 tables / 12 indexes,
  gate 6 automations/AI, Find A Helpline global crisis directory fallback,
  AI cron batch hard cap 10/tick. Still lab, not launch: production Worker
  entrypoint + identity mapping, Firebase/age/moderation/crisis-local/AI-key/
  cron-slot decisions and hosted evidence remain open (see staging checklist).

## Lane B Firebase identity wiring readiness (2026-12-27, local patch, coordinator integrates)
Base `d9698ce` muse/working, main `02c1c64` untouched, NOT pushed by lane.
Env contract implemented in the verifier itself (`parseAuthEnv`,
`requireFirebaseStagingEnv`, `createFirebaseVerifierFromEnv`,
`AuthConfigError` in `auth-verifier/auth/firebase-id-token.ts`, fixture copy
re-synced byte-identical): no default mode, staging rejects fictional/demo
project + synthetic flag + fixture JWK, lab rejects a real project,
canonical integer skew/lifetime, errors never echo values. Worker auth
error mapping now keeps boundary codes distinct (revocation-unavailable→503
`auth_unavailable`, fresh-auth-required→401 `fresh_auth_required`; keys stay
503 `identity_keys_unavailable`). Docs repaired: auth README duplicated
integration snippet/Test paragraphs de-duplicated + env table; staging
checklist gained §1A exact Ahmed steps (project creation is his account,
Spark/no-billing, Google-only, no service-account key, exact vars/secret
handling), env-contract smoke cases, stale revocation contradiction fixed,
truncated §5 go/no-go completed. Proven: auth 113/113 (102+11 env),
worker firebase 10/10 (incl. drift guard + mapping matrix). Backend
untouched; fresh-auth parity code-read only here (no cryptography env on
this lane, coordinator's 328/328 on base stands). Still owed: staging
entrypoint module calling the contract, production identity mapping,
real Firebase project/age/moderation gates — nothing live, no credentials.

## Integrator round 7 (2026-12-27) — lanes A+B+C+D+F integrated, E not deployed
Base `d9698ce` muse/working; `main` `02c1c64` untouched. NOT 100%, not a
launch, nothing deployed, no real account/data/credentials anywhere.
- A prod Worker: `worker-d1/src/index.mjs` default-only entry +
  `src/production.mjs` (healthz names-only, exact-origin CORS, stable errors,
  cron) + `src/firebase-id-token.mjs` generated verifier + migration `0008`
  `firebase_identities` + placeholder `wrangler.jsonc` (workers_dev/preview
  off, observability off, hourly cron dry-run default) + `.dev.vars.example`
  names only. Production mode: Firebase JWT only, synthetic/fixture/guest-cap
  rejected, unknown UID 401 (no auto-provisioning), mixed lab vars = down.
- B Firebase: env contract in the verifier + distinct Worker error mapping
  (revocation→503 `auth_unavailable`, fresh-auth→401 `fresh_auth_required`,
  keys→503 `identity_keys_unavailable`) merged into A's `worker.mjs` auth path
  (the one real patch conflict; both prod gate and mapping preserved).
  Integrator also regenerated `src/firebase-id-token.mjs` from B's updated TS
  (drift guard caught it) and wired B's contract into A's entry:
  `validateProductionEnv` now requires `TELLMETOO_AUTH_MODE=firebase-staging`
  exactly, rejects example/demo project + `FIXTURE_PUBLIC_JWK`, validates
  skew/lifetime; verifier built with contract values. This closes B's
  "staging entrypoint calling the contract" item — code only, still no real
  Firebase project.
- C visual: quiet header/sidebar controls, feed hero stack → one safety line,
  rail eyebrow cut, DE fallback notice shortened, focus/bio/inbox fixes;
  cobalt identity + safety copy preserved. No new screenshots this round.
- D backend env: `env_config.py` fail-closed (`TELLMETOO_ENV=lab` explicit,
  non-lab refused before DB/socket, weak/placeholder `QNA_LAB_KEY` refused,
  AI URL public-HTTPS only, malformed knobs refuse), `.env.example`,
  bounded retention sweep, extra indexes. `DEBUG-WIRE-RUNBOOK.md` step 2 now
  carries `TELLMETOO_ENV=lab` so the runbook still starts the backend.
  Integrator fix: backend `Signed.verify` now requires canonical base64url
  (re-encode equality) — a last-char cursor tamper could previously decode
  to identical signature bytes (unused padding bits) and pass; that flake
  failed 1/341 on first integrator run, targeted + full rerun green after.
- F APK: no APK built, no native compile proven (VM has no JDK/SDK/Gradle).
  Summary in `docs/APK-CI-PROOF.md`; proposed free CI
  `.github/workflows/android-debug.yml` added (static guards +
  `:core:contractCheck` + `:app:assembleDebug` + hash/artifact). First CI
  run is the real compile gate. Release variant stays disabled, no release
  signing, lab applicationId — Ahmed decisions owed (final ID, key custody).
- E staging: NOT deployed. Blockers unchanged: no real Firebase project
  (Ahmed account step, checklist §1A), no staging Cloudflare inventory/D1/
  secrets, age assurance, ≥2 moderators + SLA, crisis contacts, AI key +
  cron-slot count on shared account, hosted quota evidence. Staging gates
  per `docs/STAGING-GATES-CHECKLIST.md`; go is Ahmed's separate decision.
Proven on this integrated tree (VM, synthetic only): web 118/118,
auth 113/113, worker 137/137 (incl. production-entry 14/14, firebase 10/10),
backend 341/341 full discovery, `wrangler deploy --dry-run` pass
(116.98 KiB / gzip 30.97 KiB, uploads nothing).
Remains / Ahmed decisions: staging go + Firebase project creation, age
proof, moderation roster/SLA, crisis contacts, AI key/cron slot, final
Android applicationId + release key custody, real screenshots re-shoot
(320/390/1280 AR/EN/DE/UR), native CI first run + device matrix,
native-speaker review, privacy/terms/deletion live pages, account
provisioning flow (unknown UID currently 401 by design), guest age-proof
issuer. Lab copy/role switcher/localhost must never ship.

## Push approval (2026-12-27)
Ahmed approved verbatim 2026-12-27 09:59 Africa/Cairo: push+publish Kaffini
and push TellMeToo, verify live, continue work. This commit is round 7 on
muse/working base d9698ce; main 02c1c64 untouched. The connector DID reject
.github/workflows/android-debug.yml (403 Resource not accessible by
integration, as on Kaffini) on 2026-12-27; this commit is the remaining
34 files and the workflow stays docs-only in docs/APK-CI-PROOF.md until a
route with workflow permission exists. Still lab, not launch, not 100%.

## Update 2026-12-27 — trial link live (Ahmed asked to try the real app shape)
Ahmed rejected HTML demos as primitive/not an application and asked for a
trial link he can open. Live now, free tier, zero cost:
**https://tellmetoo-trial.ahmedgamalhq.workers.dev**
- Cloudflare Worker `tellmetoo-trial` + KV `tellmetoo-trial-assets`
  (a1b40a62419845b8aa3a8bb6832d00f9) serving the built `web/` app shell
  (gate/guest/feed/inbox/discover/profile/creator/admin) over the
  in-memory synthetic lab. Source + redeploy steps: `web/trial/`.
  The deny-all `qna-social-staging` worker was not touched.
- Clearly labelled «نسخة تجريبية · بيانات خيالية» / "Trial version ·
  fictional data" on gate, lab line, sidebar, guest note and title;
  demo people named «· تجربة». No real sign-up/data/server: `/v1/*`
  answers 404 `trial_no_api`; trial guest messages never leave the tab
  (`web/src/trial.mjs`, explicit host or loopback `?trial=1` only);
  guest copy says verification is simulated and real age assurance is
  not built yet. 18+ pilot gate unchanged. Role switcher stays, labelled.
- Fixed en route: demo usernames carry a hyphen (`nour-demo`) that the
  real guest username contract rejects; trial client/guest screen accept
  their own fixtures without loosening the real contract.
- Proven: web tests 122/122 (118 + 4 trial), Vite build OK; live URL and
  every asset 200, `/u/nour-demo?guest=1` 200, `/v1/me` honest 404,
  noindex + CSP headers; downloaded live bytes sha256-match the build
  file-for-file (12/12). Chromium matrix AR/EN × 320/390 × light/dark ×
  gate/feed/inbox/profile/guest = 40 shots on the local trial surface
  and 40 again on the downloaded live bytes under the exact trial
  hostname: zero horizontal overflow, zero page errors, inspected.
  (VM Chromium cannot tunnel to workers.dev through the egress proxy,
  so live rendering proof is live-bytes + hostname mapping, plus curl
  status/header proof against the real URL.)
- Still NOT launch, not 100%: staging/Firebase/age assurance/moderation/
  crisis/AI key/APK/device matrix/privacy-terms-deletion pages all remain
  open exactly as above. Trial must never be wired to real auth/data.

## STOP + notes audit (2026-12-27 10:31 Africa/Cairo, Ahmed verbatim)
Ahmed: do not continue feature work on TellMeToo or Kaffini now at all.
This section is a notes-only audit; no feature/deploy change was made.
Successor: do not resume feature work until Ahmed himself says so.

- Exact heads verified by ls-remote at audit: TellMeToo `muse/working`
  980fe943e66c544e6bf4b6298f080f735a5abf6a (this notes commit follows it;
  ls-remote again for the true head). `main` untouched
  02c1c64aeee5594e50c333bc5b24eaa6548642a6 — merge to main is Ahmed's call.
- Live trial verified at audit:
  https://tellmetoo-trial.ahmedgamalhq.workers.dev root 200, labelled
  trial/fictional data, no real auth/data, /v1/* honest 404. Trial must
  never be wired to real auth/data. Still lab, not launch, not 100%.
- Tests: web 122/122, backend 341/341, worker 137/137, auth 113/113
  (round 7 tree); 40+40 Chromium shots 0 overflow. Workflow file stays
  docs-only (connector 403 on .github/workflows).
- Ahmed decisions owed: staging go + Firebase project creation, age
  proof, moderation roster/SLA (>=2), crisis contacts, AI key/cron
  slot, final Android applicationId + release key custody, merge to
  main, account provisioning flow, guest age-proof issuer.
- Next steps when Ahmed resumes, in order: (1) his staging/Firebase/
  age/moderation decisions; (2) staging deploy per
  docs/STAGING-GATES-CHECKLIST.md; (3) native CI first run + device
  matrix; (4) native-speaker review, privacy/terms/deletion pages.
- Local-only: scratch lane dirs under ~/workspace/tellmetoo-* on
  Muse's VM are working copies/screenshots only; everything that counts
  is pushed on muse/working above. Nothing feature-complete is
  local-only.
