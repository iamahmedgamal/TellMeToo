import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const css=read('src/theme.css'),main=read('src/main.jsx'),catalog=read('src/i18n-catalog.mjs');

// Guards for defects seen in the round-6 real-screenshot review
// (docs/visual-proof/round6-shots/README.md).
test('guest header wraps controls instead of overlapping the wordmark at 320',()=>{
 assert.match(css,/\.guest-top\{display:flex;flex-wrap:wrap\}/);
});
test('Urdu Nastaliq and Persian get script-appropriate leading',()=>{
 assert.match(css,/html\[lang="ur"\] body\{line-height:2\.15\}/);
 assert.match(css,/html\[lang="fa"\] body\{line-height:1\.85\}/);
});
test('mobile dock active item stays inside the bar',()=>{
 assert.match(css,/\.sidebar nav button\{border-radius:14px;min-height:54px\}/);
});
test('fallback notice is in the requested language, short in English',()=>{
 assert.ok(main.includes("translate(requested.id,'fallbackNotice'"));
 assert.ok(catalog.includes('"Not in {language} yet — shown in English. The start and guest screens are in {language}."'));
});
test('inbox filter label fits one line; dedicated account settings uses gear',()=>{
 assert.ok(main.includes("phrase('للنشر','Publishable')"));
 assert.ok(!main.includes('Public-permitted'));
 assert.match(main,/settings:'M12 8\.3a3\.7/);assert.ok(main.includes('appearance-settings')&&main.includes('safety-settings'));
});
test('disabled primary stays readable, not a washed-out pale block',()=>{
 assert.match(css,/button\.primary:disabled\{opacity:1;background:var\(--badge-bg\);color:var\(--muted\)/);
});
test('fallback notice is a quiet line; Urdu underline clears Nastaliq',()=>{
 assert.match(css,/\.main>\.notice\{margin:0 0 6px;line-height:1\.55\}/);
 assert.match(css,/html\[lang="ur"\] a\{text-underline-offset:7px\}/);
});

// Guards for round-6 lane C defects (own Chromium shots 320/390/1280).
test('app header has no tagline eyebrow; feed uses compact discover action, no hero stack',()=>{
 assert.ok(!main.includes('<span className="eyebrow">{t.sub}</span>'));
 assert.ok(main.includes('className="feed-discovery-inline"'));
 assert.ok(!main.includes('Answers published after review'));
 assert.ok(main.includes('Private stays private. Publication requires your request and review.')&&main.includes('safety-settings'));
 assert.ok(!main.includes('Straight talk'));
});
test('header controls are quiet, focus ring unified, bio aligns to row start',()=>{
 assert.match(css,/\.top-actions \.theme-choice,\.top-actions \.language-picker,\n\.guest-top \.theme-choice,\.guest-top \.language-picker\{\n background:transparent;border-color:transparent/);
 assert.match(css,/\.theme-choice:focus-within,\.language-picker:focus-within\{outline:3px solid var\(--focus\)/);
 assert.match(css,/\[dir=ltr\] \.person p,\[dir=ltr\] \.person strong\{text-align:left\}/);
 assert.match(css,/\.inbox-section \.actions\{justify-content:flex-start;gap:2px\}/);
});
test('German fallback notice is short, placeholders kept',()=>{
 assert.ok(catalog.includes("'Noch nicht auf {language} — dieser Bildschirm ist auf Englisch. Start und Gast sind auf {language}.'"));
});
