import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.QA_URL||'http://127.0.0.1:4282');assert.equal(base.hostname,'127.0.0.1');
const {sender,creator,admin}=JSON.parse(process.env.QNA_FIXTURES);
const out=process.env.QA_OUTPUT||'evidence';await fs.mkdir(out,{recursive:true});
const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const offsite=[],errors=[];
try{
 const login=async(actor,lang,width,theme,path='/?api=local')=>{
  const ctx=await b.newContext({viewport:{width,height:900},locale:lang==='ar'?'ar-EG':'en-US',colorScheme:theme,reducedMotion:'reduce'});
  await ctx.addInitScript(({lang,theme})=>{localStorage.setItem('qna-lab-lang',lang);localStorage.setItem('qna-lab-theme',theme);},{lang,theme});
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===base.origin||r.request().url().startsWith('blob:'))return r.continue();offsite.push(u.origin);return r.abort();});
  const p=await ctx.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));
  await p.goto(new URL(path,base).href);await p.locator('.gate-card').waitFor();
  await p.locator('.gate-card input[type=checkbox]').check();await p.locator('.gate-card input[type=password]').fill(actor.token);await p.locator('.gate-card button.primary').click();await p.locator('.sidebar nav').waitFor();
  return {p,ctx};
 };
 const {p:owner,ctx:ownCtx}=await login(sender,'ar',390,'dark');
 const profile=owner.locator('.sidebar nav button').filter({has:owner.locator('svg.icon-profile')});await profile.click();await owner.locator('.profile-identity').waitFor();
 const edit=owner.getByRole('button',{name:'تعديل الحساب',exact:true});await edit.click();
 const dialog=owner.getByRole('dialog');await dialog.getByLabel('الاسم الظاهر').fill('Unsent stale draft');
 const req=async(actor,path,method='GET',data)=>owner.request.fetch(base.origin+path,{method,headers:{Authorization:'Bearer '+actor.token,...(method==='GET'?{}:{'Idempotency-Key':crypto.randomUUID()})},...(data===undefined?{}:{data})});
 // Another authorized fixture tab has already submitted a moderated text change.
 const first=await req(sender,'/v1/me/profile','PATCH',{username:'lab_sender_new',displayName:'Synthetic Approved After Review',bio:'Synthetic private draft',avatar:'initials'});
 assert.equal(first.status(),200);assert.equal((await first.json()).status,'review');
 // Current stale modal gets genuine backend 409 and moves to a truthful owner-only review state.
 const rejected=owner.waitForResponse(r=>r.url().endsWith('/v1/me/profile')&&r.request().method()==='PATCH');
 await dialog.locator('button[type=submit]').click();assert.equal((await rejected).status(),409);await dialog.waitFor({state:'hidden'});
 const pending=owner.locator('[data-profile-review=pending]');await pending.waitFor();assert.equal(await edit.isDisabled(),true);
 assert.ok((await owner.locator('.profile-identity-copy h2').innerText()).includes('متابع تجريبي'));assert.equal(await owner.getByText('Synthetic private draft',{exact:true}).count(),0);
 await owner.screenshot({path:out+'/owner-pending-ar-390.png',animations:'disabled'});
 // Another authenticated account sees only the old public profile; no review flag/draft leaked.
 const {p:visitor,ctx:visitCtx}=await login(creator,'en',1440,'light','/u/lab_sender?api=local');
 await visitor.locator('.receiver-profile').waitFor();
 assert.equal(await visitor.locator('[data-profile-review]').count(),0);
 assert.equal(await visitor.getByText('Synthetic Approved After Review',{exact:true}).count(),0);
 assert.equal(await visitor.getByText('Synthetic private draft',{exact:true}).count(),0);
 const cases=(await (await req(admin,'/v1/admin/reports')).json()).items.filter(x=>x.kind==='profile'&&x.status==='open'&&x.targetId===sender.id);assert.equal(cases.length,1);
 const decision=await req(admin,'/v1/admin/reports/'+cases[0].id+'/decision','POST',{decision:'approve',note:'Synthetic profile review fixture'});assert.equal(decision.status(),200);
 await owner.getByRole('button',{name:'حدّث حالة المراجعة',exact:true}).click();await owner.getByText('Synthetic Approved After Review',{exact:true}).waitFor();assert.equal(await pending.count(),0);assert.equal(await edit.isDisabled(),false);
 // A successful UI-owned action presents "sent for review", not fake publication, then gate persists on navigation.
 await edit.click();await dialog.getByLabel('الاسم الظاهر').fill('Second synthetic review candidate');
 await dialog.locator('button[type=submit]').click();await dialog.waitFor({state:'hidden'});await pending.waitFor();
 assert.equal(await owner.getByText('Second synthetic review candidate',{exact:true}).count(),0);
 assert.equal(await owner.getByText('بعتنا تعديل حسابك للمراجعة.',{exact:true}).count(),1);
 assert.equal(await edit.isDisabled(),true);
 // On a fresh session the server's current pending status still gates profile editing.
 await ownCtx.close();const {p:again,ctx:againCtx}=await login(sender,'en',320,'light');
 await again.locator('.sidebar nav button').filter({has:again.locator('svg.icon-profile')}).click();
 await again.locator('[data-profile-review=pending]').waitFor();
 assert.equal(await again.getByRole('button',{name:'Edit profile',exact:true}).isDisabled(),true);
 await again.screenshot({path:out+'/owner-pending-en-320.png',animations:'disabled'});
 assert.ok(await again.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(offsite,[]);assert.deepEqual(errors,[]);
 await againCtx.close();await visitCtx.close();
 console.log('PASS real HTTP stale concurrent draft 409, pending owner-only, visitor no leak, independent moderator approved, explicit refresh unlock, accepted new draft not public, persisted pending after fresh session, AR+EN responsive');
}finally{await b.close()}
