"""Identical owner/admin HTTP contract tests for Python reference and local D1."""
import datetime,json,time
from server import MAX_NORMAL,MAX_SAFETY,PUBLIC_DAILY,GUEST_DAILY,utc_day
class AdminOverviewContract:
    def overview(self,status=200,actor=None):return self.call("GET","/admin/overview",actor or self.admin,status=status)
    def summary(self,suffix=""):return self.call("GET","/admin/reports?summary=1"+suffix,self.admin)
    def test_admin_overview_role_defaults_and_exact_budget_snapshot(self):
        self.call("GET","/admin/overview",status=401);self.overview(actor=self.creator,status=403)
        o=self.overview()
        self.assertEqual(o["schemaVersion"],2);self.assertEqual(o["dataMode"],"synthetic_local")
        self.assertTrue(abs(o["asOf"]-int(time.time()))<10)
        self.assertEqual(o["utcDay"],datetime.datetime.fromtimestamp(o["asOf"],datetime.timezone.utc).date().isoformat())
        self.assertEqual(o["queue"],{"byKind":{"screen":0,"publication":0,"event_publication":0,"report":0,"profile":0},"byPriority":{"high":0,"normal":0},"oldestOpenCreatedAt":None,"closedTotal":0})
        self.assertEqual((o["openCases"],o["highPriority"],o["normalUsed"],o["normalLimit"],o["safetyUsed"],o["safetyLimit"]),(0,0,0,MAX_NORMAL,0,MAX_SAFETY))
        self.assertEqual(o["quota"]["countsAsOf"],"before_overview_read")
        self.assertEqual(o["quota"]["resetAt"],(o["asOf"]//86400+1)*86400)
        for k,limit in [("normal",MAX_NORMAL),("safety",MAX_SAFETY),("publicSubmissions",PUBLIC_DAILY),("guestSubmissions",GUEST_DAILY),("guestChallenges",2*GUEST_DAILY)]:self.assertEqual(o["quota"][k],{"used":0,"limit":limit,"remaining":limit})
        self.assertEqual(o["controls"],{"intakePaused":False,"guestsPaused":False,"publicationPaused":False})
        self.assertEqual(self.overview()["safetyUsed"],1)
    def test_actual_queue_counts_summary_privacy_and_explicit_public_preview(self):
        p=self.send(text="Synthetic public question")["id"]
        publication=self.call("POST",f"/questions/{p}/publish",self.creator,{"answer":"Synthetic public answer","confirmPublic":True})["caseId"]
        q=self.send(text="synthetic private confession nonexposure",kind="confession",visibility="private")["id"]
        self.call("POST","/reports",self.creator,{"targetId":q,"reason":"harassment"})
        self.send(actor=self.other,text="doxx hidden danger fixture",visibility="private")
        self.call("PATCH","/me/profile",self.creator,{"username":"proposed_creator","displayName":"Synthetic proposed name","avatar":"teal","bio":"Synthetic private draft"})
        ev=self.call("POST","/creator/events",self.creator,{"title":"Synthetic event title"})
        eq=self.send(actor=self.other,text="Synthetic event public question",event=ev["id"])["id"]
        route=f"/creator/events/{ev['id']}/questions/{eq}/decision";self.call("POST",route,self.creator,{"decision":"approve"});self.call("POST",route,self.creator,{"decision":"publish","confirmPublic":True})
        o=self.overview();self.assertEqual(o["openCases"],5);self.assertEqual(o["highPriority"],1);self.assertEqual(o["queue"]["byKind"],{"screen":1,"publication":1,"event_publication":1,"report":1,"profile":1})
        self.assertEqual(o["queue"]["byPriority"],{"high":1,"normal":4});self.assertEqual(o["queue"]["closedTotal"],0);self.assertIsInstance(o["queue"]["oldestOpenCreatedAt"],int)
        self.assertEqual(o["quota"]["publicSubmissions"]["used"],2)
        raw=json.dumps(o,ensure_ascii=False)
        for forbidden in [self.creator["id"],self.sender["id"],self.other["id"],q,p,eq,"Synthetic public answer","private confession","private draft","doxx hidden","proposed_creator","event public question"]:self.assertNotIn(forbidden,raw)
        self.call("GET","/admin/reports?summary=1",self.creator,status=403)
        rows=self.summary()["items"];self.assertEqual(len(rows),5)
        by_kind={r["kind"]:r for r in rows}
        for r in rows:self.assertEqual(set(r),{"id","kind","reason","priority","status","preview","previewMode","createdAt"})
        for kind in ("screen","report","profile"):
            self.assertIsNone(by_kind[kind]["preview"]);self.assertEqual(by_kind[kind]["previewMode"],"metadata_only")
        self.assertEqual(by_kind["publication"]["previewMode"],"consented_public");self.assertEqual(by_kind["publication"]["preview"]["text"],"Synthetic public question");self.assertEqual(by_kind["publication"]["preview"]["answer"],"Synthetic public answer")
        self.assertEqual(by_kind["event_publication"]["previewMode"],"consented_public");self.assertEqual(by_kind["event_publication"]["preview"]["eventTitle"],"Synthetic event title")
        raw=json.dumps(rows,ensure_ascii=False)
        for forbidden in [self.creator["id"],self.sender["id"],self.other["id"],q,p,eq,"private confession","private draft","doxx hidden","proposed_creator"]:self.assertNotIn(forbidden,raw)
        # Existing explicit privileged moderator report detail remains unchanged.
        self.assertTrue(any(x["preview"] and "private confession" in x["preview"].get("text","") for x in self.call("GET","/admin/reports",self.admin)["items"]))
        page=self.summary("&limit=1");self.assertIsNotNone(page["nextCursor"]);self.assertEqual(len(self.summary("&limit=1&cursor="+page["nextCursor"])["items"]),1)
        self.call("GET","/admin/reports?cursor="+page["nextCursor"],self.admin,status=400)
        self.call("GET","/admin/reports?summary=2",self.admin,status=400)
        self.call("GET","/admin/reports?summary=",self.admin,status=400)
        self.call("GET","/admin/reports?summary=1&summary=",self.admin,status=400)
        self.assertEqual(len(self.summary("&priority=high")["items"]),1)
        self.review(publication);o2=self.overview();self.assertEqual(o2["queue"]["closedTotal"],1);self.assertEqual(o2["openCases"],4);self.assertEqual(o2["queue"]["byKind"]["publication"],0)
    def test_unsafe_consented_public_candidate_withheld_in_summary(self):
        q=self.send(text="synthetic safe question")["id"]
        c=self.call("POST",f"/questions/{q}/publish",self.creator,{"answer":"call 01234567890","confirmPublic":True})["caseId"]
        row=self.summary()["items"][0];self.assertEqual(row["id"],c);self.assertEqual(row["priority"],"high");self.assertIsNone(row["preview"]);self.assertEqual(row["previewMode"],"metadata_only")
        self.assertNotIn("01234567890",json.dumps(row));self.review(c,status=409)
    def test_actual_guest_quota_and_controls(self):
        self.enable_guest();t=self.guest()["guestToken"];self.guest_send(t)
        self.call("PATCH","/admin/config",self.admin,{"intakePaused":True,"guestsPaused":True,"publicationPaused":True})
        o=self.overview()
        self.assertEqual(o["quota"]["guestSubmissions"],{"used":1,"limit":GUEST_DAILY,"remaining":GUEST_DAILY-1})
        self.assertEqual(o["quota"]["guestChallenges"],{"used":1,"limit":2*GUEST_DAILY,"remaining":2*GUEST_DAILY-1})
        self.assertEqual(o["quota"]["publicSubmissions"],{"used":1,"limit":PUBLIC_DAILY,"remaining":PUBLIC_DAILY-1})
        self.assertEqual(o["controls"],{"intakePaused":True,"guestsPaused":True,"publicationPaused":True})
    def test_overview_budget_safety_reserve_and_exhaustion(self):
        day=utc_day()
        self.app.db.execute("INSERT OR REPLACE INTO usage VALUES(?,?,?,?)",(day,"global","normal",MAX_NORMAL))
        self.app.db.execute("INSERT OR REPLACE INTO usage VALUES(?,?,?,?)",(day,"global","safety",MAX_SAFETY-2))
        self.call("GET","/feed",self.other,status=429)
        a=self.overview();self.assertEqual(a["quota"]["normal"]["remaining"],0);self.assertEqual(a["safetyUsed"],MAX_SAFETY-2);self.assertEqual(a["quota"]["safety"]["remaining"],2)
        b=self.overview();self.assertEqual(b["safetyUsed"],MAX_SAFETY-1);self.assertEqual(b["quota"]["safety"]["remaining"],1)
        self.overview(status=429)
        self.assertEqual(self.app.row("SELECT amount FROM usage WHERE day=? AND actor='global' AND bucket='safety'",day)["amount"],MAX_SAFETY)
    def test_overview_query_plans_covering_index_and_point_usage_lookup(self):
        sqls=[
            ("SELECT kind,priority,count(*) AS n,min(created) AS oldest FROM cases INDEXED BY cases_overview_idx WHERE status='open' GROUP BY kind,priority",(),"cases_overview_idx"),
            ("SELECT count(*) FROM cases INDEXED BY cases_overview_idx WHERE status='closed'",(),"cases_overview_idx"),
            ("SELECT bucket,amount FROM usage WHERE day=? AND actor='global' AND bucket IN ('normal','safety','public_submit','guest_submit','guest_challenge')",(utc_day(),),"usage")]
        for sql,params,index in sqls:
            rows=list(self.app.db.execute("EXPLAIN QUERY PLAN "+sql,params));detail=" ".join(str(r["detail"]) for r in rows)
            self.assertIn("SEARCH",detail);self.assertIn(index,detail);self.assertNotIn("SCAN cases",detail);self.assertNotIn("SCAN usage",detail);self.assertNotIn("USE TEMP B-TREE",detail)
    def test_unknown_queue_priority_fails_closed_not_fake_count(self):
        self.app.db.execute("INSERT INTO cases(id,kind,target_id,reason,priority,created) VALUES(?,?,?,?,?,?)",("corrupt-fixture","report","fixture","test","invalid",int(time.time())))
        self.assertEqual(self.overview(status=503)["error"],"overview_unavailable")
