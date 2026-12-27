-- Production identity mapping. Apply only after 0001-0007.
--
-- firebase_fixture_identities (0001) is a lab fixture table and must never
-- hold a real identity; production auth (worker.mjs production mode, wired
-- by src/production.mjs) reads ONLY this table. Do not copy fixture rows
-- into it: a row here is created out-of-band by provisioning, after the
-- account exists with adult_verified=1 and terms_accepted=1 (18+ gate).
-- There is deliberately no auto-provisioning on first sign-in: an unknown
-- Firebase UID fails closed with 401 until an operator/other lane creates
-- the account + profile + this mapping.
--
-- tokens_valid_after_ms is the revocation cutoff (migration 0006 semantics):
-- milliseconds since epoch, 0 = no cutoff; an ID token whose auth_time
-- predates it is rejected on every protected route including export/delete.
-- Set it on suspension, deletion, incident response and forced re-auth.
-- Account deletion removes this row in the same revision-guarded batch.
CREATE TABLE IF NOT EXISTS firebase_identities(
  firebase_uid TEXT PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE REFERENCES accounts(id),
  tokens_valid_after_ms INTEGER NOT NULL DEFAULT 0 CHECK(tokens_valid_after_ms>=0),
  created INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0
);

-- Cron retention sweeps expired synthetic_tokens rows; keep that an indexed
-- lookup in production too (the table must stay empty there, but the sweep
-- still runs). 0005 indexed the other swept tables and missed this one.
CREATE INDEX IF NOT EXISTS synthetic_tokens_expires_idx ON synthetic_tokens(expires);
