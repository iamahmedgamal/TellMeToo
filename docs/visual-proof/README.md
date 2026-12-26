# TellMeToo — re-shoot attempt + DOM snapshot alternatives (2026-12-27)

Tree: `e35bd7c` on `muse/working` (fresh clone, HEAD verified). Screens owed
since the guest-compose / dock-clearance / share-modal fixes: guest compose
320 dark AR, profile/dock scroll-end 320 EN, share modal 320.

## Honest verdict: no real screenshot was taken

There is **no usable renderer on this VM**, so the three fixed screens are
still **not visually proven**. The `.dom.html` files beside this note are
clearly-labelled structural DOM snapshots transcribed from source — they are
**not screenshots**, prove DOM order and CSS values only, and must never be
presented as pixel/layout proof. Real 320px shots remain owed before any
visual closure claim.

### Renderer attempts (exact results, 2026-12-27)

- `chromium`, `chromium-browser`, `google-chrome`, `firefox`, `firefox-esr`,
  `wkhtmltoimage`, `wkhtmltopdf`, `cutycapt`, `weasyprint`, `playwright`,
  `convert`/`magick`, `rsvg-convert`, `inkscape`: **all MISSING** from PATH.
  Python `playwright`/`selenium`/`weasyprint`/`imgkit`/`pyppeteer`: not
  installed. No global npm packages. `Xvfb` exists but has no browser to run.
- The only browser binary present is `/opt/meta-chromium/chrome`
  (`Muse Browser 158.0.8127.123`). Headless screenshot attempt with an
  isolated profile:
  `chrome --headless=new --disable-gpu --no-sandbox --user-data-dir=/tmp/tmt-shots/profile --window-size=320,700 --screenshot=/tmp/tmt-shots/probe.png about:blank`
  → exit 13, no PNG produced, stderr:
  `ERROR:chrome/app/chrome_main_delegate.cc:1292] Hatch WebGL domain policy is required for browser startup`
- `/opt/hatch/bin/hatch-chromium-sandbox --help` →
  `FATAL:chrome/app/chrome_main_delegate.cc:509] execlp failed: No such file or directory (2)`

No policy was bypassed and the user's live browser session was not used.
Installing a browser was not attempted: the task was to use a renderer
actually available on the VM, and a downloaded browser would also need its
own approval/sandbox story.

## What proof does exist

1. **Vite production build succeeds** on this tree (`web/`, `npm ci` +
   `npm run build`: 30 modules, `dist/index.html` 1.13 kB, CSS 37.23 kB,
   JS 342.99 kB). Build success is not layout proof.
2. **12/12 source assertions pass** (Node, reading `web/src/guest.jsx`,
   `web/src/theme.css`, `web/src/main.jsx`, `web/src/ux.jsx`):
   - guest compose: `<textarea>` before type fieldset and before visibility
     fieldset; lab note is a collapsed `<details class="guest-lab-note">`;
     one quiet `guest-privacy-line`.
   - dock: `scroll-padding-block-end:104px` and
     `.main{padding-block-end:calc(116px + env(safe-area-inset-bottom,0px))}`
     at ≤680px.
   - share modal: `.modal-backdrop{z-index:20; padding-block-end:calc(14px +
     env(safe-area-inset-bottom,0px))}`,
     `.share-studio .export-preview img{max-height:320px}` at ≤680px,
     `.modal{max-height:calc(100dvh - 28px - env(safe-area-inset-bottom,0px))}`,
     `ShareStudio` rendered inside the `share-modal`, preview/download/link
     are separate blocks.
3. **DOM snapshots** (this folder), each with a NOT-A-SCREENSHOT banner,
   the transcribed DOM order, and the exact CSS values above annotated:
   - `guest-compose-320-ar-dark.dom.html`
   - `dock-scroll-end-320-en.dom.html`
   - `share-modal-320.dom.html`

## Still owed (unchanged)

Real screenshots at 320px (guest compose dark AR, profile EN at scroll end
showing dock clearance, share modal above the dock) from a machine with a
working browser, reviewed screen by screen, plus the wider web matrix
(320/360/412/1440, AR RTL + EN LTR, light/dark, large font, keyboard/SR) in
`../PRODUCT-LAUNCH-CHECKLIST.md`. Until then: fixes are source-proven,
not visually proven.
