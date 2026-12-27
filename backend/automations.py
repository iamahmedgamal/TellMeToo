"""Scheduled automations entrypoint for the Python backend (mirror of the
Worker ``scheduled()`` handler in ``worker-d1/worker.mjs``).

Ahmed architecture (2026-12-27): work runs as automations/APIs, not agents at
request time; if Muse disappears the app and its automations keep running.
Run this from cron / a systemd timer / any scheduler, e.g. hourly:

    TELLMETOO_AUTOMATIONS=explicit-lab QNA_LAB_KEY=<server secret> \
        python3 backend/automations.py --db /path/to/lab.sqlite3

Jobs (all idempotent, bounded-batch, isolated so one failure never blocks the
others): health/self-check, retention sweep, stale guest/token cleanup,
AI/rule triage of the moderation backlog (priority + labels for a HUMAN only;
never publishes, closes or changes visibility), moderation queue ageing
escalation, and one audit counter row per real run (no text, no ids).
``--dry-run`` counts only: no writes and no provider quota spent.
Fail-closed: without ``TELLMETOO_AUTOMATIONS=explicit-lab`` nothing runs.
This is a synthetic lab, not a launch; see docs/AUTOMATIONS-AI.md.
"""
import argparse
import json
import os
import sqlite3
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ai_triage import ai_triage, rule_triage, _result  # noqa: E402
from env_config import (ConfigError, parse_bool, parse_int,  # noqa: E402
                        parse_lab_key, require_lab_environment)

RETENTION_SECONDS = 7 * 86400


def _arg_int(value, lo, hi, variable):
    if isinstance(value, bool) or not isinstance(value, int) \
            or not lo <= value <= hi:
        raise ConfigError("integer_out_of_range", variable)
    return value


def _count(db, sql, *p):
    return db.execute(sql, p).fetchone()[0]


def _has_table(db, name):
    return bool(_count(db, "SELECT count(*) FROM sqlite_master "
                           "WHERE type='table' AND name=?", name))


def run_automations(db, env=None, dry_run=False, now=None, unbox=None,
                    opener=None, batch=None, ai_batch=None):
    """Run one scheduled tick against an open sqlite3 connection.

    ``unbox(body_bytes, aad) -> str`` decrypts question bodies for triage;
    when omitted the CLI builds it from ``QNA_LAB_KEY`` via server.Cipher.
    Returns the summary dict (also printed by the CLI as JSON).
    """
    env = os.environ if env is None else env
    t = int(time.time()) if now is None else now
    summary = {
        "ok": False, "skipped": None, "dryRun": dry_run, "configErrors": [],
        "retention": {"idem": 0, "receipts": 0, "guestTokens": 0,
                      "usage": 0, "syntheticTokens": 0,
                      "closedCasesAnonymized": 0, "audit": 0,
                      "rejectedQuestions": 0},
        "escalatedAged": 0, "overdueHigh": 0, "overdueHighAfterAgeing": 0,
        "intakePausedByAgeing": False, "intakePauseWouldTrigger": False,
        "ai": {"candidates": 0, "reviewed": 0, "escalated": 0, "crisis": 0,
               "spam": 0, "providerCalls": 0, "fallbacks": 0,
               "skippedPrivate": 0, "errors": 0},
        "health": None, "jobErrors": [],
    }
    if env.get("TELLMETOO_AUTOMATIONS") != "explicit-lab":
        summary["skipped"] = "gate_closed"
        return summary
    # Fail-closed config: a present-but-malformed knob stops the whole tick
    # before any write, instead of silently clamping to a wider limit.
    # Variable names only in the summary; values (which may be secrets in
    # neighbouring variables) are never echoed.
    try:
        require_lab_environment(env)
        dry_run = dry_run or parse_bool(env, "TELLMETOO_CRON_DRY_RUN")
        batch = (_arg_int(batch, 1, 500, "TELLMETOO_CRON_BATCH")
                 if batch is not None else
                 parse_int(env, "TELLMETOO_CRON_BATCH", 200, 1, 500))
        # Mirror of the Worker cap: 10/tick keeps one Cron invocation inside
        # the Workers Free 50-subrequest limit (~11 fixed queries + <=3/case).
        ai_batch = (_arg_int(ai_batch, 0, 10, "TELLMETOO_CRON_AI_BATCH")
                    if ai_batch is not None else
                    parse_int(env, "TELLMETOO_CRON_AI_BATCH", 10, 0, 10))
        escalate_after = parse_int(
            env, "TELLMETOO_CRON_ESCALATE_AFTER_SECONDS", 86400, 3600, 7 * 86400)
        overdue_after = parse_int(
            env, "TELLMETOO_CRON_OVERDUE_HIGH_SECONDS", 14400, 900, 7 * 86400)
        closed_case_days = parse_int(
            env, "TELLMETOO_CRON_CLOSED_CASE_RETENTION_DAYS", 90, 30, 365)
        rejected_days = parse_int(
            env, "TELLMETOO_CRON_REJECTED_QUESTION_RETENTION_DAYS", 30, 7, 365)
        # 0 disables the ageing intake pause explicitly; absent keeps the
        # fail-closed default so an unreviewed high-priority backlog stops
        # growing instead of silently outrunning human moderation.
        pause_threshold = parse_int(
            env, "TELLMETOO_CRON_PAUSE_INTAKE_OVERDUE_HIGH", 20, 0, 1000)
    except ConfigError as exc:
        summary["skipped"] = "invalid_config"
        summary["configErrors"] = [f"{exc.code}:{exc.variable}"]
        return summary
    summary["dryRun"] = dry_run

    def job(name, fn):
        try:
            fn()
        except Exception:
            summary["jobErrors"].append(name)

    def health():
        cfg = db.execute("SELECT intake_paused,guests_paused,"
                         "publication_paused FROM config WHERE id=1").fetchone()
        open_cases, high_cases, oldest = db.execute(
            "SELECT count(*),coalesce(sum(priority='high'),0),min(created) "
            "FROM cases WHERE status='open'").fetchone()
        summary["health"] = {
            "configPresent": cfg is not None,
            "intakePaused": bool(cfg and cfg[0]),
            "guestsPaused": bool(cfg and cfg[1]),
            "publicationPaused": bool(cfg and cfg[2]),
            "openCases": open_cases, "highCases": high_cases,
            "oldestOpenAgeSeconds": None if oldest is None
            else max(0, t - oldest),
        }
        summary["overdueHigh"] = _count(
            db, "SELECT count(*) FROM cases WHERE status='open' "
                "AND priority='high' AND created<?", t - overdue_after)
        oldest_high = db.execute(
            "SELECT min(created) FROM cases WHERE status='open' "
            "AND priority='high'").fetchone()[0]
        summary["health"]["oldestHighAgeSeconds"] = (
            None if oldest_high is None else max(0, t - oldest_high))
    job("health", health)

    # Retention + stale guest/token cleanup; same periods as
    # server.App.purge_expired. Cases/audit/blocks are safety records with
    # no lab retention period yet and are deliberately not swept.
    sweeps = [("idem", "idem", "created<?", t - RETENTION_SECONDS),
              ("receipts", "receipts", "expires<=?", t),
              ("guestTokens", "used_guest_tokens", "expires<=?", t),
              ("usage", "usage", "day<?", t // 86400 - 7),
              ("syntheticTokens", "synthetic_tokens", "expires<=?", t)]
    for name, table, where, param in sweeps:
        def sweep(name=name, table=table, where=where, param=param):
            if not _has_table(db, table):
                return
            if dry_run:
                summary["retention"][name] = _count(
                    db, f"SELECT count(*) FROM (SELECT 1 FROM {table} "
                        f"WHERE {where} LIMIT ?)", param, batch)
            else:
                cur = db.execute(
                    f"DELETE FROM {table} WHERE rowid IN "
                    f"(SELECT rowid FROM {table} WHERE {where} LIMIT ?)",
                    (param, batch))
                summary["retention"][name] = cur.rowcount
        job("retention_" + name, sweep)

    def retention_long_lived():
        # Safety records are not kept forever either.  Closed cases keep
        # kind/reason/decision aggregates but lose target+reviewer after the
        # retention window; audit rows expire on the same window; rejected/
        # hidden question bodies (incl. recipient-filtered private text) are
        # deleted once no open case still needs them as evidence.  Open
        # cases, blocks and username tombstones are never swept here.
        cutoff = t - closed_case_days * 86400
        if dry_run:
            summary["retention"]["closedCasesAnonymized"] = _count(
                db, "SELECT count(*) FROM (SELECT 1 FROM cases WHERE "
                    "status='closed' AND created<? "
                    "AND target_id<>'retention_expired' LIMIT ?)",
                cutoff, batch)
            summary["retention"]["audit"] = _count(
                db, "SELECT count(*) FROM (SELECT 1 FROM audit "
                    "WHERE created<? LIMIT ?)", cutoff, batch)
        else:
            ids = [r[0] for r in db.execute(
                "SELECT id FROM cases WHERE status='closed' AND created<? "
                "AND target_id<>'retention_expired' ORDER BY created ASC "
                "LIMIT ?", (cutoff, batch))]
            if ids:
                marks = ",".join("?" * len(ids))
                db.execute(f"DELETE FROM report_keys WHERE case_id IN ({marks})",
                           ids)
                cur = db.execute(
                    "UPDATE cases SET target_id='retention_expired',"
                    f"reviewer=NULL WHERE id IN ({marks})", ids)
                summary["retention"]["closedCasesAnonymized"] = cur.rowcount
            cur = db.execute(
                "DELETE FROM audit WHERE seq IN (SELECT seq FROM audit "
                "WHERE created<? ORDER BY created ASC LIMIT ?)",
                (cutoff, batch))
            summary["retention"]["audit"] = cur.rowcount
        qcutoff = t - rejected_days * 86400
        where = ("status IN ('rejected','hidden') AND created<? AND NOT EXISTS "
                 "(SELECT 1 FROM cases c WHERE c.target_id=questions.id "
                 "AND c.status='open')")
        if dry_run:
            summary["retention"]["rejectedQuestions"] = _count(
                db, f"SELECT count(*) FROM (SELECT 1 FROM questions "
                    f"WHERE {where} LIMIT ?)", qcutoff, batch)
            return
        ids = [r[0] for r in db.execute(
            f"SELECT id FROM questions WHERE {where} "
            "ORDER BY created ASC LIMIT ?", (qcutoff, batch))]
        if not ids:
            return
        marks = ",".join("?" * len(ids))
        db.execute(f"UPDATE events SET selected=NULL WHERE selected IN ({marks})",
                   ids)
        for table, col in (("reactions", "qid"), ("receipts", "qid"),
                           ("report_keys", "target_id")):
            if _has_table(db, table):
                db.execute(f"DELETE FROM {table} WHERE {col} IN ({marks})", ids)
        db.execute("UPDATE cases SET target_id='retention_expired',"
                   f"reviewer=NULL WHERE status='closed' "
                   f"AND target_id IN ({marks})", ids)
        cur = db.execute(f"DELETE FROM questions WHERE id IN ({marks})", ids)
        summary["retention"]["rejectedQuestions"] = cur.rowcount
    job("retention_long_lived", retention_long_lived)

    def ai_backlog():
        if not ai_batch:
            return
        rows = db.execute(
            "SELECT c.id,q.id,q.body,q.visibility FROM cases c "
            "JOIN questions q ON q.id=c.target_id "
            "WHERE c.status='open' AND c.priority='normal' AND c.kind IN "
            "('screen','publication','event_publication','report') "
            "ORDER BY c.created ASC LIMIT ?", (ai_batch,)).fetchall()
        summary["ai"]["candidates"] = len(rows)
        if dry_run or not rows:
            return  # dry-run never spends provider quota
        if unbox is None:
            summary["ai"]["errors"] += len(rows)
            return
        try:
            daily_limit = parse_int(env, "AI_TRIAGE_DAILY_LIMIT", 200, 1, 1000)
            include_private = parse_bool(env, "AI_TRIAGE_INCLUDE_PRIVATE")
        except ConfigError:
            # Malformed AI knobs disable provider calls for this tick;
            # retention/ageing jobs above/below are unaffected.
            summary["ai"]["errors"] += len(rows)
            return
        day = t // 86400

        def reserve():
            cur = db.execute(
                "INSERT INTO usage(day,actor,bucket,amount) "
                "VALUES(?,'automation','ai_triage',1) "
                "ON CONFLICT(day,actor,bucket) DO UPDATE "
                "SET amount=amount+1 WHERE amount<?", (day, daily_limit))
            if cur.rowcount > 0:
                summary["ai"]["providerCalls"] += 1
                return True
            return False

        for case_id, qid, body, visibility in rows:
            try:
                text = unbox(body, "question:" + qid)
                external = visibility != "private" or include_private
                if not external:
                    summary["ai"]["skippedPrivate"] += 1
                    result = _result(rule_triage(text),
                                     fallback="private_rules_only")
                else:
                    result = ai_triage(text, env=env, opener=opener,
                                       reserve=reserve)
                summary["ai"]["reviewed"] += 1
                if result["fallbackReason"]:
                    summary["ai"]["fallbacks"] += 1
                if result["crisis"]:
                    summary["ai"]["crisis"] += 1
                if "spam" in result["labels"]:
                    summary["ai"]["spam"] += 1
                if result["priority"] == "high":
                    cur = db.execute(
                        "UPDATE cases SET priority='high' WHERE id=? "
                        "AND status='open' AND priority='normal'", (case_id,))
                    summary["ai"]["escalated"] += cur.rowcount
            except Exception:
                summary["ai"]["errors"] += 1
    job("ai_triage", ai_backlog)

    def ageing():
        if dry_run:
            summary["escalatedAged"] = _count(
                db, "SELECT count(*) FROM (SELECT 1 FROM cases WHERE "
                    "status='open' AND priority='normal' AND created<? "
                    "LIMIT ?)", t - escalate_after, batch)
        else:
            cur = db.execute(
                "UPDATE cases SET priority='high' WHERE id IN "
                "(SELECT id FROM cases WHERE status='open' "
                "AND priority='normal' AND created<? "
                "ORDER BY created ASC LIMIT ?)", (t - escalate_after, batch))
            summary["escalatedAged"] = cur.rowcount
    job("ageing_escalation", ageing)

    def ageing_intake_pause():
        summary["overdueHighAfterAgeing"] = _count(
            db, "SELECT count(*) FROM cases WHERE status='open' "
                "AND priority='high' AND created<?", t - overdue_after)
        if not pause_threshold or \
                summary["overdueHighAfterAgeing"] < pause_threshold:
            return
        summary["intakePauseWouldTrigger"] = True
        if dry_run:
            return
        cur = db.execute(
            "UPDATE config SET intake_paused=1 WHERE id=1 AND intake_paused=0")
        if cur.rowcount:
            summary["intakePausedByAgeing"] = True
            db.execute("INSERT INTO audit(actor,action,target,created) "
                       "VALUES('automation','intake_paused_ageing','policy',?)",
                       (t,))
    job("ageing_intake_pause", ageing_intake_pause)

    summary["ok"] = not summary["jobErrors"]
    if not dry_run:
        def audit():
            target = (
                f"cron:v1:ret={sum(summary['retention'].values())},"
                f"aged={summary['escalatedAged']},"
                f"aiEsc={summary['ai']['escalated']},"
                f"crisis={summary['ai']['crisis']},"
                f"open={(summary['health'] or {}).get('openCases', -1)},"
                f"high={(summary['health'] or {}).get('highCases', -1)},"
                f"overdue={summary['overdueHigh']},"
                f"err={len(summary['jobErrors'])}")[:200]
            db.execute("INSERT INTO audit(actor,action,target,created) "
                       "VALUES('automation','cron_run',?,?)", (target, t))
        job("audit", audit)
        summary["ok"] = not summary["jobErrors"]
    return summary


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--db", required=True, help="sqlite db path (lab only)")
    p.add_argument("--dry-run", action="store_true",
                   help="count only; no writes, no provider quota")
    a = p.parse_args(argv)
    if os.environ.get("TELLMETOO_AUTOMATIONS") != "explicit-lab":
        print(json.dumps({"skipped": "gate_closed",
                          "hint": "set TELLMETOO_AUTOMATIONS=explicit-lab"}))
        return 2
    try:
        require_lab_environment(os.environ)
        key = parse_lab_key(os.environ)
    except ConfigError as exc:
        print(json.dumps({"skipped": "invalid_config",
                          "error": f"{exc.code}:{exc.variable}"}))
        return 2
    # Never create a fresh empty database by typo: the lab DB must exist.
    if a.db == ":memory:" or not os.path.isfile(a.db):
        print(json.dumps({"skipped": "invalid_config",
                          "error": "db_not_found:--db"}))
        return 2
    try:
        from server import Cipher
        unbox = Cipher(key).unbox
    except Exception:
        print(json.dumps({"skipped": "invalid_config",
                          "error": "crypto_unavailable:QNA_LAB_KEY"}))
        return 2
    db = sqlite3.connect(a.db, isolation_level=None)
    try:
        db.execute("BEGIN IMMEDIATE")
        summary = run_automations(db, dry_run=a.dry_run, unbox=unbox)
        db.execute("ROLLBACK" if summary["dryRun"] else "COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise
    finally:
        db.close()
    print(json.dumps(summary, ensure_ascii=False))
    return 0 if summary["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
