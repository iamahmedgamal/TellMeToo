// TellMeToo trial-link Worker: serves the built web app shell (synthetic
// lab data, clearly labelled trial) from KV. No API, no auth, no real user
// data — /v1/* answers an honest 404. This is a trial proof, not a launch.
// Assets are stored gzipped + base64 in chunks (see prepare-assets.mjs):
//   manifest        -> {version, files:{"/path":{type,parts}}}
//   f:<path>:<i>    -> base64 chunk i of the gzipped file
const HEADERS={
 'x-robots-tag':'noindex, nofollow',
 'x-content-type-options':'nosniff',
 'referrer-policy':'no-referrer',
 'content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; worker-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
};
let cachedManifest=null,cachedAt=0;
async function manifest(env){
 if(cachedManifest&&Date.now()-cachedAt<60000)return cachedManifest;
 const raw=await env.ASSETS.get('manifest');
 if(!raw)return null;
 cachedManifest=JSON.parse(raw);cachedAt=Date.now();
 return cachedManifest;
}
function decode(parts){
 const b64=parts.join('');
 const bin=atob(b64);
 const bytes=new Uint8Array(bin.length);
 for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
 return bytes;
}
export default{
 async fetch(request,env){
  const url=new URL(request.url);
  if(request.method!=='GET'&&request.method!=='HEAD')
   return new Response('Method not allowed',{status:405,headers:HEADERS});
  if(url.pathname.startsWith('/v1/'))
   return Response.json({error:{code:'trial_no_api',message:'Trial version: no server, no real data.'}},{status:404,headers:HEADERS});
  const m=await manifest(env);
  if(!m)return new Response('Trial assets not uploaded yet',{status:503,headers:HEADERS});
  let path=url.pathname==='/'?'/index.html':url.pathname;
  if(!m.files[path]){
   // SPA fallback for app routes (/u/<name>, /obs/<slug>); real missing
   // files with an extension stay an honest 404.
   if(/\.[a-z0-9]+$/i.test(path))return new Response('Not found',{status:404,headers:HEADERS});
   path='/index.html';
  }
  const file=m.files[path];
  const parts=await Promise.all(
   Array.from({length:file.parts},(_,i)=>env.ASSETS.get(`f:${path}:${i}`)));
  if(parts.some(p=>p==null))return new Response('Trial asset incomplete',{status:503,headers:HEADERS});
  const immutable=path.startsWith('/assets/');
  const body=request.method==='HEAD'
   ? null
   : new Response(decode(parts)).body.pipeThrough(new DecompressionStream('gzip'));
  return new Response(body,{
   headers:{...HEADERS,
    'content-type':file.type,
    'cache-control':immutable?'public, max-age=31536000, immutable':'no-cache'}
  });
 }
};
