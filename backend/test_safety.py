import unittest, tempfile, sqlite3, os, re
from pathlib import Path
from server import App
from test_server import TestApi
from safety_contract_tests import RecipientSafetyContract
class SafetyApi(RecipientSafetyContract,TestApi):pass
class SafetyMigration(unittest.TestCase):
    def test_legacy_schema_preserved(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/"legacy.db"
            old=(Path(__file__).parent.parent/"worker-d1/test/parity/reference/schema.sql").read_text()
            db=sqlite3.connect(path);db.executescript(old)
            db.execute("INSERT INTO blocks VALUES(?,?)",("u:owner","u:other"));db.execute("INSERT INTO blocks VALUES(?,?)",("u:owner","g:synthetic-legacy"));db.commit();db.close()
            app=App(str(path),os.urandom(32))
            try:
                result=app.blocks("owner",None,20)
                self.assertEqual(len(result["items"]),2)
                self.assertTrue(all(re.fullmatch("[0-9a-f]{64}",i["blockToken"]) for i in result["items"]))
                self.assertNotEqual(result["items"][0]["blockToken"],result["items"][1]["blockToken"])
                self.assertEqual(app.count("SELECT count(*) FROM blocks"),2)
            finally:app.db.close()
if __name__=="__main__":
    suite=unittest.TestSuite(SafetyApi(x) for x in dir(RecipientSafetyContract) if x.startswith("test_"));suite.addTests(unittest.defaultTestLoader.loadTestsFromTestCase(SafetyMigration))
    raise SystemExit(not unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful())
