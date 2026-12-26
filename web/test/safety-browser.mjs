import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fixtures=JSON.parse(process.env.QNA_FIXTURES);
const {creator,sender,eventSender}=fixtures;
const url=process.env.QA_URL||'http://127.0.0.1:4283',out=process.env.QA_OUTPUT||'evidence';
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const ctx=await browser.newContext({viewport:{width:320,height:800},colorScheme:'dark'}),page=await ctx.newPage(),errors=[];
page.on('pageerror',()=>errors.push('pageerror'));
const b=n=>page.getByRole('button',{name:n,exact:true});
const s=()=>page.locator('.recipient-safety');
async function call(actor,method,path,body,code=200){
 const res=await fetch(url+'/v1'+path,{method,headers:{...(actor?{Authorization:'Bearer '+actor.token}:{}),...(method!=='GET'?{'Content-Type':'application/json','Idempotency-Key':randomUUID()}: {})},body:method==='GET'?undefined:JSON.stringify(body||{})});
 assert.equal(res.status,code);return res.json();
}
async function login(actor){await page.goto(url+'/?api=local');if(await b('English · التبديل للإنجليزية').count())await b('English · التبديل للإنجليزية').click();await page.getByRole('checkbox').check();await page.getByLabel('Synthetic local fixture token').fill(actor.token);await b('Start the lab').click();await page.getByText('Internal lab · all content is fictional · Local HTTP backend',{exact:true}).waitFor();await b('Safety').click();await s().getByRole('heading',{name:'Hidden words'}).waitFor()}
async function add(text){await s().getByLabel('New word or phrase').fill(text);await s().getByRole('button',{name:'Add',exact:true}).click()}
async function shot(name){await page.screenshot({path:out+'/'+name+'.png',fullPage:true})}
async function noOverflow(){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))}
async function contrast(){
 const ratios=await page.evaluate(()=>{
  const rgb=s=>{const m=s.match(/[\d.]+/g);return m&&m.length>=3?[+m[0],+m[1],+m[2],m[3]==null?1:+m[3]]:null};
  const lum=c=>[.2126,.7152,.0722].reduce((sum,w,i)=>{const x=c[i]/255;return sum+w*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4)},0);
  return ['.recipient-safety h4','.safety-subsection .small','.safety-subsection small','.hidden-word-list bdi','.blocked-list strong','.safety-add input','.safety-add button','.safety-feedback .notice'].map(sel=>{const e=document.querySelector(sel);if(!e||e.disabled)return null;let p=e,bg;while(p){const c=rgb(getComputedStyle(p).backgroundColor);if(c?.[3]===1){bg=c;break}p=p.parentElement}const fg=rgb(getComputedStyle(e).color);return {sel,ratio:Math.round((Math.max(lum(fg),lum(bg))+.05)/(Math.min(lum(fg),lum(bg))+.05)*100)/100}}).filter(Boolean)
 });
 for(const r of ratios)assert.ok(r.ratio>=4.5,JSON.stringify(r));console.log('PASS contrast '+JSON.stringify(ratios));
}
try{
 await login(creator);await s().getByText('No hidden words added yet.').waitFor();await s().getByText('No blocked senders in this list.').waitFor();await noOverflow();await shot('safety-empty-en-dark-320');
 await add('!!!');await s().getByRole('alert').waitFor();assert.equal(await s().locator('.hidden-word-list li').count(),0);
 await add('Café');await add('CAFE');await b('Save hidden words').click();await s().getByText('Two terms are equivalent after normalization. Remove one.').waitFor();
 assert.deepEqual((await call(creator,'GET','/me/safety')).hiddenWords,[]);
 await s().getByRole('button',{name:'Remove CAFE'}).click();await add('سَيّء');await add('abcdefghijabcdefghijabcdefghijabcdefghij');await b('Save hidden words').click();await s().getByText('Hidden words saved.').waitFor();
 assert.deepEqual((await call(creator,'GET','/me/safety')).hiddenWords,['Café','سَيّء','abcdefghijabcdefghijabcdefghijabcdefghij']);
 assert.deepEqual((await call(sender,'GET','/me/safety')).hiddenWords,[]);await call(null,'GET','/me/safety',undefined,401);
 await noOverflow();await contrast();await shot('safety-words-en-dark-320');console.log('PASS real hidden list, validation, cross-account privacy');
 const send=async(actor,text)=>call(actor,'POST','/questions',{recipientUsername:'lab_creator',kind:'question',text,anonymous:true,visibility:'private',consentToPublic:false});
 const hidden=await send(sender,'CAFE synthetic sample');assert.equal(hidden.status,'pending');const clean=await send(eventSender,'Synthetic unfiltered message');assert.equal(clean.status,'pending');
 assert.equal((await call(creator,'GET','/inbox')).items.some(q=>q.id===hidden.id),false);
 await call(creator,'POST','/questions/'+clean.id+'/block-sender',{});
 const list=(await call(creator,'GET','/me/blocks')).items;assert.equal(list.length,1);assert.deepEqual(Object.keys(list[0]).sort(),['blockToken','labelKey']);const opaque=list[0].blockToken;await call(sender,'POST','/me/blocks/'+opaque+'/unblock',{},404);
 await b('Refresh preferences and list').click();await s().getByText('Blocked sender',{exact:true}).waitFor();assert.equal((await s().innerText()).includes(opaque),false);assert.equal((await s().innerText()).includes('lab_event_sender'),false);
 await b('Unblock').click();await b('Cancel').click();assert.equal(await b('Unblock').count(),1);
 await contrast();await shot('safety-block-en-dark-320');
 await b('عربي · Switch to Arabic').click();await s().getByText('الكلمات المخفية',{exact:true}).waitFor();assert.equal(await page.locator('html').getAttribute('dir'),'rtl');await noOverflow();await contrast();await shot('safety-ar-dark-320');
 await page.getByLabel('المظهر',{exact:true}).selectOption('light');await page.setViewportSize({width:1440,height:960});await noOverflow();await contrast();await shot('safety-ar-light-1440');
 await b('EN · التبديل للإنجليزية').click();await b('Unblock').click();await b('Confirm unblock').click();await s().getByText('Block removed. Earlier messages will not return.').waitFor();assert.equal((await call(creator,'GET','/me/blocks')).items.length,0);
 await call(creator,'POST','/me/blocks/'+opaque+'/unblock',{},404);
 await s().getByRole('button',{name:'Remove Café'}).click();await s().getByRole('button',{name:'Remove سَيّء'}).click();await s().getByRole('button',{name:'Remove abcdefghijabcdefghijabcdefghijabcdefghij'}).click();
 const keys=[];await page.route('**/v1/me/safety',async route=>{if(route.request().method()!=='PATCH')return route.continue();keys.push(route.request().headers()['idempotency-key']);if(keys.length===1){assert.equal((await route.fetch()).status(),200);return route.abort('failed')}return route.continue()});
 await b('Save hidden words').click();await s().getByRole('alert').waitFor();await b('Save hidden words').click();await s().getByText('Hidden words saved.').waitFor();assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);await page.unroute('**/v1/me/safety');
 assert.deepEqual((await call(creator,'GET','/me/safety')).hiddenWords,[]);assert.equal((await call(creator,'GET','/inbox')).items.length,0);
 console.log('PASS real filter, generic block, cross-account and stale rejection, confirmation, replay, no resurrection');
 await page.route('**/v1/me/safety',r=>r.abort('failed'));await b('Refresh preferences and list').click();await s().getByRole('button',{name:'Try again'}).waitFor();assert.equal(await s().locator('.safety-empty').count(),0);await page.unroute('**/v1/me/safety');await b('Try again').click();await s().getByText('No hidden words added yet.').waitFor();
 assert.deepEqual(errors,[]);console.log('PASS request failure is not mistaken for empty list; retry recovery; bilingual themes no overflow or uncaught errors');
}finally{await browser.close()}
