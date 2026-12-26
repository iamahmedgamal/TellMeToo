from pathlib import Path
import xml.etree.ElementTree as ET
root=Path(__file__).resolve().parent.parent
app=(root/'app/src/main/java/lab/qnasocial/nativeapp/MainActivity.kt').read_text()
manifest=ET.parse(root/'app/src/main/AndroidManifest.xml').getroot()
ET.parse(root/'app/src/main/res/values/styles.xml')
debug_manifest=ET.parse(root/'app/src/debug/AndroidManifest.xml').getroot()
security=ET.parse(root/'app/src/debug/res/xml/lab_loopback_security.xml').getroot()
debug=(root/'app/src/debug/java/lab/qnasocial/nativeapp/DebugWireActivity.kt').read_text()
config=(root/'app/build.gradle.kts').read_text()
checks={
"valid manifest/styles XML": True,
"native Activity setContent": "class MainActivity : ComponentActivity()" in app and "setContent { LabApp(domain) }" in app,
"main manifest no Android permissions": not list(manifest.findall("uses-permission")),
"debug only Internet permission": len(debug_manifest.findall("uses-permission"))==1 and "INTERNET" in str(debug_manifest.findall("uses-permission")[0].attrib),
"debug private entry and guarded launch": "BuildConfig.DEBUG" in app and "DebugWireActivity" in app and "false" in str(debug_manifest.find("application/activity").attrib),
"debug cleartext loopback only and no redirects": security.find("base-config").attrib["cleartextTrafficPermitted"]=="false" and {d.text for d in security.findall("domain-config/domain")}=={"127.0.0.1","localhost"} and "http://127.0.0.1:8182" in debug and ".followRedirects(false)" in debug and ".proxy(Proxy.NO_PROXY)" in debug,
"release variant disabled": 'withBuildType("release")' in config and "it.enable = false" in config,
"no WebView/HTTP import": all(n not in app for n in ["android.webkit","okhttp","HttpURLConnection","https://"]),
"locale RTL/LTR provided": "LayoutDirection.Rtl else LayoutDirection.Ltr" in app,
"light/dark/system colors": "BrandTheme(themeMode)" in app and "BrandThemeMode.SYSTEM" in app and "if(dark) Night else Day" in (root/"app/src/main/java/lab/qnasocial/nativeapp/BrandTheme.kt").read_text(),
"adult + synthetic marker": "أنا 18 سنة أو أكبر" in app and "نسخة داخلية" in app,
"wired actual domain calls": all("store."+n+"(" in app for n in ["submit","inbox","requestPublish","review","feed","follow","approveLive","rejectLive","showLive","hideLive","report","blockMessageSender","updateProfile","receiving"]),
"no sender identity lookup action": "blockMessageSender" in app and "revealSender" not in app,
"manual overlay select and hide": "selected!=null" in app and "store.hideLive" in app,
"no seeded fake content": "seed" not in app,
}
for k,v in checks.items(): print("PASS" if v else "FAIL",k)
assert all(checks.values())
print("RESULT",len(checks),"static source checks passed; not Kotlin/Compose compilation nor Android runtime")
