-- The dashboard: switches for the whole app, and a record of what staff did.
CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE desk_log(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  staff TEXT NOT NULL,
  action TEXT NOT NULL,
  handle TEXT,
  detail TEXT
);
-- A banned device and a banned Google account share a table and only the first can be listed on its own.
ALTER TABLE bans ADD COLUMN kind TEXT NOT NULL DEFAULT 'sender';
-- Networks are only ever paused, never banned for good: one mobile address can be thousands of people.
ALTER TABLE bans ADD COLUMN until INTEGER;
ALTER TABLE bans ADD COLUMN note TEXT;

-- Where a message was sent from, as an AES-GCM box. Staff see it only on a reported message, the page
-- owner never does, and the hourly job empties it after 90 days.
ALTER TABLE messages ADD COLUMN trace BLOB;
ALTER TABLE reports ADD COLUMN trace BLOB;
CREATE INDEX messages_trace ON messages(created) WHERE trace IS NOT NULL;
CREATE INDEX messages_sender ON messages(sender);
CREATE INDEX reports_sender ON reports(sender) WHERE sender IS NOT NULL;
