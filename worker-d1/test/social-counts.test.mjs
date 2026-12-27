import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
test('real Worker/D1 social counts are indexed, authenticated and block/suspension safe',async()=>{
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01',d1Databases:{DB:'local-social-counts-fixture'},bindings:{QNA_LOCAL_KEY:randomBytes(32).toString('hex'),QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'}}));
 try{
  const db=await mf.getD1Database('DB');
  for(const file of (await readdir('migrations')).filter(f=>f.endsWith('.sql')).sort()){
   const source=await readFile('migrations/'+file,'utf8');if(file.startsWith('0002-')){await db.prepare(source).run();continue;}
   const sql=source.replace(/^--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);await db.batch(sql.map(x=>db.prepare(x)));
  }
  const tokens={},ids={};
  for(const [name,role,adult] of [['alice','user',1],['bob','user',1],['carol','user',1],['admin','admin',1],['minor','user',0]]){
   const id=ids[name]='fixture-'+name;tokens[name]=randomBytes(32).toString('base64url');
   await db.batch([db.prepare('INSERT INTO accounts VALUES(?,?,?,?,1)').bind(id,role,adult,1),db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')").bind(id,name,'Synthetic '+name),db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)').bind(createHash('sha256').update(tokens[name]).digest('hex'),id,Math.floor(Date.now()/1000)+3600)]);
  }
  const call=async(who,path,method='GET',body,status=200)=>{
   const headers=who?{Authorization:'Bearer '+tokens[who]}:{};
   if(method!=='GET'){headers['Content-Type']='application/json';headers['Idempotency-Key']=randomUUID()}
   const r=await mf.dispatchFetch('http://local.test/v1'+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(body)});
   const out=await r.json();assert.equal(r.status,status,JSON.stringify(out));return out;
  },get=(who,path,status=200)=>call(who,path,'GET',undefined,status),follow=(a,b,on=true)=>call(a,'/profiles/'+b+'/follow','POST',{follow:on}),block=(a,b,on=true)=>call(a,'/profiles/'+b+'/block','POST',{blocked:on});
  const zero={followers:0,following:0},own='/me/social-counts',other='/profiles/alice/social-counts';
  await get(null,own,401);await get(null,other,401);await get('minor',other,403);
  assert.deepEqual(await get('alice',own),zero);
  assert(!Object.hasOwn(await get(null,'/profiles/alice'),'socialCounts'));
  await follow('bob','alice');await follow('bob','alice');await follow('carol','alice');await follow('alice','bob');
  assert.deepEqual(await get('alice',own),{followers:2,following:1});
  assert.deepEqual(await get('carol',other),{followers:2,following:1});
  assert.deepEqual(await get('bob',own),{followers:1,following:1});
  // Synthetic stale edges from deactivated or administratively suspended accounts are not counted.
  await db.prepare('UPDATE accounts SET active=0 WHERE id=?').bind(ids.carol).run();
  assert.deepEqual(await get('alice',own),{followers:1,following:1});
  await db.prepare('INSERT INTO blocked_principals VALUES(?)').bind('u:'+ids.bob).run();
  assert.deepEqual(await get('alice',own),zero);
  await db.prepare('DELETE FROM blocked_principals WHERE principal=?').bind('u:'+ids.bob).run();
  await block('alice','bob');await get('bob',other,404);assert.deepEqual(await get('alice',own),zero);
  await block('alice','bob',false);assert.deepEqual(await get('alice',own),zero);
  await follow('bob','alice');await follow('bob','alice',false);assert.deepEqual(await get('bob',other),zero);
  await get('alice','/profiles/unknown/social-counts',404);
  assert.equal((await get('alice','/creator/stats')).followers,0);
  const plan=await db.prepare('EXPLAIN QUERY PLAN SELECT count(*) FROM follows WHERE dst=?').bind(ids.alice).all();
  assert.match(JSON.stringify(plan.results),/follows_dst_src/);
 }finally{await mf.dispose()}
});
