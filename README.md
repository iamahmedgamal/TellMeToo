# Q&A Social — internal prototype

Arabic-first social Q&A, private confessions and moderated creator events. Source-only research and development checkpoint; no public service or production credentials.

- `backend/`: SQLite reference HTTP service; proposed D1 schema. 39/39 local HTTP tests on source checkpoint.
- `web/`: responsive PWA, creator and moderation dashboards; internal mock and local HTTP test harness.
- `native-android/`: Android prototype, Kotlin loopback debug bridge and JVM contract tests. This source checkpoint predates final Android device validation and portable build updates.
- No automatic deployment, analytics or paid services. Users, identities and tokens in tests are synthetic.

Local setup is documented in each component README. Do not deploy the fixture backend or expose its local port. Live account/age verification, production moderation/appeals, real Worker/D1 operation, retention and release validation are launch gates.
