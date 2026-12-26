# TellMeToo — internal integration and launch gates

## Checkpoint, 26 December 2026
Name and cobalt identity are owner-approved (see TELLMETOO-BRAND.md). This branch is a **development review checkpoint**, not a release. No service is publicly deployed. No external social account, real user data, secret, paid service or workflow is introduced.

Integrated unchanged source from:
- Web UX: e3793fc38db254396ecc2f8885233e044fe68d7a — direct test-link onboarding, local invitation/answer PNG preview, private vs publication-permitted inbox, pause/reopen, report, creator review and stable send retry; verified local build, 18 Node + 17 mock Chromium + 9 actual local HTTP browser checks.
- Android UX: 6a61ee4bae8554af4f9f81a3ff124efdeeaf8400 — source-only lab and debug wire UI changes, age/consent controls, role-aware navigation, editable suggestions, private/public boundaries and explicit creator display controls. **Exact native revision subsequently built successfully offline and passed a bounded actual AVD smoke:** AR/EN welcome, creator inbox, distinct private/public empty states, invitation preview, role switch, visitor feed, editable prompt and disabled submission before consent. Actual server-facing native and release/device matrix remain pending.
- Shared backend at main 02c1c64aeee5594e50c333bc5b24eaa6548642a6 — unchanged, previously verified 39 Python reference assertions, 39 local D1 parity assertions, 36 local workerd tests. Hosted D1 and real Firebase/FCM still unverified.

Follow-up checkpoint: web theme and loopback signed-guest UI, 24 Node + 19 mock/theme browser + 14 actual HTTP/guest browser groups = 57 passing checks on local synthetic fixtures. Real hosted deployment not tested.

## P0 — core and safety before launch
- [x] Local signed-proof guest browser flow: real existing synthetic proof → one-use recipient capability → anonymous private/public send and receipt/delete; default closed, opt-in and underage/unsigned proof rejection, one-message lost-ACK retry verified through actual loopback backend. No guest account or credential header; no persistence of proof/capability/receipt.
- [ ] Real hosted public guest eligibility/terms and safe receipt recovery after tab closes; actual production abuse controls and guest browser/device matrix; no unrestricted admission, fake messages, fake social proof or identity-reveal hints.
- [ ] Real auth/session recovery: validate Firebase ID tokens and test Google sign-in and recovery on staging. Real account/profile ownership, sign-out, revoke, deletion/export and terms/age paths must pass. No production token/path leakage or real-user migration until approved.
- [x] Safety (local synthetic): server-enforced hidden-word rules and blocked-list management/unblocking with no identity exposure are implemented and verified locally (INTEGRATED-SAFETY-REVIEW.md); advanced filtering does not exist (`advancedFilterAvailable:false`) and must not be implied. Pause/receive, anonymous, block/report and review flow intact locally.
- [ ] Safety (hosted): verify abuse limits, report handling, staffed moderation, emergency hide, retention/deletion and free quota/load limits across hosted instances; see MODERATION-SAFETY-RUNBOOK.md gate checklist.
- [ ] Policy pages live: AR/EN drafts exist (PRIVACY.md, ACCOUNT-DELETION.md, TERMS-18PLUS-PILOT.md) describing current code with operator TODOs; publishing them, a stable deletion URL, support/appeal contact and resolving every TODO remain launch gates.
- [x] Web Light/Dark/System selection, persisted and live OS preference changes; actual 320/1440 AR/EN browser checks and sampled semantic contrast minimum 6.24:1.
- [ ] Arabic/English full quality: 360/412px, 1.3x/1.5x/2x font, complete keyboard/focus/screen reader and real Android accessibility/theme matrix. Keep text legible and no generic gradient/card template.
- [ ] Real share flow: preserve local preview/download separation; Story link sticker manual, social caption/link, accessible Arabic typesetting; add support for long answers without truncation (multi-page or safe explicit alternate format). Verify share sheets and actual recipient links only using approved test accounts. No automatic external posts.

## P1 — creator and product experience
- [ ] Real OBS browser source on isolated staging: read-only revocable public display capability, no admin/inbox credentials, creator-selected public consent and moderation approval, immediate hide/close, stale-data/network-failure blanking, actual OBS reload. Add session controls only when backend supports them.
- [x] One clear identity and short name: TellMeToo, owner-approved with cobalt identity (TELLMETOO-BRAND.md); apply it consistently on every surface. Distinguish owner inbox, question composer and public profile; no fake activity, distracting ads, or overly restrictive free use. Measure copy link, actual first message, approved publication, and report rates without exposing private contents.
- [ ] Before any public release: cross-client contract parity, staging auth and security smoke, quota and moderation stress, privacy/retention and platform review, explicit user approval. Product quality decision after evidence, not competitor-feature-count claim.
- [ ] Final native/web integration: build and test exact integrated tree from source, archive synthetic screenshots and test results, review blockers. Main and production remain untouched until a separate authorized release step.
