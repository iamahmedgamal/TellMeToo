import io, sqlite3, unittest
from PIL import Image
from avatar import AvatarStore, AvatarError, SCHEMA, sanitize, MAX_BYTES

def fixture(color="#2748CF"):
    # Synthetic abstract test pattern, not a person, no face or user data.
    im=Image.new("RGB",(320,240),color);o=io.BytesIO()
    exif=Image.Exif();exif[0x010E]="synthetic metadata must not survive"
    im.save(o,"JPEG",exif=exif)
    return o.getvalue()

class AvatarTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:",isolation_level=None)
        self.db.executescript(SCHEMA)
        self.db.executemany("INSERT INTO accounts VALUES(?,1)",[("mock-a",),("mock-b",),("mock-mod",)])
        self.store=AvatarStore(self.db,enabled=True,day=lambda:"fixture-day")
    def tearDown(self):self.db.close()
    def submit(self,uid="mock-a",key="fixture-key-1",data=None):
        return self.store.submit(uid,data or fixture(),"image/jpeg",public_consent=True,key=key)
    def approve(self,uid,revision,approve=True):
        self.store.review("mock-mod",server_role="moderator",target_uid=uid,revision=revision,approve=approve)
    def test_disabled(self):
        with self.assertRaisesRegex(AvatarError,"disabled"):AvatarStore(self.db).submit("mock-a",fixture(),"image/jpeg",public_consent=True,key="fixture-key-1")
    def test_unknown_uid(self):
        with self.assertRaisesRegex(AvatarError,"unavailable"):self.submit("unknown")
    def test_explicit_public_consent(self):
        with self.assertRaisesRegex(AvatarError,"public_consent"):self.store.submit("mock-a",fixture(),"image/jpeg",key="fixture-key-1")
    def test_metadata_and_size(self):
        result=sanitize(fixture(),"image/jpeg");im=Image.open(io.BytesIO(result));self.assertEqual(im.size,(192,192));self.assertFalse(im.getexif());self.assertNotIn(b"synthetic metadata",result);self.assertLess(len(result),65536)
    def test_bad_bytes(self):
        with self.assertRaisesRegex(AvatarError,"invalid_image"):sanitize(b"bad","image/jpeg")
    def test_mismatch_type(self):
        with self.assertRaises(AvatarError):sanitize(fixture(),"image/png")
    def test_oversize(self):
        with self.assertRaisesRegex(AvatarError,"invalid_size"):sanitize(b"x"*(MAX_BYTES+1),"image/jpeg")
    def test_pending_private(self):
        self.submit();self.assertIsNone(self.store.get_public("mock-a",server_visibility_allowed=True))
    def test_visibility(self):
        r=self.submit();self.approve("mock-a",r)
        with self.assertRaisesRegex(AvatarError,"unavailable"):self.store.get_public("mock-a",server_visibility_allowed=False)
    def test_role_gate(self):
        r=self.submit()
        with self.assertRaisesRegex(AvatarError,"forbidden"):self.store.review("mock-b",server_role="member",target_uid="mock-a",revision=r,approve=True)
    def test_cross_account_and_stale_review(self):
        r=self.submit()
        with self.assertRaisesRegex(AvatarError,"stale_or_missing"):self.approve("mock-b",r)
        self.assertIsNone(self.store.get_public("mock-b",server_visibility_allowed=True))
    def test_idempotent_retry_and_conflict(self):
        data=fixture();r=self.submit(data=data);self.assertEqual(self.submit(data=data),r)
        with self.assertRaisesRegex(AvatarError,"idempotency_conflict"):self.submit(data=fixture("#12151C"))
        self.assertEqual(self.db.execute("SELECT n FROM quota").fetchone()[0],1)
    def test_replace_reject_preserves_old_public(self):
        r=self.submit();self.approve("mock-a",r);old=self.store.get_public("mock-a",server_visibility_allowed=True)
        r2=self.submit(key="fixture-key-2",data=fixture("#12151C"));self.assertEqual(self.store.get_public("mock-a",server_visibility_allowed=True),old)
        self.approve("mock-a",r2,False);self.assertEqual(self.store.get_public("mock-a",server_visibility_allowed=True),old)
    def test_replace_approval(self):
        r=self.submit();self.approve("mock-a",r);old=self.store.get_public("mock-a",server_visibility_allowed=True)
        r2=self.submit(key="fixture-key-2",data=fixture("#12151C"));self.approve("mock-a",r2);self.assertNotEqual(self.store.get_public("mock-a",server_visibility_allowed=True),old)
    def test_remove_clears_pending_and_public(self):
        r=self.submit();self.approve("mock-a",r);r2=self.submit(key="fixture-key-2");self.store.remove("mock-a")
        self.assertIsNone(self.store.get_public("mock-a",server_visibility_allowed=True))
        with self.assertRaisesRegex(AvatarError,"stale_or_missing"):self.approve("mock-a",r2)
    def test_account_delete_blocks_resurrection(self):
        self.submit();self.store.account_delete("mock-a")
        self.assertEqual(self.db.execute("SELECT count(*) FROM images").fetchone()[0],0)
        with self.assertRaisesRegex(AvatarError,"unavailable"):self.submit()
    def test_quota_does_not_reset_on_remove(self):
        for i in range(3):
            self.submit(key=f"fixture-key-{i}");self.store.remove("mock-a")
        with self.assertRaisesRegex(AvatarError,"quota"):self.submit(key="fixture-key-new")
    def test_pending_cannot_be_overwritten(self):
        self.submit()
        with self.assertRaisesRegex(AvatarError,"review_pending"):self.submit(key="fixture-key-2")
    def test_stale_upload_retry_after_remove_never_recreates(self):
        data=fixture();revision=self.submit(data=data);self.store.remove("mock-a")
        self.assertEqual(self.submit(data=data),revision)
        self.assertIsNone(self.db.execute("SELECT pending FROM images WHERE uid='mock-a'").fetchone()[0])
        self.assertIsNone(self.store.get_public("mock-a",server_visibility_allowed=True))
    def test_private_pending_only_moderator(self):
        r=self.submit()
        with self.assertRaisesRegex(AvatarError,"forbidden"):self.store.get_pending("mock-b",server_role="member",target_uid="mock-a",revision=r)
        self.assertEqual(Image.open(io.BytesIO(self.store.get_pending("mock-mod",server_role="moderator",target_uid="mock-a",revision=r))).size,(192,192))
    def test_account_delete_rollback(self):
        self.submit()
        self.db.execute("CREATE TRIGGER crash_delete BEFORE DELETE ON images BEGIN SELECT RAISE(ABORT,'fixture fail'); END;")
        with self.assertRaises(sqlite3.IntegrityError):self.store.account_delete("mock-a")
        self.assertEqual(self.db.execute("SELECT active FROM accounts WHERE uid='mock-a'").fetchone()[0],1)
        self.assertEqual(self.db.execute("SELECT count(*) FROM images").fetchone()[0],1)
if __name__=="__main__":unittest.main()
