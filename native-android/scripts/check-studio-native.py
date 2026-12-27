"""Source/asset regression checks; not Compose runtime or screenshot evidence."""
from pathlib import Path
import re
import xml.etree.ElementTree as ET
p=Path(__file__).resolve().parent.parent
src=p/'app/src/main/java/lab/qnasocial/nativeapp'
conversation=(src/'ConversationDesign.kt').read_text()
main=(src/'MainActivity.kt').read_text()
wire=(p/'app/src/debug/java/lab/qnasocial/nativeapp/DebugWireActivity.kt').read_text()
assets=p/'app/src/main/res/drawable'
ns='{http://schemas.android.com/apk/res/android}'
resources=re.findall(r'R.drawable.(studio_action_[a-z]+)',conversation)
assert len(resources)==10 and len(set(resources))==10
for name in resources:
    e=ET.parse(assets/(name+'.xml')).getroot()
    assert e.tag=='vector' and e.attrib[ns+'viewportWidth']=='24' and e.attrib[ns+'viewportHeight']=='24'
    paths=e.findall('path')
    assert paths and all(x.attrib[ns+'pathData'] and x.attrib[ns+'fillColor']=='@android:color/transparent' for x in paths)
    assert (e.attrib.get(ns+'autoMirrored')=='true')==(name=='studio_action_back')
checks={
 '10 actual vector files, only back mirrors in RTL':len(resources)==10,
 'glyphs are decorative and theme tinted':'contentDescription=null,modifier=modifier.size(24.dp),tint=LocalContentColor.current' in conversation and 'Canvas(' not in conversation,
 'all four mode selectors share adaptive layout':main.count('ModeChoices(')==2 and wire.count('ModeChoices(')==2,
 'compact width and enlarged font stack':'maxWidth<330.dp||enlarged' in conversation and 'fontScale>=1.3f' in conversation,
 'grouped radio semantics, 56dp targets and disabled guard':'selectableGroup()' in conversation and 'heightIn(min=56.dp).selectable' in conversation and 'enabled=enabled,role=Role.RadioButton' in conversation,
 'selected choices have independent glyph, weight, radio and boundary':'ConversationIcon.QUESTION' in conversation and 'ConversationIcon.PRIVATE' in conversation and 'RadioButton(selected=selected,onClick=null' in conversation and 'if(selected)FontWeight.Bold' in conversation,
 'one finite 120ms setup, no infinite animation':'animateColorAsState' in conversation and 'tween(120)' in conversation and 'rememberInfiniteTransition' not in conversation,
 'public and private mode keep consent/reset behavior':'{privateMode=false;consent=false;sent=false},{privateMode=true;consent=false;sent=false}' in main and '{privateMode=false;consent=false},{privateMode=true;consent=false;eventId=""}' in wire,
 'unconfigured stage still fails closed':'if(stageIdentity==null)LocalStatus' in wire and 'No fixture fallback.' in wire and 'val admitted=stageIdentity.signIn()' in wire,
 'stage uses original welcome art and honest submission label':'StudioIllustration(R.drawable.studio_envelope,Modifier.size(132.dp))' in wire and 'Submit for private testing' in wire and 'Send to local lab' in wire
}
for title,result in checks.items(): print('PASS' if result else 'FAIL',title)
assert all(checks.values())
print(f'RESULT {len(checks)}/{len(checks)} native studio source checks passed')
