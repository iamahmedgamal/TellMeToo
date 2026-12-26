# TellMeToo — internal lab (not a public service)

TellMeToo is the approved product name: «اسأل. صارح. اتواصل.» / "Ask. Tell.
Connect." Arabic-first social Q&A, private confessions and moderated creator
events, for an 18+ pilot. Repository:
[iamahmedgamal/TellMeToo](https://github.com/iamahmedgamal/TellMeToo).

**Status: internal lab with synthetic/fictional data only.** No public
service, no real accounts, no production credentials, no deployment, no paid
services. Lab copy, the role switcher and localhost links must never ship.
Current integration is branch `muse/working`; `HANDOFF.md` is the exact
state note and wins over this README if they ever disagree. `main` is not
touched by this work.

Standing rules: a private confession/message can never become public or OBS
content; no fake messages or fake activity; no sender reveal, paid or free;
18+ pilot (a checkbox is not age proof); zero-cost operation.

## Components

- `backend/` — Python/SQLite reference HTTP service (proposed D1 schema in
  `backend/schema.sql`). Reference implementation; whether it ever serves
  staging traffic is an open decision (see
  `auth-verifier/STAGING-WIRING-CHECKLIST.md` §4).
- `worker-d1/` — local Worker + D1 implementation with migrations
  `0001`–`0005`. Local only: no deployed bindings, no real Firebase, invalid-
  attempt limits are per-isolate, not distributed edge protection. Backend
  parity for export masking, safety caps, retention sweep, independent
  reviewer, suspended/ineligible data rights and delete-scrub landed in
  rounds 3–4 (see `HANDOFF.md`); remaining worker debts are HTTP-edge parity
  checks and real identity mapping/revocation wiring — staging blockers,
  not cosmetic gaps.
- `web/` — responsive PWA, creator and moderation dashboards; internal mock
  and local HTTP test harness.
- `native-android/` — Android prototype (Kotlin). Textual/static checks pass
  on the current tree; there is **no APK build or device/screenshot proof for
  the current integrated native source** (no Java/Android SDK on the Muse
  VM). Earlier native checkpoints were built/smoked separately — that proof
  does not transfer to this tree.
- `auth-verifier/` — Firebase ID-token verification boundary, synthetic-tested
  only. Not wired to either client or to a backend; the staging handshake is
  a checklist, not a done step (`auth-verifier/STAGING-WIRING-CHECKLIST.md`).

## Proven / not proven

Proven on the integrated tree at `2fef20d` (2026-12-27, Muse's VM, synthetic
data only, per `HANDOFF.md` round 4): backend full discovery 299/299 OK; web
68/68 Node tests + Vite build; worker-d1 78/78; auth-verifier 92/92;
native textual checks pass (brand, entry 15, safety UI 11, UX 11).

Not proven: screenshots of the latest fixes (no Chromium on the VM), APK
compile/device matrix, browser suites on this exact tree, real Firebase
sign-in, real age assurance, staffed moderation, hosted Worker/D1 quota on
the shared free account, Turnstile/distributed abuse limits, live
privacy/terms/deletion pages, creator OBS real flow. These are launch gates,
not polish: see [docs/PRODUCT-LAUNCH-CHECKLIST.md](docs/PRODUCT-LAUNCH-CHECKLIST.md).

## Docs

Start at [docs/README.md](docs/README.md): staging setup, launch gates,
moderation runbook, and Arabic+English privacy/deletion/terms **drafts**
(internal, not published, with operator/Ahmed TODOs). Identity rules:
[docs/TELLMETOO-BRAND.md](docs/TELLMETOO-BRAND.md).

Local setup is documented in each component README. Do not deploy the fixture
backend or expose its local port. No automatic deployment, analytics or paid
services; users, identities and tokens in tests are synthetic.
