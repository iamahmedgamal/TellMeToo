import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.QA_URL||'http://127.0.0.1:4397');assert.equal(base.hostname,'127.0.0.1');
const out=process.env.QA_OUTPUT||'evidence';await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const matrices=[['ar','dark',320],['en','light',320],['ar','light',390],['en','dark',390],['ar','dark',1440],['en','light',1440]];
const result=[];
try {
for(const [lang,theme,width] of matrices){
 const ctx=await browser.newContext({viewport:{width,height:900},locale:lang==='ar'?'ar-EG':'en-US',colorScheme:theme,permissions:['clipboard-read','clipboard-write']});
 const p=await ctx.newPage(),errors=[],offsite=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(!r.url().startsWith(base.origin)&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))offsite.push(r.url())});
 await p.goto(new URL('/?trial=1',base).href);await p.locator('.gate-card').waitFor();
 assert.equal(await p.locator('.welcome-options').getAttribute('open'),null);await p.locator('.welcome-options summary').click();await p.locator('.language-picker select').selectOption(lang);const role=p.locator('.welcome-options select').last();await role.selectOption('creator');assert.equal(await role.inputValue(),'creator');await role.selectOption('member');await p.locator('.welcome-options summary').click();
 await p.locator('.gate-studio img').evaluate(async i=>{await i.decode();if(i.naturalWidth!==512)throw Error('gate art failed')});
 async function shot(label){await p.screenshot({path:out+'/'+label+'-'+lang+'-'+theme+'-'+width+'.png',fullPage:true});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' overflow '+width)}
 await shot('gate');
 assert.ok(await p.locator('.gate-studio .studio-art').evaluate(i=>i.getAttribute('alt')===''&&i.getAttribute('aria-hidden')==='true'));
 await p.locator('.gate-card input[type=checkbox]').check();await p.locator('.gate-card button.primary').click();await p.locator('.sidebar nav').waitFor();
 async function nav(name,route){await p.locator('.sidebar nav button').filter({hasText:name}).click();await p.locator('main[data-product-page="'+route+'"][aria-busy="false"]').waitFor()}
 await nav(lang==='ar'?'اسأل':'Ask','ask');assert.equal(await p.locator('.sidebar nav .primary-nav-ask').getAttribute('aria-current'),'page');await p.waitForTimeout(220);assert.ok(await p.locator('.sidebar nav .primary-nav-ask').evaluate(e=>{const s=getComputedStyle(e),lum=c=>c.match(/[0-9]+/g).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);const a=lum(s.color),b=lum(s.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)})>=4.5,'active Ask contrast');await p.locator('.ask-stage img').evaluate(async i=>{await i.decode();if(i.naturalWidth!==512)throw Error('ask art failed')});await p.locator('.discover-search input').fill('sa');await p.locator('.discover-search button.primary').click();await p.locator('.person').first().waitFor();await shot('ask');await p.locator('.discover-search input').fill('zz_nonexistent_test');await p.locator('.discover-search button.primary').click();await p.locator('.empty img.empty-studio-art').waitFor();await p.locator('.empty img.empty-studio-art').evaluate(i=>i.decode());assert.ok(await p.getByText(lang==='ar'?'مفيش حساب مطابق للاسم ده.':'No matching accounts.').isVisible());await shot('empty');
 await nav(lang==='ar'?'الرسائل':'Inbox','inbox');assert.equal(await p.locator('.sidebar nav .primary-nav-ask').getAttribute('aria-current'),null);await p.locator('.inbox-stage').waitFor();assert.ok((await p.locator('.inbox-stage p').innerText()).includes(lang==='ar'?'الخاص يفضل خاص':'Private stays private'));await shot('inbox');await p.locator('.inbox-section .inbox').last().scrollIntoViewIfNeeded();await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));if(width<681){const last=p.locator('.inbox-section .inbox').last(),nav=p.locator('.sidebar nav');const l=await last.boundingBox(),n=await nav.boundingBox();assert.ok(l.y+l.height<=n.y+1,'last inbox item obscured by bottom navigation');}await p.evaluate(()=>window.scrollTo(0,0));
 const privateRow=p.locator('[data-inbox-group=private] .inbox-message-open').first();await privateRow.click();let d=p.getByRole('dialog');await d.waitFor();assert.ok(await d.getByText(lang==='ar'?'دي رسالة خاصة. مش هتظهر للناس أو على البث.':'This message stays private. It is never public or on a stream.').count());await p.keyboard.press('Escape');await d.waitFor({state:'hidden'}); 
 await nav(lang==='ar'?'حسابي':'My profile','profile');await p.locator('.profile-identity .avatar').waitFor();assert.ok(await p.locator('.profile-identity-copy h2').isVisible());await p.locator('.profile-identity .studio-art').evaluate(async i=>{await i.decode();if(i.naturalWidth!==512)throw Error('profile art failed')});await shot('profile');
 await p.locator('.profile-link-compact button').click();let copied=await p.evaluate(()=>navigator.clipboard.readText());assert.ok(copied.startsWith(base.origin+'/u/'));
 await p.emulateMedia({reducedMotion:'reduce'});assert.equal(await p.locator('.profile-identity').evaluate(e=>getComputedStyle(e).animationName),'none');
 assert.deepEqual(errors,[]);assert.deepEqual(offsite,[]);result.push({lang,theme,width,shots:5,privacy:true,clipboard:true,reducedMotion:true,horizontalOverflow:false});await ctx.close();
}
}finally{await browser.close()}
await fs.writeFile(out+'/results.json',JSON.stringify(result,null,2));
console.log('PASS',result.length,'real browser matrices; 30 screenshots; actual search, inbox privacy, profile link, reduced motion, no offsite requests or page errors');
