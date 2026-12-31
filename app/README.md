# TellMeToo

Make a link, get messages from people who don't say who they are, answer them privately or in public.
One Cloudflare Worker serves both the site and its API, with two D1 databases: `DB` for accounts and messages, `PICS` for
pictures (profile pictures and pictures owners reply with; R2 needs a card on file, D1 does not). Everything fits the free plan.
The Android app (Kotlin, Compose) is in `android/` and talks to the same API.

    npm ci
    npm test            # real Worker and real local D1, with test-signed Google tokens
    npm run build
    npm run dev         # prints a page address and a signed-in session cookie

- `worker/app.mjs` is the whole API. `worker/filter.mjs` decides what is blocked, filtered or let through.
- `web/src/` is the site: `send.jsx` (the page people write on), `home.jsx` (inbox), `landing.jsx`, `settings.jsx`.
- `worker/pics.mjs` takes, checks and serves pictures: JPEG or WebP only, shrunk on the device first, 80 KB for a profile picture
  and 300 KB for a reply picture. A reply picture that never gets used is dropped after a day.
- `worker/desk.mjs` is the staff API for the project dashboard at ijimmy.pages.dev/tellmetoo (verified marks, Plus, reports, bans).
  Only the Firebase accounts listed in `DESK_UIDS` get in.
- `web/src/brand.mjs` holds the logo as outlines. `web/src/card.mjs` draws the story picture; `android/.../Story.kt` draws the same one.
- There is no cron: the hourly clean-up runs from ordinary requests, at most once an hour.

## What is stored
Messages and replies are encrypted with `APP_KEY`. A message keeps a keyed hash of a random device id, so blocking works; it never
keeps an address. Losing `APP_KEY` makes every message unreadable, so back it up.

## Going live
1. `wrangler d1 create tellmetoo` and `wrangler d1 create tellmetoo-pics`, put their ids in `wrangler.jsonc`, then apply
   `migrations/` to the first and `migrations-pics/` to the second (`wrangler d1 migrations apply <name> --remote`).
2. Firebase console: turn on Google sign-in, and add the site's host under Authentication > Settings > Authorized domains.
   Fill in the three `FIREBASE_*` values from the web app's config (they are public identifiers).
3. `wrangler secret put APP_KEY` with 64 random hex characters.
4. Notifications: make a P-256 key pair. The raw public key in base64url goes in `VAPID_PUBLIC`; the private JWK is the secret `VAPID_PRIVATE`.
5. Set `ADMIN_HANDLES` to the moderator's link name and `CONTACT_EMAIL` to an address people can write to. Reports show up at `/admin`.
6. `npm run build && npx wrangler deploy`, then check `/api/health`.
