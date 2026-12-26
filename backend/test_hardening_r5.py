"""Round-5 cross-review hardening regressions (backend).

Reported-by-owner content must not resurface on owner/public surfaces,
unauthenticated public reads must not drain the authenticated quota,
other accounts' internal uids must not be projected, recipient-filtered
normal-priority rows must not create admin-preview screen cases, and a
malformed Authorization header must fail closed. Synthetic fixtures only.

Standalone harness (not a TestApi subclass) so unittest discovery does not
re-run the inherited test_server suite. Run:
    python3 -B -m unittest test_hardening_r5 -v
"""
import http.client, json, os, tempfile, threading, unittest
import urllib.request, urllib.error
from pathlib import Path

from server import App, serve, opaque, MAX_NORMAL, MAX_PUBLIC_READ, utc_day


class HardeningR5(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.app = App(str(Path(self.tmp.name) / "test.db"), os.urandom(32))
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

    def call(self, method, path, actor=None, body=None, status=200, extra_headers=None):
        headers = dict(extra_headers or {})
        if actor:
            headers["Authorization"] = "Bearer " + actor["token"]
        data = None
        if method in ("POST", "PATCH"):
            data = json.dumps({} if body is None else body,
                              ensure_ascii=False).encode()
            headers["Content-Type"] = "application/json"
            headers["Idempotency-Key"] = opaque()
        req = urllib.request.Request(self.base + path, data=data,
                                     headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                code = r.status; out = json.loads(r.read())
        except urllib.error.HTTPError as e:
            code = e.code; out = json.loads(e.read())
        self.assertEqual(code, status, (path, out, status))
        return out

    def send(self, text="سؤال تجريبي للبرنامج؟", visibility="public",
             kind="question", event=None, actor=None, recipient="creator"):
        b = dict(recipientUsername=recipient, text=text, kind=kind,
                 visibility=visibility, anonymous=True,
                 consentToPublic=visibility == "public")
        if event is not None:
            b["eventId"] = event
        return self.call("POST", "/questions", actor or self.sender, b)

    def usage(self, bucket):
        row = self.app.row(
            "SELECT amount FROM usage WHERE day=? AND actor='global' AND bucket=?",
            utc_day(), bucket)
        return row[0] if row else 0

    def test_reported_event_question_hidden_from_queue_decision_and_publish(self):
        ev = self.call("POST", "/creator/events", self.creator, {"title": "جلسة"})
        q = self.send(event=ev["id"])["id"]
        self.call("POST", "/reports", self.creator,
                  {"targetId": q, "reason": "spam"})
        self.assertEqual(self.call("GET", "/inbox", self.creator)["items"], [])
        queue = self.call("GET", f"/creator/events/{ev['id']}/queue", self.creator)
        self.assertEqual(queue["items"], [])
        self.call("POST", f"/creator/events/{ev['id']}/questions/{q}/decision",
                  self.creator, {"decision": "approve"}, status=404)
        self.call("POST", f"/questions/{q}/publish", self.creator,
                  {"answer": "رد", "confirmPublic": True}, status=404)
        # Safety actions on the reported row remain available to the owner.
        self.assertTrue(self.call("POST", f"/questions/{q}/delete", self.creator,
                                  {"confirmation": "DELETE_MESSAGE"})["deleted"])

    def test_owner_report_removes_selected_question_from_obs(self):
        ev = self.call("POST", "/creator/events", self.creator, {"title": "جلسة"})
        q = self.send(event=ev["id"])["id"]
        route = f"/creator/events/{ev['id']}/questions/{q}/decision"
        self.call("POST", route, self.creator, {"decision": "approve"})
        self.call("POST", route, self.creator,
                  {"decision": "publish", "confirmPublic": True})
        case = [c for c in self.call("GET", "/admin/reports", self.admin)["items"]
                if c["kind"] == "event_publication"][0]
        self.call("POST", f"/admin/reports/{case['id']}/decision", self.admin,
                  {"decision": "approve", "note": "synthetic review"})
        self.assertIsNotNone(
            self.call("GET", "/obs/" + ev["publicSlug"])["question"])
        self.call("POST", "/reports", self.creator,
                  {"targetId": q, "reason": "spam"})
        self.assertEqual(self.call("GET", "/obs/" + ev["publicSlug"]),
                         {"question": None})

    def test_unauthenticated_public_reads_use_isolated_quota(self):
        q = self.send(visibility="private")["id"]
        normal_before = self.usage("normal")
        self.call("GET", "/profiles/creator")
        self.call("GET", "/obs/" + opaque(), status=404)
        self.call("GET", "/receipts/" + opaque(), status=404)
        self.assertEqual(self.usage("normal"), normal_before)
        # Only the successful profile read commits a public_read unit; the
        # two 404s roll their budget back with the request transaction
        # (the per-source attempt limiter bounds failure floods instead).
        self.assertEqual(self.usage("public_read"), 1)
        # Exhausting the authenticated quota does not block public reads,
        # and exhausting public reads does not block safety actions.
        self.app.db.execute(
            "INSERT OR REPLACE INTO usage VALUES(?,?,?,?)",
            (utc_day(), "global", "normal", MAX_NORMAL))
        self.assertEqual(
            self.call("GET", "/profiles/creator")["profile"]["username"], "creator")
        self.call("GET", "/feed", self.other, status=429)
        self.app.db.execute(
            "INSERT OR REPLACE INTO usage VALUES(?,?,?,?)",
            (utc_day(), "global", "public_read", MAX_PUBLIC_READ))
        out = self.call("GET", "/profiles/creator", status=429)
        self.assertEqual(out["error"], "quota_public_read")
        self.call("POST", "/reports", self.creator,
                  {"targetId": q, "reason": "harassment"})

    def test_other_profile_and_discover_never_project_uid_or_admin(self):
        profile = self.call("GET", "/profiles/creator")["profile"]
        self.assertNotIn("id", profile)
        self.assertNotIn(self.creator["id"], json.dumps(profile))
        items = self.call("GET", "/discover", self.sender)["items"]
        usernames = [x["username"] for x in items]
        self.assertIn("creator", usernames)
        self.assertNotIn("moderator", usernames)
        self.assertTrue(all("id" not in x for x in items))
        self.assertNotIn(self.creator["id"], json.dumps(items))
        self.assertNotIn(self.admin["id"], json.dumps(items))
        # The account holder still sees their own id on /me.
        self.assertEqual(self.call("GET", "/me", self.creator)["profile"]["id"],
                         self.creator["id"])

    def test_filtered_normal_priority_creates_no_admin_preview_case(self):
        self.call("PATCH", "/me/safety", self.creator, {"hiddenWords": ["banana"]})
        out = self.send(text="banana idiot", visibility="private",
                        kind="confession")
        self.assertEqual(out["status"], "pending")  # filter stays masked
        cases = self.call("GET", "/admin/reports", self.admin)["items"]
        self.assertEqual([c for c in cases if c["kind"] == "screen"], [])
        self.assertNotIn("banana", json.dumps(cases, ensure_ascii=False))
        self.assertEqual(self.call("GET", "/inbox", self.creator)["items"], [])
        self.assertEqual(self.call("GET", "/me/export", self.creator)["items"], [])
        # High-priority filtered content still reaches safety review.
        self.send(text="banana doxx fixture", visibility="private",
                  kind="confession")
        cases = self.call("GET", "/admin/reports", self.admin)["items"]
        screen = [c for c in cases if c["kind"] == "screen"]
        self.assertEqual(len(screen), 1)
        self.assertEqual(screen[0]["priority"], "high")

    def raw_get(self, headers):
        conn = http.client.HTTPConnection(
            "127.0.0.1", self.host.server_address[1], timeout=5)
        conn.putrequest("GET", "/v1/profiles/creator")
        for name, value in headers:
            conn.putheader(name, value)
        conn.endheaders()
        res = conn.getresponse(); body = json.loads(res.read()); conn.close()
        return res.status, body

    def test_malformed_authorization_fails_closed_not_anonymous(self):
        self.assertEqual(self.raw_get([])[0], 200)
        for value in ("Basic abc", "Bearer", "Bearer ", "Bearer a b",
                      "bearer " + self.creator["token"]):
            code, body = self.raw_get([("Authorization", value)])
            self.assertEqual((code, body), (401, {"error": "invalid_token"}), value)
        code, _ = self.raw_get([
            ("Authorization", "Bearer " + self.creator["token"]),
            ("Authorization", "Bearer " + self.sender["token"])])
        self.assertEqual(code, 400)


if __name__ == "__main__":
    unittest.main(verbosity=2)
