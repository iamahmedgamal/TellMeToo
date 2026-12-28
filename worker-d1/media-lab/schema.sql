-- Isolated local-only MEDIA_DB; intentionally not in production migrations.
CREATE TABLE IF NOT EXISTS profile_media(
 owner_uid TEXT PRIMARY KEY, media_id TEXT NOT NULL UNIQUE, object_key TEXT NOT NULL UNIQUE,
 upload_key TEXT NOT NULL, content_digest TEXT NOT NULL, consent_version TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN('reserved','pending','deleting')),
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL CHECK(expires_at>created_at),
 content_bytes INTEGER NOT NULL CHECK(content_bytes>0 AND content_bytes<=716800)
);
CREATE TABLE IF NOT EXISTS profile_media_daily(
 day INTEGER NOT NULL, scope TEXT NOT NULL CHECK(scope IN('owner','global')),
 actor TEXT NOT NULL, amount INTEGER NOT NULL,
 PRIMARY KEY(day,scope,actor),
 CHECK((scope='owner' AND amount BETWEEN 1 AND 3) OR (scope='global' AND actor='' AND amount BETWEEN 1 AND 20))
);
-- Keep retired upload keys for seven days, so a delayed retry cannot recreate
-- a photo the user already removed or that has expired. This is metadata only.
CREATE TABLE IF NOT EXISTS profile_media_receipts(
 owner_uid TEXT NOT NULL, upload_key TEXT NOT NULL, content_digest TEXT NOT NULL,
 media_id TEXT NOT NULL, retired_after INTEGER NOT NULL,
 PRIMARY KEY(owner_uid,upload_key)
);
CREATE TRIGGER IF NOT EXISTS profile_media_quota BEFORE INSERT ON profile_media
BEGIN
 INSERT INTO profile_media_receipts VALUES(NEW.owner_uid,NEW.upload_key,NEW.content_digest,NEW.media_id,NEW.created_at+604800);
 INSERT INTO profile_media_daily VALUES(CAST(NEW.created_at/86400 AS INTEGER),'owner',NEW.owner_uid,1)
 ON CONFLICT(day,scope,actor) DO UPDATE SET amount=amount+1;
 INSERT INTO profile_media_daily VALUES(CAST(NEW.created_at/86400 AS INTEGER),'global','',1)
 ON CONFLICT(day,scope,actor) DO UPDATE SET amount=amount+1;
END;
