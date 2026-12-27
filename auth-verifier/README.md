# Q&A social staging: Firebase token verification boundary (source only)

In lab/tests the exact expected project is the fictional `example-qna-staging`; in staging it is Ahmed's real project ID from the env contract below. Configure server-side, never derive it from a request. No Firebase account/provider has been enabled by this module. No service-account keys, paid services, SDK install, or deployed Worker. Tests use ephemeral RSA key generation, synthetic UIDs only, no network. Node 24 executes the TypeScript with native type stripping; actual Wrangler deployment and Google client sign-in remain untested. The file uses WebCrypto, standard fetch and AbortSignal only. The service-account JWKS endpoint is the same Google-owned signing account whose X.509 keys Firebase documents; Google documents its JWK URL form. It is fixed, HTTPS, no redirects, no token-controlled URL. The endpoint's real response schema was fetched read-only on 2026-12-26 (public keys only, no account): 2 RSA keys, fields exactly `use`/`e`/`kty`/`kid`/`n`/`alg`, `e` = `AQAB` (65537), 40-hex-character `kid`s, no `key_ops` — all inside this verifier's strict parser. Kids rotate; never pin them. Response cache headers were not observable in that fetch, so confirm `Cache-Control`/`Age` behaviour once at wiring time (checklist step 6).

Official references:
- Firebase ID-token constraints and signing certificate account: https://firebase.google.com/docs/auth/admin/verify-id-tokens
- Google service-account JWK URL form: https://cloud.google.com/iam/docs/service-account-creds
- Firebase decoded claims: https://firebase.google.com/docs/reference/admin/node/firebase-admin.auth.decodedidtoken
- Google Android auth: https://firebase.google.com/docs/auth/android/google-signin
- Google web auth: https://firebase.google.com/docs/auth/web/google-signin
- Firebase FCM Android: https://firebase.google.com/docs/cloud-messaging/android/get-started
- FCM web: https://firebase.google.com/docs/cloud-messaging/web/get-started
- Firebase pricing: https://firebase.google.com/docs/projects/billing/firebase-pricing-plans

## Worker integration

```ts
import { requireFirebaseStagingEnv, createFirebaseVerifierFromEnv, extractBearer,
  FirebaseAuthError, createRevocationChecker, assertFreshAuth } from './auth/firebase-id-token';
// Startup / isolate cold start: throws AuthConfigError unless the env contract
// is exactly firebase-staging (see below). On throw, answer every request
// 503 {error:'auth_unavailable'}; never fall back to lab or synthetic tokens.
const config = requireFirebaseStagingEnv(env);
const verify = createFirebaseVerifierFromEnv(env);
const assertIdentityNotRevoked = createRevocationChecker(async uid => accountState(uid));
// In a protected request handler, before any account DB access:
try {
  const identity = await verify(extractBearer(request.headers));
  if (identity.provider !== 'google.com') return json401();
  // Revocation on EVERY protected route: accountState reads ONLY the
  // server-owned row {status, tokensValidAfterMs} or null when unmapped.
  // No caching; lookup failure/timeout/malformed state throws
  // 'revocation-unavailable' (503, never a silent pass);
  // disabled/revoked/suspended/deleted/unknown/pre-cutoff are all the same
  // 'invalid-token' 401, so the response is not an account-state oracle.
  await assertIdentityNotRevoked(identity);
  // Sensitive routes only (deletion, export, identity/privacy, admin):
  if (isSensitiveRoute(request)) assertFreshAuth(identity, config.freshAuthMaxAgeSeconds);
  // Resolve identity.uid to the internal account server-side; enforce
  // active/not-banned/not-deleted, current terms and 18+ age policy; then
  // route using ONLY the internal account ID and server-side permissions.
} catch (e) {
  if (e instanceof FirebaseAuthError && e.code === 'fresh-auth-required')
    return Response.json({error: 'fresh_auth_required'}, {status: 401, headers:{'Cache-Control':'no-store'}});
  const unavailable = e instanceof FirebaseAuthError &&
    (e.code === 'keys-unavailable' || e.code === 'revocation-unavailable');
  return Response.json({error: unavailable ? 'auth_unavailable' : 'unauthorized'},
    {status: unavailable ? 503 : 401, headers:{'Cache-Control':'no-store'}});
}
```

## Environment contract (fail-closed, implemented + tested)

`parseAuthEnv(env)` / `requireFirebaseStagingEnv(env)` in
`auth/firebase-id-token.ts` is the only place auth mode is decided. There is
no default mode and no fallback project. All values are Worker plain vars;
none is a secret (verification uses Google's public JWKS — no
service-account key exists in this design, and none may be created for it).

| Variable | firebase-staging | lab-synthetic |
|---|---|---|
| `TELLMETOO_AUTH_MODE` | exactly `firebase-staging` | exactly `lab-synthetic` |
| `FIREBASE_PROJECT_ID` | Ahmed's real staging project ID (required; `example-qna-staging` and `demo-*` rejected) | unset, or exactly `example-qna-staging` (a real project in the lab is rejected) |
| `FIREBASE_CLOCK_SKEW_SECONDS` | optional integer 0..300, default 60 | optional, default 0 |
| `FIREBASE_MAX_TOKEN_LIFETIME_SECONDS` | optional integer 60..7200, default 3900 | optional, default 3900 |
| `QNA_LOCAL_SYNTHETIC_ONLY` | must be unset (synthetic path unreachable) | must be `explicit-local-test` |
| `FIXTURE_PUBLIC_JWK` | must be unset | test binding only |

Anything else — missing mode, padded/cased spellings, float/hex/whitespace
numbers, synthetic flag in staging — throws `AuthConfigError`
(`auth-config-invalid`, message names the variable, never echoes its value).
The staging entrypoint maps that to 503 `auth_unavailable` for every
request. The Worker lab gate (`QNA_LOCAL_SYNTHETIC_ONLY` + `QNA_LOCAL_KEY`
+ D1) still applies in lab mode; a staging entrypoint is a separate,
not-yet-written module that must additionally refuse synthetic tokens,
which `syntheticTokensAllowed:false` in the parsed config states explicitly.

The verifier checks RS256, matching key ID, RSA modulus >=2048 bits and odd with a canonical odd exponent >=3, exact issuer, scalar matching audience, `sub` (no whitespace/control characters), `user_id` consistency when present, integer `exp/iat/auth_time` and sequence, a bounded token lifetime (`exp-iat` <= `maxTokenLifetimeSeconds`, default 3900, configurable 60..7200), token signature, and timing again after key retrieval. The JOSE header is an allowlist (`alg`/`kid`/`typ` only, `typ` exactly `JWT`): no tenant support, no `jku/jwk/x5*`, `cty` or critical extensions, and no other header parameter is silently ignored. Duplicate JSON keys at any level of header, payload or the JWKS document are rejected (including escaped spellings of the same key), so no claim can mean two things to two parsers. The JWKS body is read with a 64 KiB cap while streaming, not buffered whole first. It does not return email, profile, custom roles or raw claims. Fresh public keys are cached per Worker isolate using max-age minus Age, clipped to one day; concurrent refresh coalesces; expiry/fetch failure fails closed. Unknown kid refresh bounded to one attempt per 30 seconds per isolate (legitimate rotation may retry after short window), cold miss doesn't refetch immediately. Failed retrieval backs off 5 seconds. Add Cloudflare edge rate limit and body/route quotas separately; isolate throttling alone isn't a global production abuse limit. No stale expired key acceptance. Do not send Firebase Google OAuth ID token directly; send Firebase Auth SDK's `getIdToken()` result. Not a revocation check by itself: a verified ID token is a bearer credential replayable until expiration, including after provider disable/revoke. Require authoritative internal active status every protected route; maintain a server-side `tokensValidAfterMs` cutoff and call `assertAuthNotRevoked(identity, account.tokensValidAfterMs)` on every protected route, setting the cutoff on suspension, deletion, incident and forced reauthentication. Call `assertFreshAuth(identity, FRESH_AUTH_MAX_AGE_SECONDS)` (300s) before sensitive actions — account deletion, private-data export, identity/privacy changes (profile, settings, safety) and admin actions — so a long-lived refreshed session cannot delete or export an account without recent sign-in. It throws the distinct `fresh-auth-required` code (never `invalid-token`): the session may be valid, the client must re-authenticate — a silent token refresh keeps the old `auth_time` and will fail again — then retry the action. Map it to HTTP 401 `{error:'fresh_auth_required'}` exactly; clients key their re-auth copy/flow off that string. Missing/malformed/far-future `auth_time` fails closed the same way. Never trust short exp alone for privileged operations; use separate admin authentication and explicit roles, fresh reauthentication policy for destructive account actions, and server-side revocation status checks where supported/required before production. No Admin or service-account credentials in client.

## Revocation readiness (implemented locally, staging still gated)

Signature verification alone never proves a session is still welcome: Firebase
ID tokens are bearer credentials replayable until `exp`, including after the
provider account is disabled or its refresh tokens are revoked. The boundary
is `createRevocationChecker(lookup)` above, called on every protected route
(including export/delete) after verification and before any account data is
read or written. The local Worker now enforces the same cutoff: migration
`worker-d1/migrations/0006-revocation-cutoff.sql` adds
`tokens_valid_after_ms` to the identity mapping and `Store.auth` rejects a
pre-cutoff `auth_time` with the same `401 sign_in_required` as any other bad
credential; a fresh sign-in at/after the cutoff passes, which is how forced
re-authentication takes effect. Set the cutoff (and the non-active status) on
suspension, deletion, incident response and forced re-authentication — in the
same transaction as the status change, never as a later cleanup. What real
Firebase staging still needs before this means anything live: (1) the
production identity-mapping table (checklist §4) carrying status +
`tokens_valid_after_ms`; (2) a decided reconciliation path for provider-side
disable/`revokeRefreshTokens` — either an operator action that also writes
the internal cutoff/status, or a server-only Admin SDK lookup
(`getUser(uid).disabled` / `tokensValidAfterTime`) feeding the same checker,
which needs its own scoped-credential decision (no service-account key in a
client or repo, zero-cost check); (3) the §2.8 smoke matrix extended with
disable-then-replay, revoke-then-replay and fresh-sign-in-after-cutoff cases
using test accounts only; (4) an operator runbook entry naming who may set a
cutoff and how a wrongly-cut-off user recovers (fresh sign-in, never cutoff
removal by client request). Until then this is synthetic-tested readiness,
not live revocation.

## Account privacy/age/authorization contract

- Strict private identity mapping unique `(provider_project, firebase_uid)` -> randomly generated stable internal account ID, in transactional create-or-load procedure. Do not infer identity from email, client ID, Google display name, profile slug or public handle. Only authenticated self may retrieve private account state. Never merge on matching e-mail. Do not expose Firebase UID, internal mapping, account ID, name/email, IP, FCM token or moderation reports to public question owners/viewers. Use random separate public handles/IDs. Keep anonymous submitter internal identifier private, accessible to narrowly authorized abuse handling only, never public responses/notification previews.
- First login after identity mapping enters pending age/terms only. Server-held current policy/version and confirmation timestamp, minimal age information (prefer explicit eligibility assertion rather than DOB unless necessary). No question/post/message/reaction/profile search access until age threshold accepted and terms/privacy policy version current. Do not infer age from token or Google account. Failed or missing eligibility denies. Final age threshold, child protection, UGC controls and region/privacy policy require product owner/legal compliance decisions; this is not age verification. Do not claim age verified merely on self-report. Re-check active status / terms version / age eligibility on every protected request, including FCM registration. Return 403 consistent gate; never let the client switch flags to unlock. Deny banned/deleted state even with cached token; never recreate a deleted account implicitly from an old token.
- Author and recipient ownership derived from verified actor plus object relationship queried server-side. Never accept author UID, moderation level, owner ID, age pass or terms acceptance from arbitrary body; only narrowly handled explicit acceptance endpoint uses server policy values. Use parameterized DB queries and transactions. Session logout clears local state and unregisters FCM token server-side; deleting/revoking account stops all sessions/notifications, tombstone with retention/privacy policy. Private data export/deletion routes require recent re-authentication, explicit confirmation and audit. No public write route (except intentionally supported anonymous questions that are internally authenticated, rate-limited and moderated). Anonymous public display is not backend unauthenticated identity.
- Rate limits / blocking / reporting: enforce actor and target budgets, recipient consent, blocklist BOTH directions, content/report moderation, anti-harassment cooldowns, and server-side audit without sensitive text/token. Never log JWT, bearer, email, private question text, credentials or token URLs. Public profile lookups use random public ID/slug; no raw identity joins in response. Store minimal event metadata. Admin routes require separate trusted role assignments and explicit audit; custom claim alone not authority. Deny cross-account IDOR for questions, private inbox, reports, notifications, edits, deletes. Tests for these are the Worker integration lane, not this standalone verifier.

## Native / web setup and FCM activation checklist (not performed)

1. On existing staging Spark project, separately register exact intended Android application ID and signing SHA-1/SHA-256 for staging only (release fingerprint later only authorized). Register real staging web origin, add explicitly authorized HTTPS domains. Keep Google sign-in disabled until exact product gating and test identity authorized. Configure only Google provider; no phone SMS, Cloud Functions or paid Identity Platform upgrade. Download generated config locally; never commit private service-account credentials. Web Firebase config is an identifier, not auth permission; keep rules locked if all data goes through Worker/D1.
2. Native add pinned Firebase BoM/auth + Credential Manager with Google ID client library, generated web OAuth client ID as serverClientId, signInWithCredential(GoogleAuthProvider credential), then `FirebaseUser.getIdToken(false)`; only ID token goes to trusted staging HTTPS Worker. Handle cancellation, no Google Play services, offline cached auth (no server mutation), token expiry; one forced refresh on 401 then gate/error. No raw Google profile logging; retain no real CV or other project identity. Web add pinned Firebase Auth JS, GoogleAuthProvider and popup/redirect with configured origin, onAuthStateChanged, getIdToken; same API; no auth data in query strings or public caches. Avoid dual auth state, token in localStorage manually, or permissive origins.
3. FCM is Firebase's no-cost product; this does not imply unlimited Worker/D1/other quotas. Native `firebase-messaging` via existing pinned BOM; request Android 13+ notifications permission only when useful, check Play services, handle token rotation in FirebaseMessagingService, unregister old association on logout/account change. Web requires HTTPS service worker + VAPID public key + explicit permission, `firebase-messaging-sw.js`, foreground/background handlers, feature detection; do not prompt at page load. If permission denied/unsupported, use in-app inbox. After auth+age+terms, write authenticated token association on backend (account/destination scoped, unique install, rotate, delete invalid tokens); never expose/log FCM registration tokens, never associate another account's install through client supplied UID. Use privacy-preserving generic preview, no anonymous question text/sender details on lock screen; deep-link authenticated inbox or safe public post. Keep FCM data URLs allowlisted; no arbitrary payload link.
4. Server sending must use HTTP v1 via a tightly scoped secret in Worker environment or a trusted server-side identity, with explicit authorization; no legacy server key, no client secret, no service account JSON committed. Enable required free APIs only after scope approval; no paid Functions/Gateways. No automatic sending until separate synthetic staging verification. Deduplicate event, respect preferences/block, TTL/collapse semantics, cap sends per account and global budget. No question text to FCM. Firebase console test only to a dedicated approved test device/account. Validate token refresh, revocation/logout deletion, cross-account denial, no permission -> inbox, Android background/restart, web service worker closed tab, Arabic/English deep link, and no notification leakage. Real OAuth and FCM, Cloudflare runtime, server-side account routing/authorization are release HOLD until separately tested.

## Test
`node --test auth/firebase-id-token.test.mjs auth/env-contract.test.mjs`
(Node 24, no npm dependencies; 113 tests at this checkpoint: 102 verifier —
expiry/replay bounds, audience/issuer exactness, duplicate-key smuggling,
JWKS hardening, revocation cutoff, the async revocation-check boundary
(disabled/revoked/suspended/deleted/unknown, lookup failure/timeout/
malformed state, no caching) and fresh-auth gate — plus 11 env-contract
tests: fail-closed mode selection, fictional/demo project rejection,
synthetic-path exclusion from staging, canonical integer parsing, no value
echo in errors, verifier-from-env project exactness). No actual Google
keys/private fixtures stored; keys are generated per run. TypeScript
typecheck should be run in receiving Worker project with its pinned
compiler/DOM and Worker types; no compiler installed in this standalone
runtime, syntactic import and actual execution tested. No claim of live
provider handshake, deployment or Firebase Admin token revocation.

Staging wiring, in order, with every value Ahmed/the operator must supply and every cross-lane change still owed: `STAGING-WIRING-CHECKLIST.md` in this directory. Nothing in that checklist has been performed.
