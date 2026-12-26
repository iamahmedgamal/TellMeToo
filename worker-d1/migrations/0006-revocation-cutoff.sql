-- Identity revocation cutoff (auth-verifier createRevocationChecker parity):
-- milliseconds since epoch; an ID token whose auth_time predates this value
-- is rejected on every protected route even while unexpired. Set on
-- suspension, deletion, incident response and forced re-authentication,
-- 0 means no cutoff, a fresh sign-in at/after the cutoff passes again.
ALTER TABLE firebase_fixture_identities ADD COLUMN tokens_valid_after_ms INTEGER NOT NULL DEFAULT 0 CHECK(tokens_valid_after_ms>=0);
