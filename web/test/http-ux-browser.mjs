import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {creator,sender}=JSON.parse(process.env.QNA_FIXTURES);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const ctx=await browser.newContext({viewport:{width:320,height:780}});
const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const out=process.env.QA_OUTPUT||'evidence';await fs.mkdir(out,{recursive:true});
const url=process.env.QA_URL||'http://127.0.0.1:4281';
const b=n=>page.getByRole('button',{name:n,exact:true});
async function login(who,path='/'){
 await page.goto(url+path+(path.includes('?')?'&':'?')+'api=local');
 if(await b('English · التبديل للإنجليزية').count())await b('English · التبديل للإنجليزية').click();
 await page.getByRole('checkbox').check();await page.getByLabel('Synthetic local fixture token').fill(who.token);await b('Start the lab').click();
 await page.getByText('Internal lab · all content is fictional · Local HTTP backend',{exact:true}).waitFor();
}
async function shot(n){await page.screenshot({path:out+'/'+n+'.png',fullPage:true})}
try{
 await login(creator);await b('Inbox').click();await page.getByRole('heading',{name:'Private messages'}).waitFor();
 await b('Pause my link').click();await page.getByText('Link is paused',{exact:true}).waitFor();
 await login(sender,'/u/lab_creator');await b('Ask or confess').waitFor();assert.equal(await b('Ask or confess').isDisabled(),true);await page.getByText('Questions paused',{exact:true}).waitFor();await shot('ux-http-01-paused-receiver-320');
 await login(creator);await b('Inbox').click();await b('Resume my link').click();await page.getByText('Link is accepting messages',{exact:true}).waitFor();await b('Message safety').click();await page.getByLabel('Allow anonymous messages').click();await page.getByText('Completed in the lab only.',{exact:true}).waitFor();assert.equal(await page.getByLabel('Allow anonymous messages').isChecked(),false);
 await login(sender,'/u/lab_creator');await b('Ask or confess').click();let dialog=page.getByRole('dialog');assert.ok(await dialog.getByRole('button',{name:'Anonymous',exact:true}).isDisabled());assert.equal(await dialog.getByRole('button',{name:'With my name',exact:true}).getAttribute('aria-pressed'),'true');
 console.log('PASS actual remote pause / resume and anonymous disabled gates through recipient link');
 await dialog.getByLabel('Your message').fill('Synthetic retry verification message.');
 // Let the first POST complete on the server but drop its acknowledgement. Same draft retry must reuse the key.
 const keys=[];let count=0;
 await page.route('**/v1/questions',async route=>{
  if(route.request().method()!=='POST')return route.continue();
  keys.push(route.request().headers()['idempotency-key']);count++;
  if(count===1){const res=await route.fetch();assert.equal(res.status(),200);await route.abort('failed');}
  else await route.continue();
 });
 await dialog.getByRole('button',{name:'Send',exact:true}).click();
 await dialog.getByRole('alert').waitFor();
 assert.equal(await dialog.getByLabel('Your message').inputValue(),'Synthetic retry verification message.');
 await dialog.getByRole('button',{name:'Send',exact:true}).click();await page.getByText('Completed in the lab only.',{exact:true}).waitFor();
 assert.equal(keys.length,2);assert.ok(keys[0]);assert.equal(keys[0],keys[1]);await page.unroute('**/v1/questions');
 await login(creator);await b('Inbox').click();await page.getByText('Synthetic retry verification message.',{exact:true}).waitFor();
 assert.equal(await page.getByText('Synthetic retry verification message.',{exact:true}).count(),1);assert.equal(await page.locator('[data-inbox-group=private] .inbox').count(),1);assert.equal(await page.locator('[data-inbox-group=private]').getByRole('button',{name:'Answer and request publication'}).count(),0);
 await shot('ux-http-02-retry-inbox-320');console.log('PASS actual ambiguous acknowledgement retry uses same idempotency key and produces one private message');
 await page.locator('[data-inbox-group=private] .inbox').getByRole('button',{name:'Report',exact:true}).click();dialog=page.getByRole('dialog');await dialog.getByLabel('Report reason').selectOption('harassment');await dialog.getByRole('button',{name:'Save changes'}).click();await page.getByText('Completed in the lab only.',{exact:true}).waitFor();
 assert.equal(await page.getByText('Synthetic retry verification message.',{exact:true}).count(),0);await page.getByRole('heading',{name:'No messages yet'}).waitFor();await shot('ux-http-03-empty-after-report-320');
 assert.deepEqual(errors,[]);console.log('PASS real report hides content immediately for reporter; genuine empty state and no browser errors');
}finally{await browser.close()}
