import unittest
from test_server import TestApi
from admin_overview_contract_tests import AdminOverviewContract
class AdminOverviewApi(AdminOverviewContract,TestApi):pass
if __name__=="__main__":
    suite=unittest.TestSuite(AdminOverviewApi(x) for x in dir(AdminOverviewContract) if x.startswith("test_"))
    raise SystemExit(not unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful())
