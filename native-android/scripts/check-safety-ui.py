"""Static UI contract guards; actual Compose/loopback tests remain separate."""
from pathlib import Path
root=Path(__file__).resolve().parent.parent
ui=(root/'app/src/debug/java/lab/qnasocial/nativeapp/RecipientSafetyScreen.kt').read_text()
screen=(root/'app/src/debug/java/lab/qnasocial/nativeapp/DebugWireActivity.kt').read_text()
adapter=(root/'adapter/src/main/kotlin/lab/qnasocial/wire/WireApi.kt').read_text()
checks={
"debug member-only surface":'if(me.role!="admin") RecipientSafetyScreen(client,arabic,busy,::request)' in screen and 'WireTab.SAFETY' in screen,
"no leaked block handles in display":'Text(entry.token' not in ui and 'Text(row.token' not in ui and 'Text(tr("مرسل محظور","Blocked sender")' in ui and 'BlockEntry(<opaque>)' in adapter,
"exact owner endpoints":all(x in adapter for x in ['"me/safety"','"me/blocks"+query','"me/blocks/"+segment(token)+"/unblock"']),
"strict response shapes":'row.keysSet()!=setOf("blockToken","labelKey")' in adapter and 'response.keysSet()!=setOf("blocked")' in adapter and 'o.opt("advancedFilterAvailable")!=false' in adapter,
"local edits then authoritative save":'draft!=current.hiddenWords' in ui and 'safety=null' in ui and 'safety=saved;draft=saved.hiddenWords' in ui,
"explicit unblock confirmation":'AlertDialog' in ui and 'client.unblockSender(entry.token,WireApi.key())' in ui and 'blocks=null' in ui,
"page and bounds enforced":'MAX_HIDDEN_WORDS=20' in adapter and 'codePointCount' in adapter and 'limit in 1..20' in adapter and 'more.nextCursor==cursor' in ui,
"no guarantee of delivery or old message restore":'Delivery is not confirmed.' in screen and 'it does not restore past messages' in ui,
"server errors localized":all(x in screen for x in ['duplicate_hidden_word','invalid_hidden_word','block_not_found']),
"accessible target sizes":ui.count('heightIn(min=48.dp)')>=6,
"no persistence or network outside adapter":all(x not in ui for x in ['rememberSaveable','SharedPreferences','Log.','http://','https://'])
}
for label,ok in checks.items():print('PASS' if ok else 'FAIL',label)
assert all(checks.values())
print(f'RESULT {len(checks)} safety UI source checks passed')
