// Optional local compatibility check against the actual Web avatar preparation module.
// No network endpoints, real users or files: Chromium canvas constructs a synthetic rectangle.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {canonicalAvatarPng} from '../media-lab/png.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const client=await readFile(new URL('../../web/src/avatar-preview.mjs',import.meta.url),'utf8');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage();
 await page.setContent('<title>Synthetic media crop fixture</title>');
 await page.addScriptTag({content:client.replace(/^export /gm,'')+'\nwindow.testPrepareAvatar=prepareLocalAvatar;'});
 const arr=await page.evaluate(async()=>{
  const c=document.createElement('canvas');c.width=640;c.height=320;const ctx=c.getContext('2d');ctx.fillStyle='#203657';ctx.fillRect(0,0,640,320);ctx.fillStyle='#ed9b39';ctx.fillRect(160,0,320,320);
  const png=await new Promise(r=>c.toBlob(r,'image/png')),avatar=await window.testPrepareAvatar(new File([png],'synthetic.png',{type:'image/png'}));
  return Array.from(new Uint8Array(await avatar.arrayBuffer()));
 });
 const normalized=await canonicalAvatarPng(Uint8Array.from(arr));assert.ok(normalized.length>0);
 const details=await page.evaluate(async bytes=>{const bitmap=await createImageBitmap(new Blob([Uint8Array.from(bytes)],{type:'image/png'}));const c=document.createElement('canvas');c.width=c.height=384;const ctx=c.getContext('2d');ctx.drawImage(bitmap,0,0);const result={w:bitmap.width,h:bitmap.height,pixel:[...ctx.getImageData(32,32,1,1).data]};bitmap.close();return result;},Array.from(normalized));
 assert.deepEqual(details,{w:384,h:384,pixel:[237,155,57,255]});
 console.log('PASS actual Web avatar preparation -> server canonical PNG -> Chromium decoder, 384px center crop unchanged');
}finally{await browser.close();}
