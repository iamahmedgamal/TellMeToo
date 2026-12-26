import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const ctx=await browser.newContext({viewport:{width:1440,height:960},colorScheme:'light'});
const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const url=process.env.QA_URL||'http://127.0.0.1:4282',out=process.env.QA_OUTPUT||'evidence';await fs.mkdir(out,{recursive:true});
const b=n=>page.getByRole('button',{name:n,exact:true});
async function theme(expected){await page.waitForFunction(value=>document.documentElement.dataset.theme===value,expected);assert.equal(await page.locator('html').evaluate(e=>e.style.colorScheme),expected)}
async function shot(n){await page.screenshot({path:out+'/'+n+'.png',fullPage:false})}
async function contrast(selectors){
 const results=await page.evaluate(sels=>{
  const rgb=s=>{const m=s.match(/[\d.]+/g);return m&&m.length>=3?[+m[0],+m[1],+m[2],m[3]==null?1:+m[3]]:null};
  const lum=c=>[.2126,.7152,.0722].reduce((sum,w,i)=>{const x=c[i]/255;return sum+w*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4)},0);
  return sels.map(selector=>{const e=Array.from(document.querySelectorAll(selector)).find(x=>x.getBoundingClientRect().width>0&&x.getBoundingClientRect().height>0&&!x.disabled);if(!e)return {selector,missing:true};const fg=rgb(getComputedStyle(e).color);let p=e,bg=null;while(p){const c=rgb(getComputedStyle(p).backgroundColor);if(c&&c[3]===1){bg=c;break;}p=p.parentElement}return {selector,ratio:fg&&bg?Math.round(((Math.max(lum(fg),lum(bg))+.05)/(Math.min(lum(fg),lum(bg))+.05))*100)/100:0};});
 },selectors);
 for(const r of results)assert.ok(!r.missing&&r.ratio>=4.5,JSON.stringify(r));
 console.log('contrast '+JSON.stringify(results));return results;
}
const noOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
try{
 await page.goto(url);await page.getByRole('heading',{name:'TellMeToo'}).waitFor();await theme('light');
 await page.getByLabel('المظهر',{exact:true}).selectOption('dark');await theme('dark');await shot('theme-01-ar-dark-gate-1440');
 await page.reload();await theme('dark');assert.equal(await page.getByLabel('المظهر',{exact:true}).inputValue(),'dark');
 await b('English · التبديل للإنجليزية').click();await page.getByLabel('Appearance').selectOption('system');await theme('light');
 await page.emulateMedia({colorScheme:'dark'});await theme('dark');await page.emulateMedia({colorScheme:'light'});await theme('light');
 assert.equal(await page.getByLabel('Appearance').inputValue(),'system');console.log('PASS light/dark/system persistence and live system preference change');
 await page.getByRole('checkbox').check();await b('Start the lab').click();await page.getByRole('heading',{name:'Latest answers'}).waitFor();
 await page.getByLabel('Appearance').selectOption('dark');await theme('dark');await contrast(['.top h1','.labline','.feature h2','.feature p','.feature .primary','.post .question p','.post .question>span','.answer p','.badge','.sidebar nav button.active','.rail-box p']);await noOverflow();await shot('theme-02-en-dark-feed-1440');
 await b('Inbox').click();await page.getByRole('heading',{name:'Private messages'}).waitFor();await contrast(['.intro','.inbox .question-text','.inbox small','.intake-control strong','.intake-control small','.intake-control button','.badge.sand','.inbox .actions button']);await shot('theme-03-en-dark-inbox-1440');
 await page.setViewportSize({width:320,height:780});await noOverflow();await shot('theme-04-en-dark-inbox-320');await b('عربي · Switch to Arabic').click();await page.getByRole('heading',{name:'رسائل خاصة'}).waitFor();await noOverflow();assert.equal(await page.locator('html').getAttribute('dir'),'rtl');await shot('theme-05-ar-dark-inbox-320');
 await b('أمان الرسائل').first().click();await page.getByRole('heading',{name:'تحكمات إضافية في الأمان'}).waitFor();await contrast(['.panel h2','.panel p','.panel .notice','.unavailable-safety strong','.unavailable-safety small']);await noOverflow();await shot('theme-06-ar-dark-safety-320');
 await page.getByLabel('المظهر',{exact:true}).selectOption('light');await theme('light');await noOverflow();await shot('theme-07-ar-light-safety-320');await contrast(['.panel h2','.panel p','.panel .notice','.unavailable-safety strong','.unavailable-safety small']);
 await page.setViewportSize({width:1440,height:960});await b('المتابَعون').click();await page.getByRole('heading',{name:'آخر الردود'}).waitFor();await contrast(['.top h1','.feature h2','.feature p','.feature .primary','.post .question p','.post .question>span','.answer p','.badge','.rail-box p']);await shot('theme-08-ar-light-feed-1440');
 await b('EN · التبديل للإنجليزية').click();await page.setViewportSize({width:320,height:780});await noOverflow();await shot('theme-09-en-light-feed-320');
 assert.deepEqual(errors,[]);console.log('PASS actual bilingual 320/1440 light/dark layout and sampled semantic contrast ≥4.5:1, no uncaught errors');
}finally{await browser.close()}
