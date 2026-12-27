"""Lane D: env validation fail-closed, prod/lab separation, secrets,
retention/deletion and moderation-ageing automation. Synthetic only."""
import json
import os
import secrets
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from ai_triage import _SafeRedirectHandler, ai_triage
from automations import main as automations_main, run_automations
from env_config import (ConfigError, parse_bool, parse_int, parse_lab_key,
                        require_lab_environment, validate_ai_env,
                        validate_provider_url)
from server import App, Error, main as server_main

NOW = 1_800_000_000
ENV = {"TELLMETOO_AUTOMATIONS": "explicit-lab"}
GOOD_KEY = secrets.token_hex(32)
AI_ENV = {"AI_TRIAGE_ENABLED": "1", "AI_TRIAGE_API_KEY": "secret-test",
          "AI_TRIAGE_URL": "https://provider.example/v1/chat",
          "AI_TRIAGE_MODEL": "free-model"}


def seeded():
    db = sqlite3.connect(":memory:", isolation_level=None)
    db.executescript((Path(__file__).parent / "schema.sql").read_text())
    db.execute("INSERT INTO accounts VALUES('u1','user',1,1,1)")
    return db


class EnvConfigTest(unittest.TestCase):
    def test_lab_environment_separation(self):
        require_lab_environment({})
        require_lab_environment({"TELLMETOO_ENV": "lab"}, explicit=True)
        for bad in ("prod", "production", "staging", "LAB", " lab", ""):
            with self.assertRaises(ConfigError):
                require_lab_environment({"TELLMETOO_ENV": bad})
        with self.assertRaises(ConfigError) as ctx:
            require_lab_environment({}, explicit=True)
        self.assertEqual(ctx.exception.code, "lab_environment_required")

    def test_lab_key_shape_and_weakness_never_echoed(self):
        self.assertEqual(len(parse_lab_key({"QNA_LAB_KEY": GOOD_KEY})), 32)
        for bad in (None, "", "zz" * 32, "ab" * 16, "00" * 32, "aa" * 32,
                    bytes(range(32)).hex(), GOOD_KEY + "00",
                    " " + GOOD_KEY):
            env = {} if bad is None else {"QNA_LAB_KEY": bad}
            with self.assertRaises(ConfigError) as ctx:
                parse_lab_key(env)
            if bad:
                self.assertNotIn(bad, str(ctx.exception))

    def test_bool_int_malformed_not_clamped(self):
        self.assertTrue(parse_bool({"X": "1"}, "X"))
        self.assertFalse(parse_bool({}, "X"))
        for bad in ("true", "yes", "2", ""):
            with self.assertRaises(ConfigError):
                parse_bool({"X": bad}, "X")
        self.assertEqual(parse_int({"X": "20"}, "X", 1, 0, 100), 20)
        for bad in ("20x", "1.5", "", "99999999999"):
            with self.assertRaises(ConfigError):
                parse_int({"X": bad}, "X", 1, 0, 100)
        with self.assertRaises(ConfigError):  # out of range, not clamped
            parse_int({"X": "101"}, "X", 1, 0, 100)

    def test_provider_url_public_https_only(self):
        validate_provider_url("https://provider.example/v1/chat")
        validate_provider_url("https://8.8.8.8/v1")
        for bad in ("http://provider.example/v1",
                    "https://user:pw@provider.example/v1",
                    "https://provider.example/v1#frag",
                    "https://localhost/v1", "https://api.localhost/v1",
                    "https://host.local/v1", "https://host.internal/v1",
                    "https://127.0.0.1/v1", "https://10.0.0.5/v1",
                    "https://192.168.1.1/v1", "https://169.254.169.254/",
                    "https://[::1]/v1", "https://intranet/v1",
                    "https://provider.example:99999/v1"):
            with self.assertRaises(ConfigError, msg=bad):
                validate_provider_url(bad)

    def test_ai_env_validation(self):
        self.assertEqual(validate_ai_env({}), (False, None, None, None))
        self.assertTrue(validate_ai_env(AI_ENV)[0])
        for env in ({**AI_ENV, "AI_TRIAGE_ENABLED": "yes"},
                    {**AI_ENV, "AI_TRIAGE_API_KEY": "has space in it"},
                    {**AI_ENV, "AI_TRIAGE_MODEL": "bad model"},
                    {**AI_ENV, "AI_TRIAGE_TIMEOUT_MS": "99999"},
                    {**AI_ENV, "AI_TRIAGE_INCLUDE_PRIVATE": "maybe"}):
            with self.assertRaises(ConfigError):
                validate_ai_env(env)

    def test_ai_triage_bad_config_falls_back_without_call(self):
        called = []
        for env, reason in (
                ({**AI_ENV, "AI_TRIAGE_URL": "https://127.0.0.1/v1"},
                 "ai_bad_url"),
                ({**AI_ENV, "AI_TRIAGE_ENABLED": "yes"}, "ai_bad_config"),
                ({**AI_ENV, "AI_TRIAGE_API_KEY": "x"}, "ai_bad_config")):
            r = ai_triage("غبي", env=env,
                          opener=lambda *a: called.append(a))
            self.assertEqual(r["fallbackReason"], reason)
            self.assertFalse(r["autoPublish"])
        self.assertEqual(called, [])

    def test_ai_redirect_to_private_refused(self):
        handler = _SafeRedirectHandler()
        req = mock.Mock()
        self.assertIsNone(handler.redirect_request(
            req, None, 302, "Found", {}, "https://127.0.0.1/admin"))
        self.assertIsNone(handler.redirect_request(
            req, None, 302, "Found", {}, "http://provider.example/v1"))


class ServerCliTest(unittest.TestCase):
    def test_cli_refuses_before_creating_db(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = str(Path(tmp) / "lab.db")
            for env in ({}, {"TELLMETOO_ENV": "production",
                             "QNA_LAB_KEY": GOOD_KEY},
                        {"TELLMETOO_ENV": "lab", "QNA_LAB_KEY": "00" * 32},
                        {"TELLMETOO_ENV": "lab"}):
                self.assertEqual(server_main(["--db", db], env=env), 2)
                self.assertFalse(Path(db).exists())
            # Fixtures against a file DB refused before creation too.
            env = {"TELLMETOO_ENV": "lab", "QNA_LAB_KEY": GOOD_KEY}
            self.assertEqual(
                server_main(["--db", db, "--fixtures"], env=env), 2)
            self.assertFalse(Path(db).exists())
            self.assertEqual(
                server_main(["--port", "70000"], env=env), 2)

    def test_app_rejects_weak_key_directly(self):
        with self.assertRaises(Error):
            App(":memory:", b"\x00" * 32)
        App(":memory:", os.urandom(32)).db.close()


class AutomationsHardeningTest(unittest.TestCase):
    def test_invalid_config_no_writes(self):
        db = seeded()
        db.execute("INSERT INTO idem VALUES('a','r','k','d',x'00',?)",
                   (NOW - 30 * 86400,))
        for env in ({**ENV, "TELLMETOO_ENV": "production"},
                    {**ENV, "TELLMETOO_CRON_BATCH": "99999"},
                    {**ENV, "TELLMETOO_CRON_DRY_RUN": "yes"},
                    {**ENV, "TELLMETOO_CRON_PAUSE_INTAKE_OVERDUE_HIGH": "-1"}):
            s = run_automations(db, env=env, now=NOW, ai_batch=0)
            self.assertEqual(s["skipped"], "invalid_config")
            self.assertTrue(s["configErrors"])
            self.assertEqual(db.execute(
                "SELECT count(*) FROM idem").fetchone()[0], 1)
            self.assertEqual(db.execute(
                "SELECT count(*) FROM audit").fetchone()[0], 0)

    def test_retention_closed_case_audit_rejected_question(self):
        db = seeded()
        old = NOW - 100 * 86400
        db.execute("INSERT INTO questions(id,recipient,sender,body,kind,"
                   "visibility,anonymous,public_consent,status,moderation,"
                   "created) VALUES('q-old','u1','g:x',x'01','question',"
                   "'private',1,0,'rejected','rejected',?)", (old,))
        db.execute("INSERT INTO questions(id,recipient,sender,body,kind,"
                   "visibility,anonymous,public_consent,status,moderation,"
                   "created) VALUES('q-evidence','u1','g:x',x'01','question',"
                   "'private',1,0,'hidden','rejected',?)", (old,))
        db.execute("INSERT INTO cases(id,kind,target_id,reason,priority,"
                   "status,created,reviewer,decision) VALUES('c-closed',"
                   "'report','q-old','spam','normal','closed',?,'u9','reject')",
                   (old,))
        db.execute("INSERT INTO cases(id,kind,target_id,reason,priority,"
                   "status,created) VALUES('c-open','report','q-evidence',"
                   "'threat','high','open',?)", (old,))
        db.execute("INSERT INTO report_keys VALUES('u1','q-old','c-closed')")
        db.execute("INSERT INTO audit(actor,action,target,created) "
                   "VALUES('u:u9','moderation_reject','c-closed',?)", (old,))
        s = run_automations(db, env=ENV, now=NOW, ai_batch=0)
        self.assertTrue(s["ok"], s)
        self.assertEqual(s["retention"]["closedCasesAnonymized"], 1)
        self.assertEqual(s["retention"]["audit"], 1)
        self.assertEqual(s["retention"]["rejectedQuestions"], 1)
        row = db.execute("SELECT target_id,reviewer FROM cases "
                         "WHERE id='c-closed'").fetchone()
        self.assertEqual(row, ("retention_expired", None))
        self.assertEqual(db.execute(
            "SELECT count(*) FROM report_keys").fetchone()[0], 0)
        ids = {r[0] for r in db.execute("SELECT id FROM questions")}
        self.assertEqual(ids, {"q-evidence"})  # open-case evidence kept
        # Idempotent second tick.
        s = run_automations(db, env=ENV, now=NOW, ai_batch=0)
        self.assertEqual(s["retention"]["closedCasesAnonymized"], 0)
        self.assertEqual(s["retention"]["rejectedQuestions"], 0)

    def test_ageing_pauses_intake_at_threshold(self):
        db = seeded()
        for i in range(3):
            db.execute("INSERT INTO cases(id,kind,target_id,reason,priority,"
                       "status,created) VALUES(?,'screen',?,'x','high',"
                       "'open',?)", (f"c{i}", f"q{i}", NOW - 20000))
        env = {**ENV, "TELLMETOO_CRON_PAUSE_INTAKE_OVERDUE_HIGH": "3"}
        s = run_automations(db, env=env, now=NOW, ai_batch=0, dry_run=True)
        self.assertTrue(s["intakePauseWouldTrigger"])
        self.assertFalse(s["intakePausedByAgeing"])
        self.assertEqual(db.execute(
            "SELECT intake_paused FROM config").fetchone()[0], 0)
        s = run_automations(db, env=env, now=NOW, ai_batch=0)
        self.assertTrue(s["intakePausedByAgeing"])
        self.assertEqual(db.execute(
            "SELECT intake_paused FROM config").fetchone()[0], 1)
        self.assertEqual(db.execute(
            "SELECT count(*) FROM audit WHERE "
            "action='intake_paused_ageing'").fetchone()[0], 1)
        # Already paused: no duplicate audit, cases never auto-decided.
        s = run_automations(db, env=env, now=NOW, ai_batch=0)
        self.assertFalse(s["intakePausedByAgeing"])
        self.assertEqual(db.execute(
            "SELECT count(*) FROM cases WHERE status='closed'"
        ).fetchone()[0], 0)

    def test_cli_refuses_missing_db_and_bad_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            missing = str(Path(tmp) / "nope.db")
            env = {"TELLMETOO_AUTOMATIONS": "explicit-lab",
                   "QNA_LAB_KEY": GOOD_KEY}
            with mock.patch.dict(os.environ, env, clear=True):
                self.assertEqual(automations_main(["--db", missing]), 2)
            self.assertFalse(Path(missing).exists())
            real = Path(tmp) / "lab.db"
            sqlite3.connect(real).close()
            with mock.patch.dict(os.environ,
                                 {**env, "QNA_LAB_KEY": "aa" * 32},
                                 clear=True):
                self.assertEqual(automations_main(["--db", str(real)]), 2)
            with mock.patch.dict(os.environ,
                                 {**env, "TELLMETOO_ENV": "production"},
                                 clear=True):
                self.assertEqual(automations_main(["--db", str(real)]), 2)


if __name__ == "__main__":
    unittest.main()
