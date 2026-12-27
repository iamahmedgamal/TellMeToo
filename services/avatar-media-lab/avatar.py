"""Isolated reference implementation. Not wired to any live/API route.
The authenticated UID/role is supplied by a verified server session, never body.
"""
import hashlib
import io
import sqlite3
import uuid
from datetime import date
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_BYTES = 2 * 1024 * 1024
MAX_PIXELS = 8_000_000
MAX_OUTPUT = 64 * 1024
DAY_UPLOADS = 3

class AvatarError(Exception):
    pass

def require(condition, code):
    if not condition:
        raise AvatarError(code)

def sanitize(data, mime):
    """Decode local bytes, strip metadata and alpha, crop square and reencode."""
    require(isinstance(data, bytes) and 0 < len(data) <= MAX_BYTES, "invalid_size")
    require(mime in {"image/jpeg", "image/png"}, "invalid_type")
    try:
        with Image.open(io.BytesIO(data), formats=["JPEG", "PNG"]) as im:
            require(im.format == {"image/jpeg":"JPEG", "image/png":"PNG"}[mime], "invalid_type")
            require(im.width * im.height <= MAX_PIXELS, "invalid_pixels")
            require(not getattr(im, "is_animated", False) and getattr(im, "n_frames", 1) == 1, "animated")
            im.load()
            im = ImageOps.exif_transpose(im)
            rgba = im.convert("RGBA")
            bg = Image.new("RGB", rgba.size, "#F7F7F2")
            bg.paste(rgba, mask=rgba.getchannel("A"))
            # Recreate from pixels only; no ICC, EXIF, GPS, filename, or source contents persisted.
            square = ImageOps.fit(bg, (192, 192), method=Image.Resampling.LANCZOS)
            out = io.BytesIO()
            square.save(out, "JPEG", quality=83, optimize=True, progressive=False)
            result = out.getvalue()
            require(len(result) <= MAX_OUTPUT, "output_too_large")
            return result
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise AvatarError("invalid_image") from None

SCHEMA = """
PRAGMA foreign_keys=ON;
CREATE TABLE accounts(uid TEXT PRIMARY KEY, active INTEGER NOT NULL CHECK(active IN(0,1)));
CREATE TABLE images(uid TEXT PRIMARY KEY REFERENCES accounts(uid) ON DELETE CASCADE,
    approved BLOB, approved_id TEXT, pending BLOB, pending_id TEXT, pending_digest TEXT,
    intent_key TEXT, last_key TEXT, last_digest TEXT, last_id TEXT);
CREATE TABLE receipts(uid TEXT REFERENCES accounts(uid) ON DELETE CASCADE,
    key TEXT, digest TEXT NOT NULL, revision TEXT NOT NULL, PRIMARY KEY(uid,key));
CREATE TABLE quota(uid TEXT REFERENCES accounts(uid) ON DELETE CASCADE, day TEXT, n INTEGER,
    PRIMARY KEY(uid,day));
"""

class AvatarStore:
    def __init__(self, db, *, enabled=False, day=lambda: date.today().isoformat()):
        self.db = db
        self.enabled = enabled
        self.day = day
    def _auth(self, uid):
        require(self.enabled, "disabled")
        row = self.db.execute("SELECT active FROM accounts WHERE uid=?", (uid,)).fetchone()
        require(row and row[0] == 1, "unavailable")
    def submit(self, uid, data, mime, *, public_consent=False, key=None):
        """Server-derived uid. Request body has no owner field; default off."""
        self._auth(uid)
        require(public_consent is True, "public_consent")
        require(isinstance(key,str) and 8<=len(key)<=80, "invalid_key")
        jpeg=sanitize(data,mime)
        digest=hashlib.sha256(jpeg).hexdigest()
        self.db.execute("BEGIN IMMEDIATE")
        try:
            self._auth(uid)
            self.db.execute("INSERT OR IGNORE INTO images(uid) VALUES(?)",(uid,))
            receipt=self.db.execute("SELECT digest,revision FROM receipts WHERE uid=? AND key=?",(uid,key)).fetchone()
            if receipt:
                require(digest==receipt[0],"idempotency_conflict")
                self.db.commit()
                return receipt[1]
            row=self.db.execute("SELECT pending_id FROM images WHERE uid=?",(uid,)).fetchone()
            require(row[0] is None,"review_pending")
            day=self.day()
            self.db.execute("INSERT OR IGNORE INTO quota VALUES(?,?,0)",(uid,day))
            n=self.db.execute("SELECT n FROM quota WHERE uid=? AND day=?",(uid,day)).fetchone()[0]
            require(n<DAY_UPLOADS,"quota")
            revision=uuid.uuid4().hex
            self.db.execute("UPDATE quota SET n=n+1 WHERE uid=? AND day=?",(uid,day))
            self.db.execute("UPDATE images SET pending=?,pending_id=?,pending_digest=?,intent_key=? WHERE uid=?", (jpeg,revision,digest,key,uid))
            self.db.execute("INSERT INTO receipts VALUES(?,?,?,?)",(uid,key,digest,revision))
            self.db.commit()
            return revision
        except BaseException:
            self.db.rollback()
            raise
    def get_pending(self, reviewer_uid, *, server_role, target_uid, revision):
        self._auth(reviewer_uid)
        require(server_role=="moderator" and reviewer_uid!=target_uid,"forbidden")
        self._auth(target_uid)
        row=self.db.execute("SELECT pending,pending_id FROM images WHERE uid=?",(target_uid,)).fetchone()
        require(row and row[1]==revision and row[0] is not None,"stale_or_missing")
        return row[0]
    def review(self, reviewer_uid, *, server_role, target_uid, revision, approve):
        """Role only from verified session; pending image is private moderator material."""
        self._auth(reviewer_uid)
        require(server_role=="moderator" and type(approve) is bool and reviewer_uid!=target_uid,"forbidden")
        self.db.execute("BEGIN IMMEDIATE")
        try:
            self._auth(target_uid)
            row=self.db.execute("SELECT pending_id FROM images WHERE uid=?",(target_uid,)).fetchone()
            require(row and revision==row[0],"stale_or_missing")
            if approve:
                self.db.execute("UPDATE images SET approved=pending,approved_id=pending_id WHERE uid=?",(target_uid,))
            self.db.execute("UPDATE images SET last_key=intent_key,last_digest=pending_digest,last_id=pending_id,pending=NULL,pending_id=NULL,pending_digest=NULL,intent_key=NULL WHERE uid=?",(target_uid,))
            self.db.commit()
        except BaseException:
            self.db.rollback()
            raise
    def get_public(self, target_uid, *, server_visibility_allowed):
        """Server profile visibility/access check must authorize this exact viewer.
        No user supplied direct URL or arbitrary cross-account fetch.
        Response must use Cache-Control: private, no-store; content-type image/jpeg.
        """
        self._auth(target_uid)
        require(server_visibility_allowed is True,"unavailable")
        row=self.db.execute("SELECT approved FROM images WHERE uid=?",(target_uid,)).fetchone()
        return row[0] if row else None
    def remove(self, uid):
        self._auth(uid)
        with self.db:
            self.db.execute("UPDATE images SET approved=NULL,approved_id=NULL,pending=NULL,pending_id=NULL,pending_digest=NULL,intent_key=NULL,last_key=NULL,last_digest=NULL,last_id=NULL WHERE uid=?",(uid,))
    def account_delete(self, uid):
        self._auth(uid)
        # Same transaction as account closure in real backend. Keep inactive UID
        # tombstone so a stale session cannot recreate images; do not wipe quotas
        # and then permit same active UID to re-enroll.
        self.db.execute("BEGIN IMMEDIATE")
        try:
            self._auth(uid)
            self.db.execute("UPDATE accounts SET active=0 WHERE uid=?",(uid,))
            self.db.execute("DELETE FROM images WHERE uid=?",(uid,))
            self.db.execute("DELETE FROM quota WHERE uid=?",(uid,))
            self.db.execute("DELETE FROM receipts WHERE uid=?",(uid,))
            self.db.commit()
        except BaseException:
            self.db.rollback()
            raise
