# Q&A Social — internal prototype

Arabic-first social Q&A, private confessions and moderated creator events. Source-only research and development checkpoint; no public service or production credentials.

- `backend/`: SQLite reference HTTP service; proposed D1 schema. 39/39 local HTTP tests on source checkpoint.
- `web/`: responsive PWA, creator and moderation dashboards; internal mock and local HTTP test harness.
- `native-android/`: Android prototype, Kotlin loopback debug bridge and JVM contract tests. Debug APK build was validated with portable signing configuration; locale smoke AR→EN→AR passed on both entries; broad device matrix remains pending.
- `auth-verifier/`: Firebase ID token verification boundary, synthetic RSA tests (30 passing). Not yet wired to either client or the backend; actual staging handshake pending.
- `worker-d1/`: local Worker and D1 implementation; 31/31 actual local Miniflare tests (28 core and 3 injected synthetic RSA tests), not full parity with the Python suite. No real Firebase, deployed bindings or actual users.
- No automatic deployment, analytics or paid services. Users, identities and tokens in tests are synthetic.

Local setup is documented in each component README. Do not deploy the fixture backend or expose its local port. Live account/age verification, production moderation/appeals, remote Worker/D1 operation and full contract parity, retention and release validation are launch gates.
