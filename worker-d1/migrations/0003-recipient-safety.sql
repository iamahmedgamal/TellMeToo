-- Add only after 0001 and 0002 on isolated/local D1. Existing blocks remain intact.
ALTER TABLE blocks ADD COLUMN handle TEXT NOT NULL DEFAULT '';
UPDATE blocks SET handle=lower(hex(randomblob(32))) WHERE handle='';
CREATE UNIQUE INDEX blocks_handle_idx ON blocks(handle);
ALTER TABLE questions ADD COLUMN recipient_filtered INTEGER NOT NULL DEFAULT 0 CHECK(recipient_filtered IN (0,1));
CREATE TABLE recipient_safety(uid TEXT PRIMARY KEY REFERENCES accounts(id),hidden_words BLOB NOT NULL);
