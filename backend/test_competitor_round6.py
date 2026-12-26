"""Round 6 competitor parity: polls, scheduled event window, creator stats."""
import json, os, tempfile, threading, time, unittest, urllib.request, urllib.error
from pathlib import Path
from server import App, serve, opaque


class TestRound6(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.app = App(str(Path(self.tmp.name) / "test.db"), os.urandom(32))
        self.host = serve(self.app)
        self.t = threading.Thread(target=self.host.serve_forever, daemon=True)
        self.t.start()
        self.base = f"http://127.0.0.1:{self.host.server_address[1]}/v1"
        self.creator = self.app.seed("creator", "صانع محتوى تجريبي")
        self.voters = [self.app.seed(f"voter{i}", "متابع تجريبي") for i in range(6)]
        self.other = self.voters[0]

    def tearDown(self):
        self.host.shutdown(); self.host.server_close(); self.t.join()
        self.app.db.close(); self.tmp.cleanup()

    def call(self, method, path, actor=None, body=None, status=200):
        headers = {}
        if actor: headers["Authorization"] = "Bearer " + actor["token"]
        data = None
        if method in ("POST", "PATCH"):
            data = json.dumps({} if body is None else body, ensure_ascii=False).encode()
            headers["Content-Type"] = "application/json"
            headers["Idempotency-Key"] = opaque()
        req = urllib.request.Request(self.base + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                code, out = r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            code, out = e.code, json.loads(e.read())
        self.assertEqual(code, status, (path, out, status))
        return out

    def poll(self, actor=None, title="أنهي موضوع الأسبوع الجاي؟", options=("تقنية", "رياضة", "طبخ"), status=200):
        return self.call("POST", "/creator/polls", actor or self.creator,
                         {"title": title, "options": list(options)}, status)

    def vote(self, actor, poll, option, status=200):
        return self.call("POST", f"/polls/{poll}/vote", actor, {"optionId": option}, status)

    def send_event(self, event, actor=None, status=200):
        return self.call("POST", "/questions", actor or self.other,
                         {"recipientUsername": "creator", "text": "سؤال للجلسة", "kind": "question",
                          "visibility": "public", "anonymous": True, "consentToPublic": True,
                          "eventId": event}, status)

    # --- polls ---
    def test_poll_create_list_and_hidden_results_below_five(self):
        p = self.poll()
        self.assertEqual(p["status"], "open")
        self.assertFalse(p["resultsVisible"]); self.assertIsNone(p["totalVotes"])
        self.assertEqual([o["votes"] for o in p["options"]], [None, None, None])
        self.assertEqual(p["creator"]["username"], "creator")
        opts = [o["id"] for o in p["options"]]
        for i in range(4):
            out = self.vote(self.voters[i], p["id"], opts[0])
            self.assertFalse(out["resultsVisible"]); self.assertIsNone(out["totalVotes"])
            self.assertEqual(out["myOptionId"], opts[0])
        # Creator sees the same hidden aggregate, in list and single read.
        listed = self.call("GET", "/creator/polls", self.creator)["items"]
        self.assertEqual([x["id"] for x in listed], [p["id"]])
        self.assertIsNone(listed[0]["totalVotes"])
        self.assertEqual(self.call("GET", "/creator/polls", self.other)["items"], [])
        seen = self.call("GET", f"/polls/{p['id']}", self.voters[5])
        self.assertIsNone(seen["myOptionId"]); self.assertIsNone(seen["options"][0]["votes"])
        # Fifth vote reveals aggregates to everyone.
        out = self.vote(self.voters[4], p["id"], opts[1])
        self.assertTrue(out["resultsVisible"]); self.assertEqual(out["totalVotes"], 5)
        self.assertEqual([o["votes"] for o in out["options"]], [4, 1, 0])

    def test_vote_changeable_one_per_account_until_close(self):
        p = self.poll(); opts = [o["id"] for o in p["options"]]
        self.vote(self.other, p["id"], opts[0])
        out = self.vote(self.other, p["id"], opts[2])  # change, not a second vote
        self.assertEqual(out["myOptionId"], opts[2])
        closed = self.call("POST", f"/creator/polls/{p['id']}/close", self.creator)
        self.assertEqual(closed["status"], "closed"); self.assertIsNotNone(closed["closedAt"])
        # Closed reveals aggregates even below five votes: exactly one vote.
        self.assertTrue(closed["resultsVisible"]); self.assertEqual(closed["totalVotes"], 1)
        self.assertEqual([o["votes"] for o in closed["options"]], [0, 0, 1])
        self.vote(self.other, p["id"], opts[0], status=409)
        self.vote(self.voters[1], p["id"], opts[0], status=409)
        # Close is owner-only and repeatable by the owner.
        self.call("POST", f"/creator/polls/{p['id']}/close", self.other, status=404)
        again = self.call("POST", f"/creator/polls/{p['id']}/close", self.creator)
        self.assertEqual(again["closedAt"], closed["closedAt"])

    def test_poll_safety_screen_and_validation(self):
        self.poll(title="اتصل 01234567890", status=400)
        out = self.poll(options=("تمام", "kill yourself"), status=400)
        self.assertEqual(out["error"], "unsafe_poll_option")
        self.poll(options=("واحد",), status=400)
        self.poll(options=tuple(f"خيار{i}" for i in range(7)), status=400)
        self.poll(options=("نفس", "نفس"), status=400)
        self.poll(options=("نفس", " نفس "), status=400)
        p = self.poll()
        self.vote(self.other, p["id"], "nope", status=404)
        self.vote(self.other, "nope", p["options"][0]["id"], status=404)
        self.call("GET", "/polls/nope", self.other, status=404)
        self.call("GET", f"/polls/{p['id']}", status=401)  # account vote/read only

    def test_poll_blocked_pair_masked(self):
        p = self.poll()
        self.call("POST", "/profiles/voter0/block", self.creator, {"blocked": True})
        self.call("GET", f"/polls/{p['id']}", self.other, status=404)
        self.vote(self.other, p["id"], p["options"][0]["id"], status=404)

    # --- scheduled event window ---
    def test_event_window_validation_and_dto(self):
        now = int(time.time())
        ev = self.call("POST", "/creator/events", self.creator,
                       {"title": "جلسة مجدولة", "opensAt": now + 3600, "closesAt": now + 7200})
        self.assertEqual((ev["opensAt"], ev["closesAt"]), (now + 3600, now + 7200))
        plain = self.call("POST", "/creator/events", self.creator, {"title": "جلسة عادية"})
        self.assertIsNone(plain["opensAt"]); self.assertIsNone(plain["closesAt"])
        for bad in ({"opensAt": now + 7200, "closesAt": now + 3600},
                    {"opensAt": now + 3600, "closesAt": now + 3600},
                    {"closesAt": now - 10},
                    {"opensAt": "soon"}, {"opensAt": True}, {"closesAt": -1}):
            out = self.call("POST", "/creator/events", self.creator,
                            {"title": "جلسة", **bad}, status=400)
            self.assertEqual(out["error"], "invalid_event_window")

    def test_event_window_enforced_on_submit_and_obs(self):
        now = int(time.time())
        future = self.call("POST", "/creator/events", self.creator,
                           {"title": "لسه ما فتحتش", "opensAt": now + 3600, "closesAt": now + 7200})
        out = self.send_event(future["id"], status=409)
        self.assertEqual(out["error"], "event_not_yet_open")
        self.assertEqual(self.call("GET", "/obs/" + future["publicSlug"]), {"question": None})

        # Open now, then move the close into the past in the DB to simulate
        # the window ending after a question was selected for OBS.
        ev = self.call("POST", "/creator/events", self.creator,
                       {"title": "جلسة مباشرة", "opensAt": now - 60, "closesAt": now + 3600})
        qid = self.send_event(ev["id"])["id"]
        route = f"/creator/events/{ev['id']}/questions/{qid}/decision"
        self.call("POST", route, self.creator, {"decision": "approve"})
        self.call("POST", route, self.creator, {"decision": "publish", "confirmPublic": True})
        cases = self.call("GET", "/admin/reports", self.app.seed("modx", "مراجع", "admin"))["items"]
        case = [c for c in cases if c["kind"] == "event_publication"][0]
        admin = self.app.seed("mody", "مراجع", "admin")
        self.call("POST", f"/admin/reports/{case['id']}/decision", admin, {"decision": "approve"})
        obs = self.call("GET", "/obs/" + ev["publicSlug"])
        self.assertEqual(obs["question"]["text"], "سؤال للجلسة")
        with self.app.tx():
            self.app.db.execute("UPDATE events SET closes_at=? WHERE id=?", (now - 1, ev["id"]))
        self.assertEqual(self.call("GET", "/obs/" + ev["publicSlug"]), {"question": None})
        out = self.send_event(ev["id"], actor=self.voters[1], status=409)
        self.assertEqual(out["error"], "event_closed")

    # --- creator stats ---
    def test_creator_stats_counts_only_excluding_filtered(self):
        self.call("POST", "/profiles/creator/follow", self.other, {"follow": True})
        self.call("PATCH", "/me/safety", self.creator, {"hiddenWords": ["كلمةمحظورة"]})
        def send(text, kind="question", visibility="public", actor=None):
            return self.call("POST", "/questions", actor or self.other,
                             {"recipientUsername": "creator", "text": text, "kind": kind,
                              "visibility": visibility, "anonymous": True,
                              "consentToPublic": visibility == "public"})
        send("سؤال عام")
        send("مصارحة خاصة", kind="confession", visibility="private")
        send("فيه كلمةمحظورة هنا", actor=self.voters[1])  # recipient-filtered
        p = self.poll(); self.vote(self.other, p["id"], p["options"][0]["id"])
        self.call("POST", "/creator/events", self.creator, {"title": "جلسة"})
        stats = self.call("GET", "/creator/stats", self.creator)
        self.assertEqual(stats["followers"], 1)
        # Filtered question excluded from total and every breakdown: the
        # breakdown sums to the total, so nothing reveals a filtered count.
        self.assertEqual(stats["questions"]["received"], 2)
        self.assertEqual(stats["questions"]["questions"], 1)
        self.assertEqual(stats["questions"]["confessions"], 1)
        self.assertEqual(stats["questions"]["pending"], 2)
        self.assertEqual(stats["questions"]["published"], 0)
        self.assertNotIn("filtered", json.dumps(stats))
        self.assertEqual(stats["events"], {"active": 1, "total": 1})
        self.assertEqual(stats["polls"], {"open": 1, "closed": 0})
        # No vote total anywhere: it would defeat the <5 threshold.
        self.assertEqual(stats["pollVotes"], 0)  # visible-only alias; hidden vote not counted
        self.assertEqual(stats["reactions"], {"heart": 0, "support": 0})


if __name__ == "__main__":
    unittest.main()
