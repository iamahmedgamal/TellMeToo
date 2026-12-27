// Prepares Cloudflare connector `execute` payloads that upload web/dist
// into the trial KV namespace, chunked so each payload stays well under
// the connector code-argument limit. Usage:
//   npm run build
//   node trial/prepare-assets.mjs <kv-namespace-id> <out-dir>
// Then run each payload file in order (manifest last):
//   /opt/hatch/bin/cloudflare execute --arguments-json "$(cat <file>)"
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const [namespaceId,outDir]=process.argv.slice(2);
if(!namespaceId||!outDir){console.error('usage: prepare-assets.mjs <kv-namespace-id> <out-dir>');process.exit(1)}
const dist=new URL('../dist/',import.meta.url).pathname;
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
 '.css':'text/css; charset=utf-8','.svg':'image/svg+xml',
 '.webmanifest':'application/manifest+json','.json':'application/json'};
const CHUNK=90000; // base64 chars per KV value / connector payload
const files={};const entries=[];
function walk(dir,prefix=''){
 for(const name of fs.readdirSync(dir).sort()){
  const full=path.join(dir,name),rel=prefix+'/'+name;
  if(fs.statSync(full).isDirectory())walk(full,rel);
  else{
   const raw=fs.readFileSync(full);
   const b64=zlib.gzipSync(raw,{level:9}).toString('base64');
   const parts=Math.ceil(b64.length/CHUNK);
   files[rel]={type:TYPES[path.extname(name)]||'application/octet-stream',parts,
    sha256:crypto.createHash('sha256').update(raw).digest('hex')};
   for(let i=0;i<parts;i++)
    entries.push({key:`f:${rel}:${i}`,value:b64.slice(i*CHUNK,(i+1)*CHUNK)});
  }
 }
}
walk(dist);
const manifest={version:new Date().toISOString(),files};
entries.push({key:'manifest',value:JSON.stringify(manifest)});
// Pack entries into bulk payloads under ~105KB of JSON each; manifest stays
// in the final payload so a half-uploaded build is never served.
fs.mkdirSync(outDir,{recursive:true});
let batch=[],size=0,index=0;
const flush=()=>{
 if(!batch.length)return;
 const code=`async () => { const r = await cloudflare.request({method:"PUT",path:\`/accounts/\${accountId}/storage/kv/namespaces/${namespaceId}/bulk\`,body:${JSON.stringify(batch)}}); return {success:r.success,keys:${JSON.stringify(batch.map(e=>e.key))}}; }`;
 fs.writeFileSync(path.join(outDir,`payload-${String(index++).padStart(2,'0')}.json`),
  JSON.stringify({code}));
 batch=[];size=0;
};
for(const entry of entries){
 const entrySize=entry.key.length+entry.value.length+40;
 if(size+entrySize>105000)flush();
 batch.push(entry);size+=entrySize;
}
flush();
console.log(JSON.stringify({files:Object.keys(files),payloads:index,version:manifest.version},null,1));
