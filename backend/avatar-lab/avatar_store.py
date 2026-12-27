"""Opt-in, local-only avatar storage adapter. No HTTP routes or cloud bindings."""
import base64, io, secrets, warnings
from contextlib import contextmanager
from PIL import Image, ImageOps, UnidentifiedImageError
from server import Error, check, now, utc_day

MAX_UPLOAD=512*1024
MAX_ENCODED=20*1024
MAX_SIDE=1024
PIXELS=128
MAX_PER_DAY=3
MAX_GLOBAL_DAY=100

def normalize_image(raw):
    check(type(raw) is bytes and 0<len(raw)<=MAX_UPLOAD,413,"avatar_upload_size")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error",Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw),formats=["PNG","JPEG","WEBP"]) as probe:
                w,h=probe.size
                check(32<=w<=MAX_SIDE and 32<=h<=MAX_SIDE,400,"avatar_dimensions")
                check(not getattr(probe,"is_animated",False),400,"avatar_animation")
                probe.verify()
            with Image.open(io.BytesIO(raw),formats=["PNG","JPEG","WEBP"]) as source:
                oriented=ImageOps.exif_transpose(source)
                check(oriented.width==oriented.height,400,"avatar_square_required")
                # New pixels, no original metadata, alpha over neutral canvas.
                rgba=oriented.convert("RGBA")
                canvas=Image.new("RGB",rgba.size,(249,249,249))
                canvas.paste(rgba,mask=rgba.getchannel("A"))
                canvas=canvas.resize((PIXELS,PIXELS),Image.Resampling.LANCZOS)
                for q in (82,70,55,40):
                    out=io.BytesIO();canvas.save(out,"WEBP",quality=q,method=4)
                    result=out.getvalue()
                    if len(result)<=MAX_ENCODED:return result
        raise Error(400,"avatar_encode_size")
    except Error:raise
    except (OSError,ValueError,UnidentifiedImageError,Image.DecompressionBombError,Image.DecompressionBombWarning):
        raise Error(400,"avatar_invalid_image") from None

class AvatarStore:
    """Reuse the existing verified account gate; never take an actor ID from caller."""
    def __init__(self,app):
        self.app=app
        # Explicit opt-in only. Same transaction/DB as profile deletion.
        # No new external host, path, URL or arbitrary media object key.
        with app.tx():
            check(app.row("PRAGMA foreign_keys")[0]==1,500,"avatar_foreign_keys_required")
            app.db.execute("""
            CREATE TABLE IF NOT EXISTS avatar_lab (
              owner TEXT NOT NULL REFERENCES profiles(uid) ON DELETE CASCADE,
              state TEXT NOT NULL CHECK(state IN ('pending','approved')),
              revision TEXT NOT NULL UNIQUE,
              blob BLOB NOT NULL,
              created INTEGER NOT NULL,
              PRIMARY KEY(owner,state)
            )""")
            app.db.execute("""CREATE TABLE IF NOT EXISTS avatar_lab_quota (
              owner TEXT NOT NULL REFERENCES profiles(uid) ON DELETE CASCADE,
              day INTEGER NOT NULL, n INTEGER NOT NULL CHECK(n BETWEEN 0 AND 3),
              PRIMARY KEY(owner,day)
            )""")
            app.db.execute("""CREATE TABLE IF NOT EXISTS avatar_lab_global_quota (day INTEGER PRIMARY KEY,n INTEGER NOT NULL CHECK(n BETWEEN 0 AND 100))""")
    @contextmanager
    def _tx(self):
        a=self.app
        # App lock keeps nested transactions on a single owning thread.
        with a.lock:
            if a.db.in_transaction:yield
            else:
                with a.tx():yield
    def _bytes(self,row):
        return base64.b64decode(self.app.cipher.unbox(row["blob"],"avatar:"+row["revision"]),validate=True)
    def _revision(self):return secrets.token_hex(24)
    def submit(self,token,raw,*,consent_public):
        check(consent_public is True,400,"avatar_public_consent_required")
        # Single write transaction: upload cannot resurrect after owner deletion,
        # and attempts consumed even when decoder rejects an image.
        a=self.app
        failure=None
        with self._tx():
            owner=a.auth(token,fresh_auth=True)
            day=utc_day()
            old=a.row("SELECT n FROM avatar_lab_quota WHERE owner=? AND day=?",owner,day)
            check(not old or old[0]<MAX_PER_DAY,429,"avatar_daily_limit")
            global_count=a.row("SELECT n FROM avatar_lab_global_quota WHERE day=?",day)
            check(not global_count or global_count[0]<MAX_GLOBAL_DAY,429,"avatar_global_limit")
            a.db.execute("DELETE FROM avatar_lab_quota WHERE day<?",(day-1,))
            a.db.execute("DELETE FROM avatar_lab_global_quota WHERE day<?",(day-1,))
            a.db.execute("INSERT INTO avatar_lab_global_quota VALUES(?,1) ON CONFLICT(day) DO UPDATE SET n=n+1",(day,))
            a.db.execute("INSERT INTO avatar_lab_quota VALUES(?,?,1) ON CONFLICT(owner,day) DO UPDATE SET n=n+1",(owner,day))
            try:data=normalize_image(raw)
            except Error as e:failure=e
            if failure is None:
                rev=self._revision()
                blob=a.cipher.box(base64.b64encode(data).decode("ascii"),"avatar:"+rev)
                a.db.execute("INSERT INTO avatar_lab VALUES(?,?,?,?,?) ON CONFLICT(owner,state) DO UPDATE SET revision=excluded.revision,blob=excluded.blob,created=excluded.created",(owner,"pending",rev,blob,now()))
        if failure is not None:raise failure
        return {"revision":rev,"status":"pending"}
    def owner_state(self,token):
        a=self.app
        with self._tx():
            owner=a.auth(token)
            return {r["state"]:{"revision":r["revision"],"createdAt":r["created"]} for r in a.db.execute("SELECT state,revision,created FROM avatar_lab WHERE owner=?",(owner,))}
    def owner_preview(self,token,revision):
        a=self.app
        with self._tx():
            owner=a.auth(token)
            row=a.row("SELECT * FROM avatar_lab WHERE owner=? AND revision=?",owner,revision)
            check(row,404,"avatar_not_found");return self._bytes(row)
    def review_queue(self,token,limit=20):
        check(type(limit) is int and 1<=limit<=20,400,"avatar_limit")
        a=self.app
        with self._tx():
            admin=a.auth(token,admin=True,fresh_auth=True)
            # Do not return owner UUID, raw image, or other profile data.
            return [{"revision":r["revision"],"createdAt":r["created"]} for r in a.db.execute("SELECT v.revision,v.created FROM avatar_lab v JOIN accounts x ON x.id=v.owner WHERE v.state='pending' AND v.owner<>? AND x.active=1 AND x.adult_verified=1 AND x.terms_accepted=1 AND NOT EXISTS(SELECT 1 FROM blocked_principals b WHERE b.principal='u:'||v.owner) ORDER BY v.created,v.revision LIMIT ?",(admin,limit))]
    def review_preview(self,token,revision):
        a=self.app
        with self._tx():
            admin=a.auth(token,admin=True,fresh_auth=True)
            row=a.row("SELECT * FROM avatar_lab WHERE revision=? AND state='pending'",revision)
            check(row and row["owner"]!=admin and not a.principal_suspended("u:"+row["owner"]),404,"avatar_not_found")
            return self._bytes(row)
    def decide(self,token,revision,decision):
        check(decision in ("approve","reject"),400,"avatar_review_decision")
        a=self.app
        with self._tx():
            admin=a.auth(token,admin=True,fresh_auth=True)
            row=a.row("SELECT * FROM avatar_lab WHERE revision=? AND state='pending'",revision)
            check(row and row["owner"]!=admin and not a.principal_suspended("u:"+row["owner"]),404,"avatar_not_found")
            if decision=="approve":
                a.db.execute("DELETE FROM avatar_lab WHERE owner=? AND state='approved'",(row["owner"],))
                a.db.execute("UPDATE avatar_lab SET state='approved' WHERE revision=?",(revision,))
            else:a.db.execute("DELETE FROM avatar_lab WHERE revision=?",(revision,))
            a.audit("u:"+admin,"avatar_"+decision,revision)
            return {"status":decision}
    def profile_photo(self,viewer_token,username):
        a=self.app
        with self._tx():
            viewer=a.auth(viewer_token); target=a.profile(username)
            check(not a.blocked("u:"+viewer,"u:"+target["uid"]),404,"profile_not_found")
            row=a.row("SELECT * FROM avatar_lab WHERE owner=? AND state='approved'",target["uid"])
            check(row,404,"avatar_not_found")
            # Caller must serve only image/webp, no-store, nosniff; no capability URL.
            return self._bytes(row)
    def remove(self,token,*,confirmation):
        check(confirmation=="DELETE_PROFILE_PHOTO",400,"avatar_delete_confirmation")
        a=self.app
        with self._tx():
            owner=a.auth(token,data_rights="export",fresh_auth=True)
            a.db.execute("DELETE FROM avatar_lab WHERE owner=?",(owner,))
            return {"deleted":True}
