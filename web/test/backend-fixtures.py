"""Local-only browser fixture runner using the sibling canonical backend. No persistence."""
import json, os, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"backend"))
from server import App, serve, opaque
app=App(":memory:",os.urandom(32))
fixtures={
    "creator":app.seed("lab_creator","صانع محتوى تجريبي"),
    "sender":app.seed("lab_sender","متابع تجريبي"),
    "eventSender":app.seed("lab_event_sender","متابع بث تجريبي"),
    "admin":app.seed("lab_moderator","مراجع تجريبي","admin"),
    "adultGuestProof":app.guest_fixture(opaque()),
    "secondGuestProof":app.guest_fixture(opaque()),
    "underageGuestProof":app.guest_fixture(opaque(), adult=False),
}
print(json.dumps({"LAB_SYNTHETIC_ONLY":fixtures}),flush=True)
serve(app,8182).serve_forever()
