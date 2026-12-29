import {test} from 'node:test';
import assert from 'node:assert/strict';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {randomBytes,createHash,randomUUID} from 'node:crypto';import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01',d1Databases:{DB:'sent-history-synthetic'},bindings:{QNA_LOCAL_KEY:'09'.repeat(32),QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'}}));
const db=await mf.getD1Database('DB'),tokens={};
for(const file of ['0001-core.sql','0002-usage-guard.sql','0003-recipient-safety.sql','0004-admin-overview-index.sql','0005-retention-indexes.sql','0006-revocation-cutoff.sql','0007-polls-event-window.sql','0008-production-identity.sql','0009-profile-social-counts.sql']){
 const sql=(await readFile('migrations/'+file,'utf8')).replace(/^--.*$/gm,'');if(sql.includes('CREATE TRIGGER'))await db.prepare(sql).run();else await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
}
for(const [name,role,adult] of [['alice','user',1],['bob','user',1],['carol','user',1],['david','user',1],['admin','admin',1],['minor','user',0]]){
 let uid='fixture-'+name;tokens[name]=randomBytes(32).toString('base64url');await db.batch([db.prepare('INSERT INTO accounts VALUES(?,?,?,?,1)').bind(uid,role,adult,1),db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')").bind(uid,name,'Synthetic '+name),db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(tokens[name]).digest('hex'),uid,Math.floor(Date.now()/1000)+3600)]);
}
const PATH='/v1/me/sent',call=async(who,path,method='GET',body)=>{const headers=who?{Authorization:'Bearer '+tokens[who]}:{};if(method!=='GET')Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':randomUUID()});const response=await mf.dispatchFetch('http://local.test'+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:response.status,body:await response.json()};};
const ok=async(...args)=>{const r=await call(...args);assert.equal(r.status,200,JSON.stringify(r));return r.body;};
const send=(who,to,text,anonymous=true,visibility='private')=>ok(who,'/v1/questions','POST',{recipientUsername:to,text,kind:'question',visibility,anonymous,consentToPublic:visibility==='public'});
try{
 await test('sent history auth, owner-only bounded cursor scope and no recipient state even after report/block/reject',async()=>{
  assert.equal((await call(null,PATH)).status,401);assert.equal((await call('minor',PATH)).status,403);assert.equal((await call('admin',PATH)).status,403);
  const first=await send('alice','bob','Synthetic private first'),second=await send('alice','carol','Synthetic public second',false,'public');
  await send('david','alice','Synthetic inbound only first');await send('david','alice','Synthetic inbound only second');
  const p=await ok('alice',PATH+'?limit=1');assert.ok(p.nextCursor);assert.equal(p.items[0].id,second.id);assert.equal(p.items[0].status,'submitted');assert.equal(p.items[0].anonymous,false);assert.deepEqual(Object.keys(p.items[0]).sort(),['anonymous','createdAt','id','kind','status','text','visibility']);assert.ok(!JSON.stringify(p).includes('fixture-carol'));
  const n=await ok('alice',PATH+'?limit=1&cursor='+encodeURIComponent(p.nextCursor));assert.equal(n.items[0].id,first.id);assert.equal(n.nextCursor,null);
  assert.equal((await call('bob',PATH+'?cursor='+encodeURIComponent(p.nextCursor))).status,400);
  const inbox=await ok('alice','/v1/inbox?limit=1');assert.ok(inbox.nextCursor);assert.equal((await call('alice',PATH+'?cursor='+encodeURIComponent(inbox.nextCursor))).status,400);
  assert.equal((await call('alice',PATH+'?recipient=bob')).status,400);assert.equal((await call('alice',PATH+'?limit=1&limit=2')).status,400);
  assert.deepEqual(await ok('bob',PATH),{items:[],nextCursor:null});
  const before=await ok('alice',PATH);await ok('bob','/v1/reports','POST',{targetId:first.id,reason:'spam'});await ok('bob','/v1/questions/'+first.id+'/block-sender','POST',{});await ok('carol','/v1/questions/'+second.id+'/reject','POST',{});
  assert.deepEqual(await ok('alice',PATH),before);assert.equal((await ok('bob','/v1/inbox')).items.length,0);
  assert.equal((await ok('david',PATH)).items.length,2);assert.ok(!(await ok('david',PATH)).items.some(x=>x.id===first.id));
  await ok('alice','/v1/questions/'+first.id+'/delete','POST',{confirmation:'DELETE_MESSAGE'});assert.deepEqual((await ok('alice',PATH)).items.map(x=>x.id),[second.id]);
 });
 if(process.env.QNA_SENT_HISTORY_BROWSER==='1')await test('actual AR/EN browser through local Web/HTTP Worker entry; sender sees own copy only',async()=>{
  const {createServer}=await import('../../web/node_modules/vite/dist/node/index.js');const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
  let vite,browser;const offsite=[],errors=[];
  try{
   vite=await createServer({root:new URL('../../web/',import.meta.url).pathname,configFile:false,server:{host:'127.0.0.1',port:0,strictPort:true},plugins:[{name:'local-synthetic-http',configureServer(server){server.middlewares.use(async(req,res,next)=>{
    if(!req.url.startsWith('/v1/'))return next();try{const parts=[];for await(const p of req)parts.push(p);const body=Buffer.concat(parts);const r=await mf.dispatchFetch('http://local.test'+req.url,{method:req.method,headers:req.headers,...(body.length?{body}:{})});res.statusCode=r.status;r.headers.forEach((v,k)=>res.setHeader(k,v));res.end(Buffer.from(await r.arrayBuffer()));}catch{res.statusCode=500;res.end('{}');}
   })}}]});await vite.listen();const base='http://127.0.0.1:'+vite.httpServer.address().port;
   browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
   async function login(who,lang,width,path='/?api=local'){
    const c=await browser.newContext({viewport:{width,height:900},locale:lang==='ar'?'ar-EG':'en-US'});await c.addInitScript(l=>localStorage.setItem('qna-lab-lang',l),lang);
    await c.route('**/*',r=>{if(r.request().url().startsWith(base+'/')||r.request().url().startsWith('blob:'))return r.continue();offsite.push(r.request().url());return r.abort();});
    const p=await c.newPage();p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));await p.goto(base+path);await p.locator('.gate-card input[type=checkbox]').check();await p.locator('.gate-card input[type=password]').fill(tokens[who]);await p.locator('.gate-card button.primary').click();await p.locator('.sidebar nav').waitFor();return {p,c};
   }
   const {p,c}=await login('carol','en',390,'/u/david?api=local');await p.getByRole('button',{name:'Ask me',exact:true}).click();
   const d=p.getByRole('dialog');await d.getByLabel('Your message').fill('Synthetic private sent UI');await d.getByRole('button',{name:'Anonymous',exact:true}).click();
   await d.locator('button[type=submit]').click();await d.waitFor({state:'hidden'});
   await p.locator('.sidebar nav button').filter({has:p.locator('svg.icon-inbox')}).click();await p.getByRole('button',{name:'Sent messages',exact:true}).click();await p.getByText('Synthetic private sent UI',{exact:true}).waitFor();
   assert.equal(await p.locator('[data-sent-message]').count(),1);assert.equal(await p.getByText('Submitted',{exact:true}).count(),1);assert.equal(await p.getByText('Sent anonymously',{exact:false}).count(),1);
   assert.equal(await p.locator('[data-sent-message] button').count(),0);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   const recipient=await login('david','ar',320);await recipient.p.locator('.sidebar nav button').filter({has:recipient.p.locator('svg.icon-inbox')}).click();await recipient.p.getByText('Synthetic private sent UI',{exact:true}).waitFor();
   await recipient.p.getByRole('button',{name:'اللي بعتّه',exact:true}).click();await recipient.p.locator('[data-sent-message]').first().waitFor();assert.equal(await recipient.p.getByText('Synthetic private sent UI',{exact:true}).count(),0);assert.equal(await recipient.p.locator('[data-sent-message]').count(),2);assert.ok(await recipient.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(offsite,[]);assert.deepEqual(errors,[]);
   await c.close();await recipient.c.close();
  }finally{await browser?.close();await vite?.close();}
 });
}finally{await mf.dispose();}
