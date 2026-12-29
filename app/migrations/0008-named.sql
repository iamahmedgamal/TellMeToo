-- A signed-in person may ask with their name instead of anonymously; null means anonymous, as always before.
ALTER TABLE messages ADD COLUMN from_uid TEXT;
-- Messages the owner starred, to find them again.
ALTER TABLE messages ADD COLUMN star INTEGER NOT NULL DEFAULT 0;
CREATE INDEX messages_star ON messages(uid, id DESC) WHERE star = 1;
