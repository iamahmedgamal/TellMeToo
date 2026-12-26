-- Competitor round 6: creator polls + scheduled event window.
-- Apply only after 0001-0006 on isolated/local D1. No deployment implied.
--
-- Event window: epoch seconds, NULL means unbounded on that side. The
-- window is [opens_at, closes_at): submissions, creator publish decisions
-- and the OBS projection are enforced in worker.mjs; existing events keep
-- NULL/NULL and behave exactly as before this migration.
ALTER TABLE events ADD COLUMN opens_at INTEGER CHECK(opens_at IS NULL OR opens_at>=0);
ALTER TABLE events ADD COLUMN closes_at INTEGER CHECK(closes_at IS NULL OR closes_at>=0);
--
-- Polls are creator-authored public content (like event titles): question
-- and option labels are safety-screened in worker.mjs before insert and
-- stored as plain text. Votes are one row per account per poll (primary
-- key), changeable while the poll is open by updating option_idx. The
-- voter id is stored only to enforce one-vote and to show the voter their
-- own choice; it is never projected to the creator or other accounts.
-- Aggregate counts are suppressed in worker.mjs until the poll has at
-- least 5 votes or is closed (small-cell suppression).
CREATE TABLE IF NOT EXISTS polls(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE NOT NULL,owner TEXT NOT NULL REFERENCES accounts(id),question TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),created INTEGER NOT NULL,closed_at INTEGER);
CREATE INDEX IF NOT EXISTS polls_owner_idx ON polls(owner,seq DESC);
CREATE TABLE IF NOT EXISTS poll_options(poll_id TEXT NOT NULL REFERENCES polls(id),idx INTEGER NOT NULL CHECK(idx>=0 AND idx<4),label TEXT NOT NULL,PRIMARY KEY(poll_id,idx));
CREATE TABLE IF NOT EXISTS poll_votes(poll_id TEXT NOT NULL REFERENCES polls(id),voter TEXT NOT NULL REFERENCES accounts(id),option_idx INTEGER NOT NULL CHECK(option_idx>=0 AND option_idx<4),created INTEGER NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(poll_id,voter));
CREATE INDEX IF NOT EXISTS poll_votes_poll_idx ON poll_votes(poll_id,option_idx);
