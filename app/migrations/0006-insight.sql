-- What the dashboard needs to show how the app is used. A day is a Cairo calendar day, counted from 1970.
ALTER TABLE users ADD COLUMN seen INTEGER;
CREATE TABLE active(day INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(day, uid)) WITHOUT ROWID;
CREATE INDEX active_uid ON active(uid, day);
CREATE TABLE visits(day INTEGER NOT NULL, uid TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(day, uid)) WITHOUT ROWID;
CREATE INDEX visits_uid ON visits(uid, day);
-- How many messages came from each kind of device and country. Totals only: nothing here points at a message.
CREATE TABLE sources(day INTEGER NOT NULL, device TEXT NOT NULL, country TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(day, device, country)) WITHOUT ROWID;

-- An owner's own sign-ins. The sign-in device is hashed under its own label, so it can never be matched
-- with the sender hash on an anonymous message.
ALTER TABLE sessions ADD COLUMN created INTEGER;
ALTER TABLE sessions ADD COLUMN seen INTEGER;
ALTER TABLE sessions ADD COLUMN client TEXT;
ALTER TABLE sessions ADD COLUMN device TEXT;
ALTER TABLE sessions ADD COLUMN country TEXT;
CREATE TABLE owner_devices(dev TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(dev, uid)) WITHOUT ROWID;
CREATE INDEX owner_devices_uid ON owner_devices(uid);

-- Notes are for staff only. A warning is shown to the person until they confirm it.
CREATE TABLE notes(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL,
  at INTEGER NOT NULL,
  staff TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('note','warning')),
  text TEXT NOT NULL,
  seen INTEGER
);
CREATE INDEX notes_uid ON notes(uid, id DESC);
ALTER TABLE desk_log ADD COLUMN uid TEXT;
CREATE INDEX desk_log_uid ON desk_log(uid, id DESC) WHERE uid IS NOT NULL;

-- Charts read a window of time; without these every one of them would read the whole table.
CREATE INDEX messages_created ON messages(created);
CREATE INDEX messages_replied ON messages(replied, reply_public) WHERE replied IS NOT NULL;
CREATE INDEX follows_created ON follows(created);
CREATE INDEX likes_created ON likes(created);
-- Finished numbers, kept a few minutes and shared by every server.
CREATE TABLE desk_cache(key TEXT PRIMARY KEY, at INTEGER NOT NULL, value TEXT NOT NULL) WITHOUT ROWID;
