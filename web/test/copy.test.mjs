import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const main=read('src/main.jsx'),guest=read('src/guest.jsx'),ux=read('src/ux.jsx'),
 safety=read('src/safety.jsx'),admin=read('src/admin.jsx'),catalog=read('src/i18n-catalog.mjs');
const face=[main,guest,ux,safety,admin].join('\n');

test('identity stays: tagline in both languages',()=>{
 assert.ok(catalog.includes("'اسأل. صارح. اتواصل.'"));
 assert.ok(catalog.includes("'Ask. Tell. Connect.'"));
 assert.ok(main.includes('t.sub'));
});

test('safety promises stay honest: private never public, screenshot, no absolute anonymity, community rules',()=>{
 // compose (member) and guest compose both disclose screenshots
 assert.ok(main.includes('الخاص يفضل خاص ومش بيتنشر أبدًا، بس اللي يستلم يقدر ياخد سكرين شوت'));
 assert.ok(main.includes('Private stays private and is never published — but the recipient can screenshot it'));
 assert.ok(catalog.includes('يقدر ياخد سكرين شوت من رسالتك'));
 assert.ok(catalog.includes('they can screenshot your message'));
 assert.ok(guest.includes('t.guestPrivacy'));
 // anonymity is never promised absolutely
 assert.ok(main.includes('مش ضمان إنه مستحيل يتتبع لو حصلت إساءة'));
 assert.ok(main.includes('a guarantee against tracing if'));
 // community safety rules wording in both flows (no 18+ marketing)
 assert.ok(catalog.includes('قواعد المجتمع الآمن'));
 assert.ok(catalog.includes('community safety rules'));
 assert.ok(main.includes('t.adultConfirm')&&guest.includes('t.adultConfirm'));
});

test('no lab/internal jargon on the user face',()=>{
 for(const word of ['synthetic','fixture','capability'])
  assert.ok(!new RegExp('\\b'+word+'\\b').test(face.toLowerCase()),`jargon leaked: ${word}`);
 for(const word of ['تفويض','تيست','local shell'])
  assert.ok(!face.toLowerCase().includes(word),`jargon leaked: ${word}`);
});
