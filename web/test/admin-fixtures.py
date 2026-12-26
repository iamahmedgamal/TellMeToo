"""Actual Python local admin fixtures; generated accounts only, no persisted data."""
import json, os, sys
from pathlib import Path
sys.path.insert(0,str(Path(os.environ.get("QNA_BACKEND_ROOT",str(Path(__file__).resolve().parents[2]/"backend"))).resolve()))
from server import App, serve, opaque
app=App(":memory:",os.urandom(32))
fixtures={"creator":app.seed("lab_creator","صانع محتوى تجريبي"),"sender":app.seed("lab_sender","متابع تجريبي"),"admin":app.seed("lab_moderator","مراجع تجريبي","admin"),"actors":[app.seed("fixture_"+str(i),"Synthetic fixture") for i in range(22)]}
print(json.dumps({"LAB_SYNTHETIC_ONLY":fixtures}),flush=True)
serve(app,8182).serve_forever()
