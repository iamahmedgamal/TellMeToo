"""Run exact reference assertions against real local D1 through loopback HTTP.
Only setUp/tearDown and SQLite fixture inspection transport are adapted."""
import base64, os, subprocess, sys, json, unittest, threading
from pathlib import Path
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here/'reference'))
from test_server import TestApi as Original
sys.path.append(str(here.parent.parent.parent/'backend'))
from safety_contract_tests import RecipientSafetyContract
from admin_overview_contract_tests import AdminOverviewContract
class Bridge:
 def __init__(self):
  self.proc=subprocess.Popen(['node','test/parity/bridge.mjs'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,cwd=here.parent.parent)
  self.lock=threading.Lock(); self.port=json.loads(self.proc.stdout.readline())['port']
 def rpc(self,op,**kwargs):
  with self.lock:
   self.proc.stdin.write(json.dumps(dict(op=op,**kwargs),ensure_ascii=False)+'\n');self.proc.stdin.flush()
   r=json.loads(self.proc.stdout.readline())
   if isinstance(r,dict) and 'bridgeError'in r:raise RuntimeError(r['bridgeError'])
   return r
 def close(self):
  self.proc.stdin.write('{"op":"close"}\n');self.proc.stdin.flush();self.proc.stdin.close();self.proc.wait(timeout=30)
class Database:
 def __init__(self,b):self.b=b
 def execute(self,sql,params=()):
  # D1 manages journaling; actual persisted SQLite/WAL bytes are read by disk fixture.
  if sql.startswith('PRAGMA wal_checkpoint'):return None
  return self.b.rpc('query',sql=sql,params=list(params))
class App:
 def __init__(self,b):self.b=b;self.db=Database(b)
 def seed(self,username,display,role='user',adult=True,terms=True):return self.b.rpc('seed',username=username,display=display,role=role,adult=adult,terms=terms)
 def guest_fixture(self,handle,adult=True,terms=True):return self.b.rpc('guest',handle=handle,adult=adult,terms=terms)
 def count(self,sql,*params):return next(iter(self.row(sql,*params).values()))
 def row(self,sql,*params):return self.db.execute(sql,params)[0]
class Disk:
 def __init__(self,b):self.b=b
 def read_bytes(self):
  raw=base64.b64decode(self.b.rpc('disk'))
  assert len(raw)>4096,'no actual persisted D1 SQLite bytes'
  return raw
class WorkerContract(Original):
 @classmethod
 def setUpClass(cls):cls.bridge=Bridge()
 @classmethod
 def tearDownClass(cls):cls.bridge.close()
 def setUp(self):
  self.bridge.rpc('reset');self.app=App(self.bridge);self.path=Disk(self.bridge);self.base=f'http://127.0.0.1:{self.bridge.port}/v1'
  self.creator=self.app.seed('creator','صانع محتوى تجريبي');self.sender=self.app.seed('sender','متابع تجريبي');self.other=self.app.seed('other','متابع ثاني');self.admin=self.app.seed('moderator','مراجع تجريبي','admin');self.child=self.app.seed('child','حساب تجريبي',adult=False);self.noterms=self.app.seed('noterms','حساب تجريبي',terms=False)
 def tearDown(self):pass
class WorkerSafety(RecipientSafetyContract,WorkerContract):pass
class WorkerAdminOverview(AdminOverviewContract,WorkerContract):pass
if __name__=='__main__':
 if sys.argv[1:]==['--admin-overview']:
  sys.exit(not unittest.TextTestRunner(verbosity=2).run(unittest.TestSuite(WorkerAdminOverview(name) for name in dir(AdminOverviewContract) if name.startswith('test_'))).wasSuccessful())
 if sys.argv[1:]==['--safety']:
  sys.exit(not unittest.TextTestRunner(verbosity=2).run(unittest.TestSuite(WorkerSafety(name) for name in dir(RecipientSafetyContract) if name.startswith('test_'))).wasSuccessful())
 suite=unittest.defaultTestLoader.loadTestsFromTestCase(WorkerContract) if len(sys.argv)==1 else unittest.TestSuite(WorkerContract(name) for name in sys.argv[1:])
 sys.exit(not unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful())
