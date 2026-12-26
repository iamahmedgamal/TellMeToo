"""Start the exact backend on an ephemeral loopback port, fresh in-memory DB.
Existing sibling ../backend expected; no service account, Internet or port exposure.
Fixture credentials sent to subprocess stdin only, never printed or written."""
import os,sys,json,threading,subprocess,tempfile
from pathlib import Path
root=Path(__file__).resolve().parent.parent
backend=root.parent/"backend"
sys.path.insert(0,str(backend))
from server import App,serve,opaque
if len(sys.argv)!=2: raise SystemExit("Usage: python scripts/check-wire.py PATH_TO_VERIFIED_KOTLIN_TOOLCHAIN")
tools=Path(sys.argv[1]).resolve()
compiler=tools/"kotlin-compiler-embeddable-2.3.21.jar"
stdlib=tools/"kotlin-stdlib-2.3.21.jar"
jsonlib=tools/"json-20250517.jar"
for f in (compiler,stdlib,jsonlib):
    if not f.is_file():raise SystemExit("Missing verified compiler/runtime: "+f.name)
jars=":".join(str(p) for p in tools.glob("*.jar"))
with tempfile.TemporaryDirectory() as out:
    sources=[str(p) for p in (root/"adapter"/"src").rglob("*.kt")]
    subprocess.run(["java","-cp",jars,"org.jetbrains.kotlin.cli.jvm.K2JVMCompiler","-no-stdlib","-no-reflect","-jvm-target","17","-classpath",f"{stdlib}:{jsonlib}","-d",out,*sources],check=True)
    app=App(":memory:",os.urandom(32));host=serve(app,0);thread=threading.Thread(target=host.serve_forever,daemon=True);thread.start()
    try:
        fixture={"port":host.server_address[1],"creator":app.seed("creator","Synthetic Creator"),
                 "sender":app.seed("sender","Synthetic Sender"),"viewer":app.seed("viewer","Synthetic Viewer"),
                 "eventSender":app.seed("streamer","Synthetic Stream Viewer"),
                 "admin":app.seed("moderator","Synthetic Moderator","admin"),"adultGuestProof":app.guest_fixture(opaque())}
        subprocess.run(["java","-cp",f"{out}:{stdlib}:{jsonlib}","lab.qnasocial.wire.LoopbackChecksKt"],input=json.dumps(fixture)+"\n",encoding="utf-8",check=True)
    finally:
        host.shutdown();host.server_close();thread.join();app.db.close()
