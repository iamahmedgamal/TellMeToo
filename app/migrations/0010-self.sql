-- An owner can stop anonymous messages: then only signed-in people can write, and always with their name.
ALTER TABLE users ADD COLUMN named_only INTEGER NOT NULL DEFAULT 0;
-- When the owner went through the welcome steps, so they show once.
ALTER TABLE users ADD COLUMN welcomed INTEGER NOT NULL DEFAULT 0;
