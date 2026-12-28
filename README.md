# TellMeToo

**اسأل. صارح. اتواصل. / Ask. Tell. Connect.**
Arabic-first safe & respectful social Q&A, anonymous confessions, private replies, anonymous random chat, and moderated creator sessions.

Canonical repository: [iamahmedgamal/TellMeToo](https://github.com/iamahmedgamal/TellMeToo).

## Core Features
- **Q&A & Public Profiles (Ask.fm + Saraha + NGL style):** Share your profile link or `1080×1920` story invitation/answer cards; receive named or anonymous questions and private confessions.
- **Private Replies:** Reply privately 1:1 to anonymous messages without publishing them or revealing sender identity.
- **Anonymous Random Chat:** Match with a random person for a completely anonymous conversation — protected by real-time automated safety filtering, instant Next/Leave, and one-tap Report & Block.
- **Search & Private-Count Follow:** Discover and follow people; profile displays aggregate follower count **only** — follower identities are never exposed.
- **Strict Content Safety & Moderation Dashboard:** Zero tolerance for sexual/NSFW content, harassment, threats, or child-safety risks. Deterministic AR/Franco/EN safety screening + optional zero-cost AI triage hook (`AI_TRIAGE_ENABLED`), human Moderation Dashboard, provider-keyed suspension tombstones, and evidence preservation holds.
- **Google Play Ready:** Standalone bilingual Account Deletion page ([`web/public/account-deletion.html`](web/public/account-deletion.html)), clean Community Safety & Terms ([`docs/COMMUNITY-SAFETY-TERMS.md`](docs/COMMUNITY-SAFETY-TERMS.md)), full data export & deletion, and zero-cost free-tier architecture.

## Components
- `web/` — Responsive PWA (React 19 + Vite 8), AR/EN + global fallback, Light/Dark, local Manrope & Noto Sans Arabic fonts, Q&A, Inbox, Private Reply, Random Chat, Sent History, Creator Studio, Share Cards, and Moderation Dashboard.
- `worker-d1/` — Cloudflare Worker + D1 backend (migrations `0001`–`0010`), AES-GCM encryption at rest, fail-closed production entrypoint (`src/index.mjs`), and automated safety/AI triage cron.
- `auth-verifier/` — Strict Firebase JWT verifier, revocation cutoff, fresh-auth, and env contracts.
- `backend/` — Python/SQLite reference service & parity test suite.
- `native-android/` — Jetpack Compose Android app + Java core domain module with brand parity.
- `.github/workflows/ci.yml` — Automated CI running tests across all 5 components.

## Quick Run (Local)
```bash
# Web PWA
cd web && npm ci && npm test && npm run dev

# Worker + D1 tests
cd worker-d1 && npm ci && npm test

# Auth verifier tests
node --test auth-verifier/auth/*.test.mjs

# Python reference backend tests
python3 -m unittest discover -s backend -p 'test_*.py' -q

# Android core checks
bash native-android/scripts/check-core.sh
```
