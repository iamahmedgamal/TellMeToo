import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const ctx=await browser.newContext({viewport:{width:1440,height:960},colorScheme:'light'}),page=await ctx.newPage(),errors=[];
page.on('pageerror',()=>errors.push('pageerror'));
const url=process.env.QA_URL||'http://127.0.0.1:4285',out=process.env.QA_OUTPUT||'evidence';await fs.mkdir(out,{recursive:true});
const b=n=>page.getByRole('button',{name:n,exact:true});const shot=async n=>page.screenshot({path:out+'/'+n+'.png',fullPage:true});
async function fit(){
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const fits=await page.evaluate(()=>{const img=document.querySelector('.brand-wordmark');if(!img)return false;const rect=img.getBoundingClientRect(),parent=img.parentElement.getBoundingClientRect(),control=document.querySelector('.sidebar-bottom')?.getBoundingClientRect();return rect.width>0&&rect.height>0&&rect.width<=parent.width+1&&rect.left>=-1&&rect.right<=innerWidth+1&&(!control||innerWidth>680||rect.left>=control.right-2||rect.right<=control.left+2||rect.bottom<=control.top||rect.top>=control.bottom)});
 assert.equal(fits,true);
}
async function mode(value){await page.waitForFunction(v=>document.documentElement.dataset.theme===v,value);let css=await page.locator('.brand-wordmark').first().evaluate(e=>getComputedStyle(e).content);assert.equal(css.includes('wordmark-dark.svg'),value==='dark')}
try{
 await page.goto(url);await page.getByRole('heading',{name:'TellMeToo'}).waitFor();assert.equal(await page.title(),'TellMeToo — Internal lab');
 const manifest=await(await page.request.get(url+'/manifest.webmanifest')).json();assert.equal(manifest.short_name,'TellMeToo');assert.equal(manifest.theme_color,'#2748CF');
 const svg=await(await page.request.get(url+'/wordmark-light.svg')).text();assert.ok(svg.includes('<path'));assert.ok(!svg.includes('<text'));
 const palette=await page.evaluate(()=>['--brand-cobalt','--brand-ink','--brand-warm','--brand-grey'].map(k=>getComputedStyle(document.documentElement).getPropertyValue(k).trim().toUpperCase()));assert.deepEqual(palette,['#2748CF','#12151C','#F7F7F2','#E4E8F0']);
 await mode('light');await fit();await shot('brand-gate-ar-light-1440');
 await page.getByLabel('المظهر',{exact:true}).selectOption('dark');await mode('dark');await page.setViewportSize({width:320,height:820});await fit();await shot('brand-gate-ar-dark-320');
 await b('English · التبديل للإنجليزية').click();await page.getByLabel('Appearance').selectOption('system');await mode('light');await page.emulateMedia({colorScheme:'dark'});await mode('dark');await page.emulateMedia({colorScheme:'light'});await mode('light');await fit();await shot('brand-gate-en-light-320');
 await page.getByRole('checkbox').check();await b('Start with my link').click();await page.getByText('Your lab link',{exact:true}).waitFor();await fit();await shot('brand-profile-en-light-320');
 await b('Create invitation card').click();const img=page.getByRole('img',{name:'Invitation card image preview'});await img.waitFor();const pixel=await img.evaluate(async e=>{await e.decode();const c=document.createElement('canvas');c.width=e.naturalWidth;c.height=e.naturalHeight;const ctx=c.getContext('2d');ctx.drawImage(e,0,0);return Array.from(ctx.getImageData(15,8,1,1).data)});assert.deepEqual(pixel,[39,72,207,255]);await shot('brand-share-en-light-320');await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
 await b('عربي · Switch to Arabic').click();await page.getByLabel('المظهر',{exact:true}).selectOption('dark');await mode('dark');await fit();await shot('brand-profile-ar-dark-320');
 await page.setViewportSize({width:1440,height:960});await b('الرسائل').click();await page.getByRole('heading',{name:'رسائل خاصة'}).waitFor();await fit();await shot('brand-inbox-ar-dark-1440');
 await b('EN · التبديل للإنجليزية').click();await page.getByLabel('Appearance').selectOption('light');await mode('light');await fit();await shot('brand-inbox-en-light-1440');
 assert.deepEqual(errors,[]);console.log('PASS exact TellMeToo brand, vector path wordmark, named manifest, core palette, real system/theme switching, accessible 320/1440 brand placement and branded share PNG');
}finally{await browser.close()}
