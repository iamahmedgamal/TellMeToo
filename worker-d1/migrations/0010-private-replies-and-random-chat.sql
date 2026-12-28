-- TellMeToo migration 0010: Private replies, Anonymous Random Chat,
-- provider-keyed suspension tombstones, and evidence preservation holds.

CREATE TABLE IF NOT EXISTS private_replies (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL,
  sender_uid TEXT NOT NULL,
  author_role TEXT NOT NULL CHECK(author_role IN ('recipient','sender')),
  body BLOB NOT NULL,
  status TEXT NOT NULL DEFAULT 'delivered' CHECK(status IN ('delivered','held','deleted')),
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS private_replies_question_idx ON private_replies(question_id, created);

CREATE TABLE IF NOT EXISTS random_chat_queue (
  uid TEXT PRIMARY KEY,
  joined_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS random_chat_sessions (
  id TEXT PRIMARY KEY,
  user_a TEXT NOT NULL,
  user_b TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','ended','reported')),
  created INTEGER NOT NULL,
  ended_at INTEGER
);
CREATE INDEX IF NOT EXISTS random_chat_user_a_idx ON random_chat_sessions(user_a, status);
CREATE INDEX IF NOT EXISTS random_chat_user_b_idx ON random_chat_sessions(user_b, status);

CREATE TABLE IF NOT EXISTS random_chat_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  sender_uid TEXT NOT NULL,
  body BLOB NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS random_chat_messages_session_idx ON random_chat_messages(session_id, created);

-- Provider-keyed suspension tombstone so suspension survives account deletion & re-registration.
CREATE TABLE IF NOT EXISTS provider_suspensions (
  provider_digest TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  created INTEGER NOT NULL
);

-- Evidence preservation hold for serious safety/child-safety cases during account deletion.
CREATE TABLE IF NOT EXISTS preservation_holds (
  case_id TEXT PRIMARY KEY,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  created INTEGER NOT NULL
);
