-- Polls on a page: a title and 2 to 4 options, words or pictures. Votes are anonymous: everyone, the owner too,
-- sees only counts. A vote row keeps who voted only so nobody votes twice; it is never shown.
CREATE TABLE polls(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL REFERENCES users(id),
  title BLOB NOT NULL,
  options TEXT NOT NULL,
  pics INTEGER NOT NULL DEFAULT 0,
  counts TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  closed INTEGER
);
CREATE INDEX polls_uid ON polls(uid, id DESC);
CREATE TABLE poll_votes(pid INTEGER NOT NULL, uid TEXT NOT NULL, choice INTEGER NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(pid, uid)) WITHOUT ROWID;
CREATE INDEX poll_votes_uid ON poll_votes(uid);
