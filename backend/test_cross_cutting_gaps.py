"""Cross-cutting gaps (lane G): age/terms gate lifecycle, consent type
confusion, private/public separation across every read surface, and
deletion vs idempotency replay. Synthetic local fixtures only.

Standalone harness (not a TestApi subclass) so unittest discovery does not
re-run the inherited test_server suite. Run:
    python3 -B -m unittest test_cross_cutting_gaps -v
"""
import json, os, tempfile, threading, unittest, urllib.request, urllib.error
from pathlib import Path

from server import App, serve, opaque


class CrossCuttingGaps(unittest.TestCase):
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
        self.child = self.app.seed("childacct", "حساب تجريبي", adult=False)
        self.noterms = self.app.seed("notermsacct", "حساب تجريبي", terms=False)

    def tearDown(self):
        self.host.shutdown(); self.host.server_close(); self.t.join()
        self.app.db.close(); self.tmp.cleanup()

    def call(self, method, path, actor=None, body=None, idem=None, status=200,
             token=None, extra_headers=None):
        headers = dict(extra_headers or {})
        if actor or token:
            headers["Authorization"] = "Bearer " + (token or actor["token"])
        data = None
        if method in ("POST", "PATCH"):
            data = json.dumps({} if body is None else body,
                              ensure_ascii=False).encode()
            headers["Content-Type"] = "application/json"
            if idem is not False:
                headers["Idempotency-Key"] = idem or opaque()
        req = urllib.request.Request(self.base + path, data=data,
                                     headers=headers, method=method)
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
        b = dict(recipientUsername=recipient, text=text, kind=kind,
                 visibility=visibility, anonymous=anonymous,
                 consentToPublic=visibility == "public" if consent is None else consent)
        if event is not None:
            b["eventId"] = event
        return self.call("POST", "/questions", actor or self.sender, b, idem, status)

    def review(self, case, decision="approve", status=200):
        return self.call("POST", f"/admin/reports/{case}/decision", self.admin,
                         {"decision": decision, "note": "synthetic reviewer test"},
                         status=status)

    def cases(self, kind=None):
        rows = self.call("GET", "/admin/reports", self.admin)["items"]
        return [x for x in rows if not kind or x["kind"] == kind]

    def publish_case(self, qid, answer="إجابة تجريبية واضحة", status=200):
        return self.call("POST", f"/questions/{qid}/publish", self.creator,
                         {"answer": answer, "confirmPublic": True}, status=status)

    def published(self, text="سؤال تجريبي مفيد", actor=None, anonymous=True):
        qid = self.send(text=text, actor=actor, anonymous=anonymous)["id"]
        self.review(self.publish_case(qid)["caseId"])
        return qid

    def follow(self, a=None, username="creator"):
        self.call("POST", f"/profiles/{username}/follow", a or self.other,
                  {"follow": True})

    def enable_guest(self, actor=None):
        self.call("PATCH", "/me/settings", actor or self.creator,
                  {"allowGuest": True})

    def guest_token(self, handle=None, recipient="creator"):
        p = self.app.guest_fixture(handle or opaque())
        return self.call("POST", f"/guest/{recipient}/challenge",
                         body={"adultProof": p})["guestToken"]

    def guest_send(self, token, text="ممكن سؤال للبرنامج؟", idempotency=None,
                   status=200, recipient="creator", **over):
        body = {"guestToken": token, "text": text, "kind": "question",
                "visibility": "public", "anonymous": True, "consentToPublic": True}
        body.update(over)
        return self.call("POST", "/guest/" + recipient, body=body,
                         idem=idempotency, status=status)

    def event_selected(self, actor=None, text="سؤال للجلسة التجريبية"):
        """Public event question approved end-to-end and live on OBS."""
        ev = self.call("POST", "/creator/events", self.creator,
                       {"title": "جلسة تجريبية"})
        qid = self.send(actor=actor, text=text, event=ev["id"])["id"]
        route = f"/creator/events/{ev['id']}/questions/{qid}/decision"
        self.call("POST", route, self.creator, {"decision": "approve"})
        self.call("POST", route, self.creator,
                  {"decision": "publish", "confirmPublic": True})
        self.review(self.cases("event_publication")[0]["id"])
        self.assertIsNotNone(self.call("GET", "/obs/" + ev["publicSlug"])["question"])
        return ev, qid

    # --- age / terms gate ---------------------------------------------------

    def test_ineligible_accounts_invisible_and_unreachable_as_recipients(self):
        # A non-adult or no-terms account is not a discoverable, followable or
        # messageable recipient, and cannot itself send or export.
        for acct, username, prefix in ((self.child, "childacct", "child"),
                                       (self.noterms, "notermsacct", "noterms")):
            self.call("GET", f"/profiles/{username}", status=404)
            self.call("GET", f"/profiles/{username}/answers", self.other, status=404)
            self.assertEqual(
                self.call("GET", f"/discover?prefix={prefix}", self.other)["items"], [])
            self.call("POST", f"/profiles/{username}/follow", self.other,
                      {"follow": True}, status=404)
            self.send(recipient=username, status=404)
            self.send(recipient=username, kind="confession",
                      visibility="private", status=404)
            self.enable_guest()
            proof = self.app.guest_fixture(opaque())
            self.call("POST", f"/guest/{username}/challenge",
                      body={"adultProof": proof}, status=404)
            out = self.send(actor=acct, status=403)
            self.assertEqual(out["error"], "adult_and_rules_required")
            # Data-rights bypass (lane C): ineligible accounts may still export/delete own data.
            self.call("GET", "/me/export", acct)
            self.call("GET", "/inbox", acct, status=403)
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 0)
        # The eligible creator is unaffected by the ineligible fixtures.
        self.assertEqual(
            [x["username"] for x in
             self.call("GET", "/discover?prefix=cre", self.other)["items"]],
            ["creator"])

    def test_guest_proof_terms_type_confusion_handle_and_expiry(self):
        self.enable_guest()
        bad_proofs = [
            self.app.guest_fixture(opaque(), terms=False),
            self.app.guest_fixture(opaque(), adult=1),
            self.app.guest_fixture(opaque(), terms=1),
            self.app.guest_fixture(opaque(), adult="true"),
            self.app.guest_fixture(opaque(), terms="true"),
            self.app.guest_fixture("short"),
            self.app.guest_fixture("x" * 129),
        ]
        for proof in bad_proofs:
            out = self.call("POST", "/guest/creator/challenge",
                            body={"adultProof": proof}, status=403)
            self.assertEqual(out["error"], "adult_and_rules_required")
            # The same proofs must not read public answers either.
            self.call("GET", "/profiles/creator/answers",
                      extra_headers={"X-Adult-Guest-Proof": proof}, status=403)
        expired = self.app.sign.issue(
            "adult_guest", {"handle": opaque(), "adult": True, "terms": True}, -10)
        self.call("POST", "/guest/creator/challenge",
                  body={"adultProof": expired}, status=401)
        self.call("GET", "/profiles/creator/answers",
                  extra_headers={"X-Adult-Guest-Proof": expired}, status=401)
        # A well-formed proof still works after the rejected attempts.
        self.assertIn("guestToken", self.call(
            "POST", "/guest/creator/challenge",
            body={"adultProof": self.app.guest_fixture(opaque())}))

    def test_sender_age_revocation_hides_published_on_every_surface(self):
        qid = self.published()
        ev, _event_qid = self.event_selected()
        self.follow()
        self.assertEqual(len(self.call("GET", "/feed", self.other)["items"]), 1)
        # Eligibility is re-checked at read time, not frozen at publication.
        self.app.db.execute("UPDATE accounts SET adult_verified=0 WHERE id=?",
                            (self.sender["id"],))
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.assertEqual(
            self.call("GET", "/profiles/creator/answers", self.other)["items"], [])
        self.assertEqual(self.call("GET", "/obs/" + ev["publicSlug"]),
                         {"question": None})
        self.call("POST", f"/questions/{qid}/react", self.other,
                  {"reaction": "heart"}, status=404)
        self.call("POST", "/reports", self.other,
                  {"targetId": qid, "reason": "spam"}, status=404)
        self.assertEqual(self.call("GET", "/inbox", self.creator)["items"], [])
        received = self.call("GET", "/me/export", self.creator)["items"]
        self.assertTrue(received)
        for row in received:  # masked exactly like other inbox-hidden content
            self.assertIsNone(row["text"])
            self.assertIsNone(row["sender"])
        self.call("GET", "/me", self.sender, status=403)

    def test_recipient_terms_revocation_hides_profile_and_published(self):
        self.published()
        self.follow()
        self.app.db.execute("UPDATE accounts SET terms_accepted=0 WHERE id=?",
                            (self.creator["id"],))
        self.call("GET", "/profiles/creator", status=404)
        self.call("GET", "/profiles/creator/answers", self.other, status=404)
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.assertEqual(
            self.call("GET", "/discover?prefix=cre", self.other)["items"], [])
        self.send(actor=self.other, status=404)
        self.call("POST", "/profiles/creator/follow", self.other,
                  {"follow": True}, status=404)
        self.call("GET", "/inbox", self.creator, status=403)
        # The author's own sent copy is still theirs to export.
        sent = self.call("GET", "/me/export", self.sender)["items"]
        self.assertEqual([x["direction"] for x in sent], ["sent"])
        self.assertIsNotNone(sent[0]["text"])

    def test_publish_blocked_when_sender_ineligible_between_submit_and_review(self):
        qid = self.send()["id"]
        self.app.db.execute("UPDATE accounts SET adult_verified=0 WHERE id=?",
                            (self.sender["id"],))
        out = self.publish_case(qid, status=409)
        self.assertEqual(out["error"], "publication_not_allowed")
        self.app.db.execute("UPDATE accounts SET adult_verified=1 WHERE id=?",
                            (self.sender["id"],))
        case = self.publish_case(qid)["caseId"]
        # Revocation after the recipient confirms still blocks platform approval.
        self.app.db.execute("UPDATE accounts SET terms_accepted=0 WHERE id=?",
                            (self.sender["id"],))
        out = self.review(case, status=409)
        self.assertEqual(out["error"], "publication_not_allowed")
        self.assertEqual(len(self.cases("publication")), 1)  # fail-closed, open
        self.follow()
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.app.db.execute("UPDATE accounts SET terms_accepted=1 WHERE id=?",
                            (self.sender["id"],))
        self.review(case)
        self.assertEqual(len(self.call("GET", "/feed", self.other)["items"]), 1)

    # --- consent / private-public separation --------------------------------

    def test_type_confused_consent_and_identity_rejected_everywhere(self):
        for consent in (1, "true", "yes"):
            self.send(consent=consent, status=400)
            self.send(visibility="private", consent=consent, status=400)
        # consent=None cannot go through the send() helper (None is its
        # "use the visibility default" sentinel), so post it directly.
        self.call("POST", "/questions", self.sender,
                  {"recipientUsername": "creator", "text": "سؤال", "kind": "question",
                   "visibility": "public", "anonymous": True,
                   "consentToPublic": None}, status=400)
        self.send(kind="confession", visibility="private", consent=0, status=400)
        for anonymous in (1, 0, "false", None):
            self.send(anonymous=anonymous, status=400)
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 0)
        qid = self.send()["id"]
        for confirm in (1, "true", None):
            out = self.call("POST", f"/questions/{qid}/publish", self.creator,
                            {"answer": "إجابة", "confirmPublic": confirm}, status=400)
            self.assertEqual(out["error"], "explicit_public_confirmation_required")
        ev = self.call("POST", "/creator/events", self.creator, {"title": "جلسة"})
        eqid = self.send(actor=self.other, event=ev["id"])["id"]
        route = f"/creator/events/{ev['id']}/questions/{eqid}/decision"
        self.call("POST", route, self.creator, {"decision": "approve"})
        self.call("POST", route, self.creator,
                  {"decision": "publish", "confirmPublic": 1}, status=400)
        self.assertEqual(self.call("GET", "/obs/" + ev["publicSlug"]),
                         {"question": None})
        # Guest consent is held to the same boolean standard, and a rejected
        # attempt does not burn the single-use guest token.
        self.enable_guest()
        token = self.guest_token()
        self.guest_send(token, consentToPublic=1, status=400)
        self.guest_send(token, anonymous="true", status=400)
        self.assertIn("receiptToken", self.guest_send(token))

    def test_private_or_foreign_or_closed_event_binding_rejected(self):
        ev = self.call("POST", "/creator/events", self.creator, {"title": "جلسة"})
        other_ev = self.call("POST", "/creator/events", self.other,
                             {"title": "جلسة ثانية"})
        out = self.send(visibility="private", event=ev["id"], status=400)
        self.assertEqual(out["error"], "private_immutable")
        self.send(event=other_ev["id"], status=404)   # someone else's event
        self.send(event="no-such-event", status=404)
        self.send(event=12345, status=404)            # type-confused id
        self.call("POST", f"/creator/events/{ev['id']}/close", self.creator)
        self.send(event=ev["id"], status=404)         # closed event
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 0)
        self.assertEqual(
            self.call("GET", f"/creator/events/{other_ev['id']}/queue",
                      self.other)["items"], [])

    def test_settings_toggles_never_retroactively_expose_or_rename_sender(self):
        confession = self.send(kind="confession", visibility="private",
                               text="مصارحة خاصة لا تنشر")["id"]
        public = self.send(actor=self.other, text="سؤال عام مجهول")["id"]
        for settings in ({"allowAnonymous": False}, {"allowGuest": True},
                         {"acceptQuestions": False}, {"acceptQuestions": True},
                         {"allowAnonymous": True}):
            self.call("PATCH", "/me/settings", self.creator, settings)
        self.follow()
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.assertEqual(
            self.call("GET", "/profiles/creator/answers", self.other)["items"], [])
        self.publish_case(confession, status=409)
        # Opting out of anonymous intake afterwards does not unmask a sender
        # who already chose anonymity with public consent.
        self.call("PATCH", "/me/settings", self.creator, {"allowAnonymous": False})
        self.review(self.publish_case(public)["caseId"])
        feed = self.call("GET", "/feed", self.other)["items"]
        self.assertEqual([q["id"] for q in feed], [public])
        self.assertIsNone(feed[0]["sender"])
        answers = self.call("GET", "/profiles/creator/answers", self.other)["items"]
        self.assertIsNone(answers[0]["sender"])

    def test_anonymous_sender_absent_from_every_public_surface(self):
        hidden = self.app.seed("hiddenperson", "شخص تجريبي")
        qid = self.published(actor=hidden)
        ev, _ = self.event_selected(actor=hidden)
        self.follow()
        surfaces = {
            "feed": self.call("GET", "/feed", self.other),
            "answers": self.call("GET", "/profiles/creator/answers", self.other),
            "obs": self.call("GET", "/obs/" + ev["publicSlug"]),
            "profile": self.call("GET", "/profiles/creator"),
            # Discover is deliberately absent: it is a public username
            # directory, so knowing the username finds the profile. The
            # guarantee under test is that no question surface links the
            # anonymous question back to that profile.
            "admin_summary": self.call("GET", "/admin/reports?summary=1", self.admin),
            "admin_audit": self.call("GET", "/admin/audit", self.admin),
            "other_export": self.call("GET", "/me/export", self.other),
        }
        for name, payload in surfaces.items():
            raw = json.dumps(payload, ensure_ascii=False)
            self.assertNotIn(hidden["id"], raw, name)
            self.assertNotIn("hiddenperson", raw, name)
        self.assertEqual(surfaces["feed"]["items"][0]["id"], qid)
        self.assertIsNone(surfaces["feed"]["items"][0]["sender"])
        # The recipient's inbox and export are private surfaces, but even
        # there an anonymous sender carries no identity.
        inbox = self.call("GET", "/inbox", self.creator)["items"]
        self.assertTrue(all(q["sender"] is None for q in inbox))
        self.assertNotIn(hidden["id"],
                         json.dumps(inbox, ensure_ascii=False))

    def test_cursor_scope_and_actor_binding_across_surfaces(self):
        self.send(visibility="private", text="رسالة أولى")
        self.send(visibility="private", text="رسالة ثانية")
        export = self.call("GET", "/me/export?limit=1", self.creator)
        self.assertIsNotNone(export["nextCursor"])
        cur = export["nextCursor"]
        page2 = self.call("GET", "/me/export?limit=1&cursor=" + cur, self.creator)
        self.assertEqual(len(page2["items"]), 1)
        self.assertNotEqual(page2["items"][0]["id"], export["items"][0]["id"])
        # An export cursor is not an inbox/feed/answers cursor, nor another
        # actor's export cursor, and a tampered cursor fails closed.
        self.call("GET", "/inbox?cursor=" + cur, self.creator, status=400)
        self.call("GET", "/feed?cursor=" + cur, self.creator, status=400)
        self.call("GET", "/me/export?cursor=" + cur, self.sender, status=400)
        bad = cur[:-1] + ("A" if cur[-1] != "A" else "B")
        self.call("GET", "/me/export?cursor=" + bad, self.creator, status=401)
        self.published(actor=self.other, text="سؤال منشور أول")
        viewer = self.app.seed("vieweracct", "مشاهد تجريبي")
        self.published(actor=viewer, text="سؤال منشور ثاني")
        answers = self.call("GET", "/profiles/creator/answers?limit=1", self.other)
        acur = answers["nextCursor"]
        self.assertIsNotNone(acur)
        self.call("GET", "/profiles/creator/answers?cursor=" + acur,
                  self.sender, status=400)  # bound to the issuing viewer
        self.call("GET", "/feed?cursor=" + acur, self.other, status=400)

    # --- deletion -------------------------------------------------------------

    def test_author_delete_published_withdraws_everywhere(self):
        qid = self.published()
        self.follow()
        self.call("POST", f"/questions/{qid}/react", self.other,
                  {"reaction": "heart"})
        self.assertEqual(len(self.call("GET", "/feed", self.other)["items"]), 1)
        for body in ({"confirmation": "delete_message"},
                     {"confirmation": "DELETE_MESSAGE", "force": True},
                     {"confirmation": None}):
            self.call("POST", f"/questions/{qid}/delete", self.sender, body,
                      status=400)
        self.assertTrue(self.call(
            "POST", f"/questions/{qid}/delete", self.sender,
            {"confirmation": "DELETE_MESSAGE"})["deleted"])
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.assertEqual(
            self.call("GET", "/profiles/creator/answers", self.other)["items"], [])
        self.assertEqual(self.call("GET", "/inbox", self.creator)["items"], [])
        self.assertEqual(self.call("GET", "/me/export", self.creator)["items"], [])
        self.assertEqual(self.call("GET", "/me/export", self.sender)["items"], [])
        self.call("POST", f"/questions/{qid}/react", self.other,
                  {"reaction": "heart"}, status=404)
        self.call("POST", "/reports", self.other,
                  {"targetId": qid, "reason": "spam"}, status=404)
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 0)
        self.assertEqual(self.app.count("SELECT count(*) FROM reactions"), 0)

    def test_sender_account_delete_purges_published_event_and_open_cases(self):
        self.published()
        ev, _ = self.event_selected()
        held = self.send(recipient="other", visibility="private",
                         text="رقمي 01234567890")
        self.assertEqual(held["status"], "held")
        self.assertEqual(len(self.cases("screen")), 1)
        self.follow()
        out = self.call("POST", "/me/delete", self.sender,
                        {"confirmation": "DELETE_ACCOUNT"})
        self.assertTrue(out["deleted"])
        self.assertEqual(out["messagesDeleted"], 3)
        self.assertEqual(self.call("GET", "/feed", self.other)["items"], [])
        self.assertEqual(
            self.call("GET", "/profiles/creator/answers", self.other)["items"], [])
        # The event survives (it is the creator's) but shows nothing.
        self.assertEqual(self.call("GET", "/obs/" + ev["publicSlug"]),
                         {"question": None})
        self.assertEqual(self.call("GET", "/inbox", self.creator)["items"], [])
        self.assertEqual(self.call("GET", "/inbox", self.other)["items"], [])
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 0)
        self.assertEqual(
            self.app.count("SELECT count(*) FROM cases WHERE status='open'"), 0)
        self.call("GET", "/profiles/sender", status=404)
        self.call("GET", "/me", self.sender, status=401)
        # Audit is anonymised, not left pointing at the deleted account.
        self.assertEqual(self.app.count(
            "SELECT count(*) FROM audit WHERE actor=? OR target=?",
            "u:" + self.sender["id"], self.sender["id"]), 0)
        self.assertGreater(self.app.count(
            "SELECT count(*) FROM audit WHERE actor='deleted_account'"), 0)
        # The deleted username stays tombstoned.
        self.call("PATCH", "/me/profile", self.other,
                  {"username": "sender", "displayName": "اسم", "avatar": "teal",
                   "bio": ""}, status=409)

    def test_account_delete_removes_social_graph_but_keeps_safety_case(self):
        q1 = self.published(text="سؤال منشور أول")
        q2 = self.published(text="سؤال منشور ثاني")
        self.follow(self.other)
        self.follow(self.other, username="sender")
        self.follow(self.sender, username="other")
        self.call("POST", f"/questions/{q1}/react", self.other,
                  {"reaction": "heart"})
        report = self.call("POST", "/reports", self.other,
                           {"targetId": q2, "reason": "spam"})
        self.call("POST", "/profiles/other/block", self.creator,
                  {"blocked": True})
        self.assertEqual(len(self.call("GET", "/me/blocks", self.creator)["items"]), 1)
        self.call("POST", "/me/delete", self.other,
                  {"confirmation": "DELETE_ACCOUNT"})
        self.assertEqual(self.call("GET", "/me/blocks", self.creator)["items"], [])
        self.assertEqual(self.app.count(
            "SELECT count(*) FROM follows WHERE src=? OR dst=?",
            self.other["id"], self.other["id"]), 0)
        self.assertEqual(self.app.count(
            "SELECT count(*) FROM blocks WHERE src=? OR dst=?",
            "u:" + self.other["id"], "u:" + self.other["id"]), 0)
        self.assertEqual(self.app.count(
            "SELECT count(*) FROM reactions WHERE actor=?", self.other["id"]), 0)
        self.assertEqual(self.app.count(
            "SELECT count(*) FROM report_keys WHERE actor=?", self.other["id"]), 0)
        # Other people's content and the open safety case survive the
        # reporter's deletion; the reaction count no longer includes them.
        self.follow(self.sender)
        feed = {q["id"]: q for q in self.call("GET", "/feed", self.sender)["items"]}
        self.assertEqual(set(feed), {q1, q2})
        self.assertEqual(feed[q1]["reactionCounts"], {"heart": 0, "support": 0})
        open_reports = self.cases("report")
        self.assertEqual([c["id"] for c in open_reports], [report["caseId"]])
        self.call("GET", "/profiles/other", status=404)

    def test_deleted_recipient_guest_challenge_and_intake_dead(self):
        self.enable_guest()
        receipt = self.guest_send(self.guest_token())["receiptToken"]
        self.call("POST", "/me/delete", self.creator,
                  {"confirmation": "DELETE_ACCOUNT"})
        proof = self.app.guest_fixture(opaque())
        self.call("POST", "/guest/creator/challenge",
                  body={"adultProof": proof}, status=404)
        self.send(status=404)
        self.call("POST", "/profiles/creator/follow", self.other,
                  {"follow": True}, status=404)
        self.call("GET", "/receipts/" + receipt, status=404)
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 0)

    def test_idempotency_replay_never_resurrects_deleted_content(self):
        body = dict(recipientUsername="creator", text="مصارحة ستحذف",
                    kind="confession", visibility="private", anonymous=True,
                    consentToPublic=False)
        first = self.call("POST", "/questions", self.sender, body,
                          idem="cross-delete-send-01")
        deleted = self.call("POST", f"/questions/{first['id']}/delete",
                            self.creator, {"confirmation": "DELETE_MESSAGE"},
                            idem="cross-delete-msg-01")
        self.assertTrue(deleted["deleted"])
        # Replaying the delete with its key returns the cached receipt;
        # a fresh key finds nothing to delete.
        self.assertEqual(self.call(
            "POST", f"/questions/{first['id']}/delete", self.creator,
            {"confirmation": "DELETE_MESSAGE"}, idem="cross-delete-msg-01"),
            deleted)
        self.call("POST", f"/questions/{first['id']}/delete", self.creator,
                  {"confirmation": "DELETE_MESSAGE"}, status=404)
        # Replaying the original submission returns its cached response but
        # must not recreate the deleted confession anywhere.
        self.assertEqual(self.call("POST", "/questions", self.sender, body,
                                   idem="cross-delete-send-01"), first)
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 0)
        self.assertEqual(self.call("GET", "/inbox", self.creator)["items"], [])
        self.assertEqual(self.call("GET", "/me/export", self.sender)["items"], [])
        self.assertEqual(self.call("GET", "/me/export", self.creator)["items"], [])

    def test_guest_replay_after_receipt_delete_and_account_delete_replay(self):
        self.enable_guest()
        handle = opaque()
        sent = self.guest_send(self.guest_token(handle),
                               idempotency="cross-guest-send-01")
        self.call("POST", "/receipts/" + sent["receiptToken"] + "/delete",
                  body={"confirmation": "DELETE_MESSAGE"})
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 0)
        # A refreshed guest token replaying the same send key/body gets the
        # cached response, but the question and receipt stay deleted.
        replay = self.guest_send(self.guest_token(handle),
                                 idempotency="cross-guest-send-01")
        self.assertEqual(replay, sent)
        self.assertEqual(self.app.count("SELECT count(*) FROM questions"), 0)
        self.call("GET", "/receipts/" + sent["receiptToken"], status=404)
        self.assertEqual(self.call("GET", "/inbox", self.creator)["items"], [])
        # Exact idempotent replay returns original receipt (lane C data-rights);
        # a fresh key after deletion is 401 (asserted in high-risk suite).
        out = self.call("POST", "/me/delete", self.sender,
                        {"confirmation": "DELETE_ACCOUNT"},
                        idem="cross-account-delete-01")
        self.assertTrue(out["deleted"])
        self.call("POST", "/me/delete", self.sender,
                  {"confirmation": "DELETE_ACCOUNT"},
                  idem="cross-account-delete-01")
        self.call("GET", "/me/export", self.sender, status=401)


if __name__ == "__main__":
    unittest.main(verbosity=2)
