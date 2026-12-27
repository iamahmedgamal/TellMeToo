# Studio-depth visual review — web, internal only

Base `40ee7dbbf047a9289cda4db4d1d988a414b5eb5b`. The approved existing TellMeToo brand, roles, auth flow, privacy semantics and API behavior are unchanged. This visual-only proposal uses three original real raster 3D illustrations: an envelope, speech sculpture and inbox tray, generated for the project and supplied via approved project source. Equal crops and transparent padded 512px WebP derivatives are stored in the repository with a contact-sheet reference and SHA256 manifest. They are local, decorative and screen-reader silent. No photograph of a real person, fake user, fake message, remote image, personal data, competitor design, or new API is introduced. Initial SVG concept assets are retained only as prior source history.

Gate, Ask, Inbox and Profile receive content-specific composition with touch feedback and a one-shot 180ms entrance; reduced motion removes it. Empty discovery results use a real local illustration. Existing genuine search, copied share link and private message dialog are retained. Layout supports 320px, 390px and 1440px in RTL/LTR, light/dark. This is responsive web only, not native Android UI or launch certification.

## Verification
- `npm test` 125/125; `npm run build` successful with exact lockfile.
- `test/depth-studio-browser.mjs`: actual Chromium, 6 viewport/language/theme matrices, 30 screenshots; no horizontal overflow or offsite requests or JS page errors. Exact AR/EN private message text, search matches and empty state, real share link copy, asset decode and reduced-motion computed style passed. Uses explicit synthetic trial fixtures, not real accounts.
- Run Vite preview on loopback then `QA_URL=http://127.0.0.1:4397 PLAYWRIGHT_MODULE=<installed playwright> CHROMIUM_PATH=<installed Chromium> QA_OUTPUT=<private evidence dir> node test/depth-studio-browser.mjs`. No external requests, credentials, test users or provider setup required.
- Native implementation and real device, real production auth/edge  remain separate gates. No deployment or main merge.
