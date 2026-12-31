-- Ids of pictures in the PICS database.
ALTER TABLE users ADD COLUMN avatar TEXT;
ALTER TABLE messages ADD COLUMN pic TEXT;
-- A mark staff give by hand, and the end of a Plus period (null: none).
ALTER TABLE users ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN plus_until INTEGER;
