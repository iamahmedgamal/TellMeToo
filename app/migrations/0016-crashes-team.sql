-- One row for each different crash, not for each time it happened. No account is kept with it.
CREATE TABLE crashes(
  id TEXT PRIMARY KEY,
  app TEXT NOT NULL,
  title TEXT NOT NULL,
  stack TEXT NOT NULL,
  os TEXT,
  device TEXT,
  hits INTEGER NOT NULL DEFAULT 1,
  first INTEGER NOT NULL,
  last INTEGER NOT NULL,
  since INTEGER NOT NULL,
  version INTEGER NOT NULL,
  fixed INTEGER,
  back INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX crashes_last ON crashes(last);
CREATE TABLE crash_days(day INTEGER NOT NULL, app TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(day, app)) WITHOUT ROWID;

-- People the owner lets into parts of the dashboard. uid is their sign-in, known from their first visit.
CREATE TABLE moderators(
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  can TEXT NOT NULL,
  created INTEGER NOT NULL,
  uid TEXT,
  seen INTEGER,
  gone INTEGER
);
CREATE INDEX moderators_uid ON moderators(uid);

-- A notification for a group goes to whoever was in it at that moment.
ALTER TABLE notices ADD COLUMN grp TEXT;
ALTER TABLE planned ADD COLUMN grp TEXT;
CREATE TABLE notice_to(notice INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(notice, uid)) WITHOUT ROWID;
CREATE INDEX notice_to_uid ON notice_to(uid);
