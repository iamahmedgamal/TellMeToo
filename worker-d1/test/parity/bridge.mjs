/** Test-only loopback HTTP bridge. DB controls over child stdin, never HTTP. */
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
const schema=(await readFile('migrations/0001-core.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
const guard=await readFile('migrations/0002-usage-guard.sql','utf8');
const overview=await readFile('migrations/0004-admin-overview-index.sql','utf8');
const safety=(await readFile('migrations/0003-recipient-safety.sql','utf8')).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
let mf,db,key,dir;
const stable=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(stable).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
async function reset(){
 if(mf)await mf.dispose();if(dir)await rm(dir,{recursive:true,force:true});dir=await mkdtemp(join(tmpdir(),'qna-parity-'));key=randomBytes(32);
 mf=new Miniflare({...convertV4MiniflareOptions({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01',d1Databases:{DB:'parity-local'},bindings:{QNA_LOCAL_KEY:key.toString('hex'),QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'}}),resourcePersistencePath:dir});
 db=await mf.getD1Database('DB');await db.batch(schema.map(s=>db.prepare(s)));await db.prepare(guard).run();await db.batch(safety.map(s=>db.prepare(s)));await db.prepare(overview).run();
}
const http=createServer(async(req,res)=>{
 try{const chunks=[];let n=0;for await(const c of req){n+=c.length;if(n>65536){res.writeHead(413);res.end();return}chunks.push(c)};let result=await mf.dispatchFetch('http://local.test'+req.url,{method:req.method,headers:req.headers,body:req.method==='GET'?undefined:Buffer.concat(chunks)});res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()))}catch{res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"bridge_failure"}')}
});
await reset();await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
process.stdout.write(JSON.stringify({port:http.address().port})+'\n');
const reader=createInterface({input:process.stdin,crlfDelay:Infinity});
for await(const line of reader){
 let r;
 try{let c=JSON.parse(line);
 if(c.op==='reset'){await reset();r={ok:true}}
 else if(c.op==='seed'){
 let id=randomUUID(),token=randomBytes(32).toString('base64url'),uidDigest=createHmac('sha256',createHmac('sha256',key).update('qna-d1-digest-v1').digest()).update(stable(['username',c.username])).digest('hex');
 await db.batch([db.prepare('INSERT INTO accounts VALUES(?,?,?,?,1)').bind(id,c.role,+c.adult,+c.terms),db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')").bind(id,c.username,c.display),db.prepare('INSERT INTO username_history VALUES(?,?)').bind(uidDigest,id),db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(token).digest('hex'),id,Math.floor(Date.now()/1000)+3600)]);r={id,token};
 }else if(c.op==='guest'){let capKey=createHmac('sha256',key).update('qna-d1-cap-v1').digest();let body=Buffer.from(stable({purpose:'adult_guest',adult:c.adult,terms:c.terms,handle:c.handle,jti:randomUUID(),exp:Math.floor(Date.now()/1000)+300})).toString('base64url');r=body+'.'+createHmac('sha256',capKey).update(body).digest('base64url')}
 else if(c.op==='query'){r=(await db.prepare(c.sql).bind(...c.params).all()).results}
 else if(c.op==='disk'){let files=await readdir(dir,{recursive:true,withFileTypes:true});let out=[];for(let f of files)if(f.isFile()&&/\.sqlite(?:-wal|-shm)?$/.test(f.name))out.push(await readFile(join(f.parentPath,f.name)));r=Buffer.concat(out).toString('base64')}
 else if(c.op==='close'){break}else throw Error('unknown command')
 }catch(e){r={bridgeError:String(e.message)}}
 process.stdout.write(JSON.stringify(r)+'\n');
}
reader.close();process.stdin.destroy();http.closeAllConnections();await new Promise(resolve=>http.close(resolve));await mf.dispose();await rm(dir,{recursive:true,force:true});process.exit(0);
