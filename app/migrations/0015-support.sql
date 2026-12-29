-- Messages between a person and the team. `staff` is null when the person wrote it. The words are encrypted like messages.
CREATE TABLE support(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL,
  staff TEXT,
  text BLOB NOT NULL,
  at INTEGER NOT NULL,
  seen INTEGER
);
CREATE INDEX support_uid ON support(uid, id);
-- One conversation for each person. `waiting` is 1 while the last word is theirs.
CREATE TABLE support_talks(uid TEXT PRIMARY KEY, at INTEGER NOT NULL, open INTEGER NOT NULL DEFAULT 1, waiting INTEGER NOT NULL DEFAULT 1) WITHOUT ROWID;
CREATE INDEX support_talks_open ON support_talks(open, waiting, at);
