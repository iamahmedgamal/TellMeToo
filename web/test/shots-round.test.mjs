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
test('inbox filter label fits one line; safety tab is a shield, not a sun',()=>{
 assert.ok(main.includes("phrase('للنشر','Publishable')"));
 assert.ok(!main.includes('Public-permitted'));
 assert.match(main,/settings:'M12 3 5 5\.5V11/);
});
test('disabled primary stays readable, not a washed-out pale block',()=>{
 assert.match(css,/button\.primary:disabled\{opacity:1;background:var\(--badge-bg\);color:var\(--muted\)/);
});
test('fallback notice is a quiet line; Urdu underline clears Nastaliq',()=>{
 assert.match(css,/\.main>\.notice\{margin:0 0 6px;line-height:1\.55\}/);
 assert.match(css,/html\[lang="ur"\] a\{text-underline-offset:7px\}/);
});
