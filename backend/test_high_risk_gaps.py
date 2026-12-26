"""High-risk coverage gaps: private-to-public leaks, deletion, rate limits,
guest receipts and the moderation queue. Synthetic local fixtures only.

Standalone harness (not a TestApi subclass) so unittest discovery does not
re-run the inherited test_server suite. Run:
    python3 -B -m unittest test_high_risk_gaps -v
"""
import json, os, tempfile, threading, time, unittest, urllib.request, urllib.error
from pathlib import Path

import server
from server import App, serve, opaque, utc_day, PUBLIC_DAILY, Error


class HighRiskGaps(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / "test.db"
        self.app = App(str(self.path), os.urandom(32))
        self.host = serve(self.app)
        self.t = threading.Thread(
            target=lambda: self.host.serve_forever(poll_interval=0.01), daemon=True)
        self.t.start()
        self.base = f"http://127.0.0.1:{self.host.server_address[1]}/v1"
        self.creator = self.app.seed("creator", "صانع محتوى تجريبي")
        self.sender = self.app.seed("sender", "متابع تجريبي")
        self.other = self.app.seed("other", "متابع ثاني")
        self.admin = self.app.seed("moderator", "مراجع تجريبي", "admin")

    def tearDown(self):
        self.host.shutdown(); self.host.server_close(); self.t.join()
        self.app.db.close(); self.tmp.cleanup()

    def call(self, method, path, actor=None, body=None, idem=None, status=200, token=None):
        headers = {}
        if actor or token:
            headers["Authorization"] = "Bearer " + (token or actor["token"])
        data = None
        if method in ("POST", "PATCH"):
            data = json.dumps({} if body is None else body, ensure_ascii=False).encode()
            headers["Content-Type"] = "application/json"
            if idem is not False:
                headers["Idempotency-Key"] = idem or opaque()
        req = urllib.request.Request(self.base + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                code = r.status; out = json.loads(r.read())
                self.assertEqual(r.headers["Cache-Control"], "no-store")
        except urllib.error.HTTPError as e:
            code = e.code; out = json.loads(e.read())
        self.assertEqual(code, status, (path, out, status))
        return out

    def send(self, actor=None, text="إيه نصيحتك للمتابعين؟", visibility="public",
             kind="question", anonymous=True, consent=None, event=None, idem=None,
             status=200, recipient="creator"):
        b = dict(recipientUsername=recipient, text=text, kind=kind, visibility=visibility,
                 anonymous=anonymous,
                 consentToPublic=visibility == "public" if consent is None else consent)
        if event:
            b["eventId"] = event
        return self.call("POST", "/questions", actor or self.sender, b, idem, status)

    def review(self, case, decision="approve", status=200):
        return self.call("POST", f"/admin/reports/{case}/decision", self.admin,
                         {"decision": decision, "note": "synthetic reviewer test"}, status=status)

    def cases(self, kind=None):
        rows = self.call("GET", "/admin/reports", self.admin)["items"]
        return [x for x in rows if not kind or x["kind"] == kind]

    def publish_case(self, qid, answer="إجابة تجريبية واضحة"):
        c = self.call("POST", f"/questions/{qid}/publish", self.creator,
                      {"answer": answer, "confirmPublic": True})
        self.assertEqual(c["status"], "review")
        return c["caseId"]

    def published(self, text="سؤال تجريبي مفيد"):
        qid = self.send(text=text)["id"]
        self.review(self.publish_case(qid))
        return qid

    def follow(self, a=None):
        self.call("POST", "/profiles/creator/follow", a or self.other, {"follow": True})

    def enable_guest(self, actor=None):
        self.call("PATCH", "/me/settings", actor or self.creator, {"allowGuest": True})

    def guest(self, handle=None, recipient="creator"):
        p = self.app.guest_fixture(handle or opaque())
        return self.call("POST", f"/guest/{recipient}/challenge", body={"adultProof": p})

    def guest_send(self, token, text="ممكن سؤال للبرنامج؟", idempotency=None,
                   status=200, recipient="creator", **over):
        body = {"guestToken": token, "text": text, "kind": "question",
                "visibility": "public", "anonymous": True, "consentToPublic": True}
        body.update(over)
        return self.call("POST", "/guest/" + recipient, body=body,
                         idem=idempotency, status=status)

    # --- private-to-public leak attempts -----------------------------------

    def test_mass_assignment_cannot_set_status_visibility_or_role(self):
        body = {"recipientUsername": "creator", "text": "سؤال", "kind": "question",
                "visibility": "public", "anonymous": True, "consentToPublic": True,
                "status": "published", "moderation": "approved",
                "senderId": self.sender["id"]}
        out = self.call("POST", "/questions", self.sender, body, status=400)
        self.assertEqual(out["error"], "invalid_body")
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 0)
        qid = self.send(kind="confession", visibility="private", text="مصارحة خاصة")["id"]
        self.call("POST", f"/questions/{qid}/publish", self.creator,
                  {"answer": "رد", "confirmPublic": True, "visibility": "public",
                   "kind": "question"}, status=400)
        self.call("PATCH", "/me/settings", self.creator,
                  {"allowGuest": True, "role": "admin"}, status=400)
        self.assertEqual(self.call("GET", "/me", self.creator)["role"], "user")
        self.enable_guest()
        self.guest_send(self.guest()["guestToken"], status=400, moderation="approved")
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 1)

    def test_private_confession_cannot_enter_event_decision_or_obs(self):
        qid = self.send(kind="confession", visibility="private", text="مصارحة للجلسة")["id"]
        ev = self.call("POST", "/creator/events", self.creator, {"title": "جلسة تجريبية"})
        route = f"/creator/events/{ev['id']}/questions/{qid}/decision"
        self.call("POST", route, self.creator, {"decision": "approve"}, status=404)
        self.call("POST", route, self.creator,
                  {"decision": "publish", "confirmPublic": True}, status=404)
        self.assertEqual(
            self.call("GET", f"/creator/events/{ev['id']}/queue", self.creator)["items"], [])
        self.assertEqual(self.call("GET", "/obs/" + ev["publicSlug"]), {"question": None})

    def test_screen_approved_private_confession_delivers_privately_only(self):
        q = self.send(kind="confession", visibility="private", text="غبي مصارحة خاصة")
        self.assertEqual(q["status"], "held")
        row = self.call("GET", "/inbox", self.creator)["items"][0]
        self.assertIsNone(row["text"])
        case = self.cases("screen")[0]
        self.assertEqual(case["priority"], "normal")
        self.review(case["id"])  # approve: private delivery only, never public
        row = self.call("GET", "/inbox", self.creator)["items"][0]
        self.assertEqual((row["text"], row["visibility"], row["kind"]),
                         ("غبي مصارحة خاصة", "private", "confession"))
        self.follow()
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.assertEqual(self.call("GET", "/profiles/creator/answers", self.other)["items"], [])
        self.call("POST", f"/questions/{q['id']}/publish", self.creator,
                  {"answer": "رد", "confirmPublic": True}, status=409)

    def test_screen_approved_abusive_public_still_cannot_be_published(self):
        q = self.send(text="انت غبي synthetic")
        self.assertEqual(q["status"], "held")
        self.review(self.cases("screen")[0]["id"])
        self.assertEqual(self.call("GET", "/inbox", self.creator)["items"][0]["status"],
                         "pending")
        case = self.publish_case(q["id"], answer="رد هادي")
        out = self.review(case, status=409)
        self.assertEqual(out["error"], "unsafe_public_content")
        self.assertEqual(len(self.cases("publication")), 1)  # still open, fail-closed
        self.review(case, "reject")
        self.follow()
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.assertEqual(self.call("GET", "/profiles/creator/answers", self.other)["items"], [])

    def test_report_approve_is_invalid_and_never_publishes_private(self):
        qid = self.send(kind="confession", visibility="private", text="مصارحة مبلغ عنها")["id"]
        r = self.call("POST", "/reports", self.creator,
                      {"targetId": qid, "reason": "harassment"})
        dup = self.call("POST", "/reports", self.creator,
                        {"targetId": qid, "reason": "spam"})
        self.assertEqual(dup["caseId"], r["caseId"])
        self.assertEqual(len(self.cases("report")), 1)
        out = self.review(r["caseId"], "approve", status=400)
        self.assertEqual(out["error"], "invalid_case_decision")
        self.assertEqual(len(self.cases("report")), 1)  # invalid decision leaves it open
        self.follow()
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.assertEqual(self.call("GET", "/profiles/creator/answers", self.other)["items"], [])

    def test_stale_publication_case_cannot_resurrect_after_reject_or_block(self):
        viewer = self.app.seed("viewer", "مشاهد تجريبي")
        q1 = self.send(text="سؤال سيترفض")["id"]
        case1 = self.publish_case(q1)
        self.call("POST", f"/questions/{q1}/reject", self.creator)
        q2 = self.send(actor=self.other, text="سؤال سيتحظر")["id"]
        case2 = self.publish_case(q2)
        self.call("POST", f"/questions/{q2}/block-sender", self.creator)
        for case in (case1, case2):
            out = self.review(case, status=409)
            self.assertEqual(out["error"], "publication_not_allowed")
        self.follow(viewer)
        self.assertEqual(self.call("GET", "/feed", viewer)["items"], [])
        self.assertEqual(self.call("GET", "/profiles/creator/answers", viewer)["items"], [])

    def test_publication_rejected_cannot_be_republished(self):
        qid = self.send()["id"]
        self.review(self.publish_case(qid), "reject")
        self.follow()
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.assertEqual(self.call("GET", "/inbox", self.creator)["items"], [])
        self.call("POST", f"/questions/{qid}/publish", self.creator,
                  {"answer": "محاولة ثانية", "confirmPublic": True}, status=409)

    def test_third_party_cannot_react_to_private_or_pending(self):
        private = self.send(kind="confession", visibility="private", text="سر")["id"]
        pending = self.send(actor=self.other, text="سؤال لسه منتظر")["id"]
        for actor, qid in ((self.other, private), (self.sender, pending),
                           (self.creator, pending)):
            self.call("POST", f"/questions/{qid}/react", actor,
                      {"reaction": "heart"}, status=404)
        self.call("POST", "/reports", self.sender,
                  {"targetId": pending, "reason": "spam"}, status=404)

    def test_held_export_masks_recipient_but_not_author(self):
        qid = self.send(actor=self.other, visibility="private",
                        text="call 01234567890")["id"]
        received = [x for x in self.call("GET", "/me/export", self.creator)["items"]
                    if x["id"] == qid][0]
        self.assertEqual((received["text"], received["sender"], received["status"],
                          received["direction"]), (None, None, "held", "received"))
        sent = [x for x in self.call("GET", "/me/export", self.other)["items"]
                if x["id"] == qid][0]
        self.assertEqual((sent["text"], sent["direction"]),
                         ("call 01234567890", "sent"))

    # --- deletion -----------------------------------------------------------

    def test_recipient_account_delete_cascades_public_event_and_receipt(self):
        qid = self.published()
        self.follow()
        self.call("POST", f"/questions/{qid}/react", self.other, {"reaction": "heart"})
        self.enable_guest()
        receipt = self.guest_send(self.guest()["guestToken"])["receiptToken"]
        ev = self.call("POST", "/creator/events", self.creator, {"title": "جلسة"})
        self.call("PATCH", "/me/profile", self.creator,
                  {"username": "creator_new", "displayName": "اسم جديد",
                   "avatar": "teal", "bio": ""})
        out = self.call("POST", "/me/delete", self.creator,
                        {"confirmation": "DELETE_ACCOUNT"})
        self.assertTrue(out["deleted"])
        self.assertGreaterEqual(out["messagesDeleted"], 2)
        self.call("GET", "/me", self.creator, status=401)
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.call("GET", "/profiles/creator/answers", self.other, status=404)
        self.call("GET", "/profiles/creator", status=404)
        self.call("GET", "/obs/" + ev["publicSlug"], status=404)
        self.call("GET", "/receipts/" + receipt, status=404)
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 0)
        self.assertEqual(self.app.count("SELECT count(*) FROM reactions"), 0)
        self.assertEqual(self.app.count(
            "SELECT count(*) FROM cases WHERE status='open'"), 0)
        self.assertEqual(self.call("GET", "/me/export", self.sender)["items"], [])
        # Deleted username stays tombstoned; it cannot be claimed by someone else.
        self.call("PATCH", "/me/profile", self.other,
                  {"username": "creator", "displayName": "اسم", "avatar": "teal",
                   "bio": ""}, status=409)

    def test_admin_account_cannot_self_delete_via_user_route(self):
        out = self.call("POST", "/me/delete", self.admin,
                        {"confirmation": "DELETE_ACCOUNT"}, status=409)
        self.assertEqual(out["error"], "admin_account_separate_deletion")
        self.assertEqual(self.call("GET", "/me", self.admin)["role"], "admin")
        self.assertEqual(self.call("GET", "/admin/reports", self.admin)["items"], [])

    def test_recipient_delete_published_guest_question_kills_receipt_and_case(self):
        self.enable_guest()
        r = self.guest_send(self.guest()["guestToken"])
        self.review(self.publish_case(r["id"], answer="إجابة للضيف"))
        self.follow()
        self.assertEqual(len(self.call("GET", "/feed", self.other)["items"]), 1)
        report = self.call("POST", "/reports", self.other,
                           {"targetId": r["id"], "reason": "spam"})
        self.assertTrue(self.call("POST", f"/questions/{r['id']}/delete", self.creator,
                                  {"confirmation": "DELETE_MESSAGE"})["deleted"])
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.call("GET", "/receipts/" + r["receiptToken"], status=404)
        self.review(report["caseId"], "dismiss", status=404)  # case closed by purge

    # --- guest receipt ------------------------------------------------------

    def test_guest_receipt_tracks_review_publication_then_withdrawal(self):
        self.enable_guest()
        r = self.guest_send(self.guest()["guestToken"])
        self.publish_case(r["id"], answer="إجابة للضيف")
        self.assertEqual(self.call("GET", "/receipts/" + r["receiptToken"]),
                         {"status": "review", "published": None})
        case = self.cases("publication")[0]
        self.review(case["id"])
        rec = self.call("GET", "/receipts/" + r["receiptToken"])
        self.assertEqual(rec["status"], "published")
        self.assertEqual(rec["published"]["answer"], "إجابة للضيف")
        self.assertIsNone(rec["published"]["sender"])
        self.assertNotIn("senderId", json.dumps(rec))
        self.follow()
        self.assertEqual(len(self.call("GET", "/feed", self.other)["items"]), 1)
        # The guest author can still withdraw already-public content.
        self.call("POST", "/receipts/" + r["receiptToken"] + "/delete",
                  body={"confirmation": "DELETE_MESSAGE"})
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.call("GET", "/receipts/" + r["receiptToken"], status=404)

    def test_guest_confession_is_private_and_receipt_never_publishes(self):
        self.enable_guest()
        ev = self.call("POST", "/creator/events", self.creator, {"title": "جلسة"})
        self.guest_send(self.guest()["guestToken"], kind="confession",
                        visibility="public", consentToPublic=True, status=400)
        self.guest_send(self.guest()["guestToken"], kind="confession",
                        visibility="private", consentToPublic=True, status=400)
        self.guest_send(self.guest()["guestToken"], kind="confession",
                        visibility="private", consentToPublic=False,
                        eventId=ev["id"], status=400)
        r = self.guest_send(self.guest()["guestToken"], text="مصارحة ضيف خاصة",
                            kind="confession", visibility="private",
                            consentToPublic=False)
        self.assertEqual(self.call("GET", "/receipts/" + r["receiptToken"]),
                         {"status": "pending", "published": None})
        row = self.call("GET", "/inbox", self.creator)["items"][0]
        self.assertEqual((row["kind"], row["visibility"], row["sender"]),
                         ("confession", "private", None))
        self.call("POST", f"/questions/{r['id']}/publish", self.creator,
                  {"answer": "رد", "confirmPublic": True}, status=409)
        self.assertEqual(self.call("GET", "/profiles/creator/answers", self.other)["items"],
                         [])

    def test_guest_held_receipt_hides_text(self):
        self.enable_guest()
        r = self.guest_send(self.guest()["guestToken"], text="رقمي 01234567890")
        self.assertEqual(r["status"], "held")
        rec = self.call("GET", "/receipts/" + r["receiptToken"])
        self.assertEqual(rec, {"status": "held", "published": None})
        self.assertNotIn("01234567890", json.dumps(rec))
        self.assertIsNone(self.call("GET", "/inbox", self.creator)["items"][0]["text"])

    def test_expired_or_tampered_receipt_is_gone_but_question_remains(self):
        self.enable_guest()
        r = self.guest_send(self.guest()["guestToken"])
        tok = r["receiptToken"]
        bad = tok[:-1] + ("A" if tok[-1] != "A" else "B")
        self.call("GET", "/receipts/" + bad, status=404)
        self.app.db.execute("UPDATE receipts SET expires=?", (int(time.time()) - 1,))
        self.call("GET", "/receipts/" + tok, status=404)
        self.call("POST", "/receipts/" + tok + "/delete",
                  body={"confirmation": "DELETE_MESSAGE"}, status=404)
        # Expiry revokes the capability; it does not delete the delivered question.
        self.assertEqual(len(self.call("GET", "/inbox", self.creator)["items"]), 1)

    def test_guest_challenge_replay_and_refreshed_token_replay_one_question(self):
        self.enable_guest()
        handle = opaque()
        proof = self.app.guest_fixture(handle)
        ch1 = self.call("POST", "/guest/creator/challenge",
                        body={"adultProof": proof}, idem="challenge-key-01")
        ch2 = self.call("POST", "/guest/creator/challenge",
                        body={"adultProof": proof}, idem="challenge-key-01")
        self.assertEqual(ch1, ch2)
        r = self.guest_send(ch1["guestToken"], idempotency="guest-send-key-01")
        refreshed = self.guest(handle)["guestToken"]
        self.assertEqual(self.guest_send(refreshed, idempotency="guest-send-key-01"), r)
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 1)

    def test_guest_token_scope_expiry_and_purpose_confusion(self):
        self.enable_guest()
        self.enable_guest(self.other)
        tok = self.guest()["guestToken"]
        self.guest_send(tok, recipient="other", status=401)  # scoped to creator
        expired = self.app.sign.issue(
            "guest_send", {"principal": "g:fixture", "recipient": self.creator["id"]}, -10)
        self.guest_send(expired, status=401)
        self.call("GET", "/me", token=tok, status=401)  # guest token is not a bearer
        r = self.guest_send(self.guest()["guestToken"])
        self.call("GET", "/me", token=r["receiptToken"], status=401)
        proof = self.app.guest_fixture(opaque())
        self.call("GET", "/me", token=proof, status=401)  # adult proof is not a bearer
        self.call("POST", "/guest/creator/challenge",
                  body={"adultProof": self.sender["token"]}, status=401)

    # --- rate limits --------------------------------------------------------

    def test_hourly_send_limit_across_recipients_and_failure_not_charged(self):
        recipients = ["creator", "other", "moderator"]
        for i in range(3):
            self.app.seed(f"recip{i}", "مستقبل تجريبي")
            recipients.append(f"recip{i}")
        for name in recipients[:5]:
            self.send(recipient=name, visibility="private")
        out = self.send(recipient=recipients[5], visibility="private", status=429)
        self.assertEqual(out["error"], "hourly_send_limit")
        amount = self.app.row(
            "SELECT amount FROM usage WHERE actor=? AND bucket='submit'",
            "u:" + self.sender["id"])["amount"]
        self.assertEqual(amount, 5)  # rejected attempt rolled back, not charged
        self.send(actor=self.other, recipient=recipients[5], visibility="private")

    def test_public_daily_cap_and_backlog_do_not_block_private_confession(self):
        self.app.db.execute("INSERT OR REPLACE INTO usage VALUES(?,?,?,?)",
                            (utc_day(), "global", "public_submit", PUBLIC_DAILY))
        out = self.send(status=429)
        self.assertEqual(out["error"], "quota_public_submit")
        self.send(kind="confession", visibility="private", text="مصارحة رغم سقف العام")
        self.app.db.execute("DELETE FROM usage WHERE bucket='public_submit'")
        for i in range(20):  # synthetic open screen backlog at the public pending cap
            self.app.db.execute(
                "INSERT INTO cases(id,kind,target_id,reason,priority,created) "
                "VALUES(?,?,?,?,?,?)",
                (f"backlog-{i}", "screen", "fixture", "test", "normal", int(time.time())))
        out = self.send(actor=self.other, status=429)
        self.assertEqual(out["error"], "moderation_backlog")
        self.send(actor=self.other, kind="confession", visibility="private",
                  text="مصارحة رغم ازدحام المراجعة")

    def test_per_actor_ops_cap_does_not_block_safety_report(self):
        self.app.db.execute("INSERT OR REPLACE INTO usage VALUES(?,?,?,?)",
                            (utc_day(), "u:" + self.other["id"], "ops", 160))
        out = self.call("GET", "/feed", self.other, status=429)
        self.assertEqual(out["error"], "quota_ops")
        qid = self.send(recipient="other", visibility="private")["id"]
        report = self.call("POST", "/reports", self.other,
                           {"targetId": qid, "reason": "spam"})
        self.assertEqual(report["status"], "received")

    def test_guest_daily_cap_across_recipients(self):
        extra = self.app.seed("extra_recip", "مستقبل إضافي")
        for actor in (self.creator, self.other, self.admin, extra):
            self.enable_guest(actor)
        handle = opaque()
        for name in ("creator", "other", "moderator"):
            tok = self.guest(handle, recipient=name)["guestToken"]
            self.guest_send(tok, recipient=name)
        tok = self.guest(handle, recipient="extra_recip")["guestToken"]
        out = self.guest_send(tok, recipient="extra_recip", status=429)
        self.assertEqual(out["error"], "quota_submit")

    def test_guest_challenge_cap_is_per_handle(self):
        self.enable_guest()
        handle = opaque()
        for _ in range(10):
            self.call("POST", "/guest/creator/challenge",
                      body={"adultProof": self.app.guest_fixture(handle)})
        out = self.call("POST", "/guest/creator/challenge",
                        body={"adultProof": self.app.guest_fixture(handle)}, status=429)
        self.assertEqual(out["error"], "quota_guest_challenge")
        self.assertIn("guestToken", self.guest())  # a different handle is unaffected

    def test_attempt_limiter_source_and_safety_buckets(self):
        real_now = server.now
        server.now = lambda: 1_700_000_000  # freeze the minute slot
        try:
            for _ in range(500):
                self.app.attempt("203.0.113.7")
            with self.assertRaises(Error) as ctx:
                self.app.attempt("203.0.113.7")
            self.assertEqual((ctx.exception.status, ctx.exception.code),
                             (429, "request_attempt_limit"))
            self.app.attempt("203.0.113.7", safety=True)   # safety bucket separate
            self.app.attempt("198.51.100.9")               # other source unaffected
        finally:
            server.now = real_now

    def test_event_capacity_and_close_frees_slot(self):
        for i in range(5):
            self.call("POST", "/creator/events", self.creator, {"title": f"جلسة {i}"})
        out = self.call("POST", "/creator/events", self.creator,
                        {"title": "جلسة سادسة"}, status=429)
        self.assertEqual(out["error"], "event_capacity")
        ev = self.call("GET", "/creator/events", self.creator)["items"][0]
        self.call("POST", f"/creator/events/{ev['id']}/close", self.creator)
        self.assertTrue(self.call("POST", "/creator/events", self.creator,
                                  {"title": "جلسة بديلة"})["active"])

    # --- moderation queue ---------------------------------------------------

    def test_moderation_priority_filter_and_invalid_decisions_leave_case_open(self):
        self.send(text="doxx fixture high", visibility="private")
        self.send(actor=self.other, text="غبي normal fixture", visibility="private")
        high = self.call("GET", "/admin/reports?priority=high", self.admin)["items"]
        normal = self.call("GET", "/admin/reports?priority=normal", self.admin)["items"]
        self.assertEqual([c["priority"] for c in high], ["high"])
        self.assertEqual([c["priority"] for c in normal], ["normal"])
        self.call("GET", "/admin/reports?priority=urgent", self.admin, status=400)
        case = high[0]["id"]
        self.call("POST", f"/admin/reports/{case}/decision", self.creator,
                  {"decision": "reject"}, status=403)
        self.call("POST", f"/admin/reports/{case}/decision", self.admin,
                  {"decision": "publish"}, status=400)
        self.call("POST", f"/admin/reports/{case}/decision", self.admin,
                  {"decision": "reject", "note": "x" * 201}, status=400)
        self.assertEqual(len(self.cases("screen")), 2)  # nothing was decided
        secret_note = "SECRET-NOTE-TEXT-12345"
        self.call("POST", f"/admin/reports/{case}/decision", self.admin,
                  {"decision": "reject", "note": secret_note})
        audit = self.call("GET", "/admin/audit", self.admin)
        self.assertNotIn(secret_note, json.dumps(audit))
        self.assertEqual(self.app.count(
            "SELECT count(*) FROM audit WHERE actor LIKE ? OR action LIKE ? "
            "OR target LIKE ?", *("%" + secret_note + "%",) * 3), 0)

    def test_double_moderation_decision_cannot_flip_published(self):
        qid = self.send()["id"]
        case = self.publish_case(qid)
        self.review(case)
        self.follow()
        self.assertEqual(len(self.call("GET", "/feed", self.other)["items"]), 1)
        self.review(case, "reject", status=404)
        self.review(case, "approve", status=404)
        self.assertEqual(len(self.call("GET", "/feed", self.other)["items"]), 1)

    def test_duplicate_report_after_dismiss_does_not_reopen_or_restore(self):
        qid = self.published()
        self.follow()
        r = self.call("POST", "/reports", self.other,
                      {"targetId": qid, "reason": "threat"})
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.review(r["caseId"], "dismiss")
        # Quarantined content is no longer reportable by a third party:
        # the repeat report fails closed instead of reopening a case.
        self.call("POST", "/reports", self.other,
                  {"targetId": qid, "reason": "spam"}, status=404)
        self.assertEqual(self.cases("report"), [])  # no new open case
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.call("POST", f"/questions/{qid}/react", self.other,
                  {"reaction": "heart"}, status=404)

    def test_suspend_guest_sender_blocks_handle_and_hides_content(self):
        self.enable_guest()
        handle = opaque()
        r = self.guest_send(self.guest(handle)["guestToken"],
                            text="سؤال ضيف سيتم إيقافه")
        report = self.call("POST", "/reports", self.creator,
                           {"targetId": r["id"], "reason": "harassment"})
        self.review(report["caseId"], "suspend")
        self.assertEqual(self.call("GET", "/inbox", self.creator)["items"], [])
        self.assertEqual(self.call("GET", "/receipts/" + r["receiptToken"]),
                         {"status": "hidden", "published": None})
        self.call("POST", "/guest/creator/challenge",
                  body={"adultProof": self.app.guest_fixture(handle)}, status=403)
        self.assertIn("guestToken", self.guest())  # other guests unaffected


    # --- independent moderation + data-rights deletion ---------------------
    def second_admin(self):
        return self.app.seed("moderator_two", "مراجع ثان تجريبي", "admin")

    def decide_as(self, admin, case, decision="approve", status=200):
        return self.call("POST", f"/admin/reports/{case}/decision", admin,
                         {"decision": decision}, status=status)

    def test_admin_cannot_self_review_own_publication(self):
        admin2 = self.second_admin()
        qid = self.send(recipient="moderator",
                        text="سؤال عام موجه للمراجع؟")["id"]
        case = self.call("POST", f"/questions/{qid}/publish", self.admin,
                         {"answer": "إجابة المراجع", "confirmPublic": True})["caseId"]
        # Conflicted moderator sees neither preview nor summary; case stays open.
        self.assertEqual(self.cases(), [])
        self.assertEqual(self.call("GET", "/admin/reports?summary=1",
                                   self.admin)["items"], [])
        self.assertEqual(self.call("GET", "/admin/overview",
                                   self.admin)["openCases"], 1)
        out = self.decide_as(self.admin, case, status=403)
        self.assertEqual(out["error"], "independent_reviewer_required")
        self.assertEqual(self.call("GET", "/profiles/moderator/answers",
                                   self.other)["items"], [])
        rows = self.call("GET", "/admin/reports", admin2)["items"]
        self.assertEqual([r["id"] for r in rows], [case])
        self.decide_as(admin2, case)
        items = self.call("GET", "/profiles/moderator/answers",
                          self.other)["items"]
        self.assertEqual([q["id"] for q in items], [qid])

    def test_admin_cannot_self_review_own_event_publication(self):
        admin2 = self.second_admin()
        ev = self.call("POST", "/creator/events", self.admin,
                       {"title": "جلسة المراجع"})
        qid = self.send(recipient="moderator", event=ev["id"],
                        text="سؤال للبث التجريبي؟")["id"]
        route = f"/creator/events/{ev['id']}/questions/{qid}/decision"
        self.call("POST", route, self.admin, {"decision": "approve"})
        self.call("POST", route, self.admin,
                  {"decision": "publish", "confirmPublic": True})
        case = self.call("GET", "/admin/reports", admin2)["items"][0]["id"]
        self.assertEqual(self.cases(), [])
        self.decide_as(self.admin, case, status=403)
        self.assertEqual(self.call("GET", "/obs/" + ev["publicSlug"]),
                         {"question": None})
        self.decide_as(admin2, case)
        self.assertEqual(self.call("GET", "/obs/" + ev["publicSlug"])
                         ["question"]["text"], "سؤال للبث التجريبي؟")

    def test_admin_conflict_as_sender_reporter_and_profile_owner(self):
        admin2 = self.second_admin()
        # Sender party: admin's own confession reported by its recipient.
        qid = self.send(actor=self.admin, kind="confession",
                        visibility="private", text="مصارحة من المراجع")["id"]
        case = self.call("POST", "/reports", self.creator,
                         {"targetId": qid, "reason": "spam"})["caseId"]
        self.assertEqual(self.cases(), [])
        self.decide_as(self.admin, case, "dismiss", status=403)
        self.decide_as(admin2, case, "dismiss")
        # Reporter party: admin cannot dismiss a report they filed.
        published = self.published()
        case = self.call("POST", "/reports", self.admin,
                         {"targetId": published, "reason": "spam"})["caseId"]
        self.assertEqual(self.cases(), [])
        self.decide_as(self.admin, case, "dismiss", status=403)
        self.decide_as(admin2, case, "dismiss")
        # Profile party: admin cannot approve their own profile draft.
        self.call("PATCH", "/me/profile", self.admin,
                  {"username": "moderator_new", "displayName": "مراجع جديد",
                   "avatar": "teal", "bio": ""})
        case = self.call("GET", "/admin/reports", admin2)["items"][0]["id"]
        self.assertEqual(self.cases(), [])
        self.decide_as(self.admin, case, status=403)
        self.decide_as(admin2, case)
        self.assertEqual(self.call("GET", "/me", self.admin)
                         ["profile"]["username"], "moderator_new")

    def test_suspended_and_ineligible_accounts_keep_export_and_delete(self):
        qid = self.send(kind="confession", visibility="private",
                        text="مصارحة قبل الإيقاف")["id"]
        case = self.call("POST", "/reports", self.creator,
                         {"targetId": qid, "reason": "threat"})["caseId"]
        self.review(case, "suspend")
        self.call("GET", "/me", self.sender, status=401)
        self.send(actor=self.sender, visibility="private", status=401)
        items = self.call("GET", "/me/export", self.sender)["items"]
        self.assertEqual([(x["direction"], x["text"]) for x in items],
                         [("sent", "مصارحة قبل الإيقاف")])
        self.call("POST", "/me/delete", self.sender,
                  {"confirmation": "no"}, status=400)
        out = self.call("POST", "/me/delete", self.sender,
                        {"confirmation": "DELETE_ACCOUNT"})
        self.assertEqual(out, {"deleted": True, "messagesDeleted": 1})
        self.assertEqual(self.call("GET", "/inbox", self.creator)["items"], [])
        self.call("GET", "/me/export", self.sender, status=401)
        # Never-eligible accounts hold only a profile, but can still erase it.
        for username, kwargs in (("childx", {"adult": False}),
                                 ("notermsx", {"terms": False})):
            acct = self.app.seed(username, "حساب تجريبي", **kwargs)
            self.call("GET", "/me", acct, status=403)
            self.assertEqual(self.call("GET", "/me/export", acct)["items"], [])
            self.assertTrue(self.call("POST", "/me/delete", acct,
                                      {"confirmation": "DELETE_ACCOUNT"})["deleted"])
            self.call("GET", "/profiles/" + username, status=404)

    def test_account_delete_scrubs_identifiers_and_replay_is_exact(self):
        self.call("PATCH", "/me/profile", self.creator,
                  {"username": "creator_new2", "displayName": "اسم مقترح",
                   "avatar": "teal", "bio": ""})
        self.review(self.cases("profile")[0]["id"], "reject")
        qid = self.send(actor=self.creator, recipient="other",
                        kind="confession", visibility="private",
                        text="مصارحة ستؤدي للإيقاف")["id"]
        case = self.call("POST", "/reports", self.other,
                         {"targetId": qid, "reason": "threat"})["caseId"]
        self.review(case, "suspend")
        body = {"confirmation": "DELETE_ACCOUNT"}
        out = self.call("POST", "/me/delete", self.creator, body,
                        idem="delete-account-001")
        self.assertEqual(out, {"deleted": True, "messagesDeleted": 1})
        # Exact retry returns the original receipt; a fresh key is gone.
        self.assertEqual(self.call("POST", "/me/delete", self.creator, body,
                                   idem="delete-account-001"), out)
        self.call("POST", "/me/delete", self.creator, body, status=401)
        uid = self.creator["id"]
        for sql, params in (
                ("SELECT count(*) FROM idem WHERE actor=?", ("u:" + uid,)),
                ("SELECT count(*) FROM usage WHERE actor=?", ("u:" + uid,)),
                ("SELECT count(*) FROM audit WHERE actor=? OR target=?",
                 ("u:" + uid, uid)),
                ("SELECT count(*) FROM cases WHERE target_id=?", (uid,)),
                ("SELECT count(*) FROM blocked_principals WHERE principal=?",
                 ("u:" + uid,)),
                ("SELECT count(*) FROM profiles WHERE uid=?", (uid,)),
                ("SELECT count(*) FROM username_history WHERE uid=?", (uid,))):
            self.assertEqual(self.app.count(sql, *params), 0, sql)
        actor = self.app.row(
            "SELECT actor FROM idem WHERE route='/v1/me/delete'")["actor"]
        self.assertTrue(actor.startswith("account-delete:"))
        self.assertNotIn(uid, actor)
        # Username tombstone survives without pointing at the deleted uid.
        self.assertGreaterEqual(self.app.count(
            "SELECT count(*) FROM username_history "
            "WHERE uid='deleted_account'"), 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
