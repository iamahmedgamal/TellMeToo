import io, os, unittest
from PIL import Image, PngImagePlugin
from server import App, Error, now, utc_day
from concurrent.futures import ThreadPoolExecutor
from avatar_store import AvatarStore, normalize_image, MAX_UPLOAD, MAX_ENCODED

def image(color="blue",size=(128,128),fmt="PNG"):
    out=io.BytesIO();im=Image.new("RGB",size,color);extra={}
    if fmt=="PNG":
        meta=PngImagePlugin.PngInfo();meta.add_text("TestSecret","synthetic-private-metadata");extra["pnginfo"]=meta
    im.save(out,fmt,**extra);return out.getvalue()
class Tests(unittest.TestCase):
    def setUp(self):
        self.app=App(":memory:",os.urandom(32));self.store=AvatarStore(self.app)
        self.owner=self.app.seed("owner","Synthetic Owner")
        self.viewer=self.app.seed("viewer","Synthetic Viewer")
        self.admin=self.app.seed("admin","Synthetic Admin","admin")
        self.child=self.app.seed("child","Synthetic Child",adult=False)
    def tearDown(self):self.app.db.close()
    def deny(self,status,fn):
        with self.assertRaises(Error) as e:fn()
        self.assertEqual(e.exception.status,status)
    def submit(self,raw=None,token=None):return self.store.submit(token or self.owner["token"],raw if raw is not None else image(),consent_public=True)["revision"]
    def approve(self,r):return self.store.decide(self.admin["token"],r,"approve")
    def photo(self,token=None):return self.store.profile_photo(token or self.viewer["token"],"owner")
    def test_real_decode_and_metadata(self):
        for fmt in ("PNG","JPEG","WEBP"):
            raw=image(fmt=fmt);res=normalize_image(raw)
            self.assertLessEqual(len(res),MAX_ENCODED)
            with Image.open(io.BytesIO(res)) as im:self.assertEqual((im.format,im.size),("WEBP",(128,128)));self.assertNotIn("exif",im.info);self.assertNotIn("TestSecret",im.info)
            self.assertNotIn(b"synthetic-private-metadata",res)
    def test_invalid_ingress(self):
        for b,status in ((b"not an image",400),(b"x"*(MAX_UPLOAD+1),413),(image(size=(128,64)),400),(image(size=(1025,1025)),400),(image(size=(2,2)),400)):
            self.deny(status,lambda:normalize_image(b))
        out=io.BytesIO();a=Image.new("RGB",(128,128),"red");b=Image.new("RGB",(128,128),"blue");a.save(out,"WEBP",save_all=True,append_images=[b],duration=100)
        self.deny(400,lambda:normalize_image(out.getvalue()))
    def test_owner_consent_auth_and_private_pending(self):
        self.deny(400,lambda:self.store.submit(self.owner["token"],image(),consent_public=False))
        self.deny(401,lambda:self.store.submit("bad",image(),consent_public=True))
        self.deny(403,lambda:self.submit(token=self.child["token"]))
        old=self.app.sign.issue("account",{"uid":self.owner["id"],"auth_time":now()-301},86400)
        self.deny(401,lambda:self.submit(token=old))
        r=self.submit();self.assertIn("pending",self.store.owner_state(self.owner["token"]))
        self.assertTrue(self.store.owner_preview(self.owner["token"],r))
        self.deny(404,lambda:self.store.owner_preview(self.viewer["token"],r))
        self.deny(404,self.photo)
        self.deny(403,lambda:self.store.review_preview(self.viewer["token"],r))
        q=self.store.review_queue(self.admin["token"]);self.assertEqual(q,[{"revision":r,"createdAt":q[0]["createdAt"]}])
        self.assertTrue(self.store.review_preview(self.admin["token"],r))
    def test_publish_replace_reject_and_revoke(self):
        first=self.submit(image("red"));self.approve(first);before=self.photo()
        second=self.submit(image("green"));self.assertEqual(self.photo(),before)
        self.store.decide(self.admin["token"],second,"reject");self.assertEqual(self.photo(),before)
        third=self.submit(image("yellow"));self.approve(third);self.assertNotEqual(self.photo(),before)
        self.deny(404,lambda:self.approve(first))
        self.deny(400,lambda:self.store.remove(self.owner["token"],confirmation="no"))
        self.store.remove(self.owner["token"],confirmation="DELETE_PROFILE_PHOTO")
        self.deny(404,self.photo);self.assertEqual(self.store.owner_state(self.owner["token"]),{})
        self.assertEqual(self.app.count("SELECT count(*) FROM avatar_lab"),0)
    def test_stale_revision_and_admin_self_review(self):
        first=self.submit();second=self.submit(image("green"));self.deny(404,lambda:self.approve(first));self.approve(second)
        r=self.submit(token=self.admin["token"]);self.deny(404,lambda:self.approve(r))
    def test_mutual_block_suspended_and_guest(self):
        self.approve(self.submit())
        self.deny(401,lambda:self.photo("bad"));self.deny(403,lambda:self.photo(self.child["token"]))
        with self.app.tx():self.app.block_principal("u:"+self.owner["id"],"u:"+self.viewer["id"],True)
        self.deny(404,self.photo)
        with self.app.tx():self.app.block_principal("u:"+self.owner["id"],"u:"+self.viewer["id"],False);self.app.db.execute("INSERT INTO blocked_principals VALUES(?)",("u:"+self.owner["id"],))
        self.deny(404,self.photo)
        # Suspended owner can exercise data rights to erase photo.
        self.store.remove(self.owner["token"],confirmation="DELETE_PROFILE_PHOTO")
        self.assertEqual(self.app.count("SELECT count(*) FROM avatar_lab"),0)
    def test_quota_bad_upload_consumes_attempt(self):
        for _ in range(3):self.deny(400,lambda:self.submit(b"invalid"))
        self.deny(429,self.submit)
        self.assertEqual(self.app.count("SELECT count(*) FROM avatar_lab"),0)
    def test_parallel_quota_and_global_limit(self):
        def attempt(i):
            try:self.submit(image("red"));return 200
            except Error as e:return e.status
        with ThreadPoolExecutor(max_workers=6) as pool:self.assertEqual(sorted(pool.map(attempt,range(6))),[200,200,200,429,429,429])
        self.assertEqual(self.app.count("SELECT count(*) FROM avatar_lab"),1)
        self.assertEqual(self.app.row("SELECT n FROM avatar_lab_global_quota")[0],3)
        with self.app.tx():self.app.db.execute("UPDATE avatar_lab_global_quota SET n=100 WHERE day=?",(utc_day(),))
        self.deny(429,lambda:self.submit(token=self.viewer["token"]))
    def test_encrypted_storage_and_account_cascade(self):
        r=self.submit();canonical=self.store.owner_preview(self.owner["token"],r)
        stored=self.app.row("SELECT blob FROM avatar_lab")[0];self.assertNotIn(canonical,stored);self.assertNotIn(b"WEBP",stored)
        with self.app.tx():self.app.delete_account(self.owner["id"],{"confirmation":"DELETE_ACCOUNT"})
        self.assertEqual(self.app.count("SELECT count(*) FROM avatar_lab"),0)
        self.assertEqual(self.app.count("SELECT count(*) FROM avatar_lab_quota"),0)
        self.assertEqual(self.app.row("SELECT n FROM avatar_lab_global_quota")[0],1)
        self.deny(404,self.photo)
if __name__=="__main__":unittest.main(verbosity=2)
