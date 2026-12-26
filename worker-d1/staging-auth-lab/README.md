# TellMeToo — local Auth Emulator + actual D1 checkpoint

Exact base `cb42981d65bfff696d6e5b04b1dde70944176bc9` (integrated brand). This additive test directory changes no app, Worker runtime, migration, account provider, configuration, secret, dependency lock or deployment. The demo project name is fictional and fixed; only the loopback emulator is addressed.

## Run locally
Prerequisites: Node 24.24.0, existing locked Worker dependencies (`npm ci` from worker-d1), a separate disposable directory containing Firebase Web SDK 10.14.1 and firebase-tools 13.35.1. Do not use a real project, account or credential. Installation, if needed, should be local development only; running this test itself uses no hosted Firebase or Cloudflare service.

From worker-d1, set the SDK directory to the disposable directory (whose node_modules includes firebase and firebase-tools), then use a fresh local CLI home. Port 19129 must be free.

```sh
export TELLMETOO_FIREBASE_SDK_DIR=/path/to/disposable-test-dependencies
export TELLMETOO_AUTH_EMULATOR=local-only
export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:19129
export CI=1 FIREBASE_CLI_DISABLE_UPDATE_CHECK=1
export HOME="$(mktemp -d)"
"$TELLMETOO_FIREBASE_SDK_DIR/node_modules/.bin/firebase" emulators:exec \
  --only auth --project demo-tellmetoo-auth --config staging-auth-lab/firebase.json \
  'node --test staging-auth-lab/emulator-auth.test.mjs'
```

The SDK performs Google mock credential exchange against official Firebase Auth Emulator, permitting independent clients to resolve one stable Firebase UID without making real Google requests. Firebase's emulator deliberately produces unsigned ID tokens, which the Worker correctly rejects. To exercise both official emulator identity behavior and the actual RS256 verifier/D1 policy code, the test process accepts only exact tokens it obtained itself, calls emulator accounts:lookup on loopback, and re-signs a minimal identity with a generated ephemeral **test-only** key (90-second expiry). The unchanged Worker test wrapper uses an injected JWK fetcher restricted to the expected Google JWK URL, returning only that generated public key without network access. This is a deliberately non-production bridge with no HTTP route and no externally supplied token input; it does **not** validate production Google identity. Production must never accept unsigned tokens or this test issuer/key/bridge.

A local D1 database in Miniflare/workerd runs the real four migrations and existing authorization/guest/privacy/moderation code. Trusted fixture setup explicitly associates unique opaque service account IDs with emulator UIDs; it is not production onboarding. No raw token, provider email, service credential, customer records or private logs are committed or sent. Synthetic Arabic and English sample names and messages are intentionally fictional.

## Actual observed result
Existing unchanged Worker suite on the same exact checkout also passed **37/37**, with zero failures or skips.
Official CLI 13.35.1, Firebase Web SDK 10.14.1, Node 24.24.0, locked Miniflare 5.20261217.1. **7/7 tests passed, 0 failures/skips**:
1. Two independent actual SDK Google mock sign-ins map to one Firebase UID and one internal D1 account; separate identity remains isolated. Arabic and English profile name roundtrip; no Firebase UID/email exposed in /me.
2. Unsigned emulator, anonymous identity, unknown mapping and malformed signed token denied.
3. Wrong issuer, audience, provider, expiry denied by unchanged signature verifier.
4. Signed attempted admin claims cannot elevate service role; local adults/terms and moderator role still enforced.
5. Anonymous private confession recipient-only even across two clients; blocked publication paths stay private.
6. Guest cannot impersonate account; recipient opt-in, independent signed synthetic adult proof, recipient scope and opaque receipt still required.
7. SDK sign-out clears one client only; service account deletion removes D1 mapping, rejects both old mapped tokens. Firebase sign-out alone is not token revocation; actual Firebase account deletion/revocation was NOT performed.

## Mandatory remaining gates
- Runtime Worker currently denies hosted use: no real provider adapter enabled, no remote D1 migration or binding, no Google/Firebase project setup changed. Production verification must independently confirm configured exact project, official Google JWKS and trusted service UID mapping, with admin-only role provisioning, race-safe no-email-merge registration, account suspension and deletion/revocation; implement and test those before live users.
- A test UID from the emulator is not proof of age. Do not convert sign-in or a checkbox into an adult eligibility credential. Guest age gate requires a genuine independent eligibility service, abuse/rate-limit design and launch safety review.
- Provider sign-in in actual staging web/Android UI, token refresh, lost session recovery, reauthentication before account deletion, real cross-device and provider revocation/account disable, data retention and privacy compliance remain unverified. Native SDK and visual UI not exercised by this harness; the second client is a separate Web SDK instance.
- Keep provider secret/configuration out of source, no real credentials/logs in screenshots, no production OAuth or resource activation without explicit owner review. Run real staging smoke only after verified provider redirect/certificate setup and controlled authorized test accounts.

Official reference: [Firebase Auth Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth), [Firebase Google web sign-in](https://firebase.google.com/docs/auth/web/google-signin), [Firebase Google Android sign-in](https://firebase.google.com/docs/auth/android/google-signin), [D1 local testing](https://developers.cloudflare.com/workers/testing/miniflare/storage/d1/).
