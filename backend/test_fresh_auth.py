"""Fresh-auth (recent sign-in) gate: synthetic tokens only.

Sensitive actions require auth_time within FRESH_AUTH_MAX_AGE_SECONDS;
a refreshed session (current exp, old auth_time) keeps ordinary access
but must re-authenticate for export/delete/identity/privacy/admin actions.
"""
import http.client
import json
import os
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

from server import App, serve, opaque, is_fresh_auth_route, FRESH_AUTH_MAX_AGE_SECONDS


class TestFreshAuth(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.app = App(str(Path(self.tmp.name) / "test.db"), os.urandom(32))
        self.host = serve(self.app)
        self.t = threading.Thread(target=self.host.serve_forever, daemon=True)
        self.t.start()
        self.base = f"http://127.0.0.1:{self.host.server_address[1]}/v1"
        self.creator = self.app.seed("creator", "صانع محتوى تجريبي")
        self.admin = self.app.seed("moderator", "مراجع تجريبي", "admin")

    def tearDown(self):
        self.host.shutdown(); self.host.server_close(); self.t.join()
        self.app.db.close(); self.tmp.cleanup()

    def call(self, method, path, token, body=None, status=200):
        headers = {"Authorization": "Bearer " + token}
        data = None
        if method in ("POST", "PATCH"):
            data = json.dumps(body or {}, ensure_ascii=False).encode()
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

    def token(self, actor, auth_time):
        claims = {"uid": actor["id"]}
        if auth_time is not None:
            claims["auth_time"] = auth_time
        return self.app.sign.issue("account", claims, 3600)

    def test_route_set_is_exactly_the_sensitive_actions(self):
        self.assertEqual(FRESH_AUTH_MAX_AGE_SECONDS, 300)
        for method, path in [("GET", "/v1/me/export"), ("POST", "/v1/me/delete"),
                             ("PATCH", "/v1/me/profile"), ("PATCH", "/v1/me/settings"),
                             ("PATCH", "/v1/me/safety"), ("PATCH", "/v1/admin/config"),
                             ("POST", "/v1/admin/reports/case-1/decision")]:
            self.assertTrue(is_fresh_auth_route(method, path), (method, path))
        for method, path in [("GET", "/v1/me"), ("GET", "/v1/inbox"),
                             ("GET", "/v1/admin/reports"), ("POST", "/v1/questions"),
                             ("POST", "/v1/questions/q1/delete"),
                             ("POST", "/v1/admin/reports/decision")]:
            self.assertFalse(is_fresh_auth_route(method, path), (method, path))

    def test_stale_auth_time_blocks_sensitive_but_not_ordinary(self):
        stale = self.token(self.creator, int(time.time()) - 3600)
        self.call("GET", "/me", stale)  # refreshed session still works
        for method, path, body in [
                ("GET", "/me/export", None),
                ("POST", "/me/delete", {"confirmation": "DELETE_ACCOUNT"}),
                ("PATCH", "/me/settings", {"allowGuest": True}),
                ("PATCH", "/me/safety", {"hiddenWords": []}),
                ("PATCH", "/me/profile", {"username": "creator",
                                           "displayName": "صانع محتوى تجريبي",
                                           "avatar": "initials", "bio": ""})]:
            out = self.call(method, path, stale, body, status=401)
            self.assertEqual(out, {"error": "fresh_auth_required"}, path)
        # Nothing mutated and the account was not deleted.
        me = self.call("GET", "/me", self.creator["token"])
        self.assertFalse(me["settings"]["allowGuest"])

    def test_missing_malformed_and_future_auth_time_fail_closed(self):
        now = int(time.time())
        for auth_time in (None, "recent", now + 310, now - 310, True):
            out = self.call("GET", "/me/export", self.token(self.creator, auth_time), status=401)
            self.assertEqual(out, {"error": "fresh_auth_required"}, auth_time)
        # Inside the window passes.
        self.call("GET", "/me/export", self.token(self.creator, now - 290))

    def test_admin_action_requires_fresh_auth_before_role_use(self):
        stale_admin = self.token(self.admin, int(time.time()) - 3600)
        out = self.call("PATCH", "/admin/config", stale_admin,
                        {"guestsPaused": True}, status=401)
        self.assertEqual(out, {"error": "fresh_auth_required"})
        self.call("PATCH", "/admin/config", self.admin["token"], {"guestsPaused": True})


if __name__ == "__main__":
    unittest.main()
