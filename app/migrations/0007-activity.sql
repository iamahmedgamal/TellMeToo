-- When the owner last opened their activity, so the tab can show what is new.
ALTER TABLE users ADD COLUMN activity_seen INTEGER NOT NULL DEFAULT 0;
-- One published answer an owner keeps at the top of their profile.
ALTER TABLE users ADD COLUMN pinned INTEGER;
-- New followers by time, for the activity list.
CREATE INDEX follows_followee_time ON follows(followee, created);
CREATE INDEX likes_mid_time ON likes(mid, created);
