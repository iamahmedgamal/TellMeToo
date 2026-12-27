"""Text-only Arabic-first social Q&A laboratory. Local synthetic identities only."""
import datetime
import base64, hashlib,hmac,json,os,re,secrets,sqlite3,sys,threading,time,unicodedata,uuid
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
try:  # script (backend/ on sys.path) or package import
    from env_config import ConfigError, parse_lab_key, \
        require_lab_environment, validate_key_bytes
except ImportError:  # pragma: no cover
    from backend.env_config import ConfigError, parse_lab_key, \
        require_lab_environment, validate_key_bytes

MAX_BODY=8192
MAX_TEXT=500
MAX_CONNECTIONS=128
# Total seconds allowed to deliver the request line, headers and body.
# A per-recv idle timeout alone lets a slow-loris drip one byte just
# inside each window and hold a handler thread indefinitely.
REQUEST_READ_DEADLINE=10.0
MAX_PAGE=20
MAX_IDEM=20000
MAX_ACCOUNTS=300
MAX_QUESTIONS=5000
MAX_CASES=10000
MAX_NORMAL=6000
# Unauthenticated public reads (OBS/receipt/public profile/guest answers)
# draw on their own global bucket, never MAX_NORMAL: rotating source
# addresses or receipt tokens must not drain the authenticated quota.
MAX_PUBLIC_READ=6000
MAX_SAFETY=1500
MAX_SAFETY_ACTOR=500
RETENTION_SECONDS=7*86400
# Fresh-auth (recent sign-in) window for sensitive actions; mirrors
# FRESH_AUTH_MAX_AGE_SECONDS in auth-verifier/auth/firebase-id-token.ts.
FRESH_AUTH_MAX_AGE_SECONDS=300
def is_fresh_auth_route(method,path):
    if method=="GET":return path=="/v1/me/export"
    if method=="PATCH":return path in ("/v1/me/profile","/v1/me/settings","/v1/me/safety","/v1/admin/config")
    if method=="POST":return path=="/v1/me/delete" or (path.startswith("/v1/admin/reports/") and path.endswith("/decision") and path.count("/")==5)
    return False
PUBLIC_DAILY=80
GUEST_DAILY=200
PUBLIC_PENDING=20
OWNER_PENDING=50
# Poll aggregates stay hidden until this many votes, or the poll closes:
# below it a per-option count can identify how a known voter voted.
POLL_RESULTS_MIN_VOTES=5
POLL_MAX_OPTIONS=6
IDEM_RE=re.compile(r"^[A-Za-z0-9_-]{8,80}$")
USER_RE=re.compile(r"^[a-z0-9_]{3,24}$")
AVATARS={"initials","teal","sand","olive","slate","coral"}
REPORTS={"harassment","hate","threat","doxxing","sexual","child_safety","spam","other"}
SEVERE={"threat","doxxing","sexual","child_safety"}
def enc(v):return json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(",",":"),allow_nan=False).encode()
def dec(v):return json.loads(v)
def b64(v):return base64.urlsafe_b64encode(v).decode().rstrip("=")
def un64(v):return base64.urlsafe_b64decode(v+"="*(-len(v)%4))
def opaque():return secrets.token_urlsafe(32)
def uid():return str(uuid.uuid4())
def sha(v):return hashlib.sha256(v.encode()).hexdigest()
def now():return int(time.time())
def utc_day():return now()//86400
class Error(Exception):
    def __init__(self,status,code):self.status=status;self.code=code
def check(c,status,code):
    if not c:raise Error(status,code)
def boolean(v):return type(v) is bool
def string_id(v,max_len=128):
    # Body-supplied ids must be strings before they reach a SQLite bind:
    # a list/dict bind raises InterfaceError, which used to surface as 500.
    return isinstance(v,str) and 1<=len(v)<=max_len
def keys(o,required,optional=()):
    check(isinstance(o,dict) and set(required).issubset(o) and set(o).issubset(set(required)|set(optional)),400,"invalid_body")
def plain(text,max_len=MAX_TEXT):
    check(isinstance(text,str) and 1<=len(text.strip())<=max_len and len(text.encode("utf-8"))<=4*max_len,400,"invalid_text")
    check(not any(unicodedata.category(c) in ("Cc","Cf","Cs","Co") and c not in "\n\t" for c in text),400,"unsafe_control_character")
    return text.strip()
def normalized(t):
    s=unicodedata.normalize("NFKC",t).lower()
    s="".join(c for c in s if unicodedata.category(c)!="Mn" and c!="ـ")
    s=s.translate(str.maketrans("أإآىؤئ٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹","ااايوي01234567890123456789"))
    return re.sub(r"\s+"," ",s)
def triage(t):
    """Limited lexical triage, never substitute for human public moderation."""
    s=normalized(t); compact=re.sub(r"[\s._-]+","",s)
    if re.search(r"(https?://|www\.|\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b)",s) or re.search(r"(?<!\d)\d{7,}(?!\d)",compact):return "high","contact_or_link"
    if any(v in s for v in ("اقتل","هقتلك","ابتزاز","عنوان بيتك","انتحر","kill yourself","i will kill","doxx","blackmail","استغلال طفل","sexual content","nude","صور عاريه","رقم تليفونك")):return "high","safety_indicator"
    if any(v in s for v in ("غبي","حمار","اكرهك","idiot","hate you","كسم","shut up","شتيمه")):return "normal","abuse_indicator"
    if "<" in t or ">" in t:return "normal","markup_indicator"
    return None,None
# Recipient-only matching. Arabic/English whole word/phrase; no fuzzy AI claim.
def hidden_normalized(text):
    s=unicodedata.normalize("NFD",unicodedata.normalize("NFKC",text).lower())
    s="".join(c for c in s if unicodedata.category(c)!="Mn" and c!="ـ")
    s=s.translate(str.maketrans("أإآىؤئ٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹","ااايوي01234567890123456789"))
    return " ".join("".join(c if unicodedata.category(c)[0] in ("L","N") else " " for c in s).split())
def validate_hidden_words(words):
    check(isinstance(words,list) and len(words)<=20,400,"invalid_hidden_words")
    out=[];seen=set()
    for item in words:
        check(isinstance(item,str) and 1<=len(item.strip())<=40 and not any(unicodedata.category(c) in ("Cc","Cf","Cs","Co") for c in item) and len(item.encode("utf-8"))<=160,400,"invalid_hidden_word")
        raw=item.strip();norm=hidden_normalized(raw)
        check(1<=len(norm)<=40,400,"invalid_hidden_word")
        check(norm not in seen,400,"duplicate_hidden_word")
        seen.add(norm);out.append(raw)
    return out
def hidden_match(words,text):
    normalized_text=" "+hidden_normalized(text)+" "
    return any(" "+hidden_normalized(word)+" " in normalized_text for word in words)

def public_safe(t):
    # Explicit review still mandatory; safety floor is conservative.
    return triage(t)[0] is None

class Signed:
    def __init__(self,key):self.key=key
    def issue(self,purpose,claims,ttl):
        body=b64(enc({**claims,"purpose":purpose,"exp":now()+ttl,"jti":uid()}));return body+"."+b64(hmac.new(self.key,body.encode(),hashlib.sha256).digest())
    def verify(self,token,purpose):
        try:
            check(isinstance(token,str) and len(token)<=4096,401,"invalid_token")
            body,mac=token.split(".");raw=un64(mac);check(b64(raw)==mac and b64(un64(body))==body,401,"invalid_token");check(hmac.compare_digest(raw,hmac.new(self.key,body.encode(),hashlib.sha256).digest()),401,"invalid_token")
            c=dec(un64(body));check(c["purpose"]==purpose and type(c["exp"]) is int and c["exp"]>=now(),401,"expired_or_wrong_token")
            return c
        except Error:raise
        except Exception:raise Error(401,"invalid_token") from None
class Cipher:
    def __init__(self,key):
        self.mac=hmac.new(key,b"qna-lab-digest-v1",hashlib.sha256).digest()
        self.aes=AESGCM(hmac.new(key,b"qna-lab-encryption-v1",hashlib.sha256).digest())
    def digest(self,x):return hmac.new(self.mac,enc(x),hashlib.sha256).hexdigest()
    def box(self,x,aad):
        n=secrets.token_bytes(12);return n+self.aes.encrypt(n,enc(x),aad.encode())
    def unbox(self,x,aad):return dec(self.aes.decrypt(x[:12],x[12:],aad.encode()))
class App:
    def __init__(self,path,key):
        # Shape + obvious-weakness check even for direct construction: a
        # placeholder key must never silently become the encryption key.
        try:key=validate_key_bytes(key)
        except ConfigError:raise Error(500,"lab_key_required") from None
        self.cipher=Cipher(key);self.sign=Signed(hmac.new(key,b"qna-lab-synthetic-sign-v1",hashlib.sha256).digest())
        self.db=sqlite3.connect(path,isolation_level=None,check_same_thread=False);self.db.row_factory=sqlite3.Row;self.lock=threading.RLock();self.attempt_window={};self.attempt_lock=threading.Lock()
        self.db.executescript((Path(__file__).parent/"schema.sql").read_text())
        # Local persisted DB upgrade. Existing block rows gain opaque non-identifying handles.
        with self.tx():
            if not any(r[1]=="handle" for r in self.db.execute("PRAGMA table_info(blocks)")):
                self.db.execute("ALTER TABLE blocks ADD COLUMN handle TEXT NOT NULL DEFAULT ''")
            self.db.execute("UPDATE blocks SET handle=lower(hex(randomblob(32))) WHERE handle=''")
            self.db.execute("CREATE UNIQUE INDEX IF NOT EXISTS blocks_handle_idx ON blocks(handle)")
            if not any(r[1]=="recipient_filtered" for r in self.db.execute("PRAGMA table_info(questions)")):
                self.db.execute("ALTER TABLE questions ADD COLUMN recipient_filtered INTEGER NOT NULL DEFAULT 0 CHECK(recipient_filtered IN (0,1))")
            event_cols={r[1] for r in self.db.execute("PRAGMA table_info(events)")}
            for col in ("opens_at","closes_at"):
                if col not in event_cols:self.db.execute(f"ALTER TABLE events ADD COLUMN {col} INTEGER")
            for stmt in ("CREATE INDEX IF NOT EXISTS idem_created_idx ON idem(created)",
                         "CREATE INDEX IF NOT EXISTS receipts_expires_idx ON receipts(expires)",
                         "CREATE INDEX IF NOT EXISTS used_guest_tokens_expires_idx ON used_guest_tokens(expires)",
                         "CREATE INDEX IF NOT EXISTS usage_day_idx ON usage(day)",
                         "CREATE INDEX IF NOT EXISTS cases_status_created_idx ON cases(status,created)",
                         "CREATE INDEX IF NOT EXISTS audit_created_idx ON audit(created)",
                         "CREATE INDEX IF NOT EXISTS questions_status_created_idx ON questions(status,created)"):
                self.db.execute(stmt)

    @contextmanager
    def tx(self):
        with self.lock:
            self.db.execute("BEGIN IMMEDIATE")
            try:yield;self.db.execute("COMMIT")
            except BaseException:self.db.execute("ROLLBACK");raise
    def row(self,sql,*p):return self.db.execute(sql,p).fetchone()
    def count(self,sql,*p):return self.row(sql,*p)[0]
    def seed(self,username,display_name,role="user",adult=True,terms=True):
        """Trusted local fixture seeding only; no HTTP registration or auth bypass."""
        with self.tx():
            check(self.count("SELECT count(*) FROM accounts")<MAX_ACCOUNTS,429,"account_capacity")
            check(USER_RE.fullmatch(username) and role in ("user","admin") and public_safe(display_name),400,"bad_fixture")
            id=uid();self.db.execute("INSERT INTO accounts VALUES(?,?,?,?,1)",(id,role,adult,terms))
            self.db.execute("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')",(id,username,display_name));self.db.execute("INSERT INTO username_history VALUES(?,?)",(self.cipher.digest(["username",username]),id))
        return {"id":id,"token":self.sign.issue("account",{"uid":id,"auth_time":now()},86400)}
    def guest_fixture(self,handle,adult=True,terms=True):
        """Only trusted fixture can assert adult eligibility. No open age proof signing endpoint."""
        return self.sign.issue("adult_guest",{"handle":handle,"adult":adult,"terms":terms},300)
    def auth(self,token,admin=False,data_rights=None,fresh_auth=False):
        c=self.sign.verify(token,"account");check(isinstance(c.get("uid"),str),401,"invalid_token")
        if fresh_auth:
            # auth_time, not exp/iat: a refreshed session keeps its old
            # sign-in time. Missing/malformed/future fails closed with the
            # distinct re-auth code, before any account-state lookup.
            at=c.get("auth_time");check(type(at) is int and at-now()<=300 and now()-at<=FRESH_AUTH_MAX_AGE_SECONDS,401,"fresh_auth_required")
        r=self.row("SELECT * FROM accounts WHERE id=?",c.get("uid"))
        check(r is not None,401,"sign_in_required")
        if data_rights:
            # Export/delete stay reachable when suspension or lost eligibility
            # blocks every social route; a deleted profile is gone for export,
            # while delete still resolves so an exact idempotent replay can
            # return its original receipt instead of a misleading 401.
            if data_rights=="export":
                check(self.row("SELECT uid FROM profiles WHERE uid=?",r["id"]) is not None,401,"sign_in_required")
            return r["id"]
        check(r["active"],401,"sign_in_required")
        check(r["adult_verified"] and r["terms_accepted"],403,"adult_and_rules_required")
        check(not self.principal_suspended("u:"+r["id"]),403,"account_suspended")
        if admin:check(r["role"]=="admin",403,"admin_required")
        return r["id"]
    def principal_suspended(self,p):
        if self.row("SELECT principal FROM blocked_principals WHERE principal=?",p):return True
        if p.startswith("u:"):
            r=self.row("SELECT active,adult_verified,terms_accepted FROM accounts WHERE id=?",p[2:])
            return not r or not all(r)
        return False
    def blocked(self,a,b):
        if a==b:return False
        return self.row("SELECT 1 FROM blocks WHERE (src=? AND dst=?) OR (src=? AND dst=?)",a,b,b,a) is not None
    def eligible_pair(self,sender,recipient):return not self.principal_suspended(sender) and not self.principal_suspended("u:"+recipient) and not self.blocked(sender,"u:"+recipient)
    def audit(self,actor,action,target):self.db.execute("INSERT INTO audit(actor,action,target,created) VALUES(?,?,?,?)",(actor,action,target,now()))
    def use(self,actor,bucket,cap):
        day=utc_day()
        self.db.execute("INSERT OR IGNORE INTO usage VALUES(?,?,?,0)",(day,actor,bucket))
        check(self.count("SELECT amount FROM usage WHERE day=? AND actor=? AND bucket=?",day,actor,bucket)<cap,429,"quota_"+bucket)
        self.db.execute("UPDATE usage SET amount=amount+1 WHERE day=? AND actor=? AND bucket=?",(day,actor,bucket))
    def attempt(self,address,safety=False):
        # Local cheap pre-validation limiter counts failures too. Purpose-keyed coarse source
        # digest only in memory for current minute; real edge needs distributed rate controls.
        slot=now()//60;key=self.cipher.digest(["attempt",address,slot])
        with self.attempt_lock:
            if self.attempt_window.get("slot")!=slot:self.attempt_window={"slot":slot}
            bucket="safety" if safety else "normal"
            globalkey="global:"+bucket;sourcekey=key+":"+bucket
            check(self.attempt_window.get(globalkey,0)<(500 if safety else 2000),429,"request_attempt_capacity")
            check(self.attempt_window.get(sourcekey,0)<(200 if safety else 500),429,"request_attempt_limit")
            self.attempt_window[globalkey]=self.attempt_window.get(globalkey,0)+1
            self.attempt_window[sourcekey]=self.attempt_window.get(sourcekey,0)+1
    def purge_expired(self):
        # Bounded retention sweep, run inside the request transaction. Idempotency
        # receipts (which can embed receipt/guest tokens or private settings in
        # their encrypted response) live 7 days, matching guest receipt TTL;
        # expired receipt/guest-token rows and week-old usage counters go too.
        # Moderation cases/audit/block tombstones are safety records with no
        # lab retention period yet, so they are deliberately not swept here.
        # Bounded per request (500 rows/table): an unbounded sweep inside a
        # user request transaction lets a retention backlog hold the write
        # lock and stall safety actions.  The automations tick drains the
        # rest in its own bounded batches.
        t=now()
        for table,where,param in (("idem","created<?",t-RETENTION_SECONDS),
                                  ("receipts","expires<=?",t),
                                  ("used_guest_tokens","expires<=?",t),
                                  ("usage","day<?",utc_day()-7)):
            self.db.execute(f"DELETE FROM {table} WHERE rowid IN "
                            f"(SELECT rowid FROM {table} WHERE {where} LIMIT 500)",
                            (param,))
    def budget(self,actor,safety=False,public_read=False):
        # Separate reserves; normal operations cannot consume safety budget,
        # and unauthenticated public reads cannot consume the normal budget
        # authenticated work relies on (or vice versa).
        # Per-actor caps on both buckets: one account/source cannot drain the
        # shared safety reserve that reports/blocks/deletes/admin rely on.
        self.purge_expired()
        if public_read:self.use("global","public_read",MAX_PUBLIC_READ)
        else:self.use("global","safety" if safety else "normal",MAX_SAFETY if safety else MAX_NORMAL)
        if safety:self.use(actor,"safety_ops",MAX_SAFETY_ACTOR)
        else:self.use(actor,"ops",160)
    def mutate(self,actor,route,key,body,fn,safety=False):
        check(isinstance(key,str) and IDEM_RE.fullmatch(key),400,"idempotency_key_required")
        self.purge_expired()
        digest=self.cipher.digest(body)
        prior=self.row("SELECT * FROM idem WHERE actor=? AND route=? AND key=?",actor,route,key)
        if prior:
            check(hmac.compare_digest(prior["digest"],digest),409,"idempotency_key_reused")
            return self.cipher.unbox(prior["response"],f"idem:{actor}:{route}:{key}")
        # Capacity reserve for safety actions (50% extra); never silently drop reports.
        check(self.count("SELECT count(*) FROM idem")<(MAX_IDEM*3//2 if safety else MAX_IDEM),429,"receipt_capacity")
        self.budget(actor,safety)
        result=fn()
        self.db.execute("INSERT INTO idem VALUES(?,?,?,?,?,?)",(actor,route,key,digest,self.cipher.box(result,f"idem:{actor}:{route}:{key}"),now()))
        return result
    def cfg(self):return self.row("SELECT * FROM config WHERE id=1")
    def profile(self,username):
        check(isinstance(username,str),404,"profile_not_found")
        r=self.row("SELECT p.* FROM profiles p JOIN accounts a ON a.id=p.uid WHERE p.username=? AND a.active=1 AND a.adult_verified=1 AND a.terms_accepted=1",username)
        check(r is not None and not self.principal_suspended("u:"+r["uid"]),404,"profile_not_found");return r
    def prof_dto(self,r):
        return {"id":r["uid"],"username":r["username"],"displayName":r["display_name"],"avatar":r["avatar"],"bio":r["bio"]}
    def other_prof_dto(self,r):
        # Another account's stable internal uid is never public data: the
        # username is the public handle, and uid correlation must not be
        # handed to unauthenticated profile readers or discover browsers.
        return {"username":r["username"],"displayName":r["display_name"],"avatar":r["avatar"],"bio":r["bio"]}
    def public_prof(self,id):
        r=self.row("SELECT * FROM profiles WHERE uid=?",id)
        return {"username":r["username"],"displayName":r["display_name"]} if r else None
    def me(self,id):
        r=self.row("SELECT p.*,a.role FROM profiles p JOIN accounts a ON a.id=p.uid WHERE p.uid=?",id)
        return {"profile":self.prof_dto(r),"role":r["role"],"settings":{"allowAnonymous":bool(r["allow_anonymous"]),"allowGuest":bool(r["allow_guest"]),"acceptQuestions":bool(r["accept_questions"])}, "profilePending":bool(self.row("SELECT uid FROM profile_drafts WHERE uid=?",id))}
    def social_counts(self,viewer,username=None):
        # Authenticated adult only through the ordinary guarded GET lane. Aggregates do not identify
        # followers or reveal anonymous senders. Counts are target-relative, never viewer-relative.
        target=viewer if username is None else self.profile(username)["uid"]
        check(not self.blocked("u:"+viewer,"u:"+target),404,"profile_not_found")
        def count(incoming):
            own,other=("dst","src") if incoming else ("src","dst")
            return self.count(f"""SELECT count(*) FROM follows f
                JOIN accounts a ON a.id=f.{other} JOIN profiles p ON p.uid=a.id
                WHERE f.{own}=? AND a.role='user' AND a.active=1 AND a.adult_verified=1 AND a.terms_accepted=1
                  AND NOT EXISTS(SELECT 1 FROM blocked_principals b WHERE b.principal='u:'||a.id)
                  AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src='u:'||f.src AND b.dst='u:'||f.dst)
                                                           OR (b.src='u:'||f.dst AND b.dst='u:'||f.src))""",target)
        return {"followers":count(True),"following":count(False)}
    def get_profile(self,username,viewer=None):
        r=self.profile(username)
        if viewer:check(not self.blocked("u:"+viewer,"u:"+r["uid"]),404,"profile_not_found")
        return {"profile":self.other_prof_dto(r),"acceptQuestions":bool(r["accept_questions"]),"allowAnonymous":bool(r["allow_anonymous"]),"allowGuest":bool(r["allow_guest"] and not self.cfg()["guests_paused"]),"following":bool(viewer and self.row("SELECT 1 FROM follows WHERE src=? AND dst=?",viewer,r["uid"]))}
    def new_case(self,kind,target,reason,priority="normal",safety=False):
        check(self.count("SELECT count(*) FROM cases")<(MAX_CASES*3//2 if safety else MAX_CASES),429,"moderation_capacity")
        id=uid();self.db.execute("INSERT INTO cases(id,kind,target_id,reason,priority,created) VALUES(?,?,?,?,?,?)",(id,kind,target,reason,priority,now()));return id
    def patch_profile(self,id,b):
        keys(b,["username","displayName","avatar","bio"])
        u=b["username"];check(isinstance(u,str) and USER_RE.fullmatch(u),400,"invalid_username")
        name=plain(b["displayName"],48);bio=b["bio"];check(isinstance(bio,str),400,"invalid_bio")
        bio=plain(bio,160) if bio.strip() else ""
        check(isinstance(b["avatar"],str) and b["avatar"] in AVATARS,400,"avatar_placeholder_only")
        check(not self.row("SELECT uid FROM profile_drafts WHERE uid=?",id),409,"profile_review_pending")
        check(not self.row("SELECT uid FROM profiles WHERE username=? AND uid<>?",u,id) and not self.row("SELECT uid FROM profile_drafts WHERE username=?",u) and not self.row("SELECT uid FROM username_history WHERE username=? AND uid<>?",self.cipher.digest(["username",u]),id),409,"username_taken")
        priority,reason=triage(name+" "+bio);case=self.new_case("profile",id,reason or "profile_review",priority or "normal")
        self.db.execute("INSERT INTO profile_drafts VALUES(?,?,?,?,?,?)",(id,u,name,b["avatar"],bio,case));self.audit("u:"+id,"profile_review",case)
        return {"status":"review","profile":self.me(id)["profile"]}
    def settings(self,id,b):
        keys(b,[],["allowAnonymous","allowGuest","acceptQuestions"]);check(b and all(boolean(v) for v in b.values()),400,"invalid_settings")
        cols={"allowAnonymous":"allow_anonymous","allowGuest":"allow_guest","acceptQuestions":"accept_questions"}
        for k,v in b.items():self.db.execute(f"UPDATE profiles SET {cols[k]}=? WHERE uid=?",(v,id))
        self.audit("u:"+id,"settings",id);return self.me(id)["settings"]
    def hidden_words(self,id):
        r=self.row("SELECT hidden_words FROM recipient_safety WHERE uid=?",id)
        return self.cipher.unbox(r["hidden_words"],"hidden_words:"+id) if r else []
    def safety(self,id):
        return {"hiddenWords":self.hidden_words(id),"matchingMode":"normalized_word_or_phrase","appliesTo":"future_incoming","advancedFilterAvailable":False,**self.me(id)["settings"]}
    def update_safety(self,id,b):
        keys(b,["hiddenWords"]);words=validate_hidden_words(b["hiddenWords"])
        if words:self.db.execute("INSERT INTO recipient_safety VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET hidden_words=excluded.hidden_words",(id,self.cipher.box(words,"hidden_words:"+id)))
        else:self.db.execute("DELETE FROM recipient_safety WHERE uid=?",(id,))
        self.audit("u:"+id,"hidden_words_changed","settings")
        return self.safety(id)
    def blocks(self,id,cursor,limit):
        actor="u:"+id;before=self.cursor(cursor,"blocks",id)
        rows=self.db.execute("SELECT rowid AS seq,handle FROM blocks WHERE src=? AND rowid<? ORDER BY rowid DESC LIMIT ?",(actor,before,limit+1)).fetchall()
        return self.page(rows,limit,"blocks",id,lambda r:{"blockToken":r["handle"],"labelKey":"blocked_sender"})
    def unblock_token(self,id,token,b):
        keys(b,[]);check(isinstance(token,str) and re.fullmatch("[0-9a-f]{64}",token),404,"block_not_found")
        row=self.row("SELECT dst FROM blocks WHERE src=? AND handle=?","u:"+id,token)
        check(row is not None,404,"block_not_found")
        return self.block_principal("u:"+id,row["dst"],False)
    def follow(self,id,username,b):
        keys(b,["follow"]);check(boolean(b["follow"]),400,"invalid_follow")
        dst=self.profile(username)["uid"];check(id!=dst and not self.blocked("u:"+id,"u:"+dst),403,"follow_unavailable")
        if b["follow"]:self.db.execute("INSERT OR IGNORE INTO follows VALUES(?,?)",(id,dst))
        else:self.db.execute("DELETE FROM follows WHERE src=? AND dst=?",(id,dst))
        return {"following":b["follow"]}
    def question(self,id):
        check(isinstance(id,str),404,"question_not_found")
        r=self.row("SELECT * FROM questions WHERE id=?",id);check(r is not None,404,"question_not_found");return r
    def qtext(self,q):return self.cipher.unbox(q["body"],"question:"+q["id"])
    def qanswer(self,q):return self.cipher.unbox(q["answer"],"answer:"+q["id"]) if q["answer"] else None
    def public_visible(self,q,viewer=None):
        if not(not q["recipient_filtered"] and q["status"]=="published" and q["visibility"]=="public" and q["public_consent"] and q["kind"]=="question" and q["moderation"]=="approved" and self.eligible_pair(q["sender"],q["recipient"])):return False
        if viewer and (self.blocked("u:"+viewer,q["sender"]) or self.blocked("u:"+viewer,"u:"+q["recipient"])):return False
        return True
    def dto(self,q,held=False,public=False):
        if public:check(self.public_visible(q),404,"question_not_found")
        sender=None if q["anonymous"] or not q["sender"].startswith("u:") else self.public_prof(q["sender"][2:])
        counts={"heart":0,"support":0}
        if q["status"]=="published":
            for r in self.db.execute("SELECT reaction,count(*) AS n FROM reactions WHERE qid=? GROUP BY reaction",(q["id"],)):counts[r["reaction"]]=r["n"]
        return {"id":q["id"],"kind":q["kind"],"text":None if held else self.qtext(q),"anonymous":bool(q["anonymous"]),"sender":None if held else sender,"recipient":self.public_prof(q["recipient"]),"visibility":q["visibility"],"status":q["status"],"moderation":q["moderation"],"createdAt":q["created"],"answer":None if held else self.qanswer(q),"reactionCounts":counts,"consentToPublic":bool(q["public_consent"])}
    def cursor(self,token,scope,actor):
        if token is None:return 2**63-1
        c=self.sign.verify(token,"cursor");check(c.get("scope")==scope and c.get("actor")==actor and type(c.get("before")) is int,400,"invalid_cursor");return c["before"]
    def page(self,rows,limit,scope,actor,dto):
        return {"items":[dto(r) for r in rows[:limit]],"nextCursor":self.sign.issue("cursor",{"scope":scope,"actor":actor,"before":rows[limit-1]["seq"]},3600) if len(rows)>limit else None}
    def inbox(self,id,cursor,limit):
        before=self.cursor(cursor,"inbox",id)
        rows=self.db.execute("""SELECT q.* FROM questions q WHERE q.recipient=? AND q.seq<? AND q.recipient_filtered=0 AND q.status NOT IN ('hidden','rejected')
          AND NOT EXISTS(SELECT 1 FROM report_keys r WHERE r.actor=? AND r.target_id=q.id)
          AND NOT EXISTS(SELECT 1 FROM blocked_principals s WHERE s.principal=q.sender)
          AND (substr(q.sender,1,2)<>'u:' OR EXISTS(SELECT 1 FROM accounts sa WHERE sa.id=substr(q.sender,3) AND sa.active=1 AND sa.adult_verified=1 AND sa.terms_accepted=1))
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=q.sender AND b.dst='u:'||q.recipient) OR (b.dst=q.sender AND b.src='u:'||q.recipient))
          ORDER BY q.seq DESC LIMIT ?""",(id,before,id,limit+1)).fetchall()
        return self.page(rows,limit,"inbox",id,lambda q:self.dto(q,held=q["status"]=="held"))
    def feed(self,id,cursor,limit):
        before=self.cursor(cursor,"feed",id);p="u:"+id
        # Filtering before pagination, no unbounded scans or sender leakage.
        rows=self.db.execute("""SELECT q.* FROM questions q JOIN follows f ON f.dst=q.recipient AND f.src=?
            JOIN accounts a ON a.id=q.recipient AND a.active=1 AND a.adult_verified=1 AND a.terms_accepted=1
            WHERE q.seq<? AND q.recipient_filtered=0 AND q.status='published' AND q.visibility='public' AND q.public_consent=1 AND q.kind='question' AND q.moderation='approved'
              AND NOT EXISTS(SELECT 1 FROM report_keys r WHERE r.actor=? AND r.target_id=q.id)
              AND NOT EXISTS(SELECT 1 FROM blocked_principals s WHERE s.principal=q.sender OR s.principal='u:'||q.recipient)
              AND (substr(q.sender,1,2)<>'u:' OR EXISTS(SELECT 1 FROM accounts sa WHERE sa.id=substr(q.sender,3) AND sa.active=1 AND sa.adult_verified=1 AND sa.terms_accepted=1))
              AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=q.sender AND b.dst='u:'||q.recipient) OR (b.dst=q.sender AND b.src='u:'||q.recipient) OR (b.src=? AND (b.dst=q.sender OR b.dst='u:'||q.recipient)) OR (b.dst=? AND (b.src=q.sender OR b.src='u:'||q.recipient)))
            ORDER BY q.seq DESC LIMIT ?""",(id,before,id,p,p,limit+1)).fetchall()
        return self.page(rows,limit,"feed",id,lambda q:self.dto(q,public=True))
    def guest_reader(self,proof):
        c=self.sign.verify(proof,"adult_guest")
        check(c.get("adult") is True and c.get("terms") is True and isinstance(c.get("handle"),str) and 16<=len(c["handle"])<=128,403,"adult_and_rules_required")
        return "g:"+self.cipher.digest(["guest-abuse",c["handle"]])
    def profile_answers(self,username,viewer,cursor,limit):
        r=self.profile(username);owner=r["uid"];owner_p="u:"+owner
        check(not self.blocked(viewer,owner_p) and not self.principal_suspended(viewer),404,"profile_not_found")
        scope="answers:"+owner;before=self.cursor(cursor,scope,viewer);reporter=viewer[2:] if viewer.startswith("u:") else "-"
        rows=self.db.execute("""SELECT q.* FROM questions q WHERE q.recipient=? AND q.seq<? AND q.recipient_filtered=0 AND q.status='published' AND q.visibility='public' AND q.public_consent=1 AND q.kind='question' AND q.moderation='approved'
          AND NOT EXISTS(SELECT 1 FROM report_keys r WHERE r.actor=? AND r.target_id=q.id)
          AND NOT EXISTS(SELECT 1 FROM blocked_principals s WHERE s.principal=q.sender OR s.principal='u:'||q.recipient)
          AND (substr(q.sender,1,2)<>'u:' OR EXISTS(SELECT 1 FROM accounts sa WHERE sa.id=substr(q.sender,3) AND sa.active=1 AND sa.adult_verified=1 AND sa.terms_accepted=1))
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=q.sender AND b.dst='u:'||q.recipient) OR (b.dst=q.sender AND b.src='u:'||q.recipient) OR (b.src=? AND (b.dst=q.sender OR b.dst='u:'||q.recipient)) OR (b.dst=? AND (b.src=q.sender OR b.src='u:'||q.recipient)))
          ORDER BY q.seq DESC LIMIT ?""",(owner,before,reporter,viewer,viewer,limit+1)).fetchall()
        return self.page(rows,limit,scope,viewer,lambda q:self.dto(q,public=True))
    def discover(self,id,prefix,cursor,limit):
        # Public username only; no email/contact lookup or raw arbitrary SQL wildcard.
        check(isinstance(prefix,str) and (not prefix or re.fullmatch("[a-z0-9_]{2,24}",prefix)),400,"invalid_prefix")
        scope="discover:"+prefix;before=self.cursor(cursor,scope,id);p="u:"+id
        # Escape underscore in SQL LIKE, use parameter and bounded page. Active adults only.
        pattern=prefix.replace("_","!_")+"%"
        rows=self.db.execute("""SELECT p.rowid AS seq,p.* FROM profiles p JOIN accounts a ON a.id=p.uid
          WHERE p.rowid<? AND p.username LIKE ? ESCAPE '!' AND p.uid<>? AND a.role='user' AND a.active=1 AND a.adult_verified=1 AND a.terms_accepted=1
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=? AND b.dst='u:'||p.uid) OR (b.dst=? AND b.src='u:'||p.uid))
          AND NOT EXISTS(SELECT 1 FROM blocked_principals b WHERE b.principal='u:'||p.uid)
          ORDER BY p.rowid DESC LIMIT ?""",(before,pattern,id,p,p,limit+1)).fetchall()
        return self.page(rows,limit,scope,id,self.other_prof_dto)
    def submit(self,sender,recipient_username,b,guest=False):
        keys(b,["text","kind","visibility","anonymous","consentToPublic"],["eventId"])
        # Non-string ids resolve like unknown ids (404 masking, the
        # established contract for type-confused ids), never a 500 from
        # an unbindable list/dict reaching SQLite.
        check(string_id(recipient_username,64),404,"profile_not_found")
        # An eventId that is present must be a real id: ""/[] used to be
        # treated as absent (falsy) or crash the SQLite bind (500).
        event_present="eventId" in b
        event_id=b.get("eventId") if string_id(b.get("eventId")) else None
        cfg=self.cfg();check(not cfg["intake_paused"],503,"intake_paused")
        r=self.profile(recipient_username);recipient=r["uid"]
        check(r["accept_questions"] and self.eligible_pair(sender,recipient) and sender!="u:"+recipient,403,"recipient_unavailable")
        check(boolean(b["anonymous"]) and boolean(b["consentToPublic"]) and b["kind"] in ("question","confession") and b["visibility"] in ("public","private"),400,"invalid_question")
        if b["anonymous"]:check(r["allow_anonymous"],403,"anonymous_disabled")
        if guest:check(r["allow_guest"] and not cfg["guests_paused"] and b["anonymous"],403,"guest_disabled")
        if b["kind"]=="confession":check(b["visibility"]=="private" and not b["consentToPublic"] and not event_present,400,"confession_always_private")
        if b["visibility"]=="public":check(b["kind"]=="question" and b["consentToPublic"],400,"public_consent_required")
        else:check(not b["consentToPublic"] and not event_present,400,"private_immutable")
        if event_present:
            check(event_id is not None,404,"event_unavailable")
            ev=self.row("SELECT * FROM events WHERE id=? AND owner=? AND active=1",event_id,recipient)
            check(ev is not None and b["visibility"]=="public",404,"event_unavailable")
            # Scheduled window [opens_at, closes_at); either bound may be
            # absent. Applies to account and guest submissions alike, since
            # both funnel through submit().
            check(ev["opens_at"] is None or now()>=ev["opens_at"],409,"event_not_yet_open")
            check(ev["closes_at"] is None or now()<ev["closes_at"],409,"event_closed")
        check(self.count("SELECT count(*) FROM questions")<MAX_QUESTIONS,429,"question_capacity")
        check(self.count("SELECT count(*) FROM questions WHERE recipient=? AND status IN('pending','held','review')",recipient)<OWNER_PENDING,429,"recipient_queue_full")
        self.use(sender,"submit",3 if guest else 20)
        check(self.count("SELECT count(*) FROM questions WHERE sender=? AND created>?",sender,now()-3600)<(3 if guest else 5),429,"hourly_send_limit")
        check(self.count("SELECT count(*) FROM questions WHERE sender=? AND recipient=? AND created>?",sender,recipient,now()-(3600 if guest else 86400))<(1 if guest else 2),429,"recipient_send_limit")
        if guest:self.use("global","guest_submit",GUEST_DAILY)
        if b["visibility"]=="public":
            self.use("global","public_submit",PUBLIC_DAILY)
            check(self.count("SELECT count(*) FROM cases WHERE status='open' AND kind IN('publication','event_publication','screen')")<PUBLIC_PENDING,429,"moderation_backlog")
        body=plain(b["text"]);priority,reason=triage(body);id=uid();filtered=hidden_match(self.hidden_words(recipient),body);status="hidden" if filtered else ("held" if priority else "pending");mod="filtered" if filtered else ("held" if priority else "screened")
        self.db.execute("INSERT INTO questions(id,recipient,sender,body,kind,visibility,anonymous,public_consent,status,moderation,created,event_id,event_state,recipient_filtered) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",(id,recipient,sender,self.cipher.box(body,"question:"+id),b["kind"],b["visibility"],b["anonymous"],b["consentToPublic"],status,mod,now(),event_id,"rejected" if filtered else "pending",int(filtered)))
        # A recipient-filtered row can never be released to the recipient,
        # so a normal-priority screen case would only expose its private
        # text in an admin preview and consume the public backlog. High
        # priority still gets a safety case (suspend/reject decisions).
        if priority and (not filtered or priority=="high"):self.new_case("screen",id,reason,priority)
        self.audit(sender,"submission",id)
        out={"id":id,"status":"pending" if filtered else status}
        if guest:
            raw=opaque();self.db.execute("INSERT INTO receipts VALUES(?,?,?)",(sha(raw),id,now()+7*86400));out["receiptToken"]=raw
        return out
    def guest_challenge(self,username,proof):
        c=self.sign.verify(proof,"adult_guest")
        check(c.get("adult") is True and c.get("terms") is True and isinstance(c.get("handle"),str) and 16<=len(c["handle"])<=128,403,"adult_and_rules_required")
        r=self.profile(username);check(r["allow_guest"] and r["allow_anonymous"] and r["accept_questions"] and not self.cfg()["guests_paused"] and not self.cfg()["intake_paused"],403,"guest_disabled")
        handle="g:"+self.cipher.digest(["guest-abuse",c["handle"]]);check(self.eligible_pair(handle,r["uid"]),403,"recipient_unavailable")
        self.use(handle,"guest_challenge",10);self.use("global","guest_challenge",GUEST_DAILY*2)
        return {"guestToken":self.sign.issue("guest_send",{"principal":handle,"recipient":r["uid"]},180)}
    def guest_send(self,username,b,idem):
        keys(b,["guestToken","text","kind","visibility","anonymous","consentToPublic"],["eventId"])
        c=self.sign.verify(b["guestToken"],"guest_send");r=self.profile(username)
        check(c.get("recipient")==r["uid"] and isinstance(c.get("principal"),str) and c["principal"].startswith("g:"),401,"guest_scope_mismatch")
        def send():
            check(not self.row("SELECT jti FROM used_guest_tokens WHERE jti=?",c["jti"]),409,"guest_token_used")
            self.db.execute("INSERT INTO used_guest_tokens VALUES(?,?)",(c["jti"],c["exp"]))
            return self.submit(c["principal"],username,{k:v for k,v in b.items() if k!="guestToken"},True)
        return self.mutate(c["principal"],"guest:"+r["uid"],idem,{k:v for k,v in b.items() if k!="guestToken"},send)
    def receipt(self,raw):
        check(isinstance(raw,str) and len(raw)==43,404,"receipt_not_found")
        r=self.row("SELECT q.* FROM receipts z JOIN questions q ON q.id=z.qid WHERE z.token_hash=? AND z.expires>?",sha(raw),now());check(r is not None,404,"receipt_not_found")
        return {"status":"pending" if r["recipient_filtered"] else r["status"],"published":self.dto(r,public=True) if self.public_visible(r) else None}
    def publish(self,owner,id,b):
        keys(b,["answer","confirmPublic"]);check(b["confirmPublic"] is True,400,"explicit_public_confirmation_required")
        q=self.question(id);check(q["recipient"]==owner,404,"question_not_found")
        # Content the owner reported is hidden for them everywhere else
        # (inbox/feed/answers/export/react); publishing must not resurrect
        # it into the public feed. Masked as not found, like react/report.
        check(not self.row("SELECT 1 FROM report_keys WHERE actor=? AND target_id=?",owner,id),404,"question_not_found")
        check(q["status"]=="pending" and q["kind"]=="question" and q["visibility"]=="public" and q["public_consent"] and self.eligible_pair(q["sender"],owner),409,"publication_not_allowed")
        check(not self.cfg()["publication_paused"],503,"publication_paused")
        check(self.count("SELECT count(*) FROM cases WHERE status='open' AND kind IN('publication','event_publication','screen')")<PUBLIC_PENDING,429,"moderation_backlog")
        ans=plain(b["answer"]);priority,reason=triage(ans)
        self.db.execute("UPDATE questions SET answer=?,status='review',moderation='review' WHERE id=?",(self.cipher.box(ans,"answer:"+id),id))
        case=self.new_case("publication",id,reason or "public_review",priority or "normal")
        self.audit("u:"+owner,"publish_requested",id);return {"id":id,"status":"review","caseId":case}
    def hide_question(self,id,status="hidden"):
        self.db.execute("UPDATE questions SET status=?,moderation='rejected',event_state='rejected' WHERE id=?",(status,id))
        self.db.execute("UPDATE events SET selected=NULL WHERE selected=?",(id,))
    def reject(self,owner,id):
        q=self.question(id);check(q["recipient"]==owner,404,"question_not_found")
        self.hide_question(id,"rejected");self.audit("u:"+owner,"reject",id);return {"id":id,"status":"rejected"}
    def react(self,id,question_id,b):
        keys(b,["reaction"]);check(b["reaction"] in ("heart","support","none"),400,"invalid_reaction")
        q=self.question(question_id);check(self.public_visible(q,id) and not self.row("SELECT 1 FROM report_keys WHERE actor=? AND target_id=?",id,question_id),404,"question_not_found")
        if b["reaction"]=="none":self.db.execute("DELETE FROM reactions WHERE qid=? AND actor=?",(question_id,id))
        else:self.db.execute("INSERT INTO reactions VALUES(?,?,?) ON CONFLICT(qid,actor) DO UPDATE SET reaction=excluded.reaction",(question_id,id,b["reaction"]))
        return {"id":question_id,"reactionCounts":self.dto(q,public=True)["reactionCounts"]}
    def block_principal(self,actor,target,blocked):
        check(actor!=target,400,"invalid_block")
        if blocked:
            self.db.execute("INSERT OR IGNORE INTO blocks(src,dst,handle) VALUES(?,?,?)",(actor,target,secrets.token_hex(32)))
            if actor.startswith("u:") and target.startswith("u:"):
                self.db.execute("DELETE FROM follows WHERE (src=? AND dst=?) OR (src=? AND dst=?)",(actor[2:],target[2:],target[2:],actor[2:]))
            self.db.execute("UPDATE questions SET status='hidden',moderation='rejected',event_state='rejected' WHERE (sender=? AND 'u:'||recipient=?) OR (sender=? AND 'u:'||recipient=?)",(actor,target,target,actor))
            self.db.execute("UPDATE events SET selected=NULL WHERE selected IN (SELECT id FROM questions WHERE status='hidden')")
        else:self.db.execute("DELETE FROM blocks WHERE src=? AND dst=?",(actor,target))
        # Unblocking never resurrects content automatically.
        self.audit(actor,"block" if blocked else "unblock","principal")
        return {"blocked":blocked}
    def block_profile(self,id,username,b):
        keys(b,["blocked"]);check(boolean(b["blocked"]),400,"invalid_block")
        r=self.profile(username);return self.block_principal("u:"+id,"u:"+r["uid"],b["blocked"])
    def block_sender(self,id,qid):
        q=self.question(qid);check(q["recipient"]==id,404,"question_not_found")
        return self.block_principal("u:"+id,q["sender"],True)
    def report(self,id,b):
        keys(b,["targetId","reason"]);check(string_id(b["targetId"]),404,"question_not_found")
        check(isinstance(b["reason"],str) and b["reason"] in REPORTS,400,"invalid_report_reason")
        q=self.question(b["targetId"])
        check(q["recipient"]==id or self.public_visible(q,id),404,"question_not_found")
        prior=self.row("SELECT case_id FROM report_keys WHERE actor=? AND target_id=?",id,q["id"])
        if prior:return {"caseId":prior["case_id"],"status":"received","hiddenForYou":True}
        severity="high" if b["reason"] in SEVERE else "normal"
        case=self.new_case("report",q["id"],b["reason"],severity,True)
        self.db.execute("INSERT INTO report_keys VALUES(?,?,?)",(id,q["id"],case))
        if severity=="high":self.hide_question(q["id"])
        self.audit("u:"+id,"report",case);return {"caseId":case,"status":"received","hiddenForYou":True}
    def export_me(self,id,cursor,limit):
        before=self.cursor(cursor,"export",id)
        rows=self.db.execute("SELECT * FROM questions WHERE ((recipient=? AND recipient_filtered=0) OR sender=?) AND seq<? ORDER BY seq DESC LIMIT ?",(id,"u:"+id,before,limit+1)).fetchall()
        def dto_export(q):
            received=q["recipient"]==id
            # Received content the inbox hides (held, hidden/rejected, reported
            # by this recipient, blocked pair, suspended sender) must stay
            # masked in export too; export is not a way back to blocked or
            # moderation-hidden private text. Row metadata/direction remain.
            # Sent rows are the author's own content and stay readable.
            masked=received and (q["status"] in ("held","hidden","rejected")
                or self.principal_suspended(q["sender"]) or self.blocked(q["sender"],"u:"+id)
                or self.row("SELECT 1 FROM report_keys WHERE actor=? AND target_id=?",id,q["id"]) is not None)
            return {**self.dto(q,held=masked),**({"status":"pending","moderation":"screened"} if q["recipient_filtered"] else {}),"direction":"received" if received else "sent"}
        return {"account":self.me(id),**self.page(rows,limit,"export",id,dto_export)}
    def purge_questions(self,where,params):
        # Internal constant predicates only; atomic content removal and visibility tombstone.
        check(where in ("id=?","recipient=? OR sender=?"),500,"invalid_purge")
        sub="SELECT id FROM questions WHERE "+where
        self.db.execute("UPDATE events SET selected=NULL WHERE selected IN ("+sub+")",params)
        self.db.execute("DELETE FROM reactions WHERE qid IN ("+sub+")",params)
        self.db.execute("DELETE FROM receipts WHERE qid IN ("+sub+")",params)
        self.db.execute("DELETE FROM report_keys WHERE target_id IN ("+sub+")",params)
        self.db.execute("UPDATE cases SET status='closed',decision='target_removed' WHERE status='open' AND kind<>'profile' AND target_id IN ("+sub+")",params)
        return self.db.execute("DELETE FROM questions WHERE "+where,params).rowcount
    def delete_question(self,id,qid,b):
        keys(b,["confirmation"]);check(b["confirmation"]=="DELETE_MESSAGE",400,"explicit_delete_required")
        q=self.question(qid);check(q["recipient"]==id or q["sender"]=="u:"+id,404,"question_not_found")
        self.purge_questions("id=?",(qid,));self.audit("u:"+id,"delete_message",qid)
        return {"deleted":True}
    def delete_receipt(self,raw,b,idem):
        keys(b,["confirmation"]);check(b["confirmation"]=="DELETE_MESSAGE",400,"explicit_delete_required")
        check(isinstance(raw,str) and len(raw)==43,404,"receipt_not_found")
        actor="receipt:"+self.cipher.digest(raw)
        def delete():
            r=self.row("SELECT qid FROM receipts WHERE token_hash=? AND expires>?",sha(raw),now());check(r is not None,404,"receipt_not_found")
            self.purge_questions("id=?",(r["qid"],));self.audit("guest_receipt","delete_message",r["qid"]);return {"deleted":True}
        return self.mutate(actor,"receipt_delete",idem,b,delete,True)
    def delete_account(self,id,b):
        keys(b,["confirmation"]);check(b["confirmation"]=="DELETE_ACCOUNT",400,"explicit_delete_required")
        acct=self.row("SELECT role FROM accounts WHERE id=?",id);check(acct and acct["role"]=="user",409,"admin_account_separate_deletion")
        check(self.row("SELECT uid FROM profiles WHERE uid=?",id) is not None,401,"sign_in_required")
        # Synthetic reference only: production must reauthenticate and obey lawful
        # safety retention/reporting and backup deletion procedure.
        self.db.execute("UPDATE accounts SET active=0 WHERE id=?",(id,))
        deleted=self.purge_questions("recipient=? OR sender=?",(id,"u:"+id))
        self.db.execute("DELETE FROM reactions WHERE actor=?",(id,))
        self.db.execute("DELETE FROM follows WHERE src=? OR dst=?",(id,id))
        self.db.execute("DELETE FROM blocks WHERE src=? OR dst=?",("u:"+id,"u:"+id))
        self.db.execute("DELETE FROM report_keys WHERE actor=?",(id,))
        self.db.execute("DELETE FROM blocked_principals WHERE principal=?",("u:"+id,))
        # Closed profile cases keep only the tombstone, never the deleted uid.
        self.db.execute("UPDATE cases SET status='closed',decision='target_removed',target_id='deleted_account' WHERE kind='profile' AND target_id=?",(id,))
        self.db.execute("DELETE FROM profile_drafts WHERE uid=?",(id,))
        self.db.execute("DELETE FROM recipient_safety WHERE uid=?",(id,))
        self.db.execute("DELETE FROM profiles WHERE uid=?",(id,))
        self.db.execute("UPDATE username_history SET uid='deleted_account' WHERE uid=?",(id,))
        # Votes cast elsewhere and polls owned here (with their options and
        # other accounts' votes on them) go with the account.
        self.db.execute("DELETE FROM poll_votes WHERE voter=? OR poll_id IN (SELECT id FROM polls WHERE owner=?)",(id,id))
        self.db.execute("DELETE FROM poll_options WHERE poll_id IN (SELECT id FROM polls WHERE owner=?)",(id,))
        self.db.execute("DELETE FROM polls WHERE owner=?",(id,))
        self.db.execute("DELETE FROM events WHERE owner=?",(id,))
        self.db.execute("DELETE FROM idem WHERE actor=?",("u:"+id,))
        self.db.execute("DELETE FROM usage WHERE actor=?",("u:"+id,))
        self.db.execute("UPDATE audit SET actor='deleted_account' WHERE actor=?",("u:"+id,))
        self.db.execute("UPDATE audit SET target='deleted_account' WHERE target=?",(id,))
        self.audit("deleted_account","account_deleted","deleted_account")
        return {"deleted":True,"messagesDeleted":deleted}
    def event_dto(self,r):
        return {"id":r["id"],"title":r["title"],"question":r["title"],"publicSlug":r["slug"],"active":bool(r["active"]),"selectedId":r["selected"],"createdAt":r["created"],"opensAt":r["opens_at"],"closesAt":r["closes_at"],"startsAt":r["opens_at"],"endsAt":r["closes_at"],"windowState":"scheduled" if r["opens_at"] is not None and now()<r["opens_at"] else "closed" if r["closes_at"] is not None and now()>=r["closes_at"] else "open"}
    def create_event(self,id,b):
        keys(b,["title"],["opensAt","closesAt","startsAt","endsAt"]);title=plain(b["title"],80);check(public_safe(title),400,"unsafe_event_title")
        opens=b.get("opensAt",b.get("startsAt"));closes=b.get("closesAt",b.get("endsAt"))
        for v in (opens,closes):check(v is None or (type(v) is int and v>=0),400,"invalid_event_window")
        check(opens is None or closes is None or opens<closes,400,"invalid_event_window")
        check(closes is None or closes>now(),400,"invalid_event_window")
        check(self.count("SELECT count(*) FROM events WHERE owner=? AND active=1",id)<5,429,"event_capacity")
        check(self.count("SELECT count(*) FROM events")<1000,429,"event_capacity")
        ev=uid();self.db.execute("INSERT INTO events(id,owner,title,slug,created,opens_at,closes_at) VALUES(?,?,?,?,?,?,?)",(ev,id,title,opaque(),now(),opens,closes))
        self.audit("u:"+id,"event_created",ev);return self.event_dto(self.row("SELECT * FROM events WHERE id=?",ev))
    def events(self,id,cursor,limit):
        before=self.cursor(cursor,"events",id);rows=self.db.execute("SELECT * FROM events WHERE owner=? AND seq<? ORDER BY seq DESC LIMIT ?",(id,before,limit+1)).fetchall()
        return self.page(rows,limit,"events",id,self.event_dto)
    def event_owner(self,id,event):
        check(isinstance(event,str),404,"event_not_found")
        ev=self.row("SELECT * FROM events WHERE id=? AND owner=? AND active=1",event,id);check(ev is not None,404,"event_not_found");return ev
    def event_queue(self,id,event,cursor,limit):
        ev=self.event_owner(id,event);scope="event:"+event;before=self.cursor(cursor,scope,id)
        # No private content belongs in the event queue, even for the owner.
        rows=self.db.execute("""SELECT q.* FROM questions q WHERE q.event_id=? AND q.recipient=? AND q.visibility='public' AND q.kind='question' AND q.public_consent=1 AND q.recipient_filtered=0 AND q.status NOT IN ('hidden','rejected','held') AND q.seq<?
          AND NOT EXISTS(SELECT 1 FROM report_keys r WHERE r.actor=? AND r.target_id=q.id)
          AND NOT EXISTS(SELECT 1 FROM blocked_principals s WHERE s.principal=q.sender)
          AND (substr(q.sender,1,2)<>'u:' OR EXISTS(SELECT 1 FROM accounts sa WHERE sa.id=substr(q.sender,3) AND sa.active=1 AND sa.adult_verified=1 AND sa.terms_accepted=1))
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=q.sender AND b.dst='u:'||q.recipient) OR (b.dst=q.sender AND b.src='u:'||q.recipient))
          ORDER BY q.seq DESC LIMIT ?""",(event,id,before,id,limit+1)).fetchall()
        return {"event":self.event_dto(ev),**self.page(rows,limit,scope,id,lambda q:{**self.dto(q),"eventState":q["event_state"]})}
    def event_decision(self,id,event,qid,b):
        keys(b,["decision"],["confirmPublic"]);self.event_owner(id,event);q=self.question(qid)
        check(q["recipient"]==id and q["event_id"]==event and q["kind"]=="question" and q["visibility"]=="public" and q["public_consent"] and q["status"] not in ("held","rejected","hidden") and self.eligible_pair(q["sender"],id) and not self.row("SELECT 1 FROM report_keys WHERE actor=? AND target_id=?",id,qid),404,"event_question_not_found")
        check(b["decision"] in ("approve","reject","publish"),400,"invalid_decision")
        if b["decision"]=="reject":
            self.db.execute("UPDATE questions SET event_state='rejected' WHERE id=?",(qid,));self.db.execute("UPDATE events SET selected=NULL WHERE id=? AND selected=?",(event,qid));result="rejected"
        elif b["decision"]=="approve":
            check(q["event_state"]=="pending",409,"event_transition_invalid");self.db.execute("UPDATE questions SET event_state='approved' WHERE id=?",(qid,));result="approved"
        else:
            check(b.get("confirmPublic") is True,400,"explicit_public_confirmation_required")
            check(q["event_state"]=="approved",409,"creator_approval_required")
            check(not self.cfg()["publication_paused"],503,"publication_paused")
            check(self.count("SELECT count(*) FROM cases WHERE status='open' AND kind IN('publication','event_publication','screen')")<PUBLIC_PENDING,429,"moderation_backlog")
            self.db.execute("UPDATE questions SET event_state='review' WHERE id=?",(qid,))
            self.new_case("event_publication",qid,"event_public_review","normal");result="review"
        self.audit("u:"+id,"creator_"+result,qid);return {"id":qid,"eventState":result}
    def event_hide(self,id,event,close=False):
        ev=self.event_owner(id,event)
        if ev["selected"]:self.db.execute("UPDATE questions SET event_state='approved' WHERE id=? AND event_state='published'",(ev["selected"],))
        if close:self.db.execute("UPDATE events SET selected=NULL,active=0 WHERE id=?",(event,))
        else:self.db.execute("UPDATE events SET selected=NULL WHERE id=?",(event,))
        self.audit("u:"+id,"event_closed" if close else "event_hidden",event)
        return {"id":event,"selectedId":None,"active":not close}
    def poll_dto(self,r,viewer):
        rows=self.db.execute("""SELECT o.id,o.text,count(v.voter) AS n FROM poll_options o
          LEFT JOIN poll_votes v ON v.option_id=o.id WHERE o.poll_id=? GROUP BY o.id ORDER BY o.position""",(r["id"],)).fetchall()
        total=sum(x["n"] for x in rows);closed=r["closed_at"] is not None
        visible=closed or total>=POLL_RESULTS_MIN_VOTES
        mine=self.row("SELECT option_id FROM poll_votes WHERE poll_id=? AND voter=?",r["id"],viewer)
        return {"id":r["id"],"title":r["title"],"question":r["title"],"creator":self.public_prof(r["owner"]),
          "status":"closed" if closed else "open","createdAt":r["created"],"closedAt":r["closed_at"],
          "myOptionId":mine["option_id"] if mine else None,"myVoteOptionId":mine["option_id"] if mine else None,"myVote":mine["option_id"] if mine else None,"resultsVisible":visible,
          "totalVotes":total if visible else None,
          "options":[{"id":x["id"],"text":x["text"],"label":x["text"],"votes":x["n"] if visible else None,"percent":round(100*x["n"]/total) if visible and total else (0 if visible else None)} for x in rows]}
    def create_poll(self,id,b):
        keys(b,["options"],["title","question"]);check(("title" in b) ^ ("question" in b),400,"invalid_poll_title");title=plain(b.get("title",b.get("question")),80);check(public_safe(title),400,"unsafe_poll_title")
        check(isinstance(b["options"],list) and 2<=len(b["options"])<=POLL_MAX_OPTIONS,400,"invalid_poll_options")
        options=[plain(o,60) for o in b["options"]]
        check(all(public_safe(o) for o in options),400,"unsafe_poll_option")
        check(len({normalized(o) for o in options})==len(options),400,"duplicate_poll_option")
        check(self.count("SELECT count(*) FROM polls WHERE owner=? AND closed_at IS NULL",id)<5,429,"poll_capacity")
        check(self.count("SELECT count(*) FROM polls")<1000,429,"poll_capacity")
        poll=uid();self.db.execute("INSERT INTO polls(id,owner,title,created) VALUES(?,?,?,?)",(poll,id,title,now()))
        for pos,text in enumerate(options):self.db.execute("INSERT INTO poll_options(id,poll_id,text,position) VALUES(?,?,?,?)",(uid(),poll,text,pos))
        self.audit("u:"+id,"poll_created",poll);return self.poll_dto(self.row("SELECT * FROM polls WHERE id=?",poll),id)
    def polls(self,id,cursor,limit):
        before=self.cursor(cursor,"polls",id);rows=self.db.execute("SELECT * FROM polls WHERE owner=? AND seq<? ORDER BY seq DESC LIMIT ?",(id,before,limit+1)).fetchall()
        return self.page(rows,limit,"polls",id,lambda r:self.poll_dto(r,id))
    def poll_row(self,viewer,poll):
        check(isinstance(poll,str),404,"poll_not_found")
        r=self.row("SELECT * FROM polls WHERE id=?",poll)
        check(r is not None and not self.principal_suspended("u:"+r["owner"]) and not self.blocked("u:"+viewer,"u:"+r["owner"]),404,"poll_not_found");return r
    def get_poll(self,id,poll):return self.poll_dto(self.poll_row(id,poll),id)
    def close_poll(self,id,poll):
        check(isinstance(poll,str),404,"poll_not_found")
        r=self.row("SELECT * FROM polls WHERE id=? AND owner=?",poll,id);check(r is not None,404,"poll_not_found")
        if r["closed_at"] is None:
            self.db.execute("UPDATE polls SET closed_at=? WHERE id=?",(now(),poll));self.audit("u:"+id,"poll_closed",poll)
            r=self.row("SELECT * FROM polls WHERE id=?",poll)
        return self.poll_dto(r,id)
    def vote_poll(self,id,poll,b):
        keys(b,[],["optionId","optionIndex"]);check(("optionId" in b) ^ ("optionIndex" in b),400,"invalid_option");r=self.poll_row(id,poll)
        check(r["owner"]!=id,403,"poll_owner_cannot_vote")
        check(r["closed_at"] is None,409,"poll_closed")
        if "optionIndex" in b:
            check(type(b["optionIndex"]) is int,404,"poll_option_not_found")
            opt=self.row("SELECT id FROM poll_options WHERE position=? AND poll_id=?",b["optionIndex"],poll)
        else:
            check(string_id(b["optionId"]),404,"poll_option_not_found")
            opt=self.row("SELECT id FROM poll_options WHERE id=? AND poll_id=?",b["optionId"],poll)
        check(opt is not None,404,"poll_option_not_found")
        # One vote per account, changeable until close: PK(poll_id,voter).
        self.db.execute("""INSERT INTO poll_votes(poll_id,voter,option_id,created,updated) VALUES(?,?,?,?,?)
          ON CONFLICT(poll_id,voter) DO UPDATE SET option_id=excluded.option_id,updated=excluded.updated""",(poll,id,opt["id"],now(),now()))
        return self.poll_dto(r,id)
    def creator_stats(self,id):
        # Counts only: no content, ids, or per-person rows. Recipient-
        # filtered questions are excluded from every count and breakdown,
        # so no subtraction can reveal how many were filtered. Poll vote
        # totals are deliberately absent: with one open poll they would
        # defeat the >=5 results threshold.
        q=lambda sql,*p:self.count(sql,*p)
        received=q("SELECT count(*) FROM questions WHERE recipient=? AND recipient_filtered=0",id)
        return {
          **self.social_counts(id),
          "questions":{"received":received,
            "questions":q("SELECT count(*) FROM questions WHERE recipient=? AND recipient_filtered=0 AND kind='question'",id),
            "confessions":q("SELECT count(*) FROM questions WHERE recipient=? AND recipient_filtered=0 AND kind='confession'",id),
            "pending":q("SELECT count(*) FROM questions WHERE recipient=? AND recipient_filtered=0 AND status='pending'",id),
            "published":q("SELECT count(*) FROM questions WHERE recipient=? AND recipient_filtered=0 AND status='published'",id),
            "sent":q("SELECT count(*) FROM questions WHERE sender=?", "u:"+id)},
          "events":{"active":q("SELECT count(*) FROM events WHERE owner=? AND active=1",id),
            "total":q("SELECT count(*) FROM events WHERE owner=?",id)},
          "messagesWithYou":received,"publishableQuestions":q("SELECT count(*) FROM questions WHERE recipient=? AND recipient_filtered=0 AND kind='question' AND visibility='public'",id),"publishedAnswers":q("SELECT count(*) FROM questions WHERE recipient=? AND recipient_filtered=0 AND status='published'",id),"heartsReceived":q("SELECT count(*) FROM reactions r JOIN questions q ON q.id=r.qid WHERE q.recipient=? AND q.recipient_filtered=0 AND q.status='published' AND r.reaction='heart'",id),"sessionsCreated":q("SELECT count(*) FROM events WHERE owner=?",id),"pollsCreated":q("SELECT count(*) FROM polls WHERE owner=?",id),"openPolls":q("SELECT count(*) FROM polls WHERE owner=? AND closed_at IS NULL",id),"pollVotes":q("SELECT count(*) FROM poll_votes v JOIN polls p ON p.id=v.poll_id WHERE p.owner=? AND (p.closed_at IS NOT NULL OR (SELECT count(*) FROM poll_votes v2 WHERE v2.poll_id=p.id)>=5)",id),
          "polls":{"open":q("SELECT count(*) FROM polls WHERE owner=? AND closed_at IS NULL",id),
            "closed":q("SELECT count(*) FROM polls WHERE owner=? AND closed_at IS NOT NULL",id)},
          "reactions":{"heart":q("""SELECT count(*) FROM reactions r JOIN questions q ON q.id=r.qid
              WHERE q.recipient=? AND q.recipient_filtered=0 AND q.status='published' AND r.reaction='heart'""",id),
            "support":q("""SELECT count(*) FROM reactions r JOIN questions q ON q.id=r.qid
              WHERE q.recipient=? AND q.recipient_filtered=0 AND q.status='published' AND r.reaction='support'""",id)}}
    def obs(self,slug):
        check(isinstance(slug,str),404,"obs_not_found")
        ev=self.row("SELECT * FROM events WHERE slug=? AND active=1",slug);check(ev is not None,404,"obs_not_found")
        # Outside the scheduled window OBS shows nothing, title included.
        if (ev["opens_at"] is not None and now()<ev["opens_at"]) or (ev["closes_at"] is not None and now()>=ev["closes_at"]):return {"question":None}
        if not ev["selected"] or not public_safe(ev["title"]):return {"question":None}
        q=self.row("SELECT * FROM questions WHERE id=? AND event_id=?",ev["selected"],ev["id"])
        if not q or q["recipient_filtered"] or q["event_state"]!="published" or q["kind"]!="question" or q["visibility"]!="public" or not q["public_consent"] or q["status"] in ("held","rejected","hidden") or not self.eligible_pair(q["sender"],ev["owner"]) or self.row("SELECT 1 FROM report_keys WHERE actor=? AND target_id=?",ev["owner"],q["id"]) or not public_safe(self.qtext(q)):return {"question":None}
        # Strict minimal projection. Never expose sender/user/recipient IDs, raw private messages or answers.
        return {"question":{"text":self.qtext(q)},"eventTitle":ev["title"]}
    def case_dto(self,c):
        preview=None
        if c["kind"]=="profile":
            draft=self.row("SELECT username,display_name,avatar,bio FROM profile_drafts WHERE case_id=?",c["id"])
            if draft:preview={"username":draft["username"],"displayName":draft["display_name"],"avatar":draft["avatar"],"bio":draft["bio"]}
        else:
            q=self.row("SELECT * FROM questions WHERE id=?",c["target_id"])
            if q:
                preview={"text":self.qtext(q),"kind":q["kind"],"visibility":q["visibility"],"answer":self.qanswer(q) if c["kind"]=="publication" or (c["kind"]=="report" and q["visibility"]=="public") else None}
                if c["kind"]=="event_publication":
                    ev=self.row("SELECT title FROM events WHERE id=?",q["event_id"]);preview["eventTitle"]=ev["title"] if ev else None
        return {"id":c["id"],"kind":c["kind"],"targetId":c["target_id"],"reason":c["reason"],"priority":c["priority"],"status":c["status"],"preview":preview if c["status"]=="open" else None,"createdAt":c["created"]}
    def case_summary(self,c):
        # Safe overview queue: no internal target/principal IDs; no private/report/profile/screen preview.
        out={"id":c["id"],"kind":c["kind"],"reason":c["reason"],"priority":c["priority"],"status":c["status"],"preview":None,"previewMode":"metadata_only","createdAt":c["created"]}
        if c["status"]!="open" or c["kind"] not in ("publication","event_publication"):return out
        q=self.row("SELECT * FROM questions WHERE id=? AND recipient_filtered=0 AND kind='question' AND visibility='public' AND public_consent=1",c["target_id"])
        if not q or q["status"] in ("held","rejected","hidden"):return out
        text=self.qtext(q)
        if not public_safe(text):return out
        preview={"text":text,"kind":"question","visibility":"public","answer":None}
        if c["kind"]=="publication":
            if q["status"]!="review" or not q["answer"]:return out
            answer=self.qanswer(q)
            if not public_safe(answer):return out
            preview["answer"]=answer
        else:
            if q["event_state"]!="review":return out
            ev=self.row("SELECT title FROM events WHERE id=? AND owner=? AND active=1",q["event_id"],q["recipient"])
            if not ev or not public_safe(ev["title"]):return out
            preview["eventTitle"]=ev["title"]
        out["preview"]=preview;out["previewMode"]="consented_public";return out
    def case_conflict(self,admin,c):
        # Independent review: a moderator who is the profile owner, question
        # sender/recipient (incl. event creator) or reporter is a party to
        # the case and must neither see its preview nor decide it.
        if c["kind"]=="profile":return c["target_id"]==admin
        q=self.row("SELECT sender,recipient FROM questions WHERE id=?",c["target_id"])
        if q and (q["recipient"]==admin or q["sender"]=="u:"+admin):return True
        return self.row("SELECT 1 FROM report_keys WHERE case_id=? AND actor=?",c["id"],admin) is not None
    def mod_cases(self,id,cursor,limit,priority=None,summary=False):
        scope=("mod-summary:" if summary else "mod:")+(priority or "all");before=self.cursor(cursor,scope,id)
        if priority:check(priority in ("high","normal"),400,"invalid_priority")
        rows=self.db.execute("""SELECT c.* FROM cases c
          LEFT JOIN questions q ON q.id=c.target_id AND c.kind<>'profile'
          WHERE c.status='open' AND c.seq<? AND (? IS NULL OR c.priority=?)
            AND NOT (c.kind='profile' AND c.target_id=?)
            AND (q.id IS NULL OR (q.recipient<>? AND q.sender<>?))
            AND NOT EXISTS(SELECT 1 FROM report_keys r WHERE r.case_id=c.id AND r.actor=?)
          ORDER BY c.seq DESC LIMIT ?""",(before,priority,priority,id,id,"u:"+id,id,limit+1)).fetchall()
        return self.page(rows,limit,scope,id,self.case_summary if summary else self.case_dto)
    def mod_decide(self,admin,caseid,b):
        keys(b,["decision"],["note"]);d=b["decision"]
        check(d in ("approve","reject","hide","dismiss","suspend"),400,"invalid_decision")
        # Note is optional private operator reasoning; never retain arbitrary raw text in the audit.
        if "note" in b:check(isinstance(b["note"],str) and len(b["note"])<=200,400,"invalid_note")
        check(isinstance(caseid,str),404,"case_not_found");c=self.row("SELECT * FROM cases WHERE id=? AND status='open'",caseid);check(c is not None,404,"case_not_found")
        check(not self.case_conflict(admin,c),403,"independent_reviewer_required")
        kind=c["kind"];target=c["target_id"]
        if kind=="profile":
            draft=self.row("SELECT * FROM profile_drafts WHERE case_id=?",caseid);check(draft is not None,409,"profile_draft_missing")
            check(d in ("approve","reject","suspend"),400,"invalid_case_decision")
            if d=="approve":
                check(public_safe(draft["display_name"]+" "+draft["bio"]),409,"unsafe_public_content")
                check(not self.row("SELECT uid FROM profiles WHERE username=? AND uid<>?",draft["username"],target),409,"username_taken")
                self.db.execute("UPDATE profiles SET username=?,display_name=?,avatar=?,bio=? WHERE uid=?",(draft["username"],draft["display_name"],draft["avatar"],draft["bio"],target))
                self.db.execute("INSERT OR IGNORE INTO username_history VALUES(?,?)",(self.cipher.digest(["username",draft["username"]]),target))
            elif d=="suspend":self.db.execute("UPDATE accounts SET active=0 WHERE id=?",(target,))
            self.db.execute("DELETE FROM profile_drafts WHERE case_id=?",(caseid,))
        else:
            q=self.question(target)
            if d=="suspend":
                self.db.execute("INSERT OR IGNORE INTO blocked_principals VALUES(?)",(q["sender"],))
                if q["sender"].startswith("u:"):self.db.execute("UPDATE accounts SET active=0 WHERE id=?",(q["sender"][2:],))
                # Selected question invalidation is also checked at OBS read time.
                self.hide_question(target)
            elif d in ("hide","reject"):
                if kind=="event_publication":
                    self.db.execute("UPDATE questions SET event_state='rejected' WHERE id=?",(target,));self.db.execute("UPDATE events SET selected=NULL WHERE selected=?",(target,))
                else:self.hide_question(target,"rejected" if d=="reject" else "hidden")
            elif d=="dismiss":
                check(kind=="report",400,"invalid_case_decision") # no automatic restoration after severe quarantine
            else:
                check(kind in ("screen","publication","event_publication"),400,"invalid_case_decision")
                check(self.eligible_pair(q["sender"],q["recipient"]) and q["status"] not in ("hidden","rejected"),409,"publication_not_allowed")
                if kind=="screen":
                    check(q["status"]=="held" and triage(self.qtext(q))[0]!="high",409,"unsafe_content_requires_rejection")
                    self.db.execute("UPDATE questions SET status='pending',moderation='approved' WHERE id=?",(target,))
                else:
                    check(not self.cfg()["publication_paused"],503,"publication_paused")
                    check(q["kind"]=="question" and q["visibility"]=="public" and q["public_consent"] and public_safe(self.qtext(q)),409,"unsafe_public_content")
                    if kind=="publication":
                        check(q["status"]=="review" and q["answer"] and public_safe(self.qanswer(q)),409,"unsafe_public_content")
                        self.db.execute("UPDATE questions SET status='published',moderation='approved' WHERE id=?",(target,))
                    else:
                        check(q["event_state"]=="review" and q["status"] not in ("held","rejected","hidden"),409,"creator_approval_required")
                        ev=self.row("SELECT * FROM events WHERE id=? AND owner=? AND active=1",q["event_id"],q["recipient"])
                        check(ev is not None and public_safe(ev["title"]),409,"event_unavailable")
                        if ev["selected"]:self.db.execute("UPDATE questions SET event_state='approved' WHERE id=? AND event_state='published'",(ev["selected"],))
                        self.db.execute("UPDATE questions SET event_state='published' WHERE id=?",(target,));self.db.execute("UPDATE events SET selected=? WHERE id=?",(target,ev["id"]))
            # A stale open case cannot resurrect hidden/rejected content; decision closed if safe.
        self.db.execute("UPDATE cases SET status='closed',reviewer=?,decision=? WHERE id=?",(admin,d,caseid));self.audit("u:"+admin,"moderation_"+d,caseid)
        return {"id":caseid,"status":"closed","decision":d}
    def config_dto(self):
        r=self.cfg();return {"intakePaused":bool(r["intake_paused"]),"guestsPaused":bool(r["guests_paused"]),"publicationPaused":bool(r["publication_paused"])}
    def update_config(self,id,b):
        keys(b,[],["intakePaused","guestsPaused","publicationPaused"]);check(b and all(boolean(v) for v in b.values()),400,"invalid_config")
        cols={"intakePaused":"intake_paused","guestsPaused":"guests_paused","publicationPaused":"publication_paused"}
        for k,v in b.items():self.db.execute(f"UPDATE config SET {cols[k]}=? WHERE id=1",(v,))
        if b.get("publicationPaused"):
            self.db.execute("UPDATE questions SET event_state='approved' WHERE event_state='published' AND id IN (SELECT selected FROM events WHERE selected IS NOT NULL)")
            self.db.execute("UPDATE events SET selected=NULL")
        self.audit("u:"+id,"config_update","policy");return self.config_dto()
    def mod_audit(self,id,cursor,limit):
        before=self.cursor(cursor,"mod_audit",id)
        rows=self.db.execute("SELECT * FROM audit WHERE seq<? AND (action LIKE 'moderation_%' OR action='config_update') ORDER BY seq DESC LIMIT ?",(before,limit+1)).fetchall()
        # Moderation actor is accountable; hidden senders/reporter identities never returned.
        return self.page(rows,limit,"mod_audit",id,lambda r:{"action":r["action"],"targetId":r["target"],"reviewerId":r["actor"][2:] if r["actor"].startswith("u:") else None,"createdAt":r["created"]})
    def aggregate(self):
        # Existing admin route, aggregate-only. Covering index bounds scan to retained cases;
        # no account, profile, question, sender, receipt, body or case-preview projection.
        snapshot=now();day=snapshot//86400
        kinds={k:0 for k in ("screen","publication","event_publication","report","profile")}
        priorities={"high":0,"normal":0};oldest=None
        rows=self.db.execute("SELECT kind,priority,count(*) AS n,min(created) AS oldest FROM cases INDEXED BY cases_overview_idx WHERE status='open' GROUP BY kind,priority").fetchall()
        for r in rows:
            check(r["kind"] in kinds and r["priority"] in priorities,503,"overview_unavailable")
            kinds[r["kind"]]+=r["n"];priorities[r["priority"]]+=r["n"]
            oldest=r["oldest"] if oldest is None else min(oldest,r["oldest"])
        closed=self.count("SELECT count(*) FROM cases INDEXED BY cases_overview_idx WHERE status='closed'")
        limits={"normal":MAX_NORMAL,"safety":MAX_SAFETY,"public_submit":PUBLIC_DAILY,"guest_submit":GUEST_DAILY,"guest_challenge":GUEST_DAILY*2}
        amounts={r["bucket"]:r["amount"] for r in self.db.execute("SELECT bucket,amount FROM usage WHERE day=? AND actor='global' AND bucket IN ('normal','safety','public_submit','guest_submit','guest_challenge')",(day,))}
        def quota(bucket):
            used=amounts.get(bucket,0);limit=limits[bucket];return {"used":used,"limit":limit,"remaining":max(0,limit-used)}
        q={"normal":quota("normal"),"safety":quota("safety"),"publicSubmissions":quota("public_submit"),"guestSubmissions":quota("guest_submit"),"guestChallenges":quota("guest_challenge"),"resetAt":(day+1)*86400,"countsAsOf":"before_overview_read"}
        return {"openCases":sum(kinds.values()),"highPriority":priorities["high"],
            "normalUsed":q["normal"]["used"],"normalLimit":q["normal"]["limit"],"safetyUsed":q["safety"]["used"],"safetyLimit":q["safety"]["limit"],
            "schemaVersion":2,"dataMode":"synthetic_local","asOf":snapshot,"utcDay":datetime.datetime.fromtimestamp(day*86400,datetime.timezone.utc).date().isoformat(),
            "queue":{"byKind":kinds,"byPriority":priorities,"oldestOpenCreatedAt":oldest,"closedTotal":closed},"quota":q,"controls":self.config_dto()}

class _DeadlineReader:
    """Buffered socket reader bounded by one total deadline.

    Every recv re-arms the socket timeout to the time remaining until
    the deadline, so dripping bytes (slow-loris) cannot extend the
    total time a handler thread spends reading a request.
    """
    def __init__(self,connection,deadline):
        self.connection=connection;self.deadline=deadline;self.buffer=bytearray();self.closed=False
    def _fill(self):
        remaining=self.deadline-time.monotonic()
        if remaining<=0:raise TimeoutError("request read deadline exceeded")
        self.connection.settimeout(remaining)
        chunk=self.connection.recv(4096)
        if not chunk:return False
        self.buffer+=chunk;return True
    def readline(self,size=-1):
        if size==0:return b""
        while True:
            idx=self.buffer.find(b"\n")
            if idx>=0:end=idx+1;break
            if size>=0 and len(self.buffer)>=size:end=size;break
            if not self._fill():end=len(self.buffer);break
        if size>=0:end=min(end,size)
        out=bytes(self.buffer[:end]);del self.buffer[:end];return out
    def read(self,size=-1):
        if size is None or size<0:
            while self._fill():pass
            out=bytes(self.buffer);self.buffer.clear();return out
        while len(self.buffer)<size:
            if not self._fill():break
        out=bytes(self.buffer[:size]);del self.buffer[:size];return out
    def close(self):self.closed=True

class _BoundedHTTPServer(ThreadingHTTPServer):
    # Bounded handler threads: excess connections get a JSON 503
    # instead of spawning unbounded threads for slow clients. A brief
    # acquire wait absorbs slot-release lag from rapid sequential
    # legitimate requests so only sustained overload is rejected.
    daemon_threads=True
    request_queue_size=128
    slot_acquire_timeout=1.0
    def __init__(self,address,handler,max_connections=MAX_CONNECTIONS):
        check(type(max_connections) is int and max_connections>=1,500,"invalid_max_connections")
        self._connection_slots=threading.BoundedSemaphore(max_connections)
        super().__init__(address,handler)
    def process_request(self,request,client_address):
        if not self._connection_slots.acquire(timeout=self.slot_acquire_timeout):
            try:
                request.settimeout(2);body=enc({"error":"server_busy"})
                request.sendall(b"HTTP/1.0 503 Service Unavailable\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nContent-Length: "+str(len(body)).encode()+b"\r\nConnection: close\r\n\r\n"+body)
            except OSError:pass
            finally:self.shutdown_request(request)
            return
        try:super().process_request(request,client_address)
        except BaseException:self._connection_slots.release();raise
    def process_request_thread(self,request,client_address):
        try:super().process_request_thread(request,client_address)
        finally:self._connection_slots.release()
    def handle_error(self,request,client_address):
        # Client disconnects/timeouts are expected noise, not tracebacks
        # with client data in the log; real bugs still surface.
        if isinstance(sys.exc_info()[1],(ConnectionError,TimeoutError)):return
        super().handle_error(request,client_address)

def serve(app,port=0,request_deadline=REQUEST_READ_DEADLINE,max_connections=MAX_CONNECTIONS,avatar_lab=None):
    check(type(port) is int and 0<=port<=65535,500,"invalid_port")
    check(isinstance(request_deadline,(int,float)) and request_deadline>0,500,"invalid_request_deadline")
    class Handler(BaseHTTPRequestHandler):
        server_version="QnASocialLab"
        sys_version=""
        timeout=request_deadline
        def log_message(self,*args):pass
        def setup(self):
            super().setup()
            raw=self.rfile
            self.rfile=_DeadlineReader(self.connection,time.monotonic()+request_deadline)
            raw.close()
        def respond(self,status,out,extra_headers=()):
            self.close_connection=True
            # Malformed/HTTP-0.9 request lines leave request_version at
            # the 0.9 default, which suppresses the status line and all
            # headers in send_response_only/send_header. Always answer
            # with a full HTTP response incl. security headers.
            if getattr(self,"request_version","HTTP/0.9")=="HTTP/0.9":self.request_version="HTTP/1.0"
            is_avatar=avatar_lab is not None and type(out) is bytes
            data=out if is_avatar else enc(out)
            try:
                self.connection.settimeout(request_deadline)
                # send_response_only: no Server/Date fingerprint headers.
                self.send_response_only(status)
                self.send_header("Content-Type","image/webp" if is_avatar else "application/json; charset=utf-8");self.send_header("Cache-Control","no-store");self.send_header("Referrer-Policy","no-referrer");self.send_header("X-Content-Type-Options","nosniff")
                for name,value in extra_headers:self.send_header(name,value)
                self.send_header("Content-Length",str(len(data)));self.send_header("Connection","close");self.end_headers()
                if getattr(self,"command","")!="HEAD":self.wfile.write(data)
            except OSError:pass
        def send_error(self,code,message=None,explain=None):
            # Every protocol-level error (unsupported method, malformed
            # request line/headers, oversized URI, bad HTTP version) is
            # the same stable JSON shape as API errors, never the stdlib
            # HTML page. Unsupported methods are 405, not 501.
            self.close_connection=True
            if code==501:
                self.respond(405,{"error":"method_not_allowed"},[("Allow","GET, POST, PATCH")]);return
            error={400:"bad_request",408:"request_timeout",414:"uri_too_long",431:"headers_too_large",505:"http_version_not_supported"}.get(code,"request_error" if code<500 else "internal_error")
            self.respond(code,{"error":error})
        def run(self):
            try:
                p=urlsplit(self.path);path=p.path;parts=path.strip("/").split("/");method=self.command
                app.attempt(self.client_address[0],(len(parts)>1 and parts[1]=="admin") or parts[-1] in ("report","reports","block","block-sender","hide","reject","close","delete","export","safety","blocks","unblock"))
                check(len(path)<=400 and not p.fragment,400,"invalid_path")
                if avatar_lab is not None and path.startswith("/v1/lab/avatar/"):
                    check(not p.query and not p.fragment,400,"invalid_query")
                    out=avatar_lab.dispatch(method,path,self.headers,self.rfile)
                    self.respond(200,out)
                    return
                try:q_raw=parse_qs(p.query,keep_blank_values=True,max_num_fields=6)
                except ValueError:raise Error(400,"invalid_query") from None
                check(all(len(v)==1 for v in q_raw.values()),400,"invalid_query")
                q={k:v for k,v in q_raw.items() if v[0]!=""}
                cursor=q.get("cursor",[None])[0]
                try:limit=int(q.get("limit",["20"])[0])
                except ValueError:raise Error(400,"invalid_limit") from None
                check(1<=limit<=MAX_PAGE,400,"invalid_limit")
                body={}
                if method in ("POST","PATCH"):
                    check(self.headers.get("Content-Type","").partition(";")[0]=="application/json",415,"json_required")
                    try:n=int(self.headers.get("Content-Length","0"))
                    except ValueError:raise Error(400,"invalid_body") from None
                    check(0<n<=MAX_BODY,413,"request_size")
                    try:body=dec(self.rfile.read(n));check(isinstance(body,dict),400,"invalid_body")
                    except (ValueError,UnicodeError,RecursionError):raise Error(400,"invalid_body") from None
                # A present-but-malformed Authorization header fails closed;
                # it must never silently downgrade to an anonymous read.
                # Duplicate credential/framing headers are rejected too.
                check(len(self.headers.get_all("Authorization",[]))<=1 and len(self.headers.get_all("Content-Length",[]))<=1,400,"invalid_request")
                token=self.headers.get("Authorization");bearer=None
                if token is not None:
                    check(token.startswith("Bearer ") and re.fullmatch(r"[A-Za-z0-9._-]{1,4096}",token[7:]),401,"invalid_token");bearer=token[7:]
                idem=self.headers.get("Idempotency-Key")
                check(parts[0]=="v1",404,"not_found")
                with app.tx():
                    # Public routes expose only minimal profile/OBS/receipt; no hidden sender identifiers.
                    # Unauthenticated read budgets are keyed per source+object,
                    # never one shared bucket: a third party must not exhaust
                    # the daily allowance for every profile/OBS/receipt viewer.
                    source=self.client_address[0]
                    if method=="GET" and len(parts)==3 and parts[1]=="obs":
                        app.budget("obs:"+app.cipher.digest(["obs",parts[2],source])[:16],public_read=True);out=app.obs(parts[2])
                    elif method=="POST" and len(parts)==4 and parts[1]=="receipts" and parts[3]=="delete":
                        out=app.delete_receipt(parts[2],body,idem)
                    elif method=="GET" and len(parts)==3 and parts[1]=="receipts":
                        app.budget("receipt:"+app.cipher.digest(["receipt",parts[2],source])[:16],public_read=True);out=app.receipt(parts[2])
                    elif method=="GET" and len(parts)==4 and parts[1]=="profiles" and parts[3]=="answers":
                        viewer="u:"+app.auth(bearer) if bearer else app.guest_reader(self.headers.get("X-Adult-Guest-Proof"))
                        app.budget(viewer,public_read=viewer.startswith("g:"));out=app.profile_answers(parts[2],viewer,cursor,limit)
                    elif method=="GET" and len(parts)==3 and parts[1]=="profiles":
                        viewer=app.auth(bearer) if bearer else None;app.budget("u:"+viewer if viewer else "public_profile:"+app.cipher.digest(["public_profile",source])[:16],public_read=viewer is None);out=app.get_profile(parts[2],viewer)
                    elif method=="POST" and len(parts)==4 and parts[1]=="guest" and parts[3]=="challenge":
                        keys(body,["adultProof"]);c=app.sign.verify(body["adultProof"],"adult_guest")
                        check(isinstance(c.get("handle"),str),401,"invalid_token");actor="g:"+app.cipher.digest(["guest-abuse",c["handle"]])
                        out=app.mutate(actor,path,idem,body,lambda:app.guest_challenge(parts[2],body["adultProof"]))
                    elif method=="POST" and len(parts)==3 and parts[1]=="guest":
                        out=app.guest_send(parts[2],body,idem)
                    else:
                        isadmin=len(parts)>1 and parts[1]=="admin"
                        data_rights="export" if method=="GET" and path=="/v1/me/export" else "delete" if method=="POST" and path=="/v1/me/delete" else None
                        id=app.auth(bearer,isadmin,data_rights,is_fresh_auth_route(method,path));actor="u:"+id
                        safety=isadmin or (parts[-1] in ("report","reports","block","block-sender","hide","reject","close","delete","export","safety","blocks","unblock"))
                        if method=="GET":
                            if path!="/v1/admin/overview":app.budget(actor,safety)
                            if path=="/v1/me":out=app.me(id)
                            elif path=="/v1/me/social-counts":out=app.social_counts(id)
                            elif len(parts)==4 and parts[1]=="profiles" and parts[3]=="social-counts":out=app.social_counts(id,parts[2])
                            elif path=="/v1/me/export":out=app.export_me(id,cursor,limit)
                            elif path=="/v1/me/safety":out=app.safety(id)
                            elif path=="/v1/me/blocks":out=app.blocks(id,cursor,limit)
                            elif path=="/v1/feed":out=app.feed(id,cursor,limit)
                            elif path=="/v1/discover":out=app.discover(id,q.get("prefix",[""])[0],cursor,limit)
                            elif path=="/v1/inbox":out=app.inbox(id,cursor,limit)
                            elif path=="/v1/creator/events":out=app.events(id,cursor,limit)
                            elif len(parts)==5 and parts[1:3]==["creator","events"] and parts[4]=="queue":out=app.event_queue(id,parts[3],cursor,limit)
                            elif path=="/v1/creator/polls":out=app.polls(id,cursor,limit)
                            elif path=="/v1/creator/stats":out=app.creator_stats(id)
                            elif len(parts)==3 and parts[1]=="polls":out=app.get_poll(id,parts[2])
                            elif path=="/v1/admin/reports":
                                summary=q_raw.get("summary",[None])[0];check(summary in (None,"1"),400,"invalid_summary");out=app.mod_cases(id,cursor,limit,q.get("priority",[None])[0],summary=="1")
                            elif path=="/v1/admin/config":out=app.config_dto()
                            elif path=="/v1/admin/overview":out=app.aggregate();app.budget(actor,safety)
                            elif path=="/v1/admin/audit":out=app.mod_audit(id,cursor,limit)
                            else:raise Error(404,"not_found")
                        else:
                            def action():
                                if method=="PATCH" and path=="/v1/me/profile":return app.patch_profile(id,body)
                                if method=="PATCH" and path=="/v1/me/settings":return app.settings(id,body)
                                if method=="PATCH" and path=="/v1/me/safety":return app.update_safety(id,body)
                                if method=="PATCH" and path=="/v1/admin/config":return app.update_config(id,body)
                                check(method=="POST",404,"not_found")
                                if path=="/v1/questions":
                                    keys(body,["recipientUsername","text","kind","visibility","anonymous","consentToPublic"],["eventId"])
                                    return app.submit(actor,body["recipientUsername"],{k:v for k,v in body.items() if k!="recipientUsername"})
                                if path=="/v1/reports":return app.report(id,body)
                                if path=="/v1/me/delete":return app.delete_account(id,body)
                                if len(parts)==5 and parts[1:3]==["me","blocks"] and parts[4]=="unblock":return app.unblock_token(id,parts[3],body)
                                if path=="/v1/creator/events":return app.create_event(id,body)
                                if path=="/v1/creator/polls":return app.create_poll(id,body)
                                if len(parts)==5 and parts[1:3]==["creator","polls"] and parts[4]=="close":keys(body,[]);return app.close_poll(id,parts[3])
                                if len(parts)==4 and parts[1]=="polls" and parts[3]=="vote":return app.vote_poll(id,parts[2],body)
                                if len(parts)==4 and parts[1]=="profiles":
                                    if parts[3]=="follow":return app.follow(id,parts[2],body)
                                    if parts[3]=="block":return app.block_profile(id,parts[2],body)
                                if len(parts)==4 and parts[1]=="questions":
                                    qid=parts[2]
                                    if parts[3]=="publish":return app.publish(id,qid,body)
                                    if parts[3]=="react":return app.react(id,qid,body)
                                    if parts[3]=="delete":return app.delete_question(id,qid,body)
                                    if parts[3]=="reject":keys(body,[]);return app.reject(id,qid)
                                    if parts[3]=="block-sender":keys(body,[]);return app.block_sender(id,qid)
                                if len(parts)==7 and parts[1:3]==["creator","events"] and parts[4]=="questions" and parts[6]=="decision":return app.event_decision(id,parts[3],parts[5],body)
                                if len(parts)==5 and parts[1:3]==["creator","events"] and parts[4] in ("hide","close"):keys(body,[]);return app.event_hide(id,parts[3],parts[4]=="close")
                                if len(parts)==5 and parts[1:3]==["admin","reports"] and parts[4]=="decision":return app.mod_decide(id,parts[3],body)
                                raise Error(404,"not_found")
                            # Account-delete receipt/budget rows key on a keyed
                            # digest, never the raw uid being erased; exact
                            # replay still returns the original result.
                            mutate_actor="account-delete:"+app.cipher.digest(["account-delete",id]) if data_rights=="delete" else actor
                            out=app.mutate(mutate_actor,path,idem,body,action,safety)
                self.respond(200,out)
            except Error as ex:self.respond(ex.status,{"error":ex.code})
            except TimeoutError:self.respond(408,{"error":"request_timeout"})
            except (TypeError,ValueError,KeyError,sqlite3.IntegrityError,sqlite3.InterfaceError):self.respond(400,{"error":"invalid_request"})
            except OSError:self.close_connection=True
            except Exception:self.respond(500,{"error":"internal_error"})
        do_GET=do_POST=do_PATCH=run
    return _BoundedHTTPServer(("127.0.0.1",port),Handler,max_connections)
def main(argv=None,env=None):
    """Lab CLI, fail-closed before any DB file is created or socket bound.

    Requires TELLMETOO_ENV=lab explicitly (this synthetic-identity service
    must never start under a production/staging label) and a well-formed,
    non-placeholder QNA_LAB_KEY.  Errors are stable codes only; secret
    values are never printed.
    """
    import argparse
    env=os.environ if env is None else env
    p=argparse.ArgumentParser();p.add_argument("--port",type=int,default=8182);p.add_argument("--db",default=":memory:");p.add_argument("--fixtures",action="store_true");a=p.parse_args(argv)
    try:
        require_lab_environment(env,explicit=True)
        key=parse_lab_key(env)
        if not 1<=a.port<=65535:raise ConfigError("port_out_of_range","--port")
        if a.fixtures and a.db!=":memory:":
            raise ConfigError("fixtures_require_ephemeral_db","--db")
        if a.db!=":memory:":
            parent=Path(a.db).expanduser().parent
            if Path(a.db).is_dir() or not parent.is_dir():
                raise ConfigError("db_path_invalid","--db")
    except ConfigError as exc:
        print(json.dumps({"error":f"{exc.code}:{exc.variable}"}),file=sys.stderr)
        return 2
    app=App(a.db,key)
    if a.fixtures:
        # CLI outputs synthetic lab tokens ONLY to local tester; never in production.
        print(json.dumps({"LAB_SYNTHETIC_ONLY":{"creator":app.seed("lab_creator","صانع محتوى تجريبي"),"sender":app.seed("lab_sender","متابع تجريبي"),"admin":app.seed("lab_moderator","مراجع تجريبي","admin"),"adultGuestProof":app.guest_fixture(opaque())}},ensure_ascii=False),flush=True)
    serve(app,a.port).serve_forever()
    return 0
if __name__=="__main__":
    raise SystemExit(main())
