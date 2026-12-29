import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.QA_URL||'http://127.0.0.1:4282');assert.equal(base.hostname,'127.0.0.1');
const {sender,eventSender,admin}=JSON.parse(process.env.QNA_FIXTURES);
const out=process.env.QA_OUTPUT||'evidence';await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
function withMeta(data){
 const body=Buffer.from('Comment\0synthetic-metadata-must-not-survive');
 const type=Buffer.from('tEXt');
 const crcBuffer=Buffer.concat([type,body]);
 let crc=0xffffffff;for(const n of crcBuffer){crc^=n;for(let k=0;k<8;k++)crc=(crc>>>1)^(0xedb88320&-(crc&1));}
 const size=Buffer.alloc(4),check=Buffer.alloc(4);size.writeUInt32BE(body.length);check.writeUInt32BE((crc^0xffffffff)>>>0);
 return Buffer.concat([data.subarray(0,33),size,type,body,check,data.subarray(33)]);
}
try{
 for(const [lang,width,theme] of [['en',320,'dark'],['ar',1440,'light']]){
  const ar=lang==='ar',phrase=(a,b)=>ar?a:b;
  const ctx=await browser.newContext({viewport:{width,height:900},locale:ar?'ar-EG':'en-US',colorScheme:theme});
  await ctx.addInitScript(({lang,theme})=>{localStorage.setItem('qna-lab-lang',lang);localStorage.setItem('qna-lab-theme',theme);},{lang,theme});
  const p=await ctx.newPage(),offsite=[],errors=[],requests=[];p.setDefaultTimeout(7000);
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===base.origin||r.request().url().startsWith('blob:')){if(u.pathname.startsWith('/v1'))requests.push({path:u.pathname,method:r.request().method(),payload:r.request().postData()});return r.continue();}offsite.push(u.origin);return r.abort();});
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(new URL('/?api=local',base).href);await p.locator('.gate-card').waitFor();
  assert.equal(await p.locator('html').getAttribute('lang'),lang);
  await p.locator('.gate-card input[type=checkbox]').check();await p.locator('.gate-card input[type=password]').fill((ar?eventSender:sender).token);await p.locator('.gate-card button.primary').click();
  await p.locator('.sidebar nav button').filter({has:p.locator('svg.icon-profile')}).click();await p.locator('.profile-identity').waitFor();
  const edit=p.getByRole('button',{name:phrase('تعديل الحساب','Edit profile'),exact:true});
  await edit.click();const d=p.getByRole('dialog');await d.locator('.local-avatar').waitFor();
  const synthetic=await p.evaluate(async()=>{const c=document.createElement('canvas');c.width=300;c.height=150;const g=c.getContext('2d');g.fillStyle='#14285b';g.fillRect(0,0,300,150);g.fillStyle='#bf4c22';g.fillRect(75,0,150,150);return {png:Array.from(new Uint8Array(await new Promise(r=>c.toBlob(r,'image/png')).then(b=>b.arrayBuffer()))),jpeg:Array.from(new Uint8Array(await new Promise(r=>c.toBlob(r,'image/jpeg')).then(b=>b.arrayBuffer())))};});
  const png=withMeta(Buffer.from(synthetic.png)),jpeg=Buffer.from(synthetic.jpeg);
  requests.length=0;
  const pick=(name,mimeType,buffer)=>d.locator('input[type=file]').setInputFiles({name,mimeType,buffer});
  await pick('synthetic.png','image/png',png);
  const preview=d.locator('.local-avatar-portrait img');await preview.waitFor();
  const data=await preview.evaluate(async img=>{await img.decode();const b=await (await fetch(img.src)).arrayBuffer();const c=document.createElement('canvas');c.width=c.height=384;const g=c.getContext('2d');g.drawImage(img,0,0);return {width:img.naturalWidth,height:img.naturalHeight,bytes:Array.from(new Uint8Array(b)),corners:[...g.getImageData(32,32,1,1).data]};});
  assert.equal(data.width,384);assert.equal(data.height,384);assert.deepEqual(data.corners,[191,76,34,255]);assert.ok(!Buffer.from(data.bytes).includes(Buffer.from('synthetic-metadata-must-not-survive')));
  assert.deepEqual(requests,[]);assert.equal(await d.locator('input[type=file]').inputValue(),'');
  await p.screenshot({path:out+'/'+lang+'-'+width+'-preview.png'});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const revoked=await preview.getAttribute('src');
  await d.getByRole('button',{name:phrase('إزالة المعاينة','Clear preview')}).click();assert.equal(await preview.count(),0);
  assert.equal(await p.evaluate(async url=>{try{await fetch(url);return false}catch{return true}},revoked),true);
  await pick('spoof.png','image/png',Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>throw Error("bad")</script></svg>'));await d.locator('.local-avatar [role=alert]').waitFor();assert.equal(await preview.count(),0);
  await pick('too-big.jpg','image/jpeg',Buffer.alloc(8*1024*1024+1));await d.getByText(phrase('حجم الصورة أكبر من 8 ميجابايت.','The image is larger than 8 MB.')).waitFor();
  const huge=Buffer.from(png);huge.writeUInt32BE(5000,16);await pick('too-wide.png','image/png',huge);await d.getByText(phrase('أبعاد الصورة كبيرة جدًا. اختار صورة أصغر.','Image dimensions are too large. Choose a smaller image.')).waitFor();
  await pick('valid.jpg','image/jpeg',jpeg);await preview.waitFor();
  assert.equal(await preview.evaluate(async img=>{await img.decode();return img.naturalWidth}),384);
  assert.deepEqual(requests,[]);
  // Existing text save remains the only HTTP write; preview never becomes an avatar payload.
  await d.getByLabel(phrase('الاسم الظاهر','Display name')).fill('Test profile text');
  const save=d.locator('button[type=submit]');await save.click();await d.waitFor({state:'hidden'});
  const writes=requests.filter(r=>r.method!=='GET');
  assert.equal(writes.length,1);assert.equal(writes[0].path,'/v1/me/profile');
  const payload=JSON.parse(writes[0].payload);assert.deepEqual(Object.keys(payload).sort(),['avatar','bio','displayName','username']);assert.equal(payload.avatar,'initials');assert.equal(payload.displayName,'Test profile text');
  assert.ok(!JSON.stringify(payload).includes('blob:'));
  await p.locator('[data-profile-review=pending]').waitFor();assert.equal(await edit.isDisabled(),true);
  const auth={Authorization:'Bearer '+admin.token};
  const review=(await (await p.request.get(base.origin+'/v1/admin/reports',{headers:auth})).json()).items.find(r=>r.kind==='profile'&&r.targetId===(ar?eventSender:sender).id&&r.status==='open');
  assert.ok(review);
  const result=await p.request.post(base.origin+'/v1/admin/reports/'+review.id+'/decision',{headers:{...auth,'Idempotency-Key':crypto.randomUUID()},data:{decision:'reject',note:'Synthetic avatar test; clear pending draft'}});
  assert.equal(result.status(),200);
  await p.getByRole('button',{name:phrase('حدّث حالة المراجعة','Refresh review status')}).click();
  await p.waitForFunction(()=>!document.querySelector('[data-profile-review]'));
  await edit.click();await d.locator('.local-avatar').waitFor();assert.equal(await d.locator('.local-avatar-portrait img').count(),0);await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);assert.deepEqual(offsite,[]);await ctx.close();console.log('PASS',lang,width,'canonical crop and metadata, clear/revoke, spoof, bytes/dimensions, real HTTP text-only save, no offsite requests');
 }
}finally{await browser.close();}
