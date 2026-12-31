CREATE TABLE users(
  id TEXT PRIMARY KEY,
  fuid TEXT NOT NULL UNIQUE,
  handle TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  prompt TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL DEFAULT 'yellow',
  paused INTEGER NOT NULL DEFAULT 0,
  hidden_words BLOB,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended')),
  created INTEGER NOT NULL
);
CREATE TABLE sessions(
  hash TEXT PRIMARY KEY,
  uid TEXT NOT NULL REFERENCES users(id),
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_uid ON sessions(uid);
CREATE INDEX sessions_expires ON sessions(expires);

-- body and reply are AES-GCM boxes. sender is a keyed hash of a random device
-- id, never an IP address. receipt is the hash of a secret only the sender has.
CREATE TABLE messages(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL REFERENCES users(id),
  body BLOB NOT NULL,
  sender TEXT NOT NULL,
  receipt TEXT NOT NULL UNIQUE,
  box TEXT NOT NULL DEFAULT 'inbox' CHECK(box IN ('inbox','filtered')),
  read INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  reply BLOB,
  reply_public INTEGER NOT NULL DEFAULT 0,
  replied INTEGER
);
CREATE INDEX messages_box ON messages(uid, box, id DESC);
CREATE INDEX messages_public ON messages(uid, id DESC) WHERE reply_public = 1;

CREATE TABLE blocks(uid TEXT NOT NULL, sender TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(uid, sender)) WITHOUT ROWID;
CREATE TABLE bans(key TEXT PRIMARY KEY, created INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE retired_handles(hash TEXT PRIMARY KEY, until INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE hits(k TEXT PRIMARY KEY, n INTEGER NOT NULL, expires INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX hits_expires ON hits(expires);
CREATE TABLE push(endpoint TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id), created INTEGER NOT NULL);
CREATE INDEX push_uid ON push(uid);

-- body is a copy taken at report time, so deleting the message does not erase
-- the evidence. Closed reports are purged by the hourly job.
CREATE TABLE reports(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK(kind IN ('message','page')),
  uid TEXT NOT NULL,
  message_id INTEGER,
  sender TEXT,
  reason TEXT NOT NULL,
  body BLOB,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
  decision TEXT,
  created INTEGER NOT NULL,
  closed INTEGER
);
CREATE INDEX reports_open ON reports(status, id DESC);
