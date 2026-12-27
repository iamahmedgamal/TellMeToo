# TellMeToo — isolated staging setup / operator handoff
**Internal lab. No public launch, no production, zero cost.** Remote status at this checkpoint: D1 migrations have **not** been remotely applied, Worker stays deny-all/off, Firebase app/provider configuration and real identity tests remain pending. All resource identifiers in this repository guide are placeholders; the owner-approved private resource inventory is supplied separately through a private channel. Do not create a duplicate resource, deploy a Worker, register apps/providers, set a public support email, grant access, request/generate keys, enable billing or send production notifications as incidental setup.

This is a checklist, not a narrative: work top to bottom, tick each box with
its evidence (§8), and **stop at the first failed or unexpected item** —
report it, do not improvise a fix on real resources. Every step needs
Ahmed's explicit go-ahead for that step; a go-ahead for schema is not a
go-ahead for auth, a route, or real users. Auth wiring sequence and its
smoke matrix live in `../auth-verifier/STAGING-WIRING-CHECKLIST.md`; launch
gates in [PRODUCT-LAUNCH-CHECKLIST.md](PRODUCT-LAUNCH-CHECKLIST.md).

Preflight (all must be true before any remote command):
- [ ] Ahmed's go-ahead recorded for this exact step, naming the resource.
- [ ] Private inventory in hand: Worker name, Cloudflare account ID, D1 name
  + UUID, Firebase project ID — matched character-for-character against the
  consoles, and confirmed dedicated to TellMeToo (never Rafeeq or another app).
- [ ] Cloudflare Workers **Free** and Firebase **Spark $0** confirmed in the
  dashboards, no billing account attached, shared-account quota headroom noted.
- [ ] Worker deny-all/off: workers.dev route OFF, preview URLs OFF, no
  custom domain/route/trigger, placeholder returns 404/no-store.
- [ ] Source tree frozen at a named commit; migration blob IDs (§1) match.
- [ ] No real user data will enter staging; test accounts are controlled
  synthetic identities only.

## 1. Pin verified source and migration files
Integration commit `d871e33` (branch `muse/working`, 2026-12-27, round 6 competitor/global). Blob IDs below were re-verified against the `d871e33` tree (2026-12-27, staging-prep lane); if any differs at the frozen commit, stop and inspect the migration diff before any remote step. Exact migration Git blob IDs:
- `worker-d1/migrations/0001-core.sql`: `358ef2b24c95d65e1b67f9806a7c80928dfe98c6`
- `worker-d1/migrations/0002-usage-guard.sql`: `0f4aed2d48d52ac05affdb69772a2d2e588e0851`
- `worker-d1/migrations/0003-recipient-safety.sql`: `a157c09869339455750291e4a403ced484e1f0f6`
- `worker-d1/migrations/0004-admin-overview-index.sql`: `506867fe5bc2ebfa0e82ff7710b098db1c2c7e49`
- `worker-d1/migrations/0005-retention-indexes.sql`: `84f8cf0d938338eb2a78b36f263f07f851268f04`
- `worker-d1/migrations/0006-revocation-cutoff.sql`: `c59aea0c3253280b9fa544f3f2d64f2645104dca`
- `worker-d1/migrations/0007-polls-event-window.sql`: `99dc7c678babdac9ca01a0021d78176ed27cf4e4`
Local proof on `d871e33` (synthetic only, per `HANDOFF.md` round 6): web 108/108 + Vite build, worker-d1 115/115, auth-verifier 102/102 (re-run 2026-12-27 staging-prep), backend discovery 328 ran with 1 alias-assertion failure since fixed + targeted competitor suite 7/7 (full backend rerun still owed for an exact claim). This is not hosted staging or production proof. Revocation cutoff (migration 0006, enforced in `Store.auth` on every protected route) and the 300s fresh-auth gate are wired in the synthetic fixture assembly; what remains is the production identity mapping and hosted proof. **Staging with real test identities must not start until the serving stack is chosen, production identity mapping exists (the default Worker export injects no Firebase verifier and only runs behind the `QNA_LOCAL_SYNTHETIC_ONLY=explicit-local-test` lab gate — deploying `worker.mjs` as-is gives 404 or a synthetic lab, never staging auth), synthetic-token/fixture paths are unreachable, and suspension-survives-deletion is designed** (launch checklist, Data/privacy/parity).
## 2. Owner resources & safety invariant
- Existing dedicated Cloudflare account Worker and D1, Workers **Free** only. Obtain approved Worker name, account ID, D1 name and UUID from private inventory; verify the exact resource, not any other app. Keep Workers.dev route **OFF**, preview URLs **OFF**, custom/domains/routes/triggers **none** and active deny-all placeholder 404/no-store. No DB binding until authorized protected test; no real app code deployed yet. No public API.
- Existing dedicated Firebase project, **Spark $0/month** only; Analytics & optional Gemini are not required. Keep other apps/projects unchanged. No registered app or real provider setup before explicit owner approval of final application ID, website origin and project support email.
- No Cloudflare Paid plan, AI Gateway prepaid credits, R2, Cloud Storage, Firebase Blaze, Functions, SMS, or broader access. No account keys, OAuth client secrets, Firebase service account JSON/PEM, tokens, IDs/case data, raw logs, or personal records in source, issue, chat or commit. Keep the project's actual resource inventory private.
Cloudflare accounts' Workers and D1 quotas are shared; verify current Free limits in dashboards before any remote operation. Official: https://developers.cloudflare.com/workers/platform/limits/ and https://developers.cloudflare.com/d1/platform/pricing/ .
## 3. Initialize schema safely (owner-authorized staging only)
Prefer official CLI migration tracking rather than manually pasting ALTER statements into the SQL console. On the existing authorized account, verify D1 UUID exactly and inspect only target DB schema. No real data or synthetic users are needed.
1. Confirm Worker deny-all/off, no route, preview, DB binding. Check Free plan and account, check existing tables; if not empty, stop and inspect migration history/safety. Never drop/recreate or overwrite existing data.
2. Use pinned, official Cloudflare CLI already installed/authenticated with required account/D1 permission. Do not broaden credentials or create a token as workaround. The example file `docs/wrangler-staging.example.jsonc` contains only placeholders and is intentionally NOT deployable. If using Wrangler, copy into a private untracked file at repository root and replace identifiers with approved values; config must point precisely to `worker-d1/migrations`. Do NOT commit the private config. Note the distinction that confuses operators: the `d1_databases` entry in that private file only tells the CLI which database migrations target — it is **not** a deployed Worker binding until a Worker is deployed with it, which this guide never authorises. Correctly scoped official CLI commands:
```bash
# Read-only first, explicit remote target. Confirm D1 UUID/account match private inventory.
npx --no-install wrangler d1 list --json
npx --no-install wrangler d1 execute "<STAGING_D1_NAME>" --remote --config "<PRIVATE_WRANGLER_CONFIG>" --command "SELECT name,type FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name;"
npx --no-install wrangler d1 migrations list "<STAGING_D1_NAME>" --remote --config "<PRIVATE_WRANGLER_CONFIG>"
# Only if verified target, empty/no user data, migrations unapplied, owner authorizes applying:
npx --no-install wrangler d1 migrations apply "<STAGING_D1_NAME>" --remote --config "<PRIVATE_WRANGLER_CONFIG>"
# Verify no pending files after successful migration; only expected schema and system rows.
npx --no-install wrangler d1 migrations list "<STAGING_D1_NAME>" --remote --config "<PRIVATE_WRANGLER_CONFIG>"
npx --no-install wrangler d1 execute "<STAGING_D1_NAME>" --remote --config "<PRIVATE_WRANGLER_CONFIG>" --file "docs/verify-staging-schema.sql"
```
Do not use `--force` or `--yes`; read the confirmation before proceeding. Official `cf d1 migrations apply <UUID> --dir worker-d1/migrations` is compatible, explicitly remote **by default**; prefer existing tool, do not install both extras. Wrangler `--remote` explicit and use `--local` only for local dry run. Source: https://developers.cloudflare.com/d1/reference/migrations/ and https://developers.cloudflare.com/d1/cli-commands/ .
If using Cloudflare console, the seven migrations are versioned in order. **0003 ALTER is not idempotent**; never rerun blindly or pretend it was applied. CLI creates/tracks `d1_migrations` and rolls back a failing migration while preserving the prior successful migrations. A manual console run must be reconciled to real, inspected schema/history before any CLI apply; avoid fabricating migration rows. Stop on partial/error. Do not execute token/session SQL or direct live inserts.
Expected exact local initialization: 25 application tables (excluding SQLite internals and the CLI bookkeeping table), 12 explicit indexes (0004 adds `cases_overview_idx`; 0005 adds retention indexes; 0007 adds `polls_owner_idx` + `poll_votes_poll_idx`), 1 trigger `usage_negative_guard` (re-verified 2026-12-27 by applying 0001–0007 to in-memory SQLite). CLI may add `d1_migrations` with 7 filenames; expected `config` 1 system row (default flags0), `revision` 1 row rev0; other 23 application tables empty (no synthetic accounts, token mappings, profiles, messages, reports, guests, events, polls, usage, audit, or real user data — `synthetic_tokens` and `firebase_fixture_identities` in particular must be empty and stay unreachable). `blocks.handle`, `questions.recipient_filtered`, encrypted `recipient_safety`, `firebase_fixture_identities.tokens_valid_after_ms`, `events.opens_at/closes_at` present. Run included read-only SQL (`docs/verify-staging-schema.sql`) to verify: it now also counts explicit indexes and the trigger and lists them by name — every number must match this paragraph exactly, and any extra table/index/row is a stop, not a shrug. Keep route OFF and app deny-all even after schema. Do not bind or deploy as part of migration.

Abort/rollback for this section: if a migration errors partway, stop; do not rerun blindly (0003 is not idempotent), do not hand-edit `d1_migrations`, do not drop/recreate the database. Record the exact error and the schema state from the read-only checks, keep the Worker deny-all, and escalate to Ahmed with that record. There is no down-migration in this repo; "rollback" of schema means leaving the isolated staging database untouched and unused until Ahmed decides, never destructive cleanup on shared resources.
## 4. Firebase Spark identity checklist (NOT registered/enabled by this guide)
1. Product name is owner-approved (TellMeToo; see TELLMETOO-BRAND.md). Owner chooses the exact Android package/application ID; keep QA debug and future release signing separate, whole app no package rename without approval. Choose controlled website origin and project support email to display publicly, then register Android/web apps in dedicated Firebase Spark project. Do not reuse Rafeeq/other Firebase project or keys. Android needs approved SHA-1 (and relevant SHA-256 signing fingerprint) for actual installed test build; download updated `google-services.json` in native app only for approved project; web Firebase client config is distinct. Never publish OAuth secret/service account/auth token.
2. Firebase Auth Classic Google sign-in (not phone/SMS, no Identity Platform upgrade; defer enabling provider until chosen identity, support email and registration). Verify allowed auth domain(s) only exact approved website/appropriate loopback debug; no wildcard/untrusted origin. Android Credential Manager Google sign-in → Firebase Auth credential; web authorized Google sign-in → Firebase ID token, same verified UID. Official https://firebase.google.com/docs/auth/android/google-signin and https://firebase.google.com/docs/auth/web/google-signin .
3. Backend accepts Firebase ID token only over protected TLS; verify exact project audience/issuer, signature, expiry, subject, supported provider, trusted key source and rotation. The separate verified RSA adapter is source-only; production identity mapping, revocation/session expiry/re-auth on account delete, server-controlled role, verified 18+/terms, account provisioning, abuse limits, moderation and privacy must be implemented and tested. Do not trust client role/age/email or manufacture guest adult proof. Never expose internal anonymous sender IDs, claims, profile, email, or token. Current local Worker disables actual Firebase JWT, uses synthetic fixtures only. Do not enable its local synthetic auth in real service.
4. Firebase Authentication gives identity, not actual moderation, age verification, server roles or permission to disclose user data. Guest adult attestation must be legitimate independent mechanism. Google Play age-restricted anonymous core communication rules, child safety, moderation/report/block and deletion obligations must gate public release.
5. Spark remains $0, no billing association or paid Google API. Do not use Firebase Storage (Blaze gate), Firestore as duplicated feed/inbox, Cloud Functions, SMS or other chargeable products. Official https://firebase.google.com/docs/projects/billing/firebase-pricing-plans .
## 5. FCM later, no secrets now
- Once exact Android app registration and owner approval, integrate Firebase SDK in native app, POST_NOTIFICATIONS runtime permission Android13+, opt-in after explaining notifications; respect disabled permission and avoid auto-init before consent. Implement actual registration identifier lifecycle using currently supported Firebase SDK; server associates registration only with verified UID/device, never topics that leak private inbox. Remove stale registration on sign-out/delete/disabled; don't log identifier. Test on a disposable signed tester device, not user account.
- Backend must use FCM HTTP v1, short-lived OAuth access token from securely managed authorized service identity, least privilege target-only; no service account generation/IAM role grant in this guide. Never place private credentials in Android/web, project source or public repo. Explicit security approval required for any new credentials or secret binding. Push only generic “New message”; no question/confession/sender identity in lock screen, push logs, or notification payload; app fetches after normal authenticated read. Avoid FCM topics for private data.
- Verify same dedicated Spark project, no billing: FCM itself no-cost per Firebase pricing, but not all Google Cloud services are free. Read official https://firebase.google.com/docs/cloud-messaging/android/get-started and https://firebase.google.com/docs/cloud-messaging/send/v1-api . No actual push, app registration, service credential or FCM enablement has been done by this guide.
## 6. Before any real staging/public enablement
Approved appID/origin/support email (name already approved: TellMeToo); verify Firebase project + protected auth provisioning/age/revocation; controlled guest identity & distributed abuse limits; real encryption key rotation, retention/deletion/privacy/child safety; actual isolated end-to-end 2-account authentications and anonymous/moderation tests, verified quotas/cost; UI client integration; protected route/secret verification. Public route stays off until real backend code and safety gates approved. No direct main push, deployments, Play release, or public rollout implied by this handoff.
## 7. Staging acceptance script (synthetic identities only)
Run only after §§1–4 gates pass and Ahmed authorises test identities. Two
controlled test accounts (AR and EN names) plus one guest flow; record
pass/fail per line, never tokens or message text:
- [ ] Sign-in both accounts; `/v1/me` returns no Firebase UID, email or
  internal mapping; wrong-project/expired/non-Google tokens rejected 401.
- [ ] Age/terms gate: no content access before it passes (403), access after.
- [ ] Private confession A→B: visible to B only; never in feed, public
  profile, OBS selection or export of a third party; export of B masks it
  once held/hidden/reported/blocked (parity behaviour, §1).
- [ ] Public question: sender consent → recipient confirmation+answer →
  moderation approval, in that order; refusal at each step stays non-public.
- [ ] Report serious reason → quarantined for everyone at once; dismiss does
  not restore. Block both directions; unblock restores nothing.
- [ ] Hidden words filter new matches; removing the word resurrects nothing.
- [ ] Guest send with receipt; withdraw within 7 days; expired receipt fails.
- [ ] Pauses: `publicationPaused` clears OBS selections immediately;
  `guestsPaused` stops guest sending; `intakePaused` stops submissions while
  report/block/delete still work on the safety budget.
- [ ] Export then delete one test account (re-auth + explicit confirmation);
  profile/messages gone, username stays reserved, audit anonymised, the
  other account unaffected; suspended source stays suspended after deletion.
- [ ] Polls + scheduled event window: poll options safety-screened, one
  changeable vote, results hidden until ≥5 votes/close (creator included);
  submissions/OBS/publish refused outside `[opensAt, closesAt)`.
- [ ] Automations dry-run first (`QNA_CRON_DRY_RUN=1`): counters only, no
  writes, no provider quota spent; then one real tick records a `cron_run`
  audit row. AI stays `AI_TRIAGE_ENABLED=0` until Ahmed supplies a free-tier
  key as a secret; crisis case escalates high with the Find A Helpline /
  IASP global directory in the resources copy.
- [ ] Quota/cost: dashboard readings before/after, still Free/Spark, no
  billing attached; exhaustion returns explicit 429/503, never fake success.
  Count existing Cron Triggers on the shared account first (Workers Free =
  5/account across all apps; TellMeToo needs exactly 1 hourly trigger).
- [ ] Teardown: provider disabled or test identities removed per Ahmed's
  instruction, Worker back to deny-all, test data deleted — not kept
  "just in case".

## 8. Evidence record (fill in, keep private, commit no secrets)
For each staging step record: date/time (Africa/Cairo), operator, Ahmed's
go-ahead wording, frozen commit hash, migration blob IDs checked, resource
names matched against private inventory (yes/no — never paste IDs, UUIDs,
tokens, emails or screenshots of consoles into the repo/chat), commands run
(redacted), exact outputs that prove the expected state (counts from
`verify-staging-schema.sql`, smoke-matrix line results), quota readings,
anything unexpected and where work stopped. Update `HANDOFF.md` in the same
push that records a completed step; a step with no record did not happen.
