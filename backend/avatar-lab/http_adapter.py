"""Opt-in loopback HTTP adapter, never imported by the default server CLI."""
import base64, hashlib, re
from server import Error, check, dec, enc, now, IDEM_RE, REPORTS, USER_RE
from avatar_store import AvatarStore, MAX_UPLOAD

PREFIX="/v1/lab/avatar/"
REV=re.compile(r"[a-f0-9]{48}")
class AvatarHTTP:
    def __init__(self,app):
        self.a=app;self.store=AvatarStore(app)
        with app.tx():
            app.db.execute("""CREATE TABLE IF NOT EXISTS avatar_lab_receipts(
                owner TEXT NOT NULL REFERENCES profiles(uid) ON DELETE CASCADE,
                route TEXT NOT NULL,key TEXT NOT NULL,digest TEXT NOT NULL,
                response BLOB NOT NULL,created INTEGER NOT NULL,
                PRIMARY KEY(owner,route,key))""")
            app.db.execute("""CREATE TABLE IF NOT EXISTS avatar_lab_reports(
                revision TEXT NOT NULL REFERENCES avatar_lab(revision) ON DELETE CASCADE,
                reporter TEXT NOT NULL REFERENCES profiles(uid) ON DELETE CASCADE,
                reason TEXT NOT NULL,created INTEGER NOT NULL,
                PRIMARY KEY(revision,reporter))""")
    def _token(self,h):
        for k in ("Authorization","Content-Length","Content-Type","Idempotency-Key","X-Avatar-Public-Consent"):
            check(len(h.get_all(k,[]))<=1,400,"duplicate_header")
        check(not h.get_all("Transfer-Encoding",[]),400,"unsupported_body_framing")
        token=h.get("Authorization","")
        check(token.startswith("Bearer ") and re.fullmatch(r"[A-Za-z0-9._-]{1,4096}",token[7:]),401,"invalid_token")
        return token[7:]
    def _body(self,h,stream,raw=False):
        try:n=int(h.get("Content-Length","0"))
        except ValueError:raise Error(400,"invalid_body") from None
        check(0<n<=(MAX_UPLOAD if raw else 2048),413,"avatar_request_size")
        check(h.get("Content-Type","") in (("image/png","image/jpeg","image/webp") if raw else ("application/json",)),415,"avatar_content_type")
        data=stream.read(n);check(len(data)==n,400,"invalid_body")
        if raw:return data
        try:obj=dec(data)
        except (ValueError,UnicodeError,RecursionError):raise Error(400,"invalid_body") from None
        check(type(obj) is dict,400,"invalid_body");return obj
    def _mutate(self,actor,route,key,digest,action):
        a=self.a
        check(isinstance(key,str) and IDEM_RE.fullmatch(key),400,"idempotency_required")
        a.db.execute("DELETE FROM avatar_lab_receipts WHERE created<?",(now()-86400,))
        row=a.row("SELECT digest,response FROM avatar_lab_receipts WHERE owner=? AND route=? AND key=?",actor,route,key)
        aad="avatar-receipt:"+actor+":"+route+":"+key
        if row:
            check(row["digest"]==digest,409,"idempotency_conflict")
            old=a.cipher.unbox(row["response"],aad)
            if old["status"]!=200:return Error(old["status"],old["error"])
            return old["out"]
        check(a.count("SELECT count(*) FROM avatar_lab_receipts")<3000,429,"avatar_receipt_capacity")
        # Validation Error during decoder consumes the upload-attempt quota;
        # keep a replay receipt without exposing text or image bytes.
        try:out=action();record={"status":200,"out":out}
        except Error as e:out=e;record={"status":e.status,"error":e.code}
        a.db.execute("INSERT INTO avatar_lab_receipts VALUES(?,?,?,?,?,?)",(actor,route,key,digest,a.cipher.box(record,aad),now()))
        return out
    def dispatch(self,method,path,h,stream):
        a=self.a;s=self.store;token=self._token(h);route=path[len(PREFIX):];pieces=route.split("/")
        admin=pieces[0]=="admin"
        fresh=method=="POST" or admin or route=="export"
        rights="export" if route in ("remove","export") else None
        check(method in ("GET","POST"),405,"method_not_allowed")
        # Verify identity and limits BEFORE reading body, then recheck within transaction.
        with a.tx():actor=a.auth(token,admin=admin,fresh_auth=fresh,data_rights=rights);a.budget("u:"+actor,admin or route in ("remove","report","export"))
        if method=="GET":
            check(not h.get("Content-Length") or h.get("Content-Length")=="0",400,"invalid_body")
            if route=="state":return s.owner_state(token)
            if route=="export":
                with a.tx():
                    owner=a.auth(token,fresh_auth=True,data_rights="export")
                    return {"photos":[{"state":r["state"],"revision":r["revision"],"createdAt":r["created"],"contentType":"image/webp","base64":base64.b64encode(s._bytes(r)).decode("ascii")} for r in a.db.execute("SELECT * FROM avatar_lab WHERE owner=? ORDER BY state",(owner,))]}
            if len(pieces)==2 and pieces[0]=="owner" and REV.fullmatch(pieces[1]):return s.owner_preview(token,pieces[1])
            if len(pieces)==3 and pieces[0]=="profile" and USER_RE.fullmatch(pieces[1]) and REV.fullmatch(pieces[2]):
                with a.tx():
                    viewer=a.auth(token);target=a.profile(pieces[1])
                    check(not a.blocked("u:"+viewer,"u:"+target["uid"]),404,"profile_not_found")
                    r=a.row("SELECT * FROM avatar_lab WHERE owner=? AND state='approved' AND revision=?",target["uid"],pieces[2])
                    check(r,404,"avatar_not_found");return s._bytes(r)
            if len(pieces)==3 and pieces[0]=="profile" and pieces[2]=="meta" and USER_RE.fullmatch(pieces[1]):
                with a.tx():
                    viewer=a.auth(token);target=a.profile(pieces[1])
                    check(not a.blocked("u:"+viewer,"u:"+target["uid"]),404,"profile_not_found")
                    r=a.row("SELECT revision FROM avatar_lab WHERE owner=? AND state='approved'",target["uid"])
                    check(r,404,"avatar_not_found");return {"revision":r["revision"]}

            if route=="admin/queue":return {"items":s.review_queue(token)}
            if len(pieces)==3 and pieces[:2]==["admin","preview"] and REV.fullmatch(pieces[2]):return s.review_preview(token,pieces[2])
            if route=="admin/reports":
                with a.tx():
                    a.auth(token,admin=True,fresh_auth=True)
                    return {"items":[dict(r) for r in a.db.execute("SELECT revision,reason,count(*) AS count FROM avatar_lab_reports GROUP BY revision,reason ORDER BY revision,reason LIMIT 20")]}
            if len(pieces)==3 and pieces[:2]==["admin","reported-preview"] and REV.fullmatch(pieces[2]):
                with a.tx():
                    who=a.auth(token,admin=True,fresh_auth=True)
                    r=a.row("SELECT v.* FROM avatar_lab v WHERE v.revision=? AND v.state='approved' AND v.owner<>? AND EXISTS(SELECT 1 FROM avatar_lab_reports p WHERE p.revision=v.revision)",pieces[2],who)
                    check(r,404,"avatar_not_found");return s._bytes(r)
            raise Error(404,"not_found")
        check(route in ("submit","remove","report","admin/decision","admin/report-decision"),404,"not_found")
        raw=route=="submit"
        if raw:check(h.get("X-Avatar-Public-Consent")=="yes",400,"avatar_public_consent_required")
        body=self._body(h,stream,raw);digest=a.cipher.digest([route,hashlib.sha256(body if raw else enc(body)).hexdigest()])
        def action():
            if raw:return s.submit(token,body,consent_public=True)
            if route=="remove":
                check(set(body)=={"confirmation"},400,"invalid_body")
                return s.remove(token,confirmation=body["confirmation"])
            if route=="admin/decision":
                check(set(body)=={"revision","decision"} and isinstance(body["revision"],str) and REV.fullmatch(body["revision"]),400,"invalid_body")
                return s.decide(token,body["revision"],body["decision"])
            if route=="report":
                check(set(body)=={"username","reason","revision"} and isinstance(body["username"],str) and isinstance(body["revision"],str) and REV.fullmatch(body["revision"]) and isinstance(body["reason"],str) and body["reason"] in REPORTS,400,"invalid_body")
                target=a.profile(body["username"])
                check(target["uid"]!=actor and not a.blocked("u:"+actor,"u:"+target["uid"]),404,"profile_not_found")
                r=a.row("SELECT revision FROM avatar_lab WHERE owner=? AND state='approved'",target["uid"])
                check(r,404,"avatar_not_found")
                check(r["revision"]==body["revision"],409,"avatar_changed")
                # Bound reports per account and globally; duplicate is idempotent.
                check(a.count("SELECT count(*) FROM avatar_lab_reports WHERE reporter=?",actor)<20 or a.row("SELECT 1 FROM avatar_lab_reports WHERE revision=? AND reporter=?",r["revision"],actor),429,"avatar_report_limit")
                a.db.execute("INSERT OR IGNORE INTO avatar_lab_reports VALUES(?,?,?,?)",(r["revision"],actor,body["reason"],now()))
                return {"reported":True}
            check(set(body)=={"revision","decision"} and isinstance(body["revision"],str) and REV.fullmatch(body["revision"]) and body["decision"] in ("hide","dismiss"),400,"invalid_body")
            r=a.row("SELECT * FROM avatar_lab WHERE revision=? AND state='approved' AND owner<>? AND EXISTS(SELECT 1 FROM avatar_lab_reports WHERE revision=?)",body["revision"],actor,body["revision"])
            check(r,404,"avatar_not_found")
            if body["decision"]=="hide":a.db.execute("DELETE FROM avatar_lab WHERE revision=?",(body["revision"],))
            else:a.db.execute("DELETE FROM avatar_lab_reports WHERE revision=?",(body["revision"],))
            a.audit("u:"+actor,"avatar_report_"+body["decision"],body["revision"])
            return {"status":body["decision"]}
        with a.tx():
            actor=a.auth(token,admin=admin,fresh_auth=True,data_rights=rights)
            result=self._mutate(actor,route,h.get("Idempotency-Key"),digest,action)
        if isinstance(result,Error):raise result
        return result
