import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.QA_URL||'http://127.0.0.1:4299');assert.equal(base.hostname,'127.0.0.1');
const out=process.env.QA_OUTPUT||'evidence',after=process.env.QA_AFTER==='1';await fs.mkdir(out,{recursive:true});
const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
try{for(const [lang,width,theme,reduced] of [['ar',320,'dark','reduce'],['en',390,'light','no-preference'],['ar',1440,'light','no-preference'],['en',1440,'dark','reduce']]){
 const ar=lang==='ar',phrase=(a,e)=>ar?a:e,ctx=await b.newContext({viewport:{width,height:900},locale:ar?'ar-EG':'en-US',colorScheme:theme,reducedMotion:reduced,permissions:['clipboard-read','clipboard-write']});
 const offsite=[],errors=[];await ctx.route('**/*',r=>{const u=r.request().url();if(new URL(u).origin===base.origin||u.startsWith('data:')||u.startsWith('blob:'))return r.continue();offsite.push(u);return r.abort()});
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));const prefix=[after?'after':'before',lang,width,theme].join('-');
 async function shot(name){await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(240);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.screenshot({path:out+'/'+prefix+'-'+name+'.png'});}
 async function nav(icon,page=icon){await p.locator('.sidebar nav button').filter({has:p.locator('svg.icon-'+icon)}).click();await p.locator('[data-product-page="'+page+'"][aria-busy=false]').waitFor()}
 async function close(){await p.keyboard.press('Escape');await p.getByRole('dialog').waitFor({state:'hidden'});}
 await p.goto(base.href);await p.locator('.gate-card').waitFor();await p.locator('.welcome-options summary').click();await p.locator('.welcome-options select').last().selectOption('creator');await p.locator('.gate-card input[type=checkbox]').check();await p.locator('.gate-card button.primary').click();await p.locator('.sidebar nav').waitFor();
 await nav('profile');const copy=p.locator('.profile-link-compact>button');await copy.waitFor();const handle=(await p.locator('.profile-link-compact bdi').innerText()).slice(1);
 await copy.click();assert.ok((await p.evaluate(()=>navigator.clipboard.readText())).includes('/u/'+encodeURIComponent(handle)));
 if(after){await copy.locator('.studio-icon-check').waitFor();assert.equal(await copy.locator('use').getAttribute('href'),'/icons/studio-actions.svg#check');const a=await copy.evaluate(e=>getComputedStyle(e).animationName);assert.equal(a,reduced==='reduce'?'none':'share-confirmed');}
 await shot('profile-copy');
 await p.getByRole('button',{name:phrase('جهّز كارت دعوة','Create invitation card')}).click();let d=p.getByRole('dialog');await d.waitFor();
 if(after){const art=d.locator('.share-prop');assert.equal(await art.evaluate(async i=>{await i.decode();return i.naturalWidth}),512);assert.equal(await d.evaluate(e=>getComputedStyle(e).animationName),reduced==='reduce'?'none':'dialog-arrive');assert.equal(await d.locator('.share-format-choices use').count(),3);}
 const preview=d.locator('.export-preview img');await preview.waitFor();assert.deepEqual(await preview.evaluate(async i=>{await i.decode();return [i.naturalWidth,i.naturalHeight]}),[1080,1920]);await shot('share-story');
 await d.getByRole('button',{name:phrase('مربع 1:1','Square 1:1')}).click();await p.waitForFunction(()=>{const i=document.querySelector('.export-preview img');return i&&i.naturalWidth===1080&&i.naturalHeight===1080});
 assert.equal(await d.getByRole('button',{name:phrase('مربع 1:1','Square 1:1')}).getAttribute('aria-pressed'),'true');
 if(after)assert.equal(await preview.evaluate(e=>getComputedStyle(e).animationName),reduced==='reduce'?'none':'card-arrive');
 await shot('share-square');await close();
 await p.locator('.profileHero button').filter({has:p.locator('svg.icon-creator')}).click();await p.locator('[data-product-page=creator][aria-busy=false]').waitFor();await p.locator('.creator-stage-cover img').waitFor();await shot('creator');await p.locator('.top-back').click();await p.locator('[data-product-page=profile][aria-busy=false]').waitFor();
 await nav('inbox');await p.locator('[data-inbox-group=private] .inbox-message-open').first().click();d=p.getByRole('dialog');await d.waitFor();assert.equal(await d.locator('textarea').count(),0);await shot('private-detail');await close();
 await nav('ask');await p.locator('.discover-screen .person button').first().click();await p.locator('.receiver-profile').waitFor();let ask=p.locator('.receiver-compose-actions .primary');await ask.click();d=p.getByRole('dialog');await d.waitFor();await d.locator('textarea').fill(phrase('اختبار واجهة خيالي فقط','Synthetic UI test only'));
 const c=d.getByRole('button',{name:phrase('فضفضة','Confession'),exact:true});if(await c.count())await c.click();else await d.locator('.choices button').nth(1).click();
 const radios=d.locator('input[type=radio]');assert.equal(await radios.nth(0).isChecked(),true);assert.equal(await radios.nth(1).isDisabled(),true);if(after)assert.ok(await d.locator('.choices use').count()>=4);
 await shot('composer-private');await close();assert.deepEqual(offsite,[]);assert.deepEqual(errors,[]);console.log('PASS',prefix,'copy exact, formats 1080x1920/1080x1080, creator, private detail, private composer, reduced motion',reduced);await ctx.close();
}}finally{await b.close()}
