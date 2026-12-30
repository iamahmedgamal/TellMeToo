-- A person may change their page name now and then. handle_at: when they may next; old_handle: hash of the one they left, so only they can take it back.
ALTER TABLE users ADD COLUMN handle_at INTEGER;
ALTER TABLE users ADD COLUMN old_handle TEXT;
