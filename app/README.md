# TellMeToo

Make a link, get messages from people who don't say who they are, answer them privately or in public.
One Cloudflare Worker serves both the site and its API, with one D1 database. Everything fits the free plan.

    npm ci
    npm test            # real Worker and real local D1, with test-signed Google tokens
    npm run build
    npm run dev         # prints a page address and a signed-in session cookie

- `worker/app.mjs` is the whole API. `worker/filter.mjs` decides what is blocked, filtered or let through.
- `web/src/` is the site: `send.jsx` (the page people write on), `home.jsx` (inbox), `landing.jsx`, `settings.jsx`.
- `web/src/brand.mjs` holds the logo as outlines.

## What is stored
Messages and replies are encrypted with `APP_KEY`. A message keeps a keyed hash of a random device id, so blocking works; it never
keeps an address. Losing `APP_KEY` makes every message unreadable, so back it up.

## Going live
1. `wrangler d1 create tellmetoo`, put its id in `wrangler.jsonc`, then `wrangler d1 migrations apply tellmetoo --remote`.
2. Firebase console: turn on Google sign-in, and add the site's host under Authentication > Settings > Authorized domains.
   Fill in the three `FIREBASE_*` values from the web app's config (they are public identifiers).
3. `wrangler secret put APP_KEY` with 64 random hex characters.
4. Notifications: make a P-256 key pair. The raw public key in base64url goes in `VAPID_PUBLIC`; the private JWK is the secret `VAPID_PRIVATE`.
5. Set `ADMIN_HANDLES` to the moderator's link name and `CONTACT_EMAIL` to an address people can write to. Reports show up at `/admin`.
6. `npm run build && npx wrangler deploy`, then check `/api/health`.
