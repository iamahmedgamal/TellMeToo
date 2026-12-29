// Actual browser UI -> HTTP loopback -> workerd local D1/R2 fixture. No deployed routes.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createServer} from '../../web/node_modules/vite/dist/node/index.js';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const modules=await Promise.all(['media-lab/entry.mjs','media-lab/png.mjs','worker.mjs'].map(async path=>({type:'ESModule',path,contents:await readFile(path,'utf8')})));
modules.unshift({type:'ESModule',path:'ui-fixture-entry.mjs',contents:"import media from './media-lab/entry.mjs';import core from './worker.mjs';export default {fetch(r,e){return new URL(r.url).pathname.startsWith('/local-media/')?media.fetch(r,e):core.fetch(r,e)}};"});
const mf=new Miniflare(convertV4MiniflareOptions({modules,compatibilityDate:'2025-08-01',d1Databases:{DB:'core-ui-fixture',MEDIA_DB:'media-ui-fixture'},r2Buckets:{MEDIA_OBJECTS:'private-ui-objects'},bindings:{QNA_LOCAL_KEY:'01'.repeat(32),QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test',QNA_LOCAL_MEDIA_LAB:'explicit-local-media-test'}}));
const core=await mf.getD1Database('DB'),db=await mf.getD1Database('MEDIA_DB'),bucket=await mf.getR2Bucket('MEDIA_OBJECTS');
let vite,browser;
try{
 for(const file of ['0001-core.sql','0002-usage-guard.sql','0003-recipient-safety.sql','0004-admin-overview-index.sql','0005-retention-indexes.sql','0006-revocation-cutoff.sql','0007-polls-event-window.sql','0008-production-identity.sql','0009-profile-social-counts.sql']){
  const sql=(await readFile('migrations/'+file,'utf8')).replace(/^--.*$/gm,'');
  if(sql.includes('CREATE TRIGGER'))await core.prepare(sql).run();else await core.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>core.prepare(s)));
 }
 const schema=(await readFile('media-lab/schema.sql','utf8')).replace(/^--.*$/gm,'');const at=schema.indexOf('CREATE TRIGGER');
 await db.batch(schema.slice(0,at).split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));await db.prepare(schema.slice(at).trim()).run();
 const tokens={};for(const n of ['alice','bob']){
  const uid='fixture-'+n;tokens[n]=randomBytes(32).toString('base64url');
  await core.batch([core.prepare('INSERT INTO accounts VALUES(?,?,?,?,1)').bind(uid,'user',1,1),core.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')").bind(uid,n,'Synthetic '+n),core.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(tokens[n]).digest('hex'),uid,Math.floor(Date.now()/1000)+3600)]);
 }
 process.env.VITE_LOCAL_PRIVATE_PHOTO_FIXTURE='explicit-synthetic-photo-ui';
 const requests=[];
 vite=await createServer({root:new URL('../../web/',import.meta.url).pathname,configFile:false,server:{host:'127.0.0.1',port:0,strictPort:true},plugins:[{name:'local-ui-test-only',configureServer(server){server.middlewares.use(async(req,res,next)=>{
  if(!req.url.startsWith('/v1/')&&!req.url.startsWith('/local-media/'))return next();
  try{const parts=[];for await(const p of req)parts.push(p);const body=Buffer.concat(parts);
   if(req.url.startsWith('/local-media/'))requests.push({method:req.method,path:req.url,consent:req.headers['x-profile-photo-consent'],size:body.length});
   const r=await mf.dispatchFetch('http://local.example'+req.url,{method:req.method,headers:req.headers,...(body.length?{body}:{})});
   res.statusCode=r.status;r.headers.forEach((v,k)=>res.setHeader(k,v));res.end(Buffer.from(await r.arrayBuffer()));
  }catch(e){res.statusCode=500;res.end('{}');}
 })}}]});
 await vite.listen();const base='http://127.0.0.1:'+vite.httpServer.address().port;
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 const offsite=[],errors=[];
 async function login(who,lang,width,path='/?api=local'){
  const context=await browser.newContext({viewport:{width,height:900},locale:lang==='ar'?'ar-EG':'en-US'});
  await context.addInitScript(l=>localStorage.setItem('qna-lab-lang',l),lang);
  await context.route('**/*',r=>{if(r.request().url().startsWith(base+'/')||r.request().url().startsWith('blob:'))return r.continue();offsite.push(r.request().url());return r.abort();});
  const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000);await p.goto(base+path);
  await p.locator('.gate-card input[type=checkbox]').check();await p.locator('.gate-card input[type=password]').fill(tokens[who]);await p.locator('.gate-card button.primary').click();await p.locator('.sidebar nav').waitFor();
  return {p,context};
 }
 const {p,context}=await login('alice','en',390);await p.locator('.sidebar nav button').filter({has:p.locator('svg.icon-profile')}).click();
 await p.locator('[data-photo-fixture=none]').waitFor();
 const raw=await p.evaluate(async()=>{const c=document.createElement('canvas');c.width=640;c.height=320;const x=c.getContext('2d');x.fillStyle='#236598';x.fillRect(0,0,640,320);return Array.from(new Uint8Array(await (await new Promise(r=>c.toBlob(r,'image/png'))).arrayBuffer()));});
 const fixture=p.locator('[data-photo-fixture]');
 await fixture.locator('input[type=file]').setInputFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('not-an-image')});
 await fixture.getByRole('alert').waitFor();assert.ok((await fixture.getByRole('alert').innerText()).includes('Choose a still JPEG or PNG')||(await fixture.getByRole('alert').innerText()).includes('could not be read'));assert.equal(requests.filter(x=>x.method==='POST').length,0);
 await fixture.locator('input[type=file]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(raw)});
 await fixture.locator('img').waitFor();
 await fixture.getByRole('button',{name:'Clear preview'}).click();assert.equal(await fixture.locator('img').count(),0);assert.equal(requests.filter(x=>x.method==='POST').length,0);
 await fixture.locator('input[type=file]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(raw)});
 await fixture.locator('img').waitFor();const submit=fixture.getByRole('button',{name:'Send for private review'});assert.equal(await submit.isDisabled(),true);
 assert.equal(requests.filter(x=>x.method==='POST').length,0);
 await fixture.locator('input[type=checkbox]').check();await submit.click();await p.locator('[data-photo-fixture=pending_review]').waitFor();
 assert.equal(await fixture.locator('time').count(),1);assert.ok(await fixture.locator('time').getAttribute('datetime'));assert.equal(requests.filter(x=>x.method==='POST').length,1);assert.equal(requests.find(x=>x.method==='POST').consent,'profile-photo-review-v1');
 assert.equal((await bucket.list()).objects.length,1);assert.equal((await db.prepare('SELECT count(*) n FROM profile_media').first()).n,1);
 assert.equal(await p.locator('.profile-identity .avatar img').count(),0);assert.equal((await core.prepare("SELECT avatar FROM profiles WHERE uid='fixture-alice'").first()).avatar,'initials');
 const visitor=await login('bob','ar',320,'/u/alice?api=local');await visitor.p.locator('.receiver-profile').waitFor();assert.equal(await visitor.p.locator('[data-photo-fixture]').count(),0);
 await context.close();const again=await login('alice','ar',320);await again.p.locator('.sidebar nav button').filter({has:again.p.locator('svg.icon-profile')}).click();await again.p.locator('[data-photo-fixture=pending_review]').waitFor();
 const deleteBtn=again.p.getByRole('button',{name:'اسحب واحذف الصورة'});assert.equal(await deleteBtn.isDisabled(),true);await again.p.locator('[data-photo-fixture] input[type=checkbox]').check();await deleteBtn.click();await again.p.locator('[data-photo-fixture=none]').waitFor();
 assert.equal((await bucket.list()).objects.length,0);assert.equal((await db.prepare('SELECT count(*) n FROM profile_media').first()).n,0);
 // Actual quota refusal occurs without a second staged object or automatic retry.
 await db.prepare("UPDATE profile_media_daily SET amount=3 WHERE scope='owner' AND actor='fixture-alice'").run();
 const arFixture=again.p.locator('[data-photo-fixture]');
 await arFixture.locator('input[type=file]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(raw)});await arFixture.locator('img').waitFor();
 await arFixture.locator('input[type=checkbox]').check();await arFixture.getByRole('button',{name:'إرسال للمراجعة الخاصة'}).click();
 await arFixture.getByText('وصلت للحد اليومي للتجربة. مش هنحاول رفع الصورة تاني تلقائيًا.',{exact:true}).waitFor();
 assert.equal(requests.filter(x=>x.method==='POST'&&x.path.endsWith('/profile-photo')).length,2);
 assert.equal((await bucket.list()).objects.length,0);assert.equal((await db.prepare('SELECT count(*) n FROM profile_media').first()).n,0);
 assert.equal(await again.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.deepEqual(offsite,[]);assert.deepEqual(errors,[]);
 await again.context.close();await visitor.context.close();
 console.log('PASS actual browser consent-gated PNG transfer to local encrypted D1/R2; visitor no image/status; owner fresh session pending; explicit withdrawal removes bytes; invalid file/canceled preview no POST, exact quota rejection, expiry visible, EN 390 + AR 320, no external network');
}finally{await browser?.close();await vite?.close();await mf.dispose();}
