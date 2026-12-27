# TellMeToo — round-6 screenshot review (2026-12-27)

Base: `d871e33` on `muse/working`, `main` untouched. **Real Chromium
screenshots** (Chrome for Testing headless-shell from the VM cache; the
live browser session was not used), Vite production build served locally,
synthetic lab data only, guest profile/challenge mocked in the harness.

Matrix shot before fixes: 48 PNGs — gate AR/EN at 320/390/1280 light+dark;
gate global sample ur/he/fa (RTL) and de/ja/hi/es/zh-Hans/ru (LTR);
feed/inbox/discover/profile AR/EN 320/390/1280 light+dark; whole-screen
fallback app in de (390) and ur (320); guest verify+compose ar/en/ur/de/
ja/he at 320/390/1280. DOM audit on every shot: no horizontal overflow
anywhere (`scrollWidth == innerWidth`), correct `lang`/`dir`/theme;
only sub-44px targets were the 20px checkbox inputs inside ≥44px labels.
Full audit: `audit-before.json`. Selected before/after PNGs here as
`.png.b64` (connector push is UTF-8 only):
`for f in *.png.b64; do base64 -d "$f" > "${f%.b64}"; done`

## Defects seen and fixed in this lane

1. **Guest header overlapped the wordmark at 320** (he/ur shots: "MeToo"
   clipped by the theme select; an old grid rule beat the wrap). Controls
   now wrap to their own row; brand never covered.
2. **Urdu Nastaliq lines overlapped/clipped** at default leading (gate +
   guest compose). `lang=ur` body leading 2.15, headings 1.9; Persian 1.85.
   Still dense — native-speaker/device-font check owed.
3. **Fallback notice was an alarm panel in English** for a German user,
   repeating "Deutsch" three times. Now a quiet line **in the requested
   language**; English copy shortened (placeholder parity kept). Other locales keep their longer text
   until native review shortens them.
4. **Safety tab icon read as a sun** (gear at dock size). Shield+check now.
5. **Inbox filter "Public-permitted 1" wrapped**, count detached at the
   edge. Label is "Publishable" / «للنشر», one line.
6. **Mobile dock active pill taller than the dock**, clipped top/bottom.
   Rounded rect inside the bar now.
7. **Gate start button below the fold at 320.** Card rhythm tightened;
   Start visible in the after shot.
8. Avatar initials: Arabic descenders (س/ع) clipped by the circle —
   leading/padding adjusted.
9. Header theme/language selects dominated mobile screens — compacted.

## Seen, not fixed here (honest remains)

- Four lab controls (role, sign-out, theme, language) still precede content
  on every app screen; removing lab chrome is a staging decision.
- Desktop left rail is manifesto filler ("Straight talk" + 18+ box) and
  the gate controls float far from the card at 1280.
- Disabled primary buttons remain pale; hint text explains why.
- Discover bio indent sits oddly under RTL names in LTR screens.
- Not proven: native APK/device, real-phone fonts, large-font/TalkBack
  hardware, staging, native-speaker review of the 14 core locales.

## Recovery lane B re-review (2026-12-27, independent eyes)
Re-shot 9 key screens myself (gate AR 320 dark / EN 390 dark / ur 320,
feed AR 320 dark, inbox EN 390, profile EN 320 dark, de fallback 390,
guest ur 320, guest-verify he 320): real Chromium PNGs, no overflow,
only sub-44px targets are 20px checkboxes inside ≥44px labels
(`audit-after.json`). Fixed from these shots: disabled primary was a
washed-out pale block (opacity .52 over cobalt) — now readable muted
surface; fallback notice margin tightened to a quiet line; profile
secondary actions stretch/centre; Urdu underline offset clears
Nastaliq descenders, headings get block padding. Web 115/115 + Vite.
Still honest remains: lab chrome (role/sign-out/theme/language +
"internal lab" line) precedes content on every app screen and the
gate Role select is lab filler; feed hero stacks tagline+title+
eyebrow+heading+CTA before any answer; German fallback notice is
still a 3-line paragraph (only English was shortened); Urdu guest
compose remains very dense; profile shows a localhost URL (lab);
desktop rail manifesto filler. Native/device/staging unproven.
