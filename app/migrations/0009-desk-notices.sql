-- Notifications staff send from the dashboard: to one person, or to everyone when uid is null.
CREATE TABLE notices(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT,
  at INTEGER NOT NULL,
  staff TEXT NOT NULL,
  title TEXT NOT NULL,
  text TEXT NOT NULL,
  link TEXT,
  reach INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0,
  opened INTEGER NOT NULL DEFAULT 0,
  gone INTEGER
);
CREATE INDEX notices_uid ON notices(uid, id);
-- One row per person who tapped one, so a second tap is not counted again.
CREATE TABLE notice_opens(id INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(id, uid)) WITHOUT ROWID;
CREATE INDEX notice_opens_uid ON notice_opens(uid);
-- The newest notice this person has seen.
ALTER TABLE users ADD COLUMN notice_seen INTEGER NOT NULL DEFAULT 0;

-- Where and on what an account is signed in. `trace` holds the address, city and network, encrypted for its account,
-- and goes when the session does. Nothing here is matched with anonymous messages.
ALTER TABLE sessions ADD COLUMN trace BLOB;
ALTER TABLE sessions ADD COLUMN app TEXT;
ALTER TABLE sessions ADD COLUMN model TEXT;
-- A suspension with an end lifts itself.
ALTER TABLE users ADD COLUMN suspended_until INTEGER;
