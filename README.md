# TellMeToo — internal prototype

TellMeToo is the approved product name: Ask. Tell. Connect. Arabic-first social Q&A, private confessions and moderated creator events. The existing repository was renamed from qna-social to [iamahmedgamal/TellMeToo](https://github.com/iamahmedgamal/TellMeToo); branch history and package IDs are unchanged. Source-only research and development checkpoint; no public service or production credentials.

- `backend/`: SQLite reference HTTP service; proposed D1 schema. 39/39 local HTTP tests on source checkpoint.
- `web/`: responsive PWA, creator and moderation dashboards; internal mock and local HTTP test harness.
- `native-android/`: Android prototype, Kotlin loopback debug bridge and JVM contract tests. Debug APK build was validated with portable signing configuration; locale smoke AR→EN→AR passed on both entries; broad device matrix remains pending.
- `auth-verifier/`: Firebase ID token verification boundary, synthetic RSA tests (30 passing). Not yet wired to either client or the backend; actual staging handshake pending.
- `worker-d1/`: local Worker and D1 implementation; 37/37 actual local Worker tests and 39/39 unchanged Python HTTP contract assertions replayed against local D1; independent Python reference also 39/39. Invalid-attempt limits remain per-isolate, not distributed edge protection. No real Firebase, deployed bindings or actual users.
- No automatic deployment, analytics or paid services. Users, identities and tokens in tests are synthetic.

Local setup is documented in each component README. Do not deploy the fixture backend or expose its local port. Live account/age verification, production moderation/appeals, remote Worker/D1 operation and production-scale security/parity, retention and release validation are launch gates.

## Latest internal review

Current integration lives on branch `muse/working` (see `HANDOFF.md` for exact state); it merges the integrated-brand checkpoint `cb42981` with the canonical-README, local-auth, premium-visual and native-premium review branches. See [brand system](docs/TELLMETOO-BRAND.md) and [integrated safety/admin review](docs/INTEGRATED-SAFETY-REVIEW.md). Web brand and local synthetic safety/admin flows have browser verification; native safety has actual prior local loopback checks, while the newest native brand source still needs its final Android runtime validation. No production deployment, real user data or release is claimed.
