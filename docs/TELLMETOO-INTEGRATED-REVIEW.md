# TellMeToo integrated brand review checkpoint

> **Historical checkpoint.** Evidence below is for the exact commits named
> in this file only; it does not prove the current tree. Current state:
> `HANDOFF.md`. Internal lab, synthetic data, no public launch.

Owner-approved display name: TellMeToo. Cobalt #2748CF, ink #12151C, warm off-white #F7F7F2, cool grey #E4E8F0. This is a source review, not a public launch or change to package ID, domain, version, signing, provider configuration, workflow, or production deployment.

The web brand tree is unchanged from 874575f44ab8f8486ae9a3c3d8a8e24397ae7ffa. The native Android tree is unchanged from 0f7835057ff492fef976389325571c7383c22744. Both derive from f5558eb0d2cbaaf00537ace3fd52b40a8fd4619a; the source scopes are disjoint.

## Verified by the respective implementation lanes
- Web: Vite build and 24/24 Node unit tests; actual Chromium brand browser pass (SVG path wordmark, palette, manifest, light/dark/system, AR/EN at 320/1440px, header fit and branded share PNG pixel). Prior theme (2 groups, 38 contrast samples; min 5.87:1), smoke (12 groups) and UX (5 groups) rerun passed. Actual local Python guest, safety and admin browser suites (5+3+2 result groups) passed, with admin minimum sampled contrast 7.23:1. Branded UI was not rerun against D1; prior safety/admin D1 evidence belongs to the earlier source checkpoint.
- Native: 15 calibrated WCAG token-pair checks, localized vectors and label checks; 15 entry, 11 UX and 11 safety-UI source checks; 40 actual Java domain tests; syntax-only Kotlin PSI parse. Final Android SDK build and on-device branding verification are pending, not covered by host checks.

## Remaining gates
- Build and smoke-test the exact integrated Android source, including adaptive launcher icon, Arabic/English, Light/Dark/System, narrow width and enlarged fonts, and synthetic safety flow.
- Repeat matching backend/brand UI tests in a controlled staging environment; do not imply a live service. Real identity and eligibility, production moderation and operational gates remain.
- No real user data, account, secrets, public endpoint, or billing change. Merge/release require separate review.

Details: [Web identity](TELLMETOO-BRAND.md) and [Native QA](../native-android/docs/BRAND-QA.md).
