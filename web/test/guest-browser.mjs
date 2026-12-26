import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {creator,adultGuestProof,secondGuestProof,underageGuestProof}=JSON.parse(process.env.QNA_FIXTURES);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const ctx=await browser.newContext({viewport:{width:320,height:780},colorScheme:'dark'}),ownerCtx=await browser.newContext({viewport:{width:1440,height:960}});
const page=await ctx.newPage(),owner=await ownerCtx.newPage(),errors=[];for(const p of [page,owner])p.on('pageerror',e=>errors.push(e.message));
const url=process.env.QA_URL||'http://127.0.0.1:4282',out=process.env.QA_OUTPUT||'evidence';await fs.mkdir(out,{recursive:true});
const b=(p,n)=>p.getByRole('button',{name:n,exact:true});const enGuest=async()=>{if(await b(page,'EN · التبديل للإنجليزية').count())await b(page,'EN · التبديل للإنجليزية').click()};
const shot=(n,p=page)=>p.screenshot({path:out+'/'+n+'.png',fullPage:false});
async function ownerLogin(){
 await owner.goto(url+'/?api=local');if(await b(owner,'English · التبديل للإنجليزية').count())await b(owner,'English · التبديل للإنجليزية').click();
 await owner.getByRole('checkbox').check();await owner.getByLabel('Synthetic local fixture token').fill(creator.token);await b(owner,'Start the lab').click();
 await owner.getByText('Internal lab · all content is fictional · Local HTTP backend',{exact:true}).waitFor();
}
const guestUrl=url+'/u/lab_creator?api=local&guest=1';
async function openGuest(){await page.goto(guestUrl);await enGuest();await page.getByRole('heading',{name:'Send a question or private note'}).waitFor();}
async function consent(proof){
 await page.getByLabel('I am 18 or older.').check();
 await page.getByLabel('I accept the synthetic lab rules and will not send personal information or harmful content.').check();
 await page.getByLabel('Signed synthetic guest proof').fill(proof);
}
async function verify(proof){await consent(proof);await b(page,'Verify and continue').click();}
try{
 const observed=[];
 page.on('request',req=>{if(req.url().startsWith(url+'/v1/'))observed.push({path:new URL(req.url()).pathname,auth:req.headers()['authorization']});});
 await openGuest();await page.getByRole('heading',{name:'Guest messages are not accepted right now'}).waitFor();assert.equal(await b(page,'Verify and continue').count(),0);
 await ownerLogin();await b(owner,'Safety').click();await owner.getByLabel('Guest submission').click();await owner.getByText('Completed in the lab only.',{exact:true}).waitFor();assert.equal(await owner.getByLabel('Guest submission').isChecked(),true);
 await b(owner,'My profile').click();await owner.getByRole('link',{name:'Open guest test link'}).waitFor();assert.match(await owner.getByRole('link',{name:'Open guest test link'}).getAttribute('href'),/guest=1/);
 await openGuest();await page.getByRole('heading',{name:'Verify guest eligibility'}).waitFor();assert.equal(await b(page,'Verify and continue').isDisabled(),true);
 await verify('invalid');await page.getByRole('alert').waitFor();assert.equal(await page.getByLabel('Your message').count(),0);
 await verify(underageGuestProof);await page.getByRole('alert').waitFor();assert.equal(await page.getByLabel('Your message').count(),0);
 console.log('PASS actual default closed/owner opt-in and unsigned/underage proof rejected (no guest account)');
 await verify(adultGuestProof);await page.getByRole('heading',{name:'Write your message'}).waitFor();assert.equal(await page.getByLabel('Signed synthetic guest proof').count(),0);
 await b(page,'Private confession').click();assert.equal(await page.getByRole('radio',{name:'May be published after review'}).isDisabled(),true);
 await page.getByLabel('Your message').fill('A private synthetic guest note for receipt test');
 await shot('guest-01-en-dark-compose-320');
 let count=0;const keys=[];
 await page.route('**/v1/guest/lab_creator',async route=>{
  if(route.request().method()!=='POST')return route.continue();
  keys.push(route.request().headers()['idempotency-key']);count++;
  if(count===1){const r=await route.fetch();assert.equal(r.status(),200);await route.abort('failed')}else await route.continue();
 });
 await b(page,'Send').click();await page.getByRole('alert').waitFor();assert.equal(await page.getByLabel('Your message').isDisabled(),true);
 await b(page,'Retry same request').click();await page.getByRole('heading',{name:'Server confirmed receipt'}).waitFor();
 assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);assert.ok(keys[0]);await page.unroute('**/v1/guest/lab_creator');await shot('guest-02-en-receipt-320');
 await b(page,'Check receipt status').click();await page.getByText('Received',{exact:true}).waitFor();
 assert.ok(!observed.some(r=>r.auth));assert.ok(await page.evaluate(()=>!Object.values(localStorage).some(v=>v.includes('adult_guest')||v.includes('receiptToken'))));
 await b(owner,'Inbox').click();await owner.getByText('A private synthetic guest note for receipt test',{exact:true}).waitFor();assert.equal(await owner.getByText('A private synthetic guest note for receipt test',{exact:true}).count(),1);assert.equal(await owner.locator('[data-inbox-group=private] .inbox').count(),1);assert.equal(await owner.locator('[data-inbox-group=private]').getByRole('button',{name:'Answer and request publication'}).count(),0);
 console.log('PASS actual guest private send with lost acknowledgement, identical replay, one recipient item and no Authorization header');
 await b(page,'Delete my message').click();await b(page,'Confirm delete my message').click();await page.getByRole('heading',{name:'Server confirmed message deletion'}).waitFor();await b(owner,'Refresh').click();await owner.getByRole('heading',{name:'No messages yet'}).waitFor();assert.equal(await owner.getByText('A private synthetic guest note for receipt test',{exact:true}).count(),0);
 console.log('PASS real private receipt status and confirmed deletion; recipient item removed');
 await openGuest();await verify(secondGuestProof);await page.getByRole('heading',{name:'Write your message'}).waitFor();await page.getByRole('radio',{name:'May be published after review'}).check();await page.getByLabel('Your message').fill('A public-permitted synthetic guest question');assert.equal(await b(page,'Send').isDisabled(),true);
 await page.getByLabel('I consent to possible publication only after recipient choice and review.').check();
 await b(page,'عربي · Switch to Arabic').click();assert.equal(await page.locator('html').getAttribute('dir'),'rtl');await shot('guest-03-ar-dark-compose-320');await b(page,'إرسال').click();await page.getByRole('heading',{name:'السيرفر أكد استلام الرسالة'}).waitFor();await b(owner,'Refresh').click();await owner.getByText('A public-permitted synthetic guest question',{exact:true}).waitFor();assert.equal(await owner.locator('[data-inbox-group=public] .inbox').count(),1);assert.ok(await owner.locator('[data-inbox-group=public]').getByRole('button',{name:'Answer and request publication'}).count());
 await page.setViewportSize({width:1440,height:960});await page.getByLabel('المظهر',{exact:true}).selectOption('light');await shot('guest-04-ar-light-receipt-1440');
 console.log('PASS actual guest public consent gate, Arabic RTL and review-only recipient question');
 assert.deepEqual(errors,[]);assert.ok(!observed.some(r=>r.auth));console.log('PASS no guest Authorization/account and no uncaught browser errors');
}finally{await browser.close()}
