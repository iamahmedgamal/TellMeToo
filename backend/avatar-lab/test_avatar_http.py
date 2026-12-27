import io,json,os,threading,unittest,urllib.request,urllib.error,http.client
from PIL import Image
from server import App,serve,opaque
from http_adapter import AvatarHTTP
from avatar_store import MAX_UPLOAD,MAX_ENCODED

def photo(color="blue"):
    b=io.BytesIO();Image.new("RGB",(128,128),color).save(b,"PNG");return b.getvalue()
class HTTP(unittest.TestCase):
    def setUp(self):
        self.app=App(":memory:",os.urandom(32));self.adapter=AvatarHTTP(self.app)
        self.owner=self.app.seed("owner","Synthetic Owner");self.viewer=self.app.seed("viewer","Synthetic Viewer");self.admin=self.app.seed("admin","Synthetic Admin","admin")
        self.http=serve(self.app,avatar_lab=self.adapter);self.thread=threading.Thread(target=self.http.serve_forever,daemon=True);self.thread.start()
        self.base=f"http://127.0.0.1:{self.http.server_address[1]}/v1/lab/avatar/"
    def tearDown(self):
        self.http.shutdown();self.http.server_close();self.thread.join();self.app.db.close()
    def call(self,route,actor=None,body=None,raw=None,status=200,key=None,consent=True):
        h={}
        if actor:h["Authorization"]="Bearer "+actor["token"]
        data=None;method="GET"
        if body is not None or raw is not None:
            method="POST";data=raw if raw is not None else json.dumps(body).encode();h["Content-Type"]="image/png" if raw is not None else "application/json";h["Idempotency-Key"]=key or opaque()
            if raw is not None and consent:h["X-Avatar-Public-Consent"]="yes"
        q=urllib.request.Request(self.base+route,data,headers=h,method=method)
        try:r=urllib.request.urlopen(q,timeout=5)
        except urllib.error.HTTPError as e:r=e
        with r:
            data=r.read();self.assertEqual(r.status,status,(route,data[:200]))
            self.assertEqual(r.headers["Cache-Control"],"no-store");self.assertEqual(r.headers["X-Content-Type-Options"],"nosniff")
            return data if r.headers.get_content_type()=="image/webp" else json.loads(data)
    def submit(self,key=None,raw=None):return self.call("submit",self.owner,raw=raw or photo(),key=key)["revision"]
    def approve(self,r):return self.call("admin/decision",self.admin,{"revision":r,"decision":"approve"})
    def test_consent_auth_and_caps(self):
        self.call("submit",raw=photo(),status=401)
        self.call("submit",self.owner,raw=photo(),consent=False,status=400)
        # Send only headers: a correct server rejects announced oversized
        # payload before receiving any image bytes, avoiding BrokenPipe races.
        c=http.client.HTTPConnection("127.0.0.1",self.http.server_address[1],timeout=5)
        try:
            c.putrequest("POST","/v1/lab/avatar/submit")
            for k,v in {"Authorization":"Bearer "+self.owner["token"],"Content-Type":"image/png","Content-Length":str(MAX_UPLOAD+1),"X-Avatar-Public-Consent":"yes","Idempotency-Key":opaque()}.items():c.putheader(k,v)
            c.endheaders();res=c.getresponse();self.assertEqual(res.status,413);self.assertEqual(json.loads(res.read())["error"],"avatar_request_size")
        finally:c.close()
        self.assertEqual(self.call("state",self.owner),{})
    def test_private_pending_and_review(self):
        r=self.submit()
        self.call("profile/owner/"+r,self.viewer,status=404)
        self.call("owner/"+r,self.viewer,status=404)
        self.call("admin/preview/"+r,self.viewer,status=403)
        data=self.call("owner/"+r,self.owner);self.assertLessEqual(len(data),MAX_ENCODED)
        self.assertEqual(self.call("admin/preview/"+r,self.admin),data)
        self.approve(r);self.assertEqual(self.call("profile/owner/"+r,self.viewer),data)
        self.call("profile/owner/"+r,status=401)
    def test_replay_conflict_and_failed_attempt(self):
        key=opaque();r=self.submit(key);self.assertEqual(self.submit(key),r)
        self.call("submit",self.owner,raw=photo("red"),key=key,status=409)
        bad=opaque();self.call("submit",self.owner,raw=b"bad",key=bad,status=400)
        self.call("submit",self.owner,raw=b"bad",key=bad,status=400)
        self.assertEqual(self.app.row("SELECT n FROM avatar_lab_quota")[0],2)
        self.submit();self.call("submit",self.owner,raw=photo(),status=429)
    def test_export_remove_and_report(self):
        r=self.submit();self.approve(r)
        self.call("export",status=401);self.assertEqual(self.call("export",self.viewer),{"photos":[]})
        exported=self.call("export",self.owner);self.assertEqual(exported["photos"][0]["revision"],r);self.assertIn("base64",exported["photos"][0])
        self.assertEqual(self.call("profile/owner/meta",self.viewer),{"revision":r})
        self.call("report",self.viewer,{"username":"owner","reason":"other","revision":"f"*48},status=409)
        self.call("report",self.viewer,{"username":"owner","reason":"other","revision":r})
        self.call("report",self.viewer,{"username":"owner","reason":"other","revision":r})
        rows=self.call("admin/reports",self.admin)["items"];self.assertEqual(rows,[{"revision":r,"reason":"other","count":1}])
        self.call("admin/reports",self.viewer,status=403)
        self.assertEqual(self.call("admin/reported-preview/"+r,self.admin),self.call("profile/owner/"+r,self.viewer))
        self.call("admin/report-decision",self.admin,{"revision":r,"decision":"hide"})
        self.call("profile/owner/"+r,self.viewer,status=404)
        self.call("remove",self.owner,{"confirmation":"DELETE_PROFILE_PHOTO"})
        self.assertEqual(self.call("export",self.owner),{"photos":[]})
    def test_default_server_does_not_expose_adapter(self):
        srv=serve(self.app);t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
        old=self.base;self.base=f"http://127.0.0.1:{srv.server_address[1]}/v1/lab/avatar/"
        try:self.call("state",self.owner,status=404)
        finally:self.base=old;srv.shutdown();srv.server_close();t.join()
if __name__=="__main__":unittest.main(verbosity=2)
