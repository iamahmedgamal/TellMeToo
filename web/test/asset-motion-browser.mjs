import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const url=new URL(process.env.QA_URL||'http://127.0.0.1:4296');assert.equal(url.hostname,'127.0.0.1');
const output=process.env.QA_OUTPUT||'evidence';await fs.mkdir(output,{recursive:true});
const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try{for(const [lang,theme,width] of [['ar','dark',320],['en','light',1440]]){
 const ctx=await b.newContext({viewport:{width,height:900},locale:lang==='ar'?'ar-EG':'en-US',colorScheme:theme});
 const p=await ctx.newPage(),errors=[],offsite=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('request',r=>{if(!r.url().startsWith(url.origin)&&!r.url().startsWith('data:'))offsite.push(r.url())});
 await p.goto(new URL('/?trial=1',url).href);await p.locator('.gate-card').waitFor();
 await p.locator('.language-picker select').selectOption(lang);await p.locator('.theme-choice select').selectOption(theme);
 await p.locator('.gate-card select').last().selectOption('creator');
 await p.locator('.gate-card input[type=checkbox]').check();await p.locator('.gate-card button.primary').click();await p.locator('.sidebar nav').waitFor();
 async function nav(name){await p.locator('.sidebar nav button').filter({hasText:name}).click()}
 async function shot(name){await p.screenshot({path:output+'/assets-'+name+'-'+lang+'-'+width+'.png'});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
 await nav(lang==='ar'?'غرفة البث':'Creator room');
 const cover=p.locator('.creator-stage-cover img');await cover.waitFor();assert.ok(await cover.evaluate(async i=>{await i.decode();return i.naturalWidth>0&&i.alt===''}));await shot('studio');
 const button=p.locator('.sidebar nav button').first();assert.ok((await button.evaluate(e=>getComputedStyle(e).transitionDuration)).includes('0.12s'));
 await p.emulateMedia({reducedMotion:'reduce'});assert.equal(await button.evaluate(e=>getComputedStyle(e).transitionDuration),'0s');
 await nav(lang==='ar'?'حسابي':'My profile');await p.getByRole('button',{name:lang==='ar'?'جهّز كارت دعوة':'Create invitation card'}).click();
 const img=p.locator('.share-preview img, img[alt*="preview"], img[alt*="معاينة"]').first();await img.waitFor();assert.ok(await img.evaluate(async i=>{await i.decode();return i.naturalWidth===1080&&i.naturalHeight===1920}));await shot('share');
 assert.deepEqual(errors,[]);assert.deepEqual(offsite,[]);await ctx.close();
}}finally{await b.close()}
console.log('PASS actual creator art, real share-card PNG, 120ms feedback/reduced motion, Arabic 320 and English 1440, no offsite request, no error');
