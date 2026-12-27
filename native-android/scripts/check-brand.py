"""Deterministic brand source/contrast checks, not Android runtime."""
from pathlib import Path
import re
import xml.etree.ElementTree as ET
p=Path(__file__).resolve().parent.parent
r=p/'app/src/main/res'
ns='{http://schemas.android.com/apk/res/android}'
src=(p/'app/src/main/java/lab/qnasocial/nativeapp/BrandTheme.kt').read_text()
main=(p/'app/src/main/java/lab/qnasocial/nativeapp/MainActivity.kt').read_text()
debug=(p/'app/src/debug/java/lab/qnasocial/nativeapp/DebugWireActivity.kt').read_text()
def luminance(h):
    c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return sum(a*b for a,b in zip([.2126,.7152,.0722],[x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c]))
def contrast(a,b):
    l=sorted((luminance(a),luminance(b)))
    return (l[1]+.05)/(l[0]+.05)
pairs=[('filled action','2748CF','F7F7F2',4.5),('light body','12151C','F7F7F2',4.5),
       ('light text action','2748CF','FFFFFF',4.5),('light muted','4B5263','E4E8F0',4.5),
       ('light selected','223BB7','E4E8F8',4.5),('light field outline','7F899D','FFFFFF',3),
       ('light error','9A2631','F7F7F2',4.5),('dark body','F7F7F2','12151C',4.5),
       ('dark text action','AAB9FF','1B202B',4.5),('dark muted','B9C1D2','262D3B',4.5),
       ('dark selected','D8DFFF','303B62',4.5),('dark field outline','8290AD','1B202B',3),
       ('dark error','FFA9AA','12151C',4.5),('light private neutrality','364157','E4E8F0',4.5),
       ('dark private neutrality','D4DCEB','343D51',4.5)]
for label,a,b,min_ratio in pairs:
    ratio=contrast(a,b)
    print(f'{label}: {ratio:.2f}:1 >= {min_ratio}:1')
    assert ratio>=min_ratio and a in src and (b in src or b=='FFFFFF')
manifest=ET.parse(p/'app/src/main/AndroidManifest.xml').getroot()
app=manifest.find('application')
assert app.attrib[ns+'label']=='@string/app_name'
assert app.attrib[ns+'icon']=='@drawable/ic_tellmetoo'
assert app.attrib[ns+'roundIcon']=='@drawable/ic_tellmetoo'
assert app.attrib[ns+'allowBackup']=='false'
assert app.attrib[ns+'supportsRtl']=='true'
assert not manifest.findall('uses-permission')
for f in r.rglob('*.xml'):ET.parse(f)
for kind,label in [('values','TellMeToo (internal)'),('values-ar','TellMeToo (مختبر)')]:
    assert ET.parse(r/kind/'strings.xml').find('string').text==label
# Byte-identical shared raster exports and canonical SVGs; no independent native redraw.
brand=p.parent/'docs/brand'
for mode in ['light','dark']:
    for name,px in [('mark',512),('wordmark',1024),('lockup',1200)]:
        assert (brand/f'{name}-{mode}-{px}.png').read_bytes()==(r/'drawable-nodpi'/f'brand_{name}_{mode}.png').read_bytes()
        prefix='brand-' if name!='wordmark' else ''
        assert (brand/f'{name}-{mode}.svg').read_bytes()==(p.parent/'web/public'/f'{prefix}{name}-{mode}.svg').read_bytes()
    assert f'R.drawable.brand_lockup_{mode}' in src
assert (brand/'app-icon-512.png').read_bytes()==(r/'drawable-nodpi/ic_tellmetoo.png').read_bytes()
assert (brand/'adaptive-foreground-512.png').read_bytes()==(r/'drawable-nodpi/ic_tellmetoo_foreground.png').read_bytes()
assert ET.parse(r/'drawable-v26/ic_tellmetoo.xml').getroot().tag=='adaptive-icon'
assert 'BrandThemeMode.SYSTEM->isSystemInDarkTheme()' in src
assert 'SYSTEM->LIGHT;LIGHT->DARK;DARK->SYSTEM' in src
assert 'contentDescription="TellMeToo"' in src and 'Appearance:' in src and 'المظهر:' in src
for s in (main,debug):
    assert 'BrandTheme(themeMode)' in s and 'BrandThemeMode.SYSTEM' in s
    assert 'BrandLockup(' in s and 'BrandThemeControl(' in s
    assert 'brandActionColors()' in s
assert 'Synthetic' in main and 'Synthetic' in debug
print('PASS brand contrast, manifest, resource XML, shared motif, localized internal label and system theme source checks')
