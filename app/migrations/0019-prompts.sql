-- Extra links with their own question ("What do you think of me?"), for stories. A message keeps which one it came through.
CREATE TABLE prompts(id INTEGER PRIMARY KEY, uid TEXT NOT NULL, text BLOB NOT NULL, created INTEGER NOT NULL, gone INTEGER);
CREATE INDEX prompts_uid ON prompts(uid);
ALTER TABLE messages ADD COLUMN prompt INTEGER;
