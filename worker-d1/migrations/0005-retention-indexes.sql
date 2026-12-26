-- Retention sweep indexes (backend schema parity): the 7-day idempotency
-- receipt expiry and expired receipt/guest-token deletes must stay indexed
-- lookups, never full scans, as those tables grow toward their caps.
CREATE INDEX IF NOT EXISTS idem_created_idx ON idem(created);
CREATE INDEX IF NOT EXISTS receipts_expires_idx ON receipts(expires);
CREATE INDEX IF NOT EXISTS used_guest_tokens_expires_idx ON used_guest_tokens(expires);
