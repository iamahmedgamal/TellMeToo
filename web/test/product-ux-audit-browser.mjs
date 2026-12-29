import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.QA_URL||'http://127.0.0.1:4194',out=process.env.QA_OUTPUT||'evidence';await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 for(const matrix of [{lang:'ar',width:320,height:844,theme:'dark'},{lang:'en',width:390,height:844,theme:'light'},{lang:'ar',width:1440,height:960,theme:'light'},{lang:'en',width:1440,height:960,theme:'dark'}]){
  const {lang,width,height,theme}=matrix;
  const ctx=await browser.newContext({viewport:{width,height},locale:lang==='ar'?'ar-EG':'en-US',colorScheme:theme,reducedMotion:'reduce'});
  const external=[];await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin===base)return r.continue();external.push(r.request().url());return r.abort()});
  const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));const prefix=[lang,width,theme].join('-');
  async function shot(name){
   await p.evaluate(()=>document.fonts.ready);await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:out+'/'+prefix+'-'+name+'.png',fullPage:false});
   const m=await p.evaluate(()=>({font:getComputedStyle(document.documentElement).fontFamily,overflow:document.documentElement.scrollWidth-innerWidth,bodyWidth:document.body.scrollWidth,viewport:innerWidth,dir:document.documentElement.dir}));
   console.log(prefix,name,JSON.stringify(m));assert.equal(m.dir,lang==='ar'?'rtl':'ltr');assert.ok(m.overflow<=1);assert.match(m.font,lang==='ar'?/^NotoSansArabic/:/^Manrope/);assert.equal(await p.evaluate(f=>document.fonts.check('14px '+f),lang==='ar'?'NotoSansArabic':'Manrope'),true);
  }
  const nav=async(name,page=name)=>{await p.locator('.sidebar nav button').filter({has:p.locator('svg.icon-'+name)}).click();await p.locator('[data-product-page="'+page+'"][aria-busy=false]').waitFor()};
  await p.goto(base);await p.locator('.gate-card').waitFor();await shot('welcome');
  await p.locator('.welcome-options summary').click();await p.locator('.welcome-options select').last().selectOption('creator');
  await p.locator('.gate-card input[type=checkbox]').check();await p.locator('.gate-card button.primary').click();await p.locator('.sidebar nav').waitFor();
  // Creator role initial destination varies; inspect actual route, then use same navigation.
  await nav('feed');await shot('feed');
  await nav('inbox');await p.locator('[data-inbox-group="private"]').waitFor();await shot('inbox');
  if(process.env.QA_AFTER==='1'){
   await p.locator('[data-inbox-group="private"] .inbox-message-open').first().click();const d=p.getByRole('dialog');await d.waitFor();
   assert.equal(await d.locator('textarea').count(),0);await shot('private-modal');await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});
  }
  await nav('discover','discover');await shot('discover');
  if(process.env.QA_AFTER==='1'){
   const search=p.locator('.discover-search');await search.locator('input').fill('zzzzunknown');await search.locator('button[type=submit]').click();
   await p.locator('.discover-screen .empty').waitFor();assert.equal(await p.locator('.discover-screen article').count(),0);await shot('discover-empty');
   await ctx.setOffline(true);await p.locator('.status-offline').waitFor();assert.equal(await search.locator('button[type=submit]').isDisabled(),true);await shot('discover-offline');
   await ctx.setOffline(false);await p.locator('.status-offline').waitFor({state:'hidden'});
  }
  await nav('ask');await shot('ask');
  await nav('profile');await p.locator('.profileHero').waitFor();await shot('profile');
  await p.locator('.profileHero button').filter({has:p.locator('svg.icon-settings')}).click();await p.locator('[data-product-page=settings][aria-busy=false]').waitFor();await shot('settings');
  if(process.env.QA_AFTER==='1'){assert.equal(await p.locator('.sidebar nav button[aria-current=page] svg.icon-profile').count(),1);await p.locator('.top-back').click();await p.locator('[data-product-page=profile][aria-busy=false]').waitFor()}else await nav('profile');await p.locator('.profileHero button').filter({has:p.locator('svg.icon-creator')}).click();await p.locator('[data-product-page=creator][aria-busy=false]').waitFor();await shot('creator');
  if(process.env.QA_AFTER==='1'){
   assert.equal(await p.locator('.sidebar nav button[aria-current=page] svg.icon-profile').count(),1);
   const session=p.locator('.creator-session'),stats=p.locator('.creator-stats'),notice=session.locator('.notice');
   assert.equal(await session.count(),1);assert.equal(await stats.count(),1);
   const a=await session.boundingBox(),b=await stats.boundingBox(),n=await notice.boundingBox();
   assert.ok(a.y<=b.y&&n.y+n.height<height-60,'Creator room state must be in first view');
   if(width<680){assert.ok(a.y+a.height<=b.y);const sizes=await p.locator('.sidebar nav button').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return [r.width,r.height]}));assert.ok(sizes.every(([w,h])=>w>=48&&h>=48),JSON.stringify(sizes));}
   assert.equal(await session.evaluate(e=>getComputedStyle(e).animationName),'none');
   const arrow=await p.locator('.top-back svg').evaluate(e=>getComputedStyle(e).transform);assert.equal(arrow,lang==='ar'?'none':'matrix(-1, 0, 0, 1, 0, 0)');
   await p.locator('.top-back').click();await p.locator('[data-product-page=profile][aria-busy=false]').waitFor();
   const c=p.locator('.profile-link-compact>button');assert.equal(await c.evaluate(e=>getComputedStyle(e).whiteSpace),'nowrap');const link=await p.locator('.profile-link-compact').boundingBox(),handle=await p.locator('.profile-link-compact>div').boundingBox();assert.ok(handle.width>=80&&link.height<110,JSON.stringify({link,handle}));
  }
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  await ctx.close();
 }
}finally{await browser.close()}
