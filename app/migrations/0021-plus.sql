-- Which account each Google Play purchase belongs to, so one purchase can't give Plus to two.
CREATE TABLE plus_purchases(token TEXT PRIMARY KEY, uid TEXT NOT NULL, expires INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX plus_purchases_uid ON plus_purchases(uid);
