import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {join} from 'node:path';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const out=process.env.QA_OUTPUT||'evidence';await fs.mkdir(out,{recursive:true});
const ctx=await browser.newContext({viewport:{width:1440,height:960},acceptDownloads:true,permissions:['clipboard-read','clipboard-write']});
const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const url=process.env.QA_URL||'http://127.0.0.1:4281';
const b=n=>page.getByRole('button',{name:n,exact:true});
const shot=name=>page.screenshot({path:join(out,name+'.png'),fullPage:true});
const noOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
async function pngDownload(dialog,width,height,name){
 const promise=page.waitForEvent('download');await dialog.getByRole('button',{name:'Download PNG',exact:true}).click();const dl=await promise;const path=join(out,name+'.png');await dl.saveAs(path);const data=await fs.readFile(path);assert.equal(data.subarray(1,4).toString(),'PNG');assert.equal(data.readUInt32BE(16),width);assert.equal(data.readUInt32BE(20),height);
}
try{
 await page.goto(url);await b('English · التبديل للإنجليزية').click();
 assert.equal(await b('Start with my link').isDisabled(),true);await page.getByRole('checkbox').check();await b('Start with my link').click();
 await page.getByLabel('Your lab link').waitFor();assert.match(await page.getByLabel('Your lab link').inputValue(),/\/u\/nour-demo/);
 await b('Copy link').click();await page.getByText('Lab link copied.',{exact:true}).waitFor();await shot('ux-01-en-profile-1440');await noOverflow();
 console.log('PASS direct owner link onboarding with explicit age gate');
 await b('Create invitation card').click();let dialog=page.getByRole('dialog');await dialog.getByRole('img',{name:'Invitation card image preview'}).waitFor();
 const first=await dialog.getByLabel('Invitation text').inputValue();await dialog.getByRole('button',{name:'Another idea'}).click();assert.notEqual(await dialog.getByLabel('Invitation text').inputValue(),first);
 await dialog.getByLabel('Invitation text').fill('A fictional question — what makes today special?');await dialog.getByRole('img').waitFor();
 await shot('ux-02-en-story-1440');await pngDownload(dialog,1080,1920,'ux-export-01-en-invitation-story');
 await dialog.getByRole('button',{name:'Portrait 4:5'}).click();await dialog.getByRole('button',{name:'Portrait 4:5'}).waitFor();assert.equal(await dialog.getByRole('button',{name:'Portrait 4:5'}).getAttribute('aria-pressed'),'true');await pngDownload(dialog,1080,1350,'ux-export-02-en-invitation-portrait');
 await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
 console.log('PASS live editable invitation preview, exact Story/portrait PNG, no social send');
 await b('Inbox').click();await page.getByRole('heading',{name:'Private messages'}).waitFor();
 const privateRegion=page.locator('[data-inbox-group=private]'),publicRegion=page.locator('[data-inbox-group=public]');
 assert.equal(await privateRegion.locator('.inbox').count(),2);assert.equal(await publicRegion.locator('.inbox').count(),1);
 assert.equal(await privateRegion.getByRole('button',{name:'Answer and request publication'}).count(),0);
 await page.getByRole('button',{name:'Private 2',exact:true}).click();assert.equal(await publicRegion.count(),0);
 await page.getByRole('button',{name:'All 3',exact:true}).click();assert.equal(await b('Pause my link').count(),0,'intake control is not duplicated in inbox');await b('My profile').click();await b('Pause my link').click();await page.getByText('Link is paused',{exact:true}).waitFor();await b('Resume my link').click();await page.getByText('Link is accepting messages',{exact:true}).waitFor();await b('Inbox').click();await page.getByRole('heading',{name:'Private messages'}).waitFor();assert.equal(await privateRegion.locator('.inbox').count(),2);
 await shot('ux-03-en-inbox-1440');console.log('PASS private/public separation, loaded counts, real fixture pause and resume');
 await b('Safety').click();await page.getByRole('heading',{name:'Additional safety controls'}).waitFor();assert.equal(await page.getByRole('button',{name:'Hidden words',exact:true}).count(),0);await shot('ux-04-en-safety-1440');
 await b('My profile').click(); // sidebar profile label
 await page.getByLabel('Your lab link').waitFor();await page.setViewportSize({width:320,height:720});
 await b('Create invitation card').click();dialog=page.getByRole('dialog');await dialog.getByRole('img').waitFor();await noOverflow();await shot('ux-05-en-invitation-320');await page.keyboard.press('Escape');
 await b('Inbox').click();await page.getByRole('heading',{name:'Private messages'}).waitFor();await noOverflow();await shot('ux-06-en-inbox-320');
 await b('عربي · Switch to Arabic').click();await page.getByRole('heading',{name:'رسائل خاصة'}).waitFor();assert.equal(await page.locator('html').getAttribute('dir'),'rtl');await noOverflow();await shot('ux-07-ar-inbox-320');
 await b('حسابي').click();await page.getByLabel('رابطك في التجربة').waitFor();await b('جهّز كارت دعوة').click();dialog=page.getByRole('dialog');await dialog.getByLabel('نص الدعوة').fill('إيه حاجة نفسك تسألني عنها اليوم؟');await dialog.getByRole('img').waitFor();await noOverflow();await shot('ux-08-ar-invitation-320');await page.keyboard.press('Escape');
 await page.setViewportSize({width:1440,height:960});await b('جهّز كارت دعوة').click();dialog=page.getByRole('dialog');await dialog.getByRole('img').waitFor();await shot('ux-09-ar-invitation-1440');await page.keyboard.press('Escape');
 await b('المتابَعون').click();await page.getByRole('heading',{name:'آخر الردود'}).waitFor();await page.getByRole('button',{name:'كارت',exact:true}).first().click();dialog=page.getByRole('dialog');await dialog.getByRole('img',{name:'معاينة كارت السؤال والرد'}).waitFor();await shot('ux-10-ar-answer-1440');await page.keyboard.press('Escape');
 console.log('PASS 320 and 1440 Arabic/English profile, inbox and share preview; answer projection only');
 await b('EN · التبديل للإنجليزية').click();await b('Inbox').click();await page.getByRole('heading',{name:'Private messages'}).waitFor();
 const previo=await privateRegion.locator('.inbox').count();await privateRegion.getByRole('button',{name:'Report',exact:true}).first().click();dialog=page.getByRole('dialog');await dialog.getByLabel('Report reason').selectOption('harassment');await dialog.getByRole('button',{name:'Send report'}).click();await page.getByText('Completed in the lab only.',{exact:true}).waitFor();assert.equal(await privateRegion.locator('.inbox').count(),previo-1);
 console.log('PASS reporting hides the targeted fixture item only, no browser errors');
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
