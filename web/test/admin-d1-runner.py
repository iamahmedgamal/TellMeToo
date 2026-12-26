"""Run the exact browser admin flow against real local workerd D1; no hosted service.
Set QNA_D1_ROOT to the verified backend worker checkout with locked dependencies.
Run Vite preview before launching this runner; its loopback proxy expects port 8182.
"""
import json, os, subprocess, sys, threading, urllib.error, urllib.request
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
root=Path(os.environ["QNA_D1_ROOT"]).resolve()
proc=subprocess.Popen(["node","test/parity/bridge.mjs"],cwd=root,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
http=None
try:
    port=json.loads(proc.stdout.readline())["port"]
    def seed(username,display,role="user"):
        proc.stdin.write(json.dumps(dict(op="seed",username=username,display=display,role=role,adult=True,terms=True),ensure_ascii=False)+"\n")
        proc.stdin.flush()
        result=json.loads(proc.stdout.readline())
        assert set(result)=={"id","token"},"invalid seed response"
        return result
    fixtures={"creator":seed("lab_creator","صانع محتوى تجريبي"),"sender":seed("lab_sender","متابع تجريبي"),"admin":seed("lab_moderator","مراجع تجريبي","admin"),"actors":[seed("fixture_"+str(i),"Synthetic fixture") for i in range(22)]}
    class Proxy(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def handle_request(self):
            if not self.path.startswith("/v1/"):
                self.send_error(404);return
            length=int(self.headers.get("Content-Length","0"))
            if length>65536:
                self.send_error(413);return
            request=urllib.request.Request(f"http://127.0.0.1:{port}"+self.path,
                 data=self.rfile.read(length) if self.command!="GET" else None,
                 headers={k:v for k,v in self.headers.items() if k.lower() not in {"host","connection","accept-encoding","content-length","transfer-encoding"}},
                 method=self.command)
            try: response=urllib.request.urlopen(request,timeout=30)
            except urllib.error.HTTPError as error:response=error
            with response:
                body=response.read()
                self.send_response(response.status);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
        do_GET=do_POST=do_PATCH=handle_request
    http=ThreadingHTTPServer(("127.0.0.1",8182),Proxy)
    thread=threading.Thread(target=http.serve_forever,daemon=True);thread.start()
    child=subprocess.run(["node","test/admin-browser.mjs"],env={**os.environ,"QNA_FIXTURES":json.dumps(fixtures)})
    sys.exit(child.returncode)
finally:
    if http:http.shutdown();http.server_close()
    try:
        proc.stdin.write('{"op":"close"}\n');proc.stdin.flush();proc.stdin.close();proc.wait(timeout=30)
    except (BrokenPipeError,subprocess.TimeoutExpired):proc.kill();proc.wait()
