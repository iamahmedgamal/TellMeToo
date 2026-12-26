# TellMeToo — round-5 real screenshots (2026-12-27)

Base: `2fef20d` on `muse/working`. These are **real Chromium screenshots**
(Chrome for Testing 159 headless-shell, downloaded to the VM cache after
`/opt/meta-chromium/chrome` again failed headless with exit 13, Hatch WebGL
policy; no policy bypassed, live browser session untouched), taken against
the Vite production build served locally, synthetic lab data only. Guest
screens used a mocked synthetic profile/challenge response in the shot
harness — the compose UI, 18+ gate and private/public lock are the real
app; no real backend, account or message was involved.

This closes the round-4 "no renderer" gap for the web lab: guest compose
320 dark AR, profile/dock scroll-end 320 EN and share modal 320 are now
pixel-proven (see `after-*.png`), plus gate/feed/inbox/discover/safety,
compose modal, focus outline, 390 EN light and 320 AR dark.

## Defects found on the before shots, fixed in this lane

1. **Header clipped after entering/navigating at 320** (`before-feed-*`):
   heading-focus scroll (scrollY=33) put the theme/lang row at y=46, under
   the 71px sticky sidebar. Fix: `scroll-padding-block-start:112px` at
   ≤680px. After: scrollY=0, row at y=79, fully visible.
2. **Member compose choices-first** (`before-compose-modal-*`): type +
   identity choices stacked above the textarea; dialog 1108px tall at
   320×700. Fix: message box first, matching guest compose; hint order in
   `compose.mjs` now names the empty box before identity. After: dialog
   993px, textarea at y=133.
3. **2-button choices stacked full-width at ≤350px** (`before-guest-*`):
   every `.choices` pair doubled in height. Fix: pairs share the row,
   labels wrap. Verified AR + EN, no horizontal overflow anywhere
   (scrollWidth == innerWidth on every audited screen), no target <44px.
4. **Gate start arrow pointed right in RTL.** Fix: `.icon-arrow` mirrored
   under `[dir=rtl]` (icons now carry `icon-<name>` classes).
5. **Read-only lab-link input clipped the URL** (`…/nour-dem`). Fix: 14px
   for read-only inputs at ≤680px; full link now visible in
   `after-profile-320-en-scrollend-dock.png`, which also proves dock
   clearance at scroll end (Pause button clear of the dock).
6. Share modal sits above the dock (backdrop z=20 vs nav z=5), preview
   large, download/copy/link reachable by modal scroll — proven, unchanged.

Private/public separation is visible in `inbox-390-en-light.png` and the
confession shots: publishable radio disabled with the lock explanation.

## Still not proven

Native APK/device matrix (no Java/SDK), real-device Safari/Chrome,
large-font/TalkBack on hardware, staging/production, creator OBS real
flow. Headless-shell fonts are the VM's, not a phone's. Disabled primary
buttons remain pale (hint text explains why); inbox filter counts wrap to
a second line by design at 320.

## Restoring the PNGs from GitHub
Connector snapshot push is UTF-8 only, so each PNG is also stored as
`<name>.png.b64` (base64) with `SHA256SUMS`. Restore exactly:
`for f in *.png.b64; do base64 -d "$f" > "${f%.b64}"; done && sha256sum -c SHA256SUMS`
