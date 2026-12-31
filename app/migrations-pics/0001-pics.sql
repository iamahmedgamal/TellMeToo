-- Pictures live in their own D1 database so they can never fill the main one.
-- Only page owners upload: a profile picture, or a picture attached to a reply.
-- used=0 marks a reply picture that was uploaded but not attached yet; those go after a day.
CREATE TABLE pics(
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('avatar','reply')),
  type TEXT NOT NULL,
  data BLOB NOT NULL,
  created INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
CREATE INDEX pics_uid ON pics(uid);
CREATE INDEX pics_unused ON pics(created) WHERE used = 0;
