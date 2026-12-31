-- A voice reply on a message: its id in the PICS database's voices table, and its length in seconds.
ALTER TABLE messages ADD COLUMN voice TEXT;
ALTER TABLE messages ADD COLUMN voice_secs INTEGER;
