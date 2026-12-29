"""Isolated in-memory actual HTTP backend, synthetic senders only; no live service."""
import json,os,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"backend"))
from server import App,serve
app=App(":memory:",os.urandom(32))
owner=app.seed("paging_owner","Fictional Inbox Owner")
senders=[app.seed("paging_sender_"+str(i),"Fictional Sender "+str(i)) for i in range(28)]
for i,s in enumerate(senders):
    public=i==25
    with app.tx():
        q=app.submit("u:"+s["id"],"paging_owner",{"text":"Synthetic private note "+str(i).zfill(2) if not public else "Synthetic publishable question","kind":"question" if public else "confession","visibility":"public" if public else "private","anonymous":True,"consentToPublic":public})
        if i==26:app.block_principal("u:"+owner["id"],"u:"+s["id"],True)
        if i==27:app.report(owner["id"],{"targetId":q["id"],"reason":"spam"})
print(json.dumps({"owner":owner}),flush=True)
serve(app,8182).serve_forever()
