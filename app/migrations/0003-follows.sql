-- Following: who follows whom. An owner sees only how many follow them.
CREATE TABLE follows(follower TEXT NOT NULL, followee TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(follower, followee)) WITHOUT ROWID;
CREATE INDEX follows_followee ON follows(followee);
-- The Google-verified address from sign-in, shown to staff only.
ALTER TABLE users ADD COLUMN email TEXT;
