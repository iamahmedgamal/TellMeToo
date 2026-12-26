import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const key=randomBytes(32).toString('hex'),token=randomBytes(32).toString('base64url');
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'worker.mjs',compatibilityDate:'2025-08-01',d1Databases:{DB:'legacy-safety-fixture'},bindings:{QNA_LOCAL_KEY:key,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'}}));
const db=await mf.getD1Database('DB');
const apply=async path=>db.batch((await readFile(path,'utf8')).replace(/^--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
try{
await test('0003 preserves old blocks and messages, creates unique private handles and default false filtered flag',async()=>{
 await apply('migrations/0001-core.sql');await db.prepare(await readFile('migrations/0002-usage-guard.sql','utf8')).run();
 await db.batch([db.prepare("INSERT INTO accounts VALUES('owner','user',1,1,1)"),db.prepare("INSERT INTO accounts VALUES('other','user',1,1,1)"),db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES('owner','owner','Synthetic owner','initials')"),db.prepare("INSERT INTO synthetic_tokens VALUES(?,?,?)").bind(createHash('sha256').update(token).digest('hex'),'owner',Math.floor(Date.now()/1000)+600),db.prepare("INSERT INTO blocks VALUES('u:owner','u:other')"),db.prepare("INSERT INTO blocks VALUES('u:owner','g:older-fixture')"),db.prepare("INSERT INTO questions(id,recipient,sender,body,kind,visibility,anonymous,public_consent,status,moderation,created) VALUES('old-msg','owner','u:other',?,'question','private',1,0,'hidden','rejected',?)").bind(new Uint8Array([1,2,3]).buffer,Math.floor(Date.now()/1000))]);
 await apply('migrations/0003-recipient-safety.sql');await apply('migrations/0004-admin-overview-index.sql');assert.equal((await db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='cases_overview_idx' AND type='index'").first()).n,1);
 const rows=(await db.prepare('SELECT src,dst,handle FROM blocks ORDER BY dst').all()).results;
 assert.deepEqual(rows.map(r=>r.dst),['g:older-fixture','u:other']);assert.ok(rows.every(r=>/^[0-9a-f]{64}$/.test(r.handle)));assert.notEqual(rows[0].handle,rows[1].handle);
 assert.equal((await db.prepare("SELECT recipient_filtered FROM questions WHERE id='old-msg'").first()).recipient_filtered,0);
 const r=await mf.dispatchFetch('http://local.test/v1/me/blocks',{headers:{Authorization:'Bearer '+token}});assert.equal(r.status,200);const out=await r.json();assert.equal(out.items.length,2);assert.ok(out.items.every(x=>Object.keys(x).sort().join(',')==='blockToken,labelKey'));assert.ok(!JSON.stringify(out).includes('older-fixture'));
})
}finally{await mf.dispose()}
