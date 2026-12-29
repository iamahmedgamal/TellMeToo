import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const url=process.env.QA_URL||'http://127.0.0.1:4189';
const ready=process.env.QA_EXPECT_READY==='yes';
const demo=process.env.QA_EXPECT_DEMO==='yes';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 for(const locale of ['ar','en']){
  const ctx=await browser.newContext({viewport:{width:390,height:844},locale:locale==='ar'?'ar-EG':'en-US'});
  const external=[];await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin===url)return r.continue();external.push(r.request().url());return r.abort()});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);
  if(demo){
   const gate=page.locator('.gate-card');await gate.waitFor();assert.equal(await gate.locator('button.primary').isDisabled(),true);
   await gate.locator('input[type=checkbox]').check();await gate.locator('button.primary').click();await page.locator('.sidebar nav').waitFor();
   assert.equal(await page.locator('.sidebar nav button').count(),5);
   await page.locator('.sidebar nav button').filter({has:page.locator('svg.icon-inbox')}).click();
   await page.locator('[data-inbox-group="private"]').waitFor();
   assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
   console.log('PASS actual '+locale+' default demo gate and private inbox unchanged');await ctx.close();continue;
  }
  if(ready){const b=page.getByRole('button',{name:/Continue with Google|الدخول بجوجل/});await b.waitFor();assert.equal(await b.isEnabled(),true);}
  else await page.getByRole('status').filter({hasText:locale==='ar'?'التسجيل للتجربة لسه مش متظبط':'Staging sign-in is not configured'}).waitFor();
  assert.equal(await page.locator('html').getAttribute('dir'),locale==='ar'?'rtl':'ltr');
  assert.equal(await page.locator('input[type=password],input[type=checkbox],select[aria-label="Demo role"]').count(),0);
  assert.equal(await page.getByRole('button',{name:/Continue with Google|الدخول بجوجل/}).count(),ready?1:0);
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  if(process.env.QA_OUTPUT)await page.screenshot({path:process.env.QA_OUTPUT+'/tellmetoo-staging-'+(ready?'ready':'disabled')+'-'+locale+'.png'});
  console.log('PASS actual '+locale+' mobile '+(ready?'configured ready':'disabled')+' gate; no demo/checkbox/token/requests');
  await ctx.close();
 }
}finally{await browser.close()}
