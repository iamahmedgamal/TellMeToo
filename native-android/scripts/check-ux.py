"""Source-bound regression gates for UX lab. Not a Compose or emulator test."""
from pathlib import Path
p=Path(__file__).resolve().parent.parent
local=(p/'app/src/main/java/lab/qnasocial/nativeapp/MainActivity.kt').read_text()
wire=(p/'app/src/debug/java/lab/qnasocial/nativeapp/DebugWireActivity.kt').read_text()
navigation=(p/'core/src/main/java/lab/qnasocial/core/ProductNavigation.java').read_text()
checks={
    'creator starts at inbox; visitor starts at feed': 'LabStore.VISITOR.equals(actor) ? Tab.FEED : Tab.INBOX' in navigation and 'tab=ProductNavigation.initialTab(role)' in local and 'tab=ProductNavigation.initialTab(LabStore.RECEIVER)' in local,
    'wire admin starts review, member starts inbox': 'tab=if(serverSession.role=="admin")WireTab.REVIEW else WireTab.INBOX' in wire,
    'consent is a full labelled 48dp row': 'heightIn(min=48.dp).toggleable' in local and 'role=Role.Checkbox' in local and 'onCheckedChange=null' in local,
    'synthetic age gate preserved': 'enabled=accepted' not in local and 'FullButton(c.t("ابدأ كصاحب صفحة","Start as creator"),accepted,enterCreator)' in local and 'store.confirmAdult(LabStore.RECEIVER,true)' in local and 'Secondary(c.role(role),accepted,enter)' in local and 'if(labOptions)' in local and 'store.confirmAdult(role,true)' in local and 'enabled=adult&&tokenInput.isNotBlank()&&!busy' in wire,
    'editable suggestions do not submit': all('Use an editable suggestion' in x and 'if(text.isBlank()' in x for x in [local,wire]),
    'private never eligible for publication': 'item.visibility==LabStore.Visibility.PUBLIC&&item.consentToPublic&&item.screened' in local and 'm.visibility=="public"&&m.kind=="question"&&m.consentToPublic' in wire,
    'publication remains explicit, with real request': 'answer.isNotBlank()&&confirmed' in local and 'store.requestPublish(actor,item.id,answer,confirmed)' in local and 'enabled=!busy&&confirm&&answer.isNotBlank()' in wire and 'client.publish(m.id,answer,confirm,WireApi.key())' in wire,
    'viewer preview is clearly local and not a public link': 'Preview only; there is no public link or real sharing in this lab.' in local and 'Current local display (not a real broadcast)' in local and 'Last checked preview, not a live broadcast' in wire,
    'hide is explicit and stale wire preview cleared': 'store.hideLive(actor,e.id,false)' in local and 'overlay=null;request{withContext(Dispatchers.IO){client.hideEvent' in wire,
    'wire block needs confirmation and uses actual command': 'if(blockConfirm)AlertDialog' in wire and 'client.blockSender(m.id,WireApi.key())' in wire,
    'no real identity or message persistence': 'rememberSaveable { mutableStateOf(true) }' in local and 'rememberSaveable { mutableStateOf(BrandThemeMode.SYSTEM) }' in local and 'var actor by remember {' in local and 'var tokenInput by remember{' in wire,
}
for name,good in checks.items(): print('PASS' if good else 'FAIL',name)
assert all(checks.values())
print(f'RESULT {len(checks)} UX source guards passed (not runtime)')
