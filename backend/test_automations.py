"""Automations + in-app AI triage tests (lane 7). Synthetic data only,
mocked AI provider, no network, no cryptography dependency: question bodies
are plain bytes and unbox is injected."""
import json
import os
import sqlite3
import unittest
from pathlib import Path
from unittest import mock

from ai_triage import ai_triage, redact_for_ai, rule_triage
from automations import main, run_automations

NOW = 1_800_000_000
ENV = {"TELLMETOO_AUTOMATIONS": "explicit-lab"}
AI_ENV = {**ENV, "AI_TRIAGE_ENABLED": "1", "AI_TRIAGE_API_KEY": "secret-test",
          "AI_TRIAGE_URL": "https://provider.example/v1/chat",
          "AI_TRIAGE_MODEL": "free-model"}


def seeded():
    db = sqlite3.connect(":memory:", isolation_level=None)
    db.executescript((Path(__file__).parent / "schema.sql").read_text())
    db.execute("INSERT INTO accounts VALUES('u1','user',1,1,1)")
    return db


def add_case(db, cid, priority="normal", created=NOW - 60, text="سؤال تجريبي",
             visibility="public", kind="screen"):
    qid = "q-" + cid
    db.execute(
        "INSERT INTO questions(id,recipient,sender,body,kind,visibility,"
        "anonymous,public_consent,status,moderation,created) "
        "VALUES(?,'u1','g:x',?,'question',?,1,?,'held','held',?)",
        (qid, text.encode(), visibility, 1 if visibility == "public" else 0,
         created))
    db.execute("INSERT INTO cases(id,kind,target_id,reason,priority,created) "
               "VALUES(?,?,?,'test',?,?)", (cid, kind, qid, priority, created))
    return qid


def count(db, sql, *p):
    return db.execute(sql, p).fetchone()[0]


UNBOX = lambda body, aad: body.decode()  # noqa: E731


class FakeResponse:
    def __init__(self, payload, status=200):
        self.status = status
        self._raw = json.dumps(
            {"choices": [{"message": {"content": json.dumps(payload)}}]}
        ).encode()

    def read(self):
        return self._raw


class AutomationsTest(unittest.TestCase):
    def test_gate_closed_noop(self):
        db = seeded()
        s = run_automations(db, env={}, now=NOW)
        self.assertEqual(s["skipped"], "gate_closed")
        self.assertEqual(count(db, "SELECT count(*) FROM audit"), 0)

    def test_retention_bounded_idempotent_audit_counters(self):
        db = seeded()
        for i in range(5):
            db.execute("INSERT INTO idem VALUES('a','r',?,'d',x'00',?)",
                       (f"k{i}", NOW - 8 * 86400))
        db.execute("INSERT INTO idem VALUES('a','r','fresh','d',x'00',?)",
                   (NOW,))
        add_case(db, "c1")
        db.execute("INSERT INTO receipts VALUES('h1','q-c1',?)", (NOW - 1,))
        db.execute("INSERT INTO used_guest_tokens VALUES('j1',?)", (NOW - 1,))
        db.execute("INSERT INTO usage VALUES(?,'global','normal',3)",
                   (NOW // 86400 - 8,))
        s = run_automations(db, env=ENV, now=NOW, batch=2, ai_batch=0)
        self.assertTrue(s["ok"])
        self.assertEqual(s["retention"]["idem"], 2)
        self.assertEqual(s["retention"]["receipts"], 1)
        self.assertEqual(s["retention"]["guestTokens"], 1)
        self.assertEqual(s["retention"]["usage"], 1)
        self.assertEqual(s["retention"]["syntheticTokens"], 0)  # no such table
        s = run_automations(db, env=ENV, now=NOW, batch=500, ai_batch=0)
        self.assertEqual(s["retention"]["idem"], 3)
        s = run_automations(db, env=ENV, now=NOW, ai_batch=0)
        self.assertEqual(set(s["retention"].values()), {0})
        self.assertEqual(count(db, "SELECT count(*) FROM idem "
                                   "WHERE key='fresh'"), 1)
        rows = db.execute("SELECT actor,target FROM audit "
                          "WHERE action='cron_run'").fetchall()
        self.assertEqual(len(rows), 3)
        self.assertTrue(all(r[0] == "automation"
                            and r[1].startswith("cron:v1:") for r in rows))

    def test_ageing_overdue_health_idempotent_never_decides(self):
        db = seeded()
        add_case(db, "old-normal", created=NOW - 90000)
        add_case(db, "young", created=NOW - 60)
        add_case(db, "old-high", priority="high", created=NOW - 20000)
        s = run_automations(db, env=ENV, now=NOW, ai_batch=0)
        self.assertEqual(s["escalatedAged"], 1)
        self.assertEqual(s["overdueHigh"], 1)
        self.assertEqual(s["health"]["openCases"], 3)
        self.assertEqual(s["health"]["highCases"], 1)  # pre-escalation snapshot
        self.assertEqual(s["health"]["oldestOpenAgeSeconds"], 90000)
        s = run_automations(db, env=ENV, now=NOW, ai_batch=0)
        self.assertEqual(s["escalatedAged"], 0)
        self.assertEqual(count(db, "SELECT count(*) FROM cases "
                                   "WHERE status='closed'"), 0)

    def test_dry_run_counts_only_no_provider(self):
        db = seeded()
        add_case(db, "old-normal", created=NOW - 90000)
        calls = []
        s = run_automations(db, env=AI_ENV, now=NOW, dry_run=True, unbox=UNBOX,
                            opener=lambda *a: calls.append(a))
        self.assertTrue(s["dryRun"])
        self.assertEqual(s["escalatedAged"], 1)
        self.assertEqual(calls, [])
        self.assertEqual(count(db, "SELECT count(*) FROM audit"), 0)
        self.assertEqual(db.execute("SELECT priority FROM cases "
                                    "WHERE id='old-normal'").fetchone()[0],
                         "normal")

    def test_ai_backlog_private_local_crisis_escalates_no_publish(self):
        db = seeded()
        priv = add_case(db, "priv", visibility="private",
                        text="مش عايز اعيش", created=NOW - 120)
        pub = add_case(db, "pub", text="محتوى مزعج", created=NOW - 60)
        calls = []

        def opener(req, timeout):
            calls.append(req)
            body = json.loads(req.data)
            self.assertNotIn("@", body["messages"][1]["content"])
            self.assertEqual(req.headers["Authorization"], "Bearer secret-test")
            return FakeResponse({"priority": "high", "labels": ["spam"],
                                 "confidence": 0.8})

        s = run_automations(db, env=AI_ENV, now=NOW, unbox=UNBOX,
                            opener=opener)
        self.assertEqual(len(calls), 1)  # only public text left the server
        self.assertEqual(s["ai"]["skippedPrivate"], 1)
        self.assertEqual(s["ai"]["crisis"], 1)
        self.assertEqual(s["ai"]["escalated"], 2)
        for qid in (priv, pub):
            status, visibility = db.execute(
                "SELECT status,visibility FROM questions WHERE id=?",
                (qid,)).fetchone()
            self.assertEqual(status, "held")
        self.assertEqual(db.execute("SELECT visibility FROM questions "
                                    "WHERE id=?", (priv,)).fetchone()[0],
                         "private")

    def test_ai_daily_budget_cap(self):
        db = seeded()
        add_case(db, "a", text="مزعج واحد", created=NOW - 120)
        add_case(db, "b", text="مزعج اتنين", created=NOW - 60)
        calls = []
        env = {**AI_ENV, "AI_TRIAGE_DAILY_LIMIT": "1"}
        s = run_automations(
            db, env=env, now=NOW, unbox=UNBOX,
            opener=lambda req, timeout: calls.append(req) or FakeResponse(
                {"priority": "normal", "labels": [], "confidence": 0.5}))
        self.assertEqual(len(calls), 1)
        self.assertEqual(s["ai"]["providerCalls"], 1)
        self.assertEqual(s["ai"]["fallbacks"], 1)

    def test_cli_gate_closed_exit_2(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertEqual(main(["--db", ":memory:"]), 2)


class AiTriageTest(unittest.TestCase):
    def test_rule_triage_crisis_spam_contact(self):
        self.assertTrue(rule_triage("مش عايز اعيش خلاص")["crisis"])
        self.assertEqual(rule_triage("I want to die")["priority"], "high")
        self.assertIn("spam", rule_triage("اربح ربح مضمون")["labels"])
        self.assertEqual(rule_triage("www.example.invalid")["priority"],
                         "high")
        self.assertEqual(rule_triage("سؤال عادي")["labels"], [])

    def test_redact_strips_pii_keeps_tokens(self):
        out = redact_for_ai("a@b.example +20 100 123 4567 "
                            "https://x.example/p @someone")
        for gone in ("a@b.example", "100", "someone"):
            self.assertNotIn(gone, out)
        for token in ("[email]", "[phone]", "[link]", "[handle]"):
            self.assertIn(token, out)
        self.assertLessEqual(len(redact_for_ai("x" * 900)), 500)

    def test_fallbacks_disabled_unconfigured_bad_url(self):
        for env, reason in [({}, "ai_disabled"),
                            ({"AI_TRIAGE_ENABLED": "1"}, "ai_unconfigured"),
                            ({**AI_ENV, "AI_TRIAGE_URL": "http://x.example"},
                             "ai_bad_url")]:
            r = ai_triage("مش عايز اعيش", env=env)
            self.assertEqual(r["fallbackReason"], reason)
            self.assertEqual(r["priority"], "high")
            self.assertTrue(r["crisis"])
            self.assertIsNone(r["crisisResources"]["verifiedLocalContacts"])
            self.assertEqual(
                r["crisisResources"]["globalDirectory"]["url"],
                "https://findahelpline.com/")
            self.assertTrue(r["humanReviewRequired"])
            self.assertFalse(r["autoPublish"])
            self.assertIsNone(r["visibilityChange"])
            self.assertIsNone(r["decision"])

    def test_provider_raises_but_never_lowers_or_publishes(self):
        r = ai_triage("مزعج @someone", env=AI_ENV,
                      opener=lambda req, timeout: FakeResponse(
                          {"priority": "high", "labels": ["harassment"],
                           "confidence": 0.9}))
        self.assertEqual((r["source"], r["priority"]), ("ai", "high"))
        r = ai_triage("كلمني www.example.invalid", env=AI_ENV,
                      opener=lambda req, timeout: FakeResponse(
                          {"priority": "low", "labels": [], "confidence": 1}))
        self.assertEqual(r["priority"], "high")
        self.assertIn("contact_or_link", r["labels"])

    def test_provider_http_invalid_budget_fallback(self):
        r = ai_triage("غبي", env=AI_ENV,
                      opener=lambda req, timeout: FakeResponse({}, 429))
        self.assertEqual(r["fallbackReason"], "provider_http_429")
        r = ai_triage("غبي", env=AI_ENV,
                      opener=lambda req, timeout: FakeResponse(
                          {"priority": "publish_now", "labels": ["nope"]}))
        self.assertEqual(r["fallbackReason"], "invalid_response")
        called = []
        r = ai_triage("غبي", env=AI_ENV,
                      opener=lambda *a: called.append(a),
                      reserve=lambda: False)
        self.assertEqual(r["fallbackReason"], "budget_exhausted")
        self.assertEqual(called, [])


if __name__ == "__main__":
    unittest.main()
