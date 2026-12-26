# Q&A Social — internal integration and launch gates

## Checkpoint, 26 December 2026
Working name and palette remain provisional. This branch is a **development review checkpoint**, not a release. No service is publicly deployed. No external social account, real user data, secret, paid service or workflow is introduced.

Integrated unchanged source from:
- Web UX: e3793fc38db254396ecc2f8885233e044fe68d7a — direct test-link onboarding, local invitation/answer PNG preview, private vs publication-permitted inbox, pause/reopen, report, creator review and stable send retry; verified local build, 18 Node + 17 mock Chromium + 9 actual local HTTP browser checks.
- Android UX: 6a61ee4bae8554af4f9f81a3ff124efdeeaf8400 — source-only lab and debug wire UI changes, age/consent controls, role-aware navigation, editable suggestions, private/public boundaries and explicit creator display controls. **Actual Gradle build and Android UI/runtime verification pending on this native revision.**
- Shared backend at main 02c1c64aeee5594e50c333bc5b24eaa6548642a6 — unchanged, previously verified 39 Python reference assertions, 39 local D1 parity assertions, 36 local workerd tests. Hosted D1 and real Firebase/FCM still unverified.

## P0 — core and safety before launch
- [ ] Real public guest sender path: authorized verified adult eligibility/terms, sender anonymity to recipient, true browser-only question flow (no app or login demand for eligible guest). Implement real guest capability and receipt/deletion UI; enforce pause/anonymous settings and abuse controls; confirm server ACK, idempotent retries and no false success offline. Never introduce fake messages, fake social proof or identity-reveal hints.
- [ ] Real auth/session recovery: validate Firebase ID tokens and test Google sign-in and recovery on staging. Real account/profile ownership, sign-out, revoke, deletion/export and terms/age paths must pass. No production token/path leakage or real-user migration until approved.
- [ ] Safety: server-enforced hidden-word rules and blocked-list management/unblocking with no identity exposure; user-configurable advanced filtering only if genuine policy/API exists. Existing pause/receive, anonymous, block/report and review flow remain intact. Verify abuse limits, report handling, staffed moderation, emergency hide, retention/deletion, privacy copy and free quota/load limits across hosted instances. Do not imply advanced controls exist today.
- [ ] Arabic/English quality: complete RTL/LTR, real light/dark/system theme contrast, 320/360/412px, desktop, 1.3x/1.5x/2x font, keyboard/focus/screen reader and real Android accessibility tests. Native candidates need actual build + on-device smoke. Keep text legible and no generic gradient/card template.
- [ ] Real share flow: preserve local preview/download separation; Story link sticker manual, social caption/link, accessible Arabic typesetting; add support for long answers without truncation (multi-page or safe explicit alternate format). Verify share sheets and actual recipient links only using approved test accounts. No automatic external posts.

## P1 — creator and product experience
- [ ] Real OBS browser source on isolated staging: read-only revocable public display capability, no admin/inbox credentials, creator-selected public consent and moderation approval, immediate hide/close, stale-data/network-failure blanking, actual OBS reload. Add session controls only when backend supports them.
- [ ] Maintain one clear identity and short name after owner approval; keep working codename/palette until then. Distinguish owner inbox, question composer and public profile; no fake activity, distracting ads, or overly restrictive free use. Measure copy link, actual first message, approved publication, and report rates without exposing private contents.
- [ ] Before any public release: cross-client contract parity, staging auth and security smoke, quota and moderation stress, privacy/retention and platform review, explicit user approval. Product quality decision after evidence, not competitor-feature-count claim.
- [ ] Final native/web integration: build and test exact integrated tree from source, archive synthetic screenshots and test results, review blockers. Main and production remain untouched until a separate authorized release step.
