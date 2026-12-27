# TellMeToo

**Ask. Tell. Connect. / اسأل. صارح. اتواصل.**
Arabic-first social Q&A, private confessions and moderated creator events for an adults-only pilot.

Canonical repository: [iamahmedgamal/TellMeToo](https://github.com/iamahmedgamal/TellMeToo). Start from current main once this integration is accepted; [HANDOFF.md](HANDOFF.md) is the single current state, provenance, evidence and pending gate note. Historical branches remain untouched as recovery references, not separate production sources.

**Internal source and synthetic trial, not a real public service.** Current design follows the approved cobalt/ink/off-white/grey brand, two speech bubbles and bold wordmark. Read [brand rules](docs/TELLMETOO-BRAND.md). Do not reinterpret or regenerate identity. All private messages remain private, no sender reveal, no fake activity, no real age assurance from a checkbox. No paid services.

## Components
- web/: responsive PWA, AR/EN, guest/member/creator/moderation, local fixture and HTTP modes, carefully limited synthetic trial; see [web README](web/README.md).
- native-android/: Compose prototype; no release build enabled. Actual Android compile/device of this canonical candidate remains pending.
- backend/: Python/SQLite reference service; 341 local tests.
- worker-d1/: actual local Workerd/D1, isolated fail-closed production entry and migrations 0001–0008; 137 local tests. No hosted production changes.
- auth-verifier/: Firebase verifier and config gates, 113 local tests; real provider/staging/app provisioning still unproven.

Web build and 122 Node tests pass, 45 fresh corrected browser captures with synthetic data; native 40 host domain tests plus source/contrast guards. See HANDOFF for evidence scope; no test count implies complete launch readiness.

## Run and review
Follow component READMEs, use local loopback and fictional fixtures only. The trial hosting is separate from canonical source and must never use real data/auth. Do not deploy from this branch simply because Git was updated. No live credentials or resource IDs in repository; no paid service, unattended deploy or workflow added. Start settings and gate review at [docs/README.md](docs/README.md), [launch checklist](docs/PRODUCT-LAUNCH-CHECKLIST.md) and [staging setup](docs/STAGING-SETUP.md).
