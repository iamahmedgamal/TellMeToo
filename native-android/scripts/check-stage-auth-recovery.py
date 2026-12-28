"""Focused source-boundary checks; not an Android compilation or device/runtime test."""
from pathlib import Path
import sys
root=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parent.parent
stage=(root/'app/src/stagingAuth/java/lab/qnasocial/nativeapp/StageFactory.kt').read_text()
ui=(root/'app/src/debug/java/lab/qnasocial/nativeapp/DebugWireActivity.kt').read_text()
build=(root/'app/build.gradle.kts').read_text()
start=stage.index("override suspend fun signIn():StageAdmission")
end=stage.index("override suspend fun reauthenticate",start)
sign_in=stage[start:end]
checks={
    "actual SDK typed cancellation and missing credential causes distinguished": "it is GetCredentialCancellationException" in stage and "it is NoCredentialException" in stage,
    "typed wrapped network/timeout causes covered without exception text": "it is FirebaseNetworkException" in stage and "it is IOException" in stage and "it is TimeoutException" in stage and "generateSequence<Throwable>" in stage,
    "provider phase precedes Firebase exchange and admission phase precedes me": "Phase.CREDENTIAL" in sign_in and "Phase.FIREBASE" in sign_in and "Phase.ADMISSION" in sign_in and sign_in.index("Phase.CREDENTIAL")<sign_in.index("googleCredential()")<sign_in.index("Phase.FIREBASE")<sign_in.index("signInWithCredential")<sign_in.index("Phase.ADMISSION")<sign_in.index("api.me()"),
    "same real sign-in entry invokes deterministic recovery after invalidation/signout": "invalidate();auth.signOut()" in sign_in and "StageAuthRecovery.classify(phase,failureSignal(e)" in sign_in and "throw ApiError(result.status(),result.code())" in sign_in,
    "actual UI uses bilingual deterministic recovery in staging only": "if(stage)StageAuthRecovery.message(e.code,arabic)" in ui,
    "canceled reauthentication has explicit recovery": '"reauthentication_cancelled"' in stage,
    "raw exception text not displayed by staging auth": "e.message" not in sign_in and "e.toString()" not in sign_in,
    "provider sign-in cannot bypass server admission": "val me=withContext(Dispatchers.IO){api.me()}" in sign_in and "bound.accepts(auth.currentUser?.uid)" in sign_in and 'me.role !in listOf("user","creator","admin")' in sign_in and sign_in.index("api.me()")<sign_in.index("return StageAdmission(api,me)"),
    "no auto auth fallback, unchanged private release gate": 'withBuildType("release")' in build and "it.enable = false" in build and "stageIdentity.signIn()" in ui and "stageIdentity==null" in ui and "No fixture fallback" in ui,
}
for label,ok in checks.items():print("PASS" if ok else "FAIL",label)
print("RESULT",sum(checks.values()),"/",len(checks),"source checks; no real provider or Android runtime")
if not all(checks.values()):raise SystemExit(1)
