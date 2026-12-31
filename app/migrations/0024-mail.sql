-- The app's own Gmail (tellmetoo.app@gmail.com), linked from the dashboard. Its Google client and sign-in are
-- kept encrypted here, never in settings, so no page ever reads them back.
CREATE TABLE vault(k TEXT PRIMARY KEY, v BLOB NOT NULL, at INTEGER NOT NULL);
-- What went out and to whom, for the team and for the daily allowance. Kept 90 days.
CREATE TABLE mails(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, staff TEXT, kind TEXT NOT NULL, uid TEXT, address TEXT NOT NULL, subject TEXT NOT NULL, ok INTEGER NOT NULL);
CREATE INDEX mails_at ON mails(at);
