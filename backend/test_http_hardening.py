"""HTTP hardening regressions (round 4 lane C): unsupported-method 501
handling, slow-loris read deadline + bounded handler threads, and
non-string id 500s. Synthetic local fixtures only.

Standalone harness (not a TestApi subclass) so unittest discovery does
not re-run the inherited test_server suite. Run:
    python3 -B -m unittest test_http_hardening -v
"""
import json, os, socket, tempfile, threading, time, unittest
import urllib.request, urllib.error
from contextlib import contextmanager
from pathlib import Path

from server import App, serve, opaque


@contextmanager
def running(**serve_kwargs):
    tmp = tempfile.TemporaryDirectory()
    app = App(str(Path(tmp.name) / "test.db"), os.urandom(32))
    host = serve(app, **serve_kwargs)
    t = threading.Thread(
        target=lambda: host.serve_forever(poll_interval=0.01), daemon=True)
    t.start()
    try:
        yield app, host
    finally:
        host.shutdown(); host.server_close(); t.join()
        app.db.close(); tmp.cleanup()


def raw_exchange(port, payload, timeout=5):
    """Send payload, read until close/timeout, return (bytes, elapsed)."""
    started = time.monotonic()
    data = b""
    with socket.create_connection(("127.0.0.1", port), timeout=timeout) as s:
        s.settimeout(timeout)
        try:
            s.sendall(payload)
        except OSError:
            pass
        try:
            while True:
                chunk = s.recv(4096)
                if not chunk:
                    break
                data += chunk
        except OSError:
            pass
    return data, time.monotonic() - started


class HttpHardening(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.app = App(str(Path(self.tmp.name) / "test.db"), os.urandom(32))
        self.host = serve(self.app)
        self.t = threading.Thread(
            target=lambda: self.host.serve_forever(poll_interval=0.01),
            daemon=True)
        self.t.start()
        self.port = self.host.server_address[1]
        self.base = f"http://127.0.0.1:{self.port}/v1"
        self.creator = self.app.seed("creator", "صانع محتوى تجريبي")
        self.sender = self.app.seed("sender", "متابع تجريبي")

    def tearDown(self):
        self.host.shutdown(); self.host.server_close(); self.t.join()
        self.app.db.close(); self.tmp.cleanup()

    def call(self, method, path, actor=None, body=None):
        headers = {}
        if actor:
            headers["Authorization"] = "Bearer " + actor["token"]
        data = None
        if method in ("POST", "PATCH", "PUT", "DELETE"):
            data = json.dumps({} if body is None else body,
                              ensure_ascii=False).encode()
            headers["Content-Type"] = "application/json"
            headers["Idempotency-Key"] = opaque()
        req = urllib.request.Request(self.base + path, data=data,
                                     headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, r.headers, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.headers, e.read()

    def assert_json_error(self, result, status, error):
        code, headers, body = result
        self.assertEqual(code, status, body)
        self.assertEqual(headers.get_content_type(), "application/json")
        self.assertEqual(json.loads(body), {"error": error})
        self.assertNotIn(b"<html", body.lower())
        self.assertNotIn("Python", headers.get("Server", ""))
        return headers

    # --- 501 handling -------------------------------------------------
    def test_unsupported_methods_are_405_json_not_501_html(self):
        for method in ("PUT", "DELETE", "OPTIONS", "TRACE", "FOO"):
            with self.subTest(method=method):
                headers = self.assert_json_error(
                    self.call(method, "/me", self.sender),
                    405, "method_not_allowed")
                self.assertEqual(headers.get("Allow"), "GET, POST, PATCH")

    def test_head_is_405_with_no_body(self):
        code, headers, body = self.call("HEAD", "/me", self.sender)
        self.assertEqual(code, 405)
        self.assertEqual(headers.get("Allow"), "GET, POST, PATCH")
        self.assertEqual(body, b"")

    def test_malformed_request_line_is_json_not_html(self):
        data, _ = raw_exchange(self.port, b"garbage-without-spaces\r\n\r\n")
        self.assertIn(b" 400 ", data.split(b"\r\n", 1)[0])
        self.assertIn(b'{"error":"bad_request"}', data)
        self.assertNotIn(b"<html", data.lower())
        self.assertNotIn(b"Python", data)

    def test_too_many_headers_is_431_json_not_html(self):
        payload = b"GET /v1/me HTTP/1.1\r\nHost: x\r\n" + b"".join(
            b"X-Filler-%d: y\r\n" % i for i in range(150)) + b"\r\n"
        data, _ = raw_exchange(self.port, payload)
        self.assertIn(b" 431 ", data.split(b"\r\n", 1)[0])
        self.assertIn(b'{"error":"headers_too_large"}', data)
        self.assertNotIn(b"<html", data.lower())

    def test_http09_simple_request_gets_full_response_headers(self):
        data, _ = raw_exchange(self.port, b"GET /v1/profiles/creator\r\n\r\n")
        self.assertIn(b" 200 ", data.split(b"\r\n", 1)[0])
        self.assertIn(b"Cache-Control: no-store", data)
        self.assertIn(b"X-Content-Type-Options: nosniff", data)

    def test_supported_methods_still_work(self):
        code, _, body = self.call("GET", "/me", self.sender)
        self.assertEqual(code, 200)
        self.assertIn("profile", json.loads(body))

    # --- non-string ids ----------------------------------------------
    def question_body(self, **over):
        body = dict(recipientUsername="creator", text="سؤال تجريبي",
                    kind="question", visibility="private", anonymous=True,
                    consentToPublic=False)
        body.update(over)
        return body

    def test_report_non_string_target_id_is_404_not_500(self):
        # Type-confused ids mask like unknown ids (established contract).
        for bad in ([], {}, 123, None, True, ""):
            with self.subTest(targetId=bad):
                self.assert_json_error(
                    self.call("POST", "/reports", self.sender,
                              {"targetId": bad, "reason": "spam"}),
                    404, "question_not_found")

    def test_report_non_string_reason_is_400(self):
        self.assert_json_error(
            self.call("POST", "/reports", self.sender,
                      {"targetId": "x", "reason": []}),
            400, "invalid_report_reason")

    def test_question_non_string_recipient_is_404_not_500(self):
        for bad in ([], {}, 123, None, True, ""):
            with self.subTest(recipientUsername=bad):
                self.assert_json_error(
                    self.call("POST", "/questions", self.sender,
                              self.question_body(recipientUsername=bad)),
                    404, "profile_not_found")

    def test_question_non_string_event_id_never_500(self):
        for bad in ([], {}, 123, None, True, ""):
            with self.subTest(eventId=bad, visibility="public"):
                self.assert_json_error(
                    self.call("POST", "/questions", self.sender,
                              self.question_body(
                                  eventId=bad, visibility="public",
                                  consentToPublic=True)),
                    404, "event_unavailable")
            # A present-but-invalid eventId still binds private and
            # confession submissions: they can never carry an event.
            with self.subTest(eventId=bad, visibility="private"):
                self.assert_json_error(
                    self.call("POST", "/questions", self.sender,
                              self.question_body(eventId=bad)),
                    400, "private_immutable")
            with self.subTest(eventId=bad, kind="confession"):
                self.assert_json_error(
                    self.call("POST", "/questions", self.sender,
                              self.question_body(eventId=bad,
                                                 kind="confession")),
                    400, "confession_always_private")

    def test_profile_non_string_avatar_is_400(self):
        self.assert_json_error(
            self.call("PATCH", "/me/profile", self.sender,
                      {"username": "sender", "displayName": "متابع تجريبي",
                       "avatar": [], "bio": ""}),
            400, "avatar_placeholder_only")

    def test_valid_question_still_accepted_after_malformed_ids(self):
        self.call("POST", "/questions", self.sender,
                  self.question_body(eventId=[]))
        code, _, body = self.call("POST", "/questions", self.sender,
                                  self.question_body())
        self.assertEqual(code, 200, body)
        self.assertIn("id", json.loads(body))
        rows = self.app.count(
            "SELECT count(*) FROM questions WHERE event_id IS NOT NULL")
        self.assertEqual(rows, 0)


class SlowLoris(unittest.TestCase):
    DEADLINE = 0.6

    def test_idle_connection_closed_at_deadline(self):
        with running(request_deadline=self.DEADLINE) as (_, host):
            data, elapsed = raw_exchange(
                host.server_address[1], b"", timeout=4)
            self.assertEqual(data, b"")
            self.assertGreaterEqual(elapsed, self.DEADLINE * 0.8)
            self.assertLess(elapsed, 3)

    def test_slow_header_drip_cannot_extend_deadline(self):
        with running(request_deadline=self.DEADLINE) as (_, host):
            port = host.server_address[1]
            started = time.monotonic()
            with socket.create_connection(("127.0.0.1", port),
                                          timeout=4) as s:
                s.settimeout(4)
                s.sendall(b"GET /v1/me HTTP/1.1\r\nHost: x\r\nX-Drip: ")
                # Drip one byte well inside any per-recv idle window;
                # only a total deadline closes this on time.
                for _ in range(20):
                    time.sleep(0.15)
                    try:
                        s.sendall(b"a")
                    except OSError:
                        break
                    s.setblocking(False)
                    try:
                        if s.recv(4096) == b"":
                            break
                    except BlockingIOError:
                        pass
                    except OSError:
                        break
                    finally:
                        s.setblocking(True)
                        s.settimeout(4)
            elapsed = time.monotonic() - started
            self.assertLess(elapsed, 3)

    def test_slow_body_drip_gets_408_at_deadline(self):
        with running(request_deadline=self.DEADLINE) as (app, host):
            sender = app.seed("sender", "متابع تجريبي")
            body = b'{"targetId":"x","reason":"spam"}'
            payload = (
                b"POST /v1/reports HTTP/1.1\r\nHost: x\r\n"
                b"Content-Type: application/json\r\n"
                b"Content-Length: " + str(len(body)).encode() + b"\r\n"
                b"Authorization: Bearer " + sender["token"].encode() + b"\r\n"
                b"Idempotency-Key: slow-body-01\r\n\r\n" + body[:5])
            data, elapsed = raw_exchange(
                host.server_address[1], payload, timeout=4)
            self.assertIn(b" 408 ", data.split(b"\r\n", 1)[0])
            self.assertIn(b'{"error":"request_timeout"}', data)
            self.assertGreaterEqual(elapsed, self.DEADLINE * 0.8)
            self.assertLess(elapsed, 3)

    def test_normal_request_within_short_deadline_succeeds(self):
        with running(request_deadline=2) as (app, host):
            app.seed("creator", "صانع محتوى تجريبي")
            data, elapsed = raw_exchange(
                host.server_address[1],
                b"GET /v1/profiles/creator HTTP/1.1\r\nHost: x\r\n\r\n",
                timeout=4)
            self.assertIn(b" 200 ", data.split(b"\r\n", 1)[0])
            self.assertLess(elapsed, 2)

    def test_excess_connections_get_503_and_slots_recover(self):
        with running(request_deadline=5, max_connections=2) as (app, host):
            app.seed("creator", "صانع محتوى تجريبي")
            port = host.server_address[1]
            slow = [socket.create_connection(("127.0.0.1", port), timeout=4)
                    for _ in range(2)]
            try:
                for s in slow:
                    s.sendall(b"GET /v1/me HTTP/1.1\r\nHost: x\r\n")
                # Give both handler threads time to occupy their slots.
                time.sleep(0.3)
                data, elapsed = raw_exchange(
                    port,
                    b"GET /v1/profiles/creator HTTP/1.1\r\nHost: x\r\n\r\n",
                    timeout=4)
                self.assertIn(b" 503 ", data.split(b"\r\n", 1)[0])
                self.assertIn(b'{"error":"server_busy"}', data)
                self.assertLess(elapsed, 3)
            finally:
                for s in slow:
                    s.close()
            # Slots are released once the slow handlers notice the close.
            deadline = time.monotonic() + 4
            while True:
                data, _ = raw_exchange(
                    port,
                    b"GET /v1/profiles/creator HTTP/1.1\r\nHost: x\r\n\r\n",
                    timeout=4)
                if b" 200 " in data.split(b"\r\n", 1)[0]:
                    break
                self.assertLess(time.monotonic(), deadline,
                                "connection slots never recovered")
                time.sleep(0.1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
