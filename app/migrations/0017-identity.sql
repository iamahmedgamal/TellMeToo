-- users.verified says which mark an account carries: 0 none, 1 verified, 2 the app's own account, 3 its staff.
CREATE UNIQUE INDEX users_official ON users(verified) WHERE verified=2;
-- Who may use the app as the app's own account.
ALTER TABLE users ADD COLUMN acts INTEGER NOT NULL DEFAULT 0;

-- What the automatic look at a picture said. state: wait (not looked at yet), ok, held (hidden until staff decide),
-- kept (staff let it stay), skip (could not be looked at).
CREATE TABLE pic_checks(
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  kind TEXT NOT NULL,
  ref INTEGER,
  at INTEGER NOT NULL,
  looked INTEGER,
  tries INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'wait',
  reason TEXT
);
CREATE INDEX pic_checks_state ON pic_checks(state, at);
CREATE INDEX pic_checks_looked ON pic_checks(looked);
CREATE INDEX pic_checks_uid ON pic_checks(uid);
