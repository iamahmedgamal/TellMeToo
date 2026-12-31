-- Whether an account is one of Google's own test accounts, left out of the numbers. NULL lets the server decide from
-- strong signs only (a Test Lab address, or the app saying it runs in Firebase Test Lab); staff can say 1 (test) or 0 (real).
ALTER TABLE users ADD COLUMN test INTEGER;
