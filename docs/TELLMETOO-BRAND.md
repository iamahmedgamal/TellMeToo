# TellMeToo — approved visual direction, source system
Owner approved the cobalt blue direction for the product name **TellMeToo**. Product name remains the exact proper noun in Arabic and English (Latin wordmark, UI translated). No package ID, web address, account namespace, deployment or release changes are implied.

## Identity
- Core four colors: cobalt **#2748CF**, ink **#12151C**, warm off-white **#F7F7F2**, cool grey **#E4E8F0**.
- Tagline: **Ask. Tell. Connect.** / **اسأل. صارح. اتواصل.**
- Canonical artwork is a deterministic trace of the owner-approved original board (original actual PNG stored at `docs/brand/approved-original-board.png`). Reference pixels define the mark silhouettes, question glyph, letter shapes and counters. No new font, independent redraw or AI art. Solid approved cobalt/ink/warm colors; dark variant monochrome warm on ink, launcher warm mark on cobalt.
- Actual SVG masters, transparent PNG exports and digest manifest are in `docs/brand/`. Browser serves byte-identical SVGs (and actual 192/512 launcher PNGs). Native header and launcher use byte-identical exported PNGs; adaptive launcher background stays cobalt. Share Studio loads the real local lockup PNG before generating an export, cancelling outdated renders. No private message/media data is in the assets.
- Product artwork under `web/public/visuals/` uses original, simple graphic geometry for empty needs and an explicitly labelled studio illustration. No fake user photos, footage, or fabricated messages. User photos remain unavailable until an authenticated, moderated media flow exists. No external image URL fetch.
- Motion is scoped to touch/selection feedback (120–160ms), respects reduced motion, and has no loops. Actual OBS projection remains separate and unaltered.

## Semantic tokens
The complete light/dark tokens (including legacy compatibility aliases) are in `web/src/brand-tokens.css`. Core colors remain constant; dark surfaces #12151C/#1B202B, action cobalt unchanged with off-white text, dark accessible link accent #AAB9FF. Apart from selected/primary/link states and the thin share header stripe, use neutral ink and grey surfaces. Blue is not the universal semantic color.
- Public-consented and success status use actual text labels plus green success tokens; private inbox uses cool-grey background/ink and its own border. Warnings/held/high priority use amber/rust text and containers, separate from private state; never rely on color to identify privacy or consent.
- Light/dark/system are all functional; explicit user theme wins, system follows OS change. Neither typography hierarchy nor safety rules change with theme. Keep 48px touch targets, focus outline, reduced-motion aware feedback.
- Existing product functionality, backend, sign-in, publication rules, quotas, access restrictions and test-fixture labels preserved. Content is still fictional local lab. Approved visual identity does not turn this into a production service.
