-- Short voice replies (Plus). Same rules as reply pictures: used=0 until attached, then served by random id.
CREATE TABLE voices(
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  type TEXT NOT NULL,
  data BLOB NOT NULL,
  secs INTEGER NOT NULL,
  created INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
CREATE INDEX voices_uid ON voices(uid);
CREATE INDEX voices_unused ON voices(created) WHERE used = 0;
