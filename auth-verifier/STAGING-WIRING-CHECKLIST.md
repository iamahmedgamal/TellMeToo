# TellMeToo — auth staging wiring checklist (readiness only, nothing performed)

Status at this checkpoint: the verifier in `auth/firebase-id-token.ts` is
source-only and synthetic-tested (101/101, `node --test
source-only and synthetic-tested (93/93, `node --test
auth/firebase-id-token.test.mjs`, Node 24, no dependencies). No Firebase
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
4. **Worker configuration.** The Worker lane sets the project ID from server
   configuration (proposed plain variable `FIREBASE_PROJECT_ID`, value 1;
   it is not a secret and needs no secret binding) and constructs the
   verifier once per isolate:
   `createFirebaseVerifier({ projectId: env.FIREBASE_PROJECT_ID, clockSkewSeconds: 60 })`.
   Missing/empty/mismatched configuration must fail closed (503
   `auth_unavailable`), never fall back to `example-qna-staging` or to
   synthetic tokens. The synthetic-token path and the fixture identity
   table must be unreachable in staging (see §4).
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
  `assertFreshAuth`
  before deletion/export/admin; synthetic-token auth path compiled or
  configured out of staging/production, fail-closed if configuration is
  missing.
  `assertAuthNotRevoked` on every protected route (revocation is NOT wired
  yet); synthetic-token auth path compiled or configured out of
  staging/production, fail-closed if configuration is missing. The Python
  backend mirrors the same route set/window/error for its synthetic tokens.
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

Go for staging sign-in only whe