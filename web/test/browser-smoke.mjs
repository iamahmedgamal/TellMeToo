import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const out=process.env.QA_OUTPUT||'evidence';await fs.mkdir(out,{recursive:true});
const ctx=await browser.newContext({viewport:{width:1440,height:960},locale:'en-US',deviceScaleFactor:1});
const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
const check=async(label,fn)=>{await fn();console.log('PASS '+label)};
const button=name=>page.getByRole('button',{name,exact:true});
const shot=name=>page.screenshot({path:out+'/'+name+'.png',fullPage:true});
const url=process.env.QA_URL||'http://127.0.0.1:4181';
try{
 await page.goto(url);await page.getByRole('heading',{name:'TellMeToo'}).waitFor();
 await check('adult gate disabled',async()=>assert.equal(await button('ابدأ التجربة').isDisabled(),true));
 await page.getByRole('checkbox').check();await button('ابدأ التجربة').click();await page.getByRole('heading',{name:'آخر الردود'}).waitFor();
 await check('Arabic desktop feed direction, synthetic labels',async()=>{assert.equal(await page.locator('html').getAttribute('dir'),'rtl');assert.equal(await page.getByText('تجربة داخلية · كل البيانات خيالية',{exact:true}).count(),2);assert.equal(await page.locator('.post').count(),2);});
 await shot('01-ar-feed-desktop');
 await button('EN · التبديل للإنجليزية').click();await page.getByRole('heading',{name:'Latest answers'}).waitFor();await check('English desktop LTR',async()=>assert.equal(await page.locator('html').getAttribute('dir'),'ltr'));await shot('02-en-feed-desktop');
 await button('Inbox').click();await page.getByRole('heading',{name:'Private messages'}).waitFor();
 await check('inbox separates question and confession with no confession publication',async()=>{assert.equal(await page.locator('.inbox').count(),3);assert.equal(await button('Answer and request publication').count(),1);});
 await shot('03-en-inbox-desktop');
 await button('Answer and request publication').click();await page.getByRole('dialog').waitFor();await page.getByLabel('Write your answer').fill('A quiet fictional day.');assert.ok(await page.getByRole('dialog').getByRole('button',{name:'Request publication'}).isDisabled());await page.getByRole('dialog').getByRole('checkbox').check();await page.getByRole('dialog').getByRole('button',{name:'Request publication'}).click();await page.getByText('Under review',{exact:true}).waitFor();await check('recipient public response requires explicit consent and queues review',async()=>assert.equal(await button('Answer and request publication').count(),0));
 await page.getByLabel('Demo role').selectOption('admin');await page.getByRole('heading',{name:'Review queue'}).waitFor();await shot('04-en-admin-desktop');
 await check('review queue includes publication and fixture report',async()=>{assert.equal(await page.locator('.review-row').count(),2)});
 await page.locator('.review-row[data-reason=recipient_publication]').getByRole('button',{name:'Review decision'}).click();await page.getByLabel('Decision',{exact:true}).selectOption('approve');await page.getByLabel('Decision reason').fill('Synthetic review approved');await page.getByRole('dialog').getByRole('button',{name:'Save decision'}).click();await page.getByText('Completed in the lab only.',{exact:true}).waitFor();
 await page.getByLabel('Creator sessions').check();await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.getByText('Completed in the lab only.',{exact:true}).waitFor();await page.getByLabel('Demo role').selectOption('creator');await page.getByRole('heading',{name:'Stream Q&A session'}).waitFor();await button('New session').click();await page.getByLabel('Session title').fill('Fictional stream');await page.getByRole('dialog').getByRole('button',{name:'Create session'}).click();await page.getByRole('heading',{name:'Fictional stream'}).waitFor();await shot('05-en-creator');
 await check('creator sees consented public question not private confession',async()=>{assert.ok(await page.locator('.post').count()>=1);assert.equal(await page.getByText(fixturesConfession()).count(),0)});
 await button('Local OBS preview').click();await page.getByText('No approved question selected.').waitFor();await check('OBS blank before approval',async()=>assert.equal(await page.locator('.overlay h2').count(),0));await shot('06-en-overlay-empty');
 await page.getByLabel('Demo role').selectOption('member');await page.getByRole('heading',{name:'Latest answers'}).waitFor();await button('Discover').click();await page.locator('.person').first().getByRole('button',{name:'Profile'}).click();await page.getByRole('button',{name:'Ask or confess'}).waitFor();await button('Ask or confess').click();const dlg=page.getByRole('dialog');await dlg.getByLabel('Your message').fill('Synthetic private note');assert.ok(await dlg.getByRole('button',{name:'Send',exact:true}).isDisabled());await dlg.getByRole('button',{name:'Anonymous',exact:true}).click();await dlg.getByRole('button',{name:'Private confession',exact:true}).click();assert.equal(await dlg.getByRole('radio',{name:'May be published after review'}).isDisabled(),true);await dlg.getByRole('button',{name:'Send',exact:true}).click();await page.getByText('Completed in the lab only.').waitFor();await check('explicit identity and confession public-toggle guard',async()=>assert.equal(await dlg.count(),0));
 await page.setViewportSize({width:390,height:844});await button('عربي · Switch to Arabic').click();await page.getByRole('button',{name:'اسأل أو فضفض'}).waitFor();await shot('07-ar-profile-390');
 await button('اسأل أو فضفض').click();await page.getByRole('dialog').waitFor();await shot('08-ar-compose-390');await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});
 await page.setViewportSize({width:320,height:720});await button('المتابَعون').click();await page.getByRole('heading',{name:'آخر الردود'}).waitFor();await check('320px RTL no document horizontal overflow',async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)));await shot('09-ar-feed-320');await button('EN · التبديل للإنجليزية').click();await page.getByRole('heading',{name:'Latest answers'}).waitFor();await check('320px LTR no document horizontal overflow',async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)));await shot('10-en-feed-320');
 await check('no uncaught browser errors',async()=>assert.deepEqual(errors,[]));
}finally{await browser.close()}
function fixturesConfession(){return 'كنت متوتر قبل ما أقدم على فرصة جديدة، بس جربت ومبسوط إني عملت كده.'}
