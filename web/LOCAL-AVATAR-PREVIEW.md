# Local profile-photo preparation (review branch, 2026-12-28)

This is a deliberately local preparation seam, not an account-photo upload feature. The profile owner can open Edit profile, choose a still JPEG/PNG, see a centered square preview and remove it. Arabic/Egyptian and English copy labels the preview as device-only. The existing profile PATCH still contains only username, displayName, bio and the existing placeholder avatar; the photo is never sent, written to local storage, embedded in the public profile, or queued for moderation. Changing text then saving closes the modal and releases the photo. Leaving or closing the dialog likewise revokes its object URL. No new API, infrastructure, external service, production deployment or billing is included.

The original file is limited to 8 MiB, 4096 pixels per side and 12 megapixels by inspection of JPEG/PNG signature and frame/header dimensions before invoking the browser decoder. Animated PNG and other file types are rejected; malformed or unreadable files show an error. The browser decodes recognized raster bytes using image orientation and re-encodes only the centered 384 x 384 pixel crop to PNG (at most 700 KiB), removing original filename and source metadata. Cancellation/replacement uses a generation guard, and decoded bitmaps and canvas backing memory are released. The source photo is not exported, logged or cached. The preview remains memory-only.

## Checks

- `cd web && npm test` — 138 passing tests (134 existing plus four avatar boundary cases).
- `npm run build` — successful Vite production *bundle*, not deployment.
- Local HTTP fixture browser test `test/avatar-preview-http-browser.mjs` — two real Chromium scenarios: English/dark/320px and Arabic/light/desktop. Both exercise the actual Edit profile modal, synthetically generated PNG with source metadata and JPEG, canonical crop dimensions/pixel, metadata removal, object URL release, malformed/spoofed files, oversized bytes/dimensions, clear/reopen, and existing real HTTP profile text save. Inspect requests: no upload, no offsite access, only the current profile PATCH on save, and its exact JSON keys remain unchanged. Screenshots are synthetic-only and not committed.

To run the browser scenario, start `python test/backend-fixtures.py` (in-memory test fixture), capture its synthetic fixture object in `QNA_FIXTURES`, start `npm run dev -- --port 4282`, and run `CHROMIUM_PATH=/path/to/chromium node test/avatar-preview-http-browser.mjs`. Playwright is required. Never use actual user photos or tokens in this test.

## Future server work

A persistent avatar must separately establish an authenticated and authorized upload endpoint, server-enforced byte/decoded-image limits and re-encoding, scoped private object storage, explicit informed consent, moderation before public visibility, idempotency, cleanup/deletion and profile export policy, abuse/quotas, a reviewed content delivery contract and deployment/privacy checks. Client validation alone is not a security boundary. No secret/config/account or placeholder contract changed here.
