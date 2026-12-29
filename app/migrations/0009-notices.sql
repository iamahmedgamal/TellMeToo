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
