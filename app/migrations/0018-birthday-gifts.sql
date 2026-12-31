-- An optional birthday, month and day only ('MM-DD'). Only the owner sees it; it is used for a greeting on the day.
ALTER TABLE users ADD COLUMN bday TEXT;

-- Coins for gifts and Explore boosts. They are off until Play billing exists: nothing sells coins yet, and staff can grant them.
ALTER TABLE users ADD COLUMN coins INTEGER NOT NULL DEFAULT 0;
CREATE TABLE coin_log(id INTEGER PRIMARY KEY, uid TEXT NOT NULL, delta INTEGER NOT NULL, why TEXT NOT NULL, ref INTEGER, created INTEGER NOT NULL);
CREATE INDEX coin_log_uid ON coin_log(uid, created);

-- A gift on a published answer. The giver stays unnamed to the owner, like an anonymous message.
CREATE TABLE gifts(id INTEGER PRIMARY KEY, from_uid TEXT NOT NULL, to_uid TEXT NOT NULL, mid INTEGER NOT NULL, kind TEXT NOT NULL, coins INTEGER NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0);
CREATE INDEX gifts_to ON gifts(to_uid, created);
CREATE INDEX gifts_mid ON gifts(mid);

-- A published answer shown at the top of Explore for a while, marked as promoted.
CREATE TABLE boosts(id INTEGER PRIMARY KEY, uid TEXT NOT NULL, mid INTEGER NOT NULL, coins INTEGER NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX boosts_ends ON boosts(ends);
