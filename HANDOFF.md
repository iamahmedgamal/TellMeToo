# TellMeToo — Muse handoff (branch `muse/working`)

Last updated: 2026-12-26 night (Africa/Cairo), by Muse at Ahmed's direct instruction.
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
