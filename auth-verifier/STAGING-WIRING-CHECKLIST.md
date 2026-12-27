# TellMeToo — auth staging wiring checklist (readiness only, nothing performed)

Status at this checkpoint (`d9698ce`): the verifier in
`auth/firebase-id-token.ts` is source-only and synthetic-tested (113/113:
102 verifier + 11 env-contract, `node --test auth/firebase-id-token.test.mjs
auth/env-contract.test.mjs`, Node 24, no dependencies; re-run 2026-12-27
lane B). The env contract (`parseAuthEnv`/`requireFirebaseStagingEnv`) is
implemented and tested; the staging Worker entrypoint that calls it is not
written yet (see §4). No Firebase
project has been registered, no provider enabled, no Worker deployed, no real
account created. This checklist is the exact sequence for wiring it to a
staging environment later. Every step needs Ahmed's explicit go-ahead for
that step; a go-ahead for one step is not a go-ahead for the next.

Invariants that no step may break: zero cost (Firebase Spark, Cloudflare
Free; no Blaze, Cloud Functions, SMS, Identity Platform upgrade); 18+ pilot;
no fake messages; no paid sender reveal; a private confession never becomes
public; synthetic/test accounts only until the launch checklist gates pass;
no real user data in staging.

## 1. Values Ahmed / the operator must supply (before any console work)

Supply these through a private channel, never in a commit, issue or chat
screenshot. "Secret" below means: never in the repo, never in a client.

| # | Value | Used for | Secret? |
|---|-------|----------|---------|
| 1 | Exact staging Firebase project ID (replacing the fictional `example-qna-staging`) | Verifier `projectId`; defines expected `aud` and `iss` | No, but keep the resource inventory private |
| 2 | Confirmation the project is dedicated to TellMeToo staging, on Spark ($0), with no billing account attached | Zero-cost gate | No |
| 3 | Project support email to show on the Google sign-in screen | Firebase project settings | It becomes public on the consent screen; Ahmed chooses it |
| 4 | Exact Android application ID for the staging build | Registering the Android app in Firebase | No |
| 5 | SHA-1 and SHA-256 signing fingerprints of the staging/debug keystore (release fingerprints later, separately) | Android Google sign-in | No (fingerprints are public identifiers) |
| 6 | Exact staging web origin (scheme + host, no path, no wildcard) | Registering the web app + authorized domains | No |
| 7 | Authorized-domain list for Firebase Auth (the staging origin; loopback only for local debug) | Redirect/popup sign-in | No |
| 8 | Names/emails of the controlled test Google accounts (Ahmed's own test identities, not real users) | Staging smoke tests | Personal data — private channel only |
| 9 | Current terms/privacy policy version string + where the Arabic/English texts live | Server-side age/terms gate records the accepted version | No |
| 10 | Age-eligibility decision: what evidence the 18+ pilot accepts (a checkbox alone is not age assurance) | Gate before any posting/messaging access | No |
| 11 | Cloudflare staging Worker name, account ID, D1 database name + UUID (from the private inventory; see `docs/STAGING-SETUP.md`) | Binding the Worker that will host the verifier | Keep private |
| 12 | Clock-skew setting for the verifier (recommended `60`; allowed 0..300) | `clockSkewSeconds` option | No |

Never supply, at any step: a Firebase service-account JSON/PEM to the repo or
a client (verification needs none — it uses Google's public JWKS); an OAuth
client secret to a client; a real user's token, password or personal data
for testing; production credentials of any other app (Rafeeq included).

Generated files the operator will receive from the consoles and must handle
as directed, not improvise: `google-services.json` (Android app config —
goes only into the native staging build, never treated as a credential and
never a substitute for server verification); the web Firebase config object
(apiKey/authDomain/projectId/appId — an identifier, not permission; database
rules stay locked because all data goes through the Worker); the web OAuth
client ID (used as `serverClientId` on Android). If a console offers to
generate a service-account key during these steps, decline: nothing in this
checklist needs one. FCM server sending is a later, separately approved
step with its own scoped credential.

## 1A. Exact Ahmed steps (his account; Muse must not create accounts)

Project creation and every console action below are Ahmed's, in his own
Google/Cloudflare accounts. Muse prepares values and verifies results;
Muse does not create the project, accept terms, or hold his credentials.
Stop and report if any screen asks for a billing account, Blaze upgrade,
Identity Platform upgrade, or payment method — none is needed or allowed
(zero-cost invariant).

Firebase console, in order:
1. Create a NEW project dedicated to TellMeToo staging (not Rafeeq, not a
   personal project). Name it recognisably (e.g. TellMeToo Staging); the
   generated project ID is value 1 — copy it exactly, it cannot be renamed
   later. Decline Google Analytics for this project (less data, nothing
   here needs it).
2. Confirm the plan shows Spark ($0) and no billing account is attached
   (project settings / usage page). If it offers Blaze, decline.
3. Authentication → Get started → Sign-in method: enable Google ONLY.
   Set the project support email (value 3) when asked. Do not enable
   email/password, phone, anonymous or any other provider.
4. Authentication → Settings → Authorized domains: keep the default
   `*.firebaseapp.com`/`*.web.app` entries, add the exact staging web
   origin host (value 6/7). No wildcards, no unrelated domains.
5. Project settings → Your apps: register the Web app (nickname
   TellMeToo Staging Web; no Firebase Hosting setup needed) and copy the
   config object (apiKey/authDomain/projectId/appId) to the private
   channel. Register the Android app with the exact staging application
   ID (value 4) and the SHA-1/SHA-256 fingerprints (value 5); download
   `google-services.json` and hand it over privately — it goes into the
   native staging build only.
   Fingerprints for a debug keystore, run where that keystore lives:
   `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey`
   (default password `android`); copy the SHA1 and SHA256 lines exactly.
   Release fingerprints are a later, separate step — do not register them now.
6. Do NOT create a service-account key (Project settings → Service
   accounts → Generate new private key): verification uses Google's
   public JWKS and needs no key. If any guide says otherwise, stop.
7. Prepare 2 controlled test Google accounts (value 8) that are not real
   users' accounts; their names/emails stay in the private channel.
8. Hand back privately, in one message: project ID (1), Spark/no-billing
   confirmation (2), support email (3), Android application ID (4),
   fingerprints (5), staging origin (6), authorized domains as set (7),
   test accounts (8), web config object, `google-services.json`.
   Nothing secret is in that list; still keep it out of commits/screenshots
   because it is the resource inventory.

Cloudflare side (also Ahmed's account, when the Worker lane is ready):
9. Set plain vars on the staging Worker exactly:
   `TELLMETOO_AUTH_MODE=firebase-staging`,
   `FIREBASE_PROJECT_ID=<value 1>`, optionally
   `FIREBASE_CLOCK_SKEW_SECONDS=60` and
   `FIREBASE_MAX_TOKEN_LIFETIME_SECONDS=3900` (defaults if unset).
   Ensure `QNA_LOCAL_SYNTHETIC_ONLY` and `FIXTURE_PUBLIC_JWK` are NOT set
   on staging — the env contract refuses to serve (503) if they are.
10. The Worker's digest key is a secret, set only via
    `wrangler secret put QNA_LOCAL_KEY` with a fresh 64-hex-character
    random value generated at that moment (never the lab key, never in
    chat/repo/screenshot). Rotating it invalidates stored digests, so it
    is set once before first sign-in and recorded only in the secret store.

## 2. Wiring sequence (in order; stop at any failed gate)

1. **Confirm the ground.** Re-read `docs/STAGING-SETUP.md`; confirm the
   staging Worker is still deny-all/off with no route, no preview URLs and
   no D1 binding, and D1 schema state matches the private inventory. If
   anything differs, stop and report — do not "fix" resources ad hoc.
2. **Register apps, provider still disabled.** In the dedicated Spark
   project, register the Android app (value 4 + fingerprints 5) and the web
   app (origin 6). Set the support email (3) and authorized domains (7).
   Do not enable any sign-in provider yet.
3. **Enable Google sign-in only.** Firebase Authentication, Google provider,
   no phone/SMS, no anonymous, no email/password, no Identity Platform
   upgrade. The verifier + Worker accept `provider === 'google.com'` only;
   enabling another provider would create identities the backend rejects.
4. **Worker configuration (env contract, implemented).** The staging
   entrypoint (not yet written, §4) must call
   `requireFirebaseStagingEnv(env)` at startup/cold start and build the
   verifier with `createFirebaseVerifierFromEnv(env)` — plain vars exactly
   as in §1A step 9. Missing/empty/mismatched configuration, the fictional
   `example-qna-staging`, a `demo-*` project, or a leftover synthetic flag
   / fixture JWK binding all throw `AuthConfigError` and the entrypoint
   answers 503 `auth_unavailable` to every request: never a fallback
   project, never synthetic tokens in staging. Contract + tests:
   `auth/firebase-id-token.ts` (`parseAuthEnv`), `auth/env-contract.test.mjs`.
5. **Identity mapping before first sign-in.** The production mapping table
   (§4) must exist with its unique constraints before any test account signs
   in, so the first login exercises the real create-or-load path: pending
   age/terms state, no posting/messaging/search access until the gate in
   values 9–10 passes, no merging on matching email, internal account ID
   randomly generated and never exposed, Firebase UID never exposed.
6. **JWKS live check (read-only).** Fetch
   `https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com`
   once and record: HTTP status, `Cache-Control` and `Age` headers, key
   count, and that each key's fields stay within the verifier's parser
   (`kty`/`kid`/`n`/`e`/`alg`/`use`, optional `key_ops: ["verify"]`).
   Schema was last verified 2026-12-26 (2 keys, `e` = 65537, 40-hex kids);
   kids rotate, so compare shape, never pin kid values. If the shape has
   changed, stop: update the verifier and its tests first, in this lane.
7. **Client wiring.** Web: pinned Firebase Auth JS, `GoogleAuthProvider`,
   popup/redirect on the exact origin, `getIdToken()` sent as
   `Authorization: Bearer …` to the staging Worker over HTTPS only; never
   in a query string, never manually in `localStorage`; one forced refresh
   on 401, then gate/error. Native: pinned Firebase BoM + Credential
   Manager, web OAuth client ID as `serverClientId`,
   `signInWithCredential`, then `getIdToken(false)`; handle cancellation,
   no Play services, offline cached auth (no server mutation), expiry.
   Neither client sends the raw Google OAuth ID token — only the Firebase
   ID token.
8. **Smoke test with test accounts only (value 8).** Two test identities,
   Arabic and English names. Expected matrix, all of it, before calling
   staging auth working:
   - valid token → 200 on `/v1/me`, response contains no Firebase UID,
     email or internal mapping;
   - token from another project / wrong audience / wrong issuer → 401;
   - expired token replayed → 401; token with `exp-iat` over the cap → 401;
   - non-Google provider token → 401;
   - valid token, age/terms not yet accepted → 403 gate, no content access;
   - valid token after suspension (cutoff set) → 401 even though unexpired;
   - provider-side disable and `revokeRefreshTokens` (test account) → the
     still-unexpired ID token is 401 on `/v1/me`, export and delete once the
     internal status/cutoff is written, and a fresh sign-in after the cutoff
     works again; revocation lookup outage (simulated) → 503, never a pass;
   - account deletion/export without fresh sign-in → rejected until
     re-authentication, then allowed with explicit confirmation;
   - account deletion/export/identity/privacy/admin actions without fresh
     sign-in (auth_time older than 300s, even with a current refreshed
     iat/exp) → 401 `{error:'fresh_auth_required'}`, no mutation, ordinary
     routes still work; after re-authentication (not silent refresh) the
     same action is allowed, deletion still needs explicit confirmation;
   - export pagination that crosses the 300s window → next page returns
     `fresh_auth_required`; client re-authenticates and resumes the cursor;
   - sign-out clears that client only; the other client keeps working;
   - JWKS endpoint unreachable (simulated) → 503 `auth_unavailable`, never
     a silent pass and never acceptance of an expired cached key;
   - env contract: staging Worker with mode unset, project set to
     `example-qna-staging`, or `QNA_LOCAL_SYNTHETIC_ONLY` left set → 503
     `auth_unavailable` on every route including `/v1/me`, no synthetic
     token accepted;
   - private confession stays recipient-only across both test accounts;
     guest cannot impersonate an account.
9. **Abuse controls before any wider pilot.** Cloudflare edge rate limit on
   auth routes plus per-actor/target budgets, blocklist both directions,
   report/moderation path staffed. Isolate-level unknown-kid throttling in
   the verifier is not a global abuse limit.
10. **Record and roll back cleanly.** Write what was enabled, where, and the
    smoke results into the handoff note. Rollback at any point = disable
    the Google provider and return the Worker to deny-all; test-account
    data is deleted, not kept "just in case".

## 3. What the verifier already guarantees (so staging tests target the rest)

RS256 only with an exact `alg`/`kid`/`typ` header allowlist; exact issuer
and scalar audience for the configured project; bounded lifetime
(`exp-iat` ≤ 3900s by default) and strict expiry (clock skew never extends
`exp`); duplicate-key claim smuggling rejected; Google JWKS from the fixed
HTTPS endpoint only, no redirects, size-capped streaming read, cached per
`Cache-Control`/`Age`, fail-closed on outage with no stale-key acceptance;
unknown-kid refresh throttled per isolate; identity returned is only
`{uid, authTime, issuedAt, expiresAt, provider}` — no email, profile or
custom claims ever reach the caller. Replay inside the token lifetime is
normal bearer behaviour; the bounds are expiry, the lifetime cap, the
caller's `assertAuthNotRevoked` cutoff and `assertFreshAuth` gate.

## 4. Cross-lane changes owed (not done here; owners in parentheses)

- **worker-d1/** — DONE 2026-12-26: `test/fixtures/firebase-id-token.ts`
  re-synced byte-identical to `auth/firebase-id-token.ts` (lifetime cap,
  header allowlist, duplicate-key rejection, JWKS exponent/`key_ops`/
  streaming cap, revocation/fresh-auth helpers);
  `worker-d1/test/firebase.test.mjs` now fails on any drift from the
  canonical source and proves the lifetime cap through the Worker. It is
  still a copy, not an import: when the Worker gets a real build, import
  the single source and delete the fixture.
- **worker-d1/** — fresh-auth gate is wired in the synthetic fixture
  assembly: `isFreshAuthRoute` (export, account deletion, profile/settings/
  safety PATCH, admin config/decision) requires auth_time within 300s for
  Firebase identities and returns 401 `fresh_auth_required`; a synthetic
  opaque token cannot satisfy it once a verifier is injected. Still owed:
  production identity mapping replacing the fixture-named
  `firebase_fixture_identities` with a real table keyed uniquely on
  `(provider_project, firebase_uid)` → random internal account ID, with
  `tokens_valid_after_ms`, active/banned/deleted status, accepted
  terms-version and age-eligibility columns; transactional create-or-load;
  `createRevocationChecker` (or the cutoff check it wraps) on every
  protected route — the local Worker already enforces
  `tokens_valid_after_ms` (migration `0006`) in `Store.auth`, so staging
  inherits the behaviour once the production table carries the column;
  `assertFreshAuth` before deletion/export/admin (already enforced in the
  fixture assembly); staging entrypoint module that calls
  `requireFirebaseStagingEnv` + `createFirebaseVerifierFromEnv` and refuses
  synthetic tokens (`syntheticTokensAllowed:false`), fail-closed 503 on
  `AuthConfigError`; Worker error mapping already keeps the boundary codes
  distinct (`keys-unavailable`→503 `identity_keys_unavailable`,
  `revocation-unavailable`→503 `auth_unavailable`,
  `fresh-auth-required`→401 `fresh_auth_required`, tested in
  `worker-d1/test/firebase.test.mjs`). The Python backend mirrors the same
  fresh-auth route set/window/error for its synthetic tokens and has no
  Firebase verifier (reference-only, below).
- **worker-d1/** — typecheck the verifier with the Worker's pinned
  TypeScript/Worker types (this lane has no compiler; execution is tested,
  types are not), and add the §2.8 matrix as Worker integration tests.
- **web/** — Firebase Auth JS integration per §2.7; remove/never ship the
  lab role switcher and localhost links in any staging build that real
  testers touch.
- **native-android/** — Firebase BoM/Credential Manager integration per
  §2.7 plus `google-services.json` handling for the staging application ID;
  APK/device proof remains owed (no Java/Android SDK on the Muse VM).
- **backend/** — Python reference implementation has no Firebase verifier;
  if it ever serves staging traffic it needs the same checks (or stays
  reference-only, which is the current assumption — confirm explicitly).

## 5. Go / no-go

Go for staging sign-in only when ALL of these hold, evidenced, not assumed:

- Ahmed supplied values 1–12 (§1) privately and completed §1A in his own
  accounts: dedicated Spark project, no billing, Google provider only,
  exact authorized domains, apps registered, no service-account key created.
- Env contract passes on the staging Worker (`requireFirebaseStagingEnv`)
  and the three env-contract smoke cases in §2.8 return 503 as specified.
- Production identity mapping (§4) exists before first sign-in; revocation
  cutoff + fresh-auth gates pass the full §2.8 matrix with test accounts,
  including disable/revoke replay and fresh-sign-in-after-cutoff.
- JWKS live shape re-verified (§2.6); age/terms gate (values 9–10) blocks
  content access until accepted; private confessions stay recipient-only.
- Zero cost confirmed: Spark + Cloudflare Free, no Blaze/Functions/SMS/
  Identity Platform; 18+ pilot, no fake messages, no paid sender reveal.

Anything missing is a no-go: the Worker stays deny-all/lab-gated and the
Google provider stays disabled. Rollback is §2.10 at any point.
