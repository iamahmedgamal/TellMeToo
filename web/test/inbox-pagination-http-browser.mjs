import {createRequire} from 'node:module';import fs from 'node:fs/promises';import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.QA_URL||'http://127.0.0.1:4281';assert.equal(new URL(base).hostname,'127.0.0.1');
const {owner}=JSON.parse(process.env.QNA_FIXTURES);const out=process.env.QA_OUTPUT||'evidence';await fs.mkdir(out,{recursive:true});
const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try{for(const [lang,width,theme] of [['en',390,'light'],['ar',1440,'dark']]){
 const ar=lang==='ar',phrase=(a,e)=>ar?a:e,ctx=await b.newContext({viewport:{width,height:900},locale:ar?'ar-EG':'en-US',colorScheme:theme});const p=await ctx.newPage(),offsite=[],errors=[];
 await ctx.route('**/*',r=>{const u=r.request().url();if(new URL(u).origin===base||u.startsWith('data:')||u.startsWith('blob:'))return r.continue();offsite.push(u);return r.abort()});p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base+'/?api=local');await p.locator('.gate-card').waitFor();await p.locator('.gate-card input[type=checkbox]').check();await p.locator('.gate-card input[type=password]').fill(owner.token);await p.locator('.gate-card button.primary').click();await p.locator('.sidebar nav').waitFor();
 const nav=async(icon,page=icon)=>{await p.locator('.sidebar nav button').filter({has:p.locator('svg.icon-'+icon)}).click();await p.locator('[data-product-page="'+page+'"][aria-busy=false]').waitFor()};
 await nav('inbox');const cards=p.locator('.inbox-section .inbox');await p.waitForFunction(()=>document.querySelectorAll('.inbox-section .inbox').length===20);assert.equal(await cards.count(),20);
 await p.locator('.sidebar nav button').filter({has:p.locator('svg.icon-inbox')}).click();assert.equal(await cards.count(),20);
 // First page remains on transport failure; retry reuses the exact cursor.
 let requests=[],fail=true;await p.route('**/v1/inbox?*',async r=>{const u=new URL(r.request().url());if(!u.searchParams.has('cursor'))return r.continue();requests.push(u.searchParams.get('cursor'));if(fail){fail=false;return r.abort('failed')}return r.continue()});
 await p.locator('.inbox-paging>button').click();await p.locator('.inbox-paging [role=alert]').waitFor();assert.equal(await cards.count(),20);
 await p.locator('.inbox-paging>button').click();await p.waitForFunction(()=>document.querySelectorAll('.inbox-section .inbox').length===26);assert.equal(requests.length,2);assert.equal(requests[0],requests[1]);assert.equal(await p.locator('.inbox-paging').count(),0);
 assert.equal(await p.locator('[data-inbox-group=private] .inbox').count(),25);
 assert.equal(await p.locator('[data-inbox-group=public] .inbox').count(),1);
 assert.equal(await p.getByText('Synthetic private note 26',{exact:true}).count(),0);assert.equal(await p.getByText('Synthetic private note 27',{exact:true}).count(),0);
 const older=p.getByText('Synthetic private note 00',{exact:true});await older.waitFor();await older.click();const d=p.getByRole('dialog');await d.waitFor();assert.equal(await d.locator('textarea').count(),0);
 await p.screenshot({path:out+'/'+lang+'-'+width+'-older-private.png'});await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});
 await p.unroute('**/v1/inbox?*');await p.locator('.inbox-tools button').last().click();await p.waitForFunction(()=>document.querySelectorAll('.inbox-section .inbox').length===20);await p.locator('.inbox-paging').scrollIntoViewIfNeeded();await p.screenshot({path:out+'/'+lang+'-'+width+'-load-older.png'});
 // Actual second response is held while navigating; release after navigation.
 let release,requested;const started=new Promise(r=>requested=r),delay=new Promise(r=>release=r);
 await p.route('**/v1/inbox?*',async r=>{if(!new URL(r.request().url()).searchParams.has('cursor'))return r.continue();const response=await r.fetch();requested();await delay;return r.fulfill({response})});
 await p.locator('.inbox-paging>button').click();await started;await nav('profile');release();await p.waitForTimeout(400);assert.equal(await p.locator('.inbox-section').count(),0);assert.equal(await p.getByText('Synthetic private note 00',{exact:true}).count(),0);
 await p.unroute('**/v1/inbox?*');await nav('inbox');await p.waitForFunction(()=>document.querySelectorAll('.inbox-section .inbox').length===20);assert.equal(await cards.count(),20);await p.locator('.inbox-paging>button').click();await p.waitForFunction(()=>document.querySelectorAll('.inbox-section .inbox').length===26);
 assert.deepEqual(errors,[]);assert.deepEqual(offsite,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await ctx.close();console.log('PASS',lang,width,'real HTTP 20 to 26, retry same cursor, hidden/blocked excluded, stale page rejected, private read-only');
}}finally{await b.close()}
