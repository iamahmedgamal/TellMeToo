-- A short line about yourself, shown on your profile.
ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT '';
-- Staff can feature a page in Explore (1) or keep it out (-1).
ALTER TABLE users ADD COLUMN explore INTEGER NOT NULL DEFAULT 0;
-- Likes on published answers. The count on the message is kept in step with the table, so Explore can sort by it.
ALTER TABLE messages ADD COLUMN likes INTEGER NOT NULL DEFAULT 0;
CREATE TABLE likes(mid INTEGER NOT NULL, uid TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(mid, uid)) WITHOUT ROWID;
CREATE INDEX likes_uid ON likes(uid);
CREATE INDEX messages_pub_time ON messages(replied) WHERE reply_public = 1;
