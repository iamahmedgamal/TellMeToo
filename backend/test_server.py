import http.client,json,os,tempfile,threading,time,unittest,urllib.request,urllib.error
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from server import App,serve,opaque,MAX_NORMAL,MAX_SAFETY,MAX_SAFETY_ACTOR,MAX_PAGE,utc_day,MAX_QUESTIONS

class TestApi(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.path=Path(self.tmp.name)/"test.db";self.app=App(str(self.path),os.urandom(32));self.host=serve(self.app);self.t=threading.Thread(target=self.host.serve_forever,daemon=True);self.t.start();self.base=f"http://127.0.0.1:{self.host.server_address[1]}/v1"
        self.creator=self.app.seed("creator","صانع محتوى تجريبي");self.sender=self.app.seed("sender","متابع تجريبي");self.other=self.app.seed("other","متابع ثاني");self.admin=self.app.seed("moderator","مراجع تجريبي","admin");self.child=self.app.seed("child","حساب تجريبي",adult=False);self.noterms=self.app.seed("noterms","حساب تجريبي",terms=False)
    def tearDown(self):self.host.shutdown();self.host.server_close();self.t.join();self.app.db.close();self.tmp.cleanup()
    def call(self,method,path,actor=None,body=None,idem=None,status=200,token=None,extra_headers=None):
        headers=dict(extra_headers or {})
        if actor or token:headers["Authorization"]="Bearer "+(token or actor["token"])
        data=None
        if method in ("POST","PATCH"):
            data=json.dumps({} if body is None else body,ensure_ascii=False).encode();headers["Content-Type"]="application/json"
            if idem is not False:headers["Idempotency-Key"]=idem or opaque()
        req=urllib.request.Request(self.base+path,data=data,headers=headers,method=method)
        try:
            with urllib.request.urlopen(req,timeout=5) as r:
                code=r.status;out=json.loads(r.read());self.assertEqual(r.headers["Cache-Control"],"no-store")
        except urllib.error.HTTPError as e:code=e.code;out=json.loads(e.read())
        self.assertEqual(code,status,(path,out,status));return out
    def send(self,actor=None,text="إيه نصيحتك للمتابعين؟",visibility="public",kind="question",anonymous=True,consent=None,event=None,idem=None,status=200,recipient="creator"):
        b=dict(recipientUsername=recipient,text=text,kind=kind,visibility=visibility,anonymous=anonymous,consentToPublic=visibility=="public" if consent is None else consent)
        if event:b["eventId"]=event
        return self.call("POST","/questions",actor or self.sender,b,idem,status)
    def review(self,case,decision="approve",status=200):
        return self.call("POST",f"/admin/reports/{case}/decision",self.admin,{"decision":decision,"note":"synthetic reviewer test"},status=status)
    def cases(self,kind=None):
        rows=self.call("GET","/admin/reports",self.admin)["items"];return [x for x in rows if not kind or x["kind"]==kind]
    def published(self,text="سؤال تجريبي مفيد",anonymous=True):
        id=self.send(text=text,anonymous=anonymous)["id"];c=self.call("POST",f"/questions/{id}/publish",self.creator,{"answer":"إجابة تجريبية واضحة","confirmPublic":True})
        self.assertEqual(c["status"],"review");self.review(c["caseId"]);return id
    def follow(self,a=None):self.call("POST","/profiles/creator/follow",a or self.other,{"follow":True})
    def enable_guest(self):
        self.call("PATCH","/me/settings",self.creator,{"allowGuest":True})
    def guest(self,handle=None,adult=True):
        p=self.app.guest_fixture(handle or opaque(),adult=adult)
        return self.call("POST","/guest/creator/challenge",body={"adultProof":p},status=200 if adult else 403)
    def guest_send(self,token,text="ممكن سؤال للبرنامج؟",idempotency=None,status=200,recipient="creator"):
        return self.call("POST","/guest/"+recipient,body={"guestToken":token,"text":text,"kind":"question","visibility":"public","anonymous":True,"consentToPublic":True},idem=idempotency,status=status)
    def test_age_and_terms_gate(self):
        for a in (self.child,self.noterms):self.assertEqual(self.call("GET","/me",a,status=403)["error"],"adult_and_rules_required")
        self.call("GET","/me",status=401);self.call("GET","/me",token="fake",status=401)
        self.assertEqual(self.call("GET","/me",self.creator)["profile"]["username"],"creator")
    def test_role_isolation(self):
        self.call("GET","/admin/reports",self.creator,status=403)
        self.call("PATCH","/admin/config",self.creator,{"intakePaused":True},status=403)
    def test_social_counts_are_real_authenticated_and_privacy_safe(self):
        own="/me/social-counts";profile="/profiles/creator/social-counts";zero={"followers":0,"following":0}
        self.call("GET",own,status=401);self.call("GET",profile,status=401)
        self.call("GET",profile,self.child,status=403);self.call("GET",profile,self.noterms,status=403)
        self.assertEqual(self.call("GET",own,self.creator),zero)
        self.assertNotIn("socialCounts",self.call("GET","/profiles/creator"))
        for actor in (self.sender,self.other):self.call("POST","/profiles/creator/follow",actor,{"follow":True})
        self.call("POST","/profiles/creator/follow",self.sender,{"follow":True})
        self.call("POST","/profiles/sender/follow",self.creator,{"follow":True})
        self.assertEqual(self.call("GET",own,self.creator),{"followers":2,"following":1})
        self.assertEqual(self.call("GET",profile,self.other),{"followers":2,"following":1})
        self.assertEqual(self.call("GET",own,self.sender),{"followers":1,"following":1})
        # Stale graph edges after eligibility loss or moderation are never counted.
        with self.app.tx():
            self.app.db.execute("UPDATE accounts SET active=0 WHERE id=?",(self.other["id"],))
        self.assertEqual(self.call("GET",own,self.creator),{"followers":1,"following":1})
        with self.app.tx():
            self.app.db.execute("INSERT INTO blocked_principals VALUES(?)",("u:"+self.sender["id"],))
        self.assertEqual(self.call("GET",own,self.creator),zero)
        with self.app.tx():
            self.app.db.execute("DELETE FROM blocked_principals WHERE principal=?",("u:"+self.sender["id"],))
        self.call("POST","/profiles/sender/block",self.creator,{"blocked":True})
        self.call("GET",profile,self.sender,status=404)
        self.assertEqual(self.call("GET",own,self.creator),zero)
        self.call("POST","/profiles/sender/block",self.creator,{"blocked":False})
        self.assertEqual(self.call("GET",own,self.creator),zero) # no restoration of follows
        self.call("POST","/profiles/creator/follow",self.sender,{"follow":True})
        self.call("POST","/profiles/creator/follow",self.sender,{"follow":False})
        self.assertEqual(self.call("GET",profile,self.sender),zero)
        self.call("GET","/profiles/not-a-profile/social-counts",self.creator,status=404)
        self.assertEqual(self.call("GET","/creator/stats",self.creator)["followers"],0)
        self.assertIn("follows_dst_src",str([tuple(x) for x in self.app.db.execute("EXPLAIN QUERY PLAN SELECT count(*) FROM follows WHERE dst=?",(self.creator["id"],))]))
    def test_private_confession_immutable(self):
        self.send(kind="confession",visibility="public",status=400)
        self.send(kind="confession",visibility="private",consent=True,status=400)
        id=self.send(kind="confession",visibility="private",text="مصارحة خاصة للتجربة")["id"]
        row=self.call("GET","/inbox",self.creator)["items"][0];self.assertEqual((row["kind"],row["visibility"],row["text"]),("confession","private","مصارحة خاصة للتجربة"))
        self.call("POST",f"/questions/{id}/publish",self.creator,{"answer":"رد","confirmPublic":True},status=409)
        self.follow();self.assertEqual(self.call("GET","/feed",self.other)["items"],[])
        self.assertEqual(self.call("GET","/inbox",self.other)["items"],[])
    def test_public_question_requires_consent_and_review(self):
        self.send(consent=False,status=400);self.follow()
        id=self.send()["id"];self.assertEqual(self.call("GET","/feed",self.other)["items"],[])
        self.call("POST",f"/questions/{id}/publish",self.creator,{"answer":"إجابة","confirmPublic":False},status=400)
        c=self.call("POST",f"/questions/{id}/publish",self.creator,{"answer":"إجابة","confirmPublic":True})
        self.assertEqual(c["status"],"review");self.assertEqual(self.call("GET","/feed",self.other)["items"],[])
        self.review(c["caseId"]);q=self.call("GET","/feed",self.other)["items"][0]
        self.assertEqual(q["status"],"published");self.assertEqual(q["moderation"],"approved");self.assertIsNone(q["sender"]);self.assertNotIn(self.sender["id"],json.dumps(q));self.assertNotIn("senderId",q)
    def test_named_sender_only_explicit_and_no_private_uid(self):
        id=self.published(anonymous=False);self.follow()
        q=self.call("GET","/feed",self.other)["items"][0]
        self.assertEqual(q["sender"]["username"],"sender");self.assertNotIn("id",q["sender"]);self.assertEqual(q["id"],id)
    def test_feed_follows_only_and_idor(self):
        id=self.published();self.assertEqual(self.call("GET","/feed",self.other)["items"],[])
        self.call("POST",f"/questions/{id}/publish",self.other,{"answer":"سرقة","confirmPublic":True},status=404)
        self.call("POST",f"/questions/{id}/reject",self.other,status=404)
        self.call("POST",f"/questions/{id}/block-sender",self.other,status=404)
        self.follow();self.assertEqual(len(self.call("GET","/feed",self.other)["items"]),1)
    def test_private_question_cannot_publish(self):
        id=self.send(visibility="private")["id"];self.call("POST",f"/questions/{id}/publish",self.creator,{"answer":"إجابة","confirmPublic":True},status=409)
    def test_held_high_risk_never_recipient_raw(self):
        q=self.send(text="رقم ٠١٢٣٤٥٦٧٨٩") ;self.assertEqual(q["status"],"held")
        row=self.call("GET","/inbox",self.creator)["items"][0];self.assertIsNone(row["text"]);self.assertIsNone(row["sender"])
        c=self.cases("screen")[0];self.assertIn("٠١٢٣٤٥٦٧٨٩",c["preview"]["text"])
        self.review(c["id"],"approve",status=409);self.review(c["id"],"reject")
        self.assertEqual(self.call("GET","/inbox",self.creator)["items"],[])
    def test_answer_pii_held_by_platform_even_admin_approve(self):
        id=self.send()["id"];r=self.call("POST",f"/questions/{id}/publish",self.creator,{"answer":"اتصل 01234567890","confirmPublic":True})
        self.review(r["caseId"],status=409);self.review(r["caseId"],"reject");self.follow();self.assertEqual(self.call("GET","/feed",self.other)["items"],[])
    def test_anonymous_block_without_revealing_identity(self):
        id=self.send()["id"];out=self.call("POST",f"/questions/{id}/block-sender",self.creator)
        self.assertEqual(out,{"blocked":True});self.assertNotIn(self.sender["id"],json.dumps(out))
        self.send(status=403);self.assertEqual(self.call("GET","/inbox",self.creator)["items"],[])
    def test_named_block_both_directions_no_resurrection(self):
        id=self.published();self.follow()
        self.call("POST","/profiles/sender/block",self.creator,{"blocked":True})
        self.assertEqual(self.call("GET","/feed",self.other)["items"],[])
        self.send(status=403);self.send(actor=self.creator,recipient="sender",status=403)
        self.call("POST","/profiles/sender/block",self.creator,{"blocked":False})
        self.assertEqual(self.call("GET","/feed",self.other)["items"],[])
    def test_reactions_idempotent_supportive_only(self):
        id=self.published();self.follow()
        self.call("POST",f"/questions/{id}/react",self.other,{"reaction":"boo"},status=400)
        r=self.call("POST",f"/questions/{id}/react",self.other,{"reaction":"heart"},idem="reaction01")
        self.assertEqual(r["reactionCounts"]["heart"],1)
        self.assertEqual(self.call("POST",f"/questions/{id}/react",self.other,{"reaction":"heart"},idem="reaction01"),r)
        self.assertEqual(self.call("POST",f"/questions/{id}/react",self.other,{"reaction":"support"})["reactionCounts"],{"heart":0,"support":1})
        self.assertEqual(self.call("POST",f"/questions/{id}/react",self.other,{"reaction":"none"})["reactionCounts"],{"heart":0,"support":0})
    def test_report_high_quarantine_and_dismiss_no_restore(self):
        id=self.published();self.follow()
        r=self.call("POST","/reports",self.other,{"targetId":id,"reason":"threat"})
        self.assertTrue(r["hiddenForYou"]);self.assertEqual(self.call("GET","/feed",self.other)["items"],[])
        self.review(r["caseId"],"dismiss");self.assertEqual(self.call("GET","/feed",self.other)["items"],[])
        self.call("POST",f"/questions/{id}/react",self.other,{"reaction":"heart"},status=404)
    def test_report_normal_hides_for_reporter_only(self):
        id=self.published();self.follow();self.follow(self.sender)
        self.call("POST","/reports",self.other,{"targetId":id,"reason":"spam"})
        self.assertEqual(self.call("GET","/feed",self.other)["items"],[])
        self.assertEqual(len(self.call("GET","/feed",self.sender)["items"]),1)
    def test_private_report_case_scoped_only(self):
        id=self.send(visibility="private",kind="confession",text="مصارحة خاصة")["id"]
        self.assertEqual(self.cases(),[]);self.call("POST","/reports",self.other,{"targetId":id,"reason":"spam"},status=404)
        out=self.call("POST","/reports",self.creator,{"targetId":id,"reason":"harassment"})
        rows=self.cases("report");self.assertEqual(len(rows),1);self.assertEqual(rows[0]["preview"]["text"],"مصارحة خاصة");self.assertNotIn(self.sender["id"],json.dumps(rows[0]));self.review(out["caseId"],"hide")
    def test_guest_opt_in_adult_and_scope(self):
        p=self.app.guest_fixture(opaque())
        self.call("POST","/guest/creator/challenge",body={"adultProof":p},status=403)
        self.enable_guest();self.guest(adult=False)
        self.call("POST","/guest/creator/challenge",body={"adultProof":"fake"},status=401)
        token=self.guest()["guestToken"];self.guest_send(token,recipient="other",status=401)
        r=self.guest_send(token,idempotency="guest-send-001");self.assertIn("receiptToken",r)
        self.assertEqual(self.call("GET","/receipts/"+r["receiptToken"])["status"],"pending")
        self.assertEqual(self.guest_send(token,idempotency="guest-send-001"),r);self.guest_send(token,status=409)
        self.call("GET","/receipts/"+opaque(),status=404)
        q=self.call("GET","/inbox",self.creator)["items"][0];self.assertIsNone(q["sender"])
    def test_guest_block_rotated_token_same_abuse_handle(self):
        self.enable_guest();h=opaque();token=self.guest(h)["guestToken"];r=self.guest_send(token)
        self.call("POST",f"/questions/{r['id']}/block-sender",self.creator)
        self.call("POST","/guest/creator/challenge",body={"adultProof":self.app.guest_fixture(h)},status=403)
    def test_guest_recipient_rate_limit_with_new_challenge(self):
        self.enable_guest();h=opaque();self.guest_send(self.guest(h)["guestToken"])
        self.guest_send(self.guest(h)["guestToken"],status=429)
    def test_anonymous_receiver_opt_out(self):
        self.call("PATCH","/me/settings",self.creator,{"allowAnonymous":False})
        self.send(anonymous=True,status=403);self.send(anonymous=False)
    def test_idempotency_replay_mutation_mismatch(self):
        first=self.send(idem="send-001");self.assertEqual(self.send(idem="send-001"),first)
        self.send(text="سؤال مختلف",idem="send-001",status=409);self.assertEqual(self.app.count("SELECT count(*) FROM questions"),1)
        self.send(idem=False,status=400)
    def test_concurrent_duplicate_submission_one_row(self):
        with ThreadPoolExecutor(2) as ex:res=list(ex.map(lambda _:self.send(idem="duplicate-idor-key"),[1,2]))
        self.assertEqual(res[0],res[1]);self.assertEqual(self.app.count("SELECT count(*) FROM questions"),1)
    def test_creator_obs_only_reviewed_selected_question(self):
        ev=self.call("POST","/creator/events",self.creator,{"title":"جلسة أسئلة تجريبية"})
        self.send(event=ev["id"],kind="confession",visibility="private",status=400)
        id=self.send(event=ev["id"])["id"]
        self.assertEqual(self.call("GET","/obs/"+ev["publicSlug"]),{"question":None})
        self.call("GET",f"/creator/events/{ev['id']}/queue",self.other,status=404)
        q=self.call("GET",f"/creator/events/{ev['id']}/queue",self.creator)["items"][0];self.assertIsNone(q["sender"]);self.assertEqual(q["eventState"],"pending")
        route=f"/creator/events/{ev['id']}/questions/{id}/decision"
        self.call("POST",route,self.creator,{"decision":"publish","confirmPublic":True},status=409)
        self.call("POST",route,self.creator,{"decision":"approve"})
        self.call("POST",route,self.creator,{"decision":"publish","confirmPublic":False},status=400)
        x=self.call("POST",route,self.creator,{"decision":"publish","confirmPublic":True});self.assertEqual(x["eventState"],"review")
        self.assertEqual(self.call("GET","/obs/"+ev["publicSlug"]),{"question":None})
        case=self.cases("event_publication")[0];self.review(case["id"])
        obs=self.call("GET","/obs/"+ev["publicSlug"]);self.assertEqual(obs,{"question":{"text":"إيه نصيحتك للمتابعين؟"},"eventTitle":"جلسة أسئلة تجريبية"})
        self.assertNotIn(id,json.dumps(obs));self.assertNotIn(self.sender["id"],json.dumps(obs))
        self.call("POST",f"/creator/events/{ev['id']}/hide",self.creator);self.assertEqual(self.call("GET","/obs/"+ev["publicSlug"]),{"question":None})
    def test_obs_hidden_immediately_after_block(self):
        ev=self.call("POST","/creator/events",self.creator,{"title":"جلسة"});id=self.send(event=ev["id"])["id"];route=f"/creator/events/{ev['id']}/questions/{id}/decision"
        self.call("POST",route,self.creator,{"decision":"approve"});self.call("POST",route,self.creator,{"decision":"publish","confirmPublic":True});self.review(self.cases("event_publication")[0]["id"])
        self.assertIsNotNone(self.call("GET","/obs/"+ev["publicSlug"])["question"])
        self.call("POST",f"/questions/{id}/block-sender",self.creator)
        self.assertEqual(self.call("GET","/obs/"+ev["publicSlug"]),{"question":None})
    def test_profile_review_immutable_old_username(self):
        b={"username":"new_creator","displayName":"اسم تجريبي","avatar":"teal","bio":"نبذة تجريبية"}
        d=self.call("PATCH","/me/profile",self.creator,b);self.assertEqual(d["status"],"review")
        self.assertEqual(self.call("GET","/profiles/creator")["profile"]["username"],"creator")
        self.call("GET","/profiles/new_creator",status=404)
        self.review(self.cases("profile")[0]["id"]);self.assertEqual(self.call("GET","/profiles/new_creator")["profile"]["displayName"],"اسم تجريبي")
        self.call("GET","/profiles/creator",status=404)
        self.call("PATCH","/me/profile",self.other,{**b,"username":"creator"},status=409)
    def test_profile_avatar_url_and_bad_markup_rejected(self):
        b={"username":"creator","displayName":"اسم <script>","avatar":"https://evil.invalid/avatar.png","bio":""}
        self.call("PATCH","/me/profile",self.creator,b,status=400)
        self.call("PATCH","/me/profile",self.creator,{**b,"avatar":"teal"});self.review(self.cases("profile")[0]["id"],status=409)
    def test_cursor_actor_scope_and_page(self):
        self.follow();self.published(text="الأول")
        # same sender max2 recipient/day; two rows enough for pagination
        self.published(text="الثاني");r=self.call("GET","/feed?limit=1",self.other)
        self.assertEqual(len(r["items"]),1);self.assertIsNotNone(r["nextCursor"])
        cur=r["nextCursor"];self.assertEqual(len(self.call("GET","/feed?limit=1&cursor="+cur,self.other)["items"]),1)
        self.call("GET","/feed?cursor="+cur,self.sender,status=400)
        self.call("GET","/inbox?cursor="+cur,self.other,status=400)
        self.call("GET","/feed?limit=99",self.other,status=400)
    def test_pause_and_safety_reserve_at_normal_quota(self):
        id=self.send(visibility="private")["id"]
        self.app.db.execute("INSERT OR REPLACE INTO usage VALUES(?,?,?,?)",(utc_day(),"global","normal",MAX_NORMAL))
        self.call("GET","/feed",self.other,status=429)
        self.call("POST","/reports",self.creator,{"targetId":id,"reason":"harassment"})
        self.call("POST",f"/questions/{id}/block-sender",self.creator)
        self.call("PATCH","/admin/config",self.admin,{"intakePaused":True})
        self.assertTrue(self.call("GET","/admin/config",self.admin)["intakePaused"])
    def test_config_pause_does_not_prevent_safety(self):
        id=self.send()["id"];self.call("PATCH","/admin/config",self.admin,{"intakePaused":True,"publicationPaused":True})
        self.send(status=503);self.call("POST",f"/questions/{id}/publish",self.creator,{"answer":"رد","confirmPublic":True},status=503)
        self.call("POST",f"/questions/{id}/reject",self.creator)
    def test_sender_recipient_rate_limit(self):
        self.send();self.send();self.send(status=429)
    def test_unicode_control_rejected_and_private_data_encrypted(self):
        self.send(text="مرحبا\u202e",status=400)
        secret="مصارحة سرية جدا لا تنشر";self.send(text=secret,visibility="private",kind="confession")
        self.app.db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        self.assertNotIn(secret.encode(),self.path.read_bytes())
        self.assertEqual(set(self.app.row("SELECT * FROM audit").keys()),{"seq","actor","action","target","created"})
    def test_suspended_sender_cannot_access(self):
        id=self.send()["id"];c=self.call("POST","/reports",self.creator,{"targetId":id,"reason":"harassment"})["caseId"]
        self.review(c,"suspend");self.call("GET","/me",self.sender,status=401)
    def test_closed_event_slug_not_available(self):
        ev=self.call("POST","/creator/events",self.creator,{"title":"جلسة"})
        self.call("POST",f"/creator/events/{ev['id']}/close",self.creator);self.call("GET","/obs/"+ev["publicSlug"],status=404)
    def test_public_profile_answers_adult_gate_and_no_follow_required(self):
        id=self.published();self.call("GET","/profiles/creator/answers",status=401)
        items=self.call("GET","/profiles/creator/answers",self.other)["items"];self.assertEqual([q["id"] for q in items],[id]);self.assertIsNone(items[0]["sender"])
        proof=self.app.guest_fixture(opaque())
        self.assertEqual(len(self.call("GET","/profiles/creator/answers",extra_headers={"X-Adult-Guest-Proof":proof})["items"]),1)
        self.call("GET","/profiles/creator/answers",extra_headers={"X-Adult-Guest-Proof":self.app.guest_fixture(opaque(),adult=False)},status=403)
        self.call("POST","/profiles/creator/block",self.other,{"blocked":True})
        self.call("GET","/profiles/creator/answers",self.other,status=404)
    def test_discover_is_bounded_username_only(self):
        r=self.call("GET","/discover?prefix=cr",self.sender)["items"]
        self.assertEqual([x["username"] for x in r],["creator"])
        self.call("GET","/discover?prefix=test@example.invalid",self.sender,status=400)
        self.call("GET","/discover",status=401)
        self.call("POST","/profiles/creator/block",self.sender,{"blocked":True})
        self.assertEqual(self.call("GET","/discover?prefix=cr",self.sender)["items"],[])
    def test_account_export_and_explicit_delete_purges_content_without_sender_leak(self):
        q=self.send(kind="confession",visibility="private",text="مصارحة خصوصية اختبار")["id"]
        sent=self.call("GET","/me/export",self.sender)["items"][0];self.assertEqual(sent["direction"],"sent")
        received=self.call("GET","/me/export",self.creator)["items"][0];self.assertEqual(received["direction"],"received");self.assertIsNone(received["sender"]);self.assertNotIn(self.sender["id"],json.dumps(received))
        self.call("POST","/me/delete",self.sender,{"confirmation":"no"},status=400)
        self.assertTrue(self.call("POST","/me/delete",self.sender,{"confirmation":"DELETE_ACCOUNT"})["deleted"])
        self.call("GET","/me",self.sender,status=401);self.call("GET","/profiles/sender",status=404)
        self.assertEqual(self.call("GET","/inbox",self.creator)["items"],[])
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"),0)
    def test_question_delete_owner_or_author_and_stale_review_closed(self):
        id=self.send()["id"];c=self.call("POST",f"/questions/{id}/publish",self.creator,{"answer":"جواب","confirmPublic":True})["caseId"]
        self.call("POST",f"/questions/{id}/delete",self.other,{"confirmation":"DELETE_MESSAGE"},status=404)
        self.assertTrue(self.call("POST",f"/questions/{id}/delete",self.sender,{"confirmation":"DELETE_MESSAGE"})["deleted"])
        self.review(c,status=404);self.assertEqual(self.app.count("SELECT count(*) FROM questions"),0)
    def test_guest_receipt_delete_scoped_replay(self):
        self.enable_guest();r=self.guest_send(self.guest()["guestToken"]);token=r["receiptToken"]
        self.call("POST","/receipts/"+opaque()+"/delete",body={"confirmation":"DELETE_MESSAGE"},status=404)
        self.call("POST","/receipts/"+token+"/delete",body={"confirmation":"no"},status=400)
        path="/receipts/"+token+"/delete"
        self.assertTrue(self.call("POST",path,body={"confirmation":"DELETE_MESSAGE"},idem="delete-receipt-001")["deleted"])
        self.assertTrue(self.call("POST",path,body={"confirmation":"DELETE_MESSAGE"},idem="delete-receipt-001")["deleted"])
        self.call("GET","/receipts/"+token,status=404);self.assertEqual(self.call("GET","/inbox",self.creator)["items"],[])
    def test_suspended_sender_hidden_in_other_inbox_and_event_queue(self):
        ev=self.call("POST","/creator/events",self.creator,{"title":"جلسة"});q=self.send(event=ev["id"])["id"]
        other=self.send(recipient="other",visibility="private")["id"]
        r=self.call("POST","/reports",self.other,{"targetId":other,"reason":"threat"})
        self.review(r["caseId"],"suspend")
        self.assertEqual(self.call("GET","/inbox",self.creator)["items"],[])
        self.assertEqual(self.call("GET",f"/creator/events/{ev['id']}/queue",self.creator)["items"],[])
    def test_admin_audit_only_mod_actions_no_sender_or_reporter_ids(self):
        q=self.published();self.follow();r=self.call("POST","/reports",self.other,{"targetId":q,"reason":"spam"})
        self.review(r["caseId"],"dismiss")
        self.call("GET","/admin/audit",self.creator,status=403)
        data=self.call("GET","/admin/audit",self.admin)
        self.assertEqual(len(data["items"]),2)
        raw=json.dumps(data);self.assertNotIn(self.sender["id"],raw);self.assertNotIn(self.other["id"],raw)
        self.assertTrue(all(x["reviewerId"]==self.admin["id"] for x in data["items"]))
    def test_export_masks_received_content_hidden_from_inbox(self):
        # Blocked, reported and rejected received confessions stay masked in
        # export (text/answer/sender), while the author keeps their own copy.
        blocked=self.send(kind="confession",visibility="private",anonymous=False,text="مصارحة محظورة للتجربة")["id"]
        self.call("POST",f"/questions/{blocked}/block-sender",self.creator)
        reported=self.send(actor=self.other,kind="confession",visibility="private",anonymous=False,text="مصارحة مبلغ عنها للتجربة")["id"]
        self.call("POST","/reports",self.creator,{"targetId":reported,"reason":"spam"})
        rejected=self.send(actor=self.admin,kind="confession",visibility="private",anonymous=False,text="مصارحة مرفوضة للتجربة")["id"]
        self.call("POST",f"/questions/{rejected}/reject",self.creator)
        self.assertEqual(self.call("GET","/inbox",self.creator)["items"],[])
        items={x["id"]:x for x in self.call("GET","/me/export",self.creator)["items"]}
        self.assertEqual(set(items),{blocked,reported,rejected})
        for x in items.values():
            self.assertEqual(x["direction"],"received");self.assertIsNone(x["text"]);self.assertIsNone(x["answer"]);self.assertIsNone(x["sender"])
        raw=json.dumps(items,ensure_ascii=False)
        for secret in ("مصارحة محظورة","مصارحة مبلغ","مصارحة مرفوضة",self.sender["id"],self.other["id"]):self.assertNotIn(secret,raw)
        sent=self.call("GET","/me/export",self.sender)["items"]
        self.assertEqual([x["text"] for x in sent],["مصارحة محظورة للتجربة"])
    def test_safety_budget_per_actor_cap_protects_reserve(self):
        id=self.send(visibility="private")["id"]
        self.app.db.execute("INSERT OR REPLACE INTO usage VALUES(?,?,?,?)",(utc_day(),"u:"+self.creator["id"],"safety_ops",MAX_SAFETY_ACTOR))
        out=self.call("POST","/reports",self.creator,{"targetId":id,"reason":"harassment"},status=429)
        self.assertEqual(out["error"],"quota_safety_ops")
        # Another actor's safety action still works; reserve is not drained.
        self.call("POST","/reports",self.other,{"targetId":self.published(),"reason":"spam"})
        used=self.app.row("SELECT amount FROM usage WHERE day=? AND actor='global' AND bucket='safety'",utc_day())
        self.assertLess(used["amount"],MAX_SAFETY)
    def test_unauthenticated_read_budget_is_per_source_not_shared(self):
        def get(path,source="127.0.0.1"):
            conn=http.client.HTTPConnection("127.0.0.1",self.host.server_address[1],timeout=5,source_address=(source,0))
            conn.request("GET","/v1"+path);r=conn.getresponse();r.read();conn.close();return r.status
        for _ in range(160):self.assertEqual(get("/profiles/creator"),200)
        self.assertEqual(get("/profiles/creator"),429)
        # A different source and a signed-in viewer are unaffected.
        self.assertEqual(get("/profiles/creator","127.0.0.2"),200)
        self.assertEqual(self.call("GET","/profiles/creator",self.other)["profile"]["username"],"creator")
        ev=self.call("POST","/creator/events",self.creator,{"title":"جلسة تجريبية"})
        for _ in range(160):self.assertEqual(get("/obs/"+ev["publicSlug"]),200)
        self.assertEqual(get("/obs/"+ev["publicSlug"]),429)
        self.assertEqual(get("/obs/"+ev["publicSlug"],"127.0.0.2"),200)
    def test_retention_sweep_expires_idem_receipts_tokens_and_usage(self):
        self.call("PATCH","/me/safety",self.creator,{"hiddenWords":["banana"]},idem="safety-retention-01")
        self.call("PATCH","/me/safety",self.creator,{"hiddenWords":[]},idem="safety-retention-02")
        old=int(time.time())-8*86400
        self.app.db.execute("UPDATE idem SET created=? WHERE key='safety-retention-01'",(old,))
        qid=self.send(visibility="private")["id"]
        self.app.db.execute("INSERT INTO receipts VALUES(?,?,?)",("expired-fixture",qid,old))
        self.app.db.execute("INSERT INTO used_guest_tokens VALUES(?,?)",("expired-jti",old))
        self.app.db.execute("INSERT INTO usage VALUES(?,?,?,?)",(utc_day()-8,"global","normal",1))
        self.call("GET","/feed",self.other)
        self.assertIsNone(self.app.row("SELECT key FROM idem WHERE key='safety-retention-01'"))
        self.assertIsNotNone(self.app.row("SELECT key FROM idem WHERE key='safety-retention-02'"))
        self.assertEqual(self.app.count("SELECT count(*) FROM receipts"),0)
        self.assertEqual(self.app.count("SELECT count(*) FROM used_guest_tokens"),0)
        self.assertEqual(self.app.count("SELECT count(*) FROM usage WHERE day<?",utc_day()-7),0)
if __name__=="__main__":unittest.main(verbosity=2)
