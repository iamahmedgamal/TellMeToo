-- Messages the word filter caught, waiting for staff. They stay out of `messages` so that nothing can show one by mistake.
CREATE TABLE held(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL,
  body BLOB NOT NULL,
  sender TEXT NOT NULL,
  receipt TEXT NOT NULL UNIQUE,
  created INTEGER NOT NULL,
  trace BLOB,
  from_uid TEXT
);
CREATE INDEX held_created ON held(created);
CREATE INDEX held_uid ON held(uid);

-- Notifications written now and sent later. One moves to `notices` when its time comes.
CREATE TABLE planned(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT,
  at INTEGER NOT NULL,
  staff TEXT NOT NULL,
  title TEXT NOT NULL,
  text TEXT NOT NULL,
  link TEXT
);
CREATE INDEX planned_at ON planned(at);

-- Reactions on a published answer: one for each person.
CREATE TABLE reactions(mid INTEGER NOT NULL, uid TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(mid, uid)) WITHOUT ROWID;
CREATE INDEX reactions_uid ON reactions(uid);

-- Who came through whose link. `paid` is set once the newcomer has answered something.
CREATE TABLE invites(uid TEXT PRIMARY KEY, by_uid TEXT NOT NULL, at INTEGER NOT NULL, paid INTEGER) WITHOUT ROWID;
CREATE INDEX invites_by ON invites(by_uid, paid);
ALTER TABLE users ADD COLUMN gift_freezes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN best_streak INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN week_seen INTEGER NOT NULL DEFAULT 0;

-- One row for each viewer, page and day, under a key that changes daily, and gone after two days. Only the count stays.
CREATE TABLE viewers(day INTEGER NOT NULL, who TEXT NOT NULL, PRIMARY KEY(day, who)) WITHOUT ROWID;
ALTER TABLE visits ADD COLUMN people INTEGER NOT NULL DEFAULT 0;
