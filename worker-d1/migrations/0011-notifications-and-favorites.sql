-- TellMeToo migration 0011: Privacy-safe Notifications Center & Inbox Favorites.
-- Notifications store only generic event types and never expose anonymous senders,
-- follower identities, or private message content.

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('message','private_reply','answer_published','reaction','follow','chat_match','system')),
  target_id TEXT,
  read INTEGER NOT NULL DEFAULT 0 CHECK(read IN (0,1)),
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS notifications_uid_created_idx ON notifications(uid, created DESC);
CREATE INDEX IF NOT EXISTS notifications_uid_read_idx ON notifications(uid, read);

CREATE TABLE IF NOT EXISTS inbox_favorites (
  uid TEXT NOT NULL,
  question_id TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (uid, question_id)
);
