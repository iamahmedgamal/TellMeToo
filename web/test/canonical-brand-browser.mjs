import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const out=process.env.QA_OUTPUT||'evidence',tag=process.env.QA_TAG||'canonical';
const origin=new URL(process.env.QA_URL||'http://127.0.0.1:4296');
assert.ok(['127.0.0.1','localhost'].includes(origin.hostname),'local-only synthetic test');
const url=new URL('/?trial=1',origin).href;await fs.mkdir(out,{recursive:true});
const records=[];
try{
for (const [lang,theme,width] of [['ar','dark',320],['en','light',390],['en','light',1440],['ar','light',1440],['en','dark',320]]){
 const context=await browser.newContext({viewport:{width,height:width===320?780:width===390?844:960},locale:lang==='ar'?'ar-EG':'en-US',colorScheme:theme});
 const p=await context.newPage(); const errors=[];p.on('pageerror',()=>errors.push('pageerror'));
 await p.goto(url); await p.locator('.gate-card').waitFor();
 await p.locator('.language-picker select').selectOption(lang);
 async function snap(name){
   await p.waitForTimeout(250);
   const m=await p.evaluate(()=>{const z=e=>e?.getBoundingClientRect().toJSON(); const a=document.querySelector('.brand-wordmark'),nav=document.querySelector('.sidebar nav'),q=document.querySelector('.post');return {scroll:document.documentElement.scrollWidth,width:innerWidth,height:innerHeight,theme:document.documentElement.dataset.theme,dir:document.documentElement.dir,brand:z(a),nav:z(nav),firstPost:z(q)}})
   assert.ok(m.scroll<=m.width+1,JSON.stringify(m));assert.equal(m.dir,lang==='ar'?'rtl':'ltr');
   if(m.brand){assert.ok(m.brand.width>70);assert.ok(m.brand.left>=-1&&m.brand.right<=m.width+1)}
   const file=tag+'-'+name+'-'+lang+'-'+theme+'-'+width+'.png';await p.screenshot({path:out+'/'+file,fullPage:false}); records.push({file,...m});
 }
 await snap('gate');await p.locator('.gate-card input[type=checkbox]').check();await p.locator('.gate-card button.primary').click();
 await p.locator('.sidebar nav').waitFor();await p.locator('.post').first().waitFor();await snap('feed');
 const head=async name=>{await p.locator('.sidebar nav button').filter({hasText:name}).click();await p.waitForTimeout(250);}
 await head(lang==='ar'?'الرسائل':'Inbox');await p.locator('.inbox').first().waitFor();await snap('inbox');
 await head(lang==='ar'?'حسابي':'My profile');await p.locator('.profileHero').waitFor();await snap('profile');
 await head(lang==='ar'?'اكتشف':'Discover');await p.locator('.person').first().waitFor();await snap('discover');
 {
   await p.locator('.person').first().locator('button').click();
   await p.locator('.receiver-compose-actions').waitFor();await snap('receiver');
   const acts=p.locator('.receiver-compose-actions button');assert.equal(await acts.count(),2);
   const sizes=await acts.evaluateAll(els=>els.map(e=>({h:e.getBoundingClientRect().height,w:e.getBoundingClientRect().width})));assert.ok(sizes.every(x=>x.h>=48&&x.w>=48));
   await acts.nth(1).click();let dlg=p.getByRole('dialog');await dlg.waitFor();
   const kind=dlg.locator('fieldset').nth(0).locator('button');assert.equal(await kind.nth(1).getAttribute('aria-pressed'),'true');
   const vis=dlg.locator('input[type=radio]');assert.equal(await vis.nth(0).isChecked(),true);assert.equal(await vis.nth(1).isDisabled(),true);
   await dlg.locator('textarea').fill('Synthetic private note');assert.equal(await dlg.locator('button[type=submit]').isDisabled(),true,'explicit identity required');
   await snap('private-compose');await p.keyboard.press('Escape');await dlg.waitFor({state:'hidden'});
   await acts.nth(0).click();dlg=p.getByRole('dialog');await dlg.waitFor();
   assert.equal(await dlg.locator('fieldset').nth(0).locator('button').nth(0).getAttribute('aria-pressed'),'true');
   assert.equal(await dlg.locator('input[type=radio]').nth(0).isChecked(),true);
   await dlg.locator('textarea').fill('Synthetic public question');await dlg.locator('fieldset').nth(1).locator('button').nth(1).click();
   await dlg.locator('input[type=radio]').nth(1).check();assert.equal(await dlg.locator('button[type=submit]').isDisabled(),true,'public review consent explicitly required');
   await snap('question-compose');await p.keyboard.press('Escape');await dlg.waitFor({state:'hidden'});
 }

 await head(lang==='ar'?'حسابي':'My profile');await p.getByRole('button',{name:lang==='ar'?'الإعدادات':'Settings',exact:true}).click();
 await p.locator('.appearance-settings').waitFor();await p.locator('.theme-choice select').selectOption(theme);
 assert.equal(await p.locator('header.top .theme-choice,header.top .language-picker').count(),0);
 await snap('settings');
 assert.deepEqual(errors,[]);await context.close();
}
}finally{await browser.close()}
await fs.writeFile(out+'/'+tag+'-metrics.json',JSON.stringify(records,null,2));console.log('PASS',records.length,'real viewport images; no document overflow or page errors');
