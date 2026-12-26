// LOCAL-ONLY test driver. Not a runtime verifier or an authentication endpoint.
// Auth Emulator issues UNSIGNED JWTs; accept only tokens obtained in this process
// and checked with that emulator. Re-sign a minimal identity using an ephemeral TEST
// key to exercise the unchanged Worker signature verifier + D1 authorization.
// Never deploy or accept unsigned tokens in a hosted Worker.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire,stripTypeScriptTypes} from 'node:module';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {randomBytes,createHmac,randomUUID} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

const project='demo-tellmetoo-auth';
const host='http://127.0.0.1:19129';
if(process.env.TELLMETOO_AUTH_EMULATOR!=='local-only' || process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:19129') throw Error('explicit isolated local-only test gate required');
const sdkDir=process.env.TELLMETOO_FIREBASE_SDK_DIR;
if(!sdkDir) throw Error('provide isolated directory with Firebase Web SDK 10.14.1');
const require=createRequire(resolve(sdkDir,'package.json'));
assert.equal(require('firebase/package.json').version,'10.14.1');
const {initializeApp,deleteApp}=require('firebase/app');
const {getAuth,connectAuthEmulator,GoogleAuthProvider,signInWithCredential,signOut,signInAnonymously}=require('firebase/auth');
const apps=[];
const issued=new Set();
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const parse=x=>JSON.parse(Buffer.from(x,'base64url').toString('utf8'));
function client(){
 const app=initializeApp({apiKey:'synthetic-key',projectId:project,authDomain:project+'.invalid'},'lab-'+randomUUID());
 apps.push(app);
 const auth=getAuth(app);connectAuthEmulator(auth,host,{disableWarnings:true});return auth;
}
async function signin(auth,name){
 const credential=GoogleAuthProvider.credential(JSON.stringify({sub:'synthetic-'+name,email:name+'@example.invalid',email_verified:true}));
 const {user}=await signInWithCredential(auth,credential);
 const token=await user.getIdToken(true);
 issued.add(token);
 return {auth,uid:user.uid,token};
}
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',pair.publicKey),kid:'ephemeral-test-key',alg:'RS256',use:'sig'};
async function bridge(token,custom={}){
 // No HTTP listener for bridge; this private function has no user inputs in runtime.
 assert.ok(issued.has(token),'not issued in the current isolated SDK test');
 const parts=token.split('.');
 assert.equal(parts.length,3); assert.equal(parts[2],'');assert.equal(parse(parts[0]).alg,'none');
 const claims=parse(parts[1]);const now=Math.floor(Date.now()/1000);
 assert.equal(claims.aud,project);assert.equal(claims.iss,'https://securetoken.google.com/'+project);
 assert.ok(claims.exp>now); assert.equal(claims.firebase.sign_in_provider,'google.com');
 const response=await fetch(host+'/identitytoolkit.googleapis.com/v1/accounts:lookup?key=synthetic-key',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token}),redirect:'error'
 });
 assert.ok(response.ok,'emulator lookup failed');
 const {users}=await response.json(); assert.equal(users.length,1);assert.equal(users[0].localId,claims.sub);
 assert.ok(users[0].providerUserInfo.some(p=>p.providerId==='google.com'));
 const payload={iss:claims.iss,aud:project,sub:claims.sub,auth_time:claims.auth_time,iat:now,exp:now+90,firebase:{sign_in_provider:'google.com'},...custom};
 const body=encode({alg:'RS256',kid:jwk.kid,typ:'JWT'})+'.'+encode(payload);
 return body+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(body))).toString('base64url');
}
const worker=await readFile(new URL('../worker.mjs',import.meta.url),'utf8');
const verifier=stripTypeScriptTypes(await readFile(new URL('../test/fixtures/firebase-id-token.ts',import.meta.url),'utf8'),{mode:'transform'});
const entry=`import {fetchHandler} from './worker.mjs';import {createFirebaseVerifier,extractBearer} from './verifier.mjs';
let verifier; export default {fetch(req,env){verifier??=createFirebaseVerifier({projectId:'demo-tellmetoo-auth',fetcher:async(url,init)=>{if(url!=='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'||init.redirect!=='error')throw Error('network disabled');return Response.json({keys:[env.TEST_JWK]},{headers:{'Cache-Control':'max-age=60'}})}});return fetchHandler(req,env,r=>verifier(extractBearer(r.headers)))}};`;
const localKey=randomBytes(32).toString('hex');
const mf=new Miniflare(convertV4MiniflareOptions({modules:[{type:'ESModule',path:'entry.mjs',contents:entry},{type:'ESModule',path:'worker.mjs',contents:worker},{type:'ESModule',path:'verifier.mjs',contents:verifier}],compatibilityDate:'2025-08-01',d1Databases:{DB:'tellmetoo-local-auth'},bindings:{QNA_LOCAL_KEY:localKey,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test',TEST_JWK:jwk}}));
const db=await mf.getD1Database('DB');
const migration=name=>readFile(new URL('../migrations/'+name,import.meta.url),'utf8');
const statements=s=>s.replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s));
let seq=0;
async function call(token,path='/v1/me',method='GET',body,extra={}){
 const headers={...extra};
 if(token)headers.Authorization='Bearer '+token;
 if(method!=='GET'){headers['Content-Type']='application/json';headers['Idempotency-Key']='auth-lab-'+(++seq)}
 const r=await mf.dispatchFetch('http://local.test'+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(body||{})});
 return {status:r.status,body:await r.json()};
}
async function seed(identity,internalId,username,name,role='user',adult=1,terms=1){
 await db.batch([db.prepare('INSERT INTO accounts VALUES(?,?,?,?,1)').bind(internalId,role,adult,terms),db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES(?,?,?,'initials')").bind(internalId,username,name),db.prepare('INSERT INTO firebase_fixture_identities(firebase_uid,uid) VALUES(?,?)').bind(identity.uid,internalId)]);
}
function proof(adult=true){
 const key=createHmac('sha256',Buffer.from(localKey,'hex')).update('qna-d1-cap-v1').digest();
 const body=encode({purpose:'adult_guest',adult,terms:true,handle:'synthetic-'+randomUUID(),jti:randomUUID(),exp:Math.floor(Date.now()/1000)+300});
 return body+'.'+createHmac('sha256',key).update(body).digest('base64url');
}
const q=(recipientUsername,text)=>({recipientUsername,text,kind:'confession',visibility:'private',anonymous:true,consentToPublic:false});
try{
 await db.batch(statements(await migration('0001-core.sql')));
 await db.prepare(await migration('0002-usage-guard.sql')).run();
 await db.batch(statements(await migration('0003-recipient-safety.sql')));
 await db.prepare(await migration('0004-admin-overview-index.sql')).run();
 await db.batch(statements(await migration('0005-retention-indexes.sql')));
 await db.batch(statements(await migration('0006-revocation-cutoff.sql')));

 const owner=await signin(client(),'owner'),second=await signin(client(),'owner'),sender=await signin(client(),'sender'),admin=await signin(client(),'moderator'),minor=await signin(client(),'minor'),unknown=await signin(client(),'unmapped');
 const a=await bridge(owner.token),a2=await bridge(second.token),b=await bridge(sender.token),m=await bridge(admin.token),y=await bridge(minor.token),u=await bridge(unknown.token);
 await seed(owner,'internal-owner','lab_owner','اسم تجريبي');
 await seed(sender,'internal-sender','lab_sender','Synthetic sender');
 await seed(admin,'internal-admin','lab_admin','Synthetic moderator','admin');
 await seed(minor,'internal-minor','lab_minor','Synthetic minor','user',0);
 await test('real SDK emulator Google sign-in with two clients resolves one stable Firebase UID, D1 uses opaque internal ID',async()=>{
   assert.equal(owner.uid,second.uid);assert.notEqual(owner.uid,sender.uid);
   for(const t of [a,a2]){const r=await call(t);assert.equal(r.status,200);assert.equal(r.body.profile.id,'internal-owner');assert.equal(r.body.profile.displayName,'اسم تجريبي');assert.ok(!JSON.stringify(r).includes(owner.uid));assert.ok(!JSON.stringify(r).includes('@example.invalid'))}
   assert.equal((await call(b)).body.profile.displayName,'Synthetic sender');
 });
 await test('unsigned real emulator token, anonymous SDK identity, unknown mapping and tampered signed token denied',async()=>{
   assert.equal((await call(owner.token)).status,401);
   assert.equal((await call(u)).status,401);
   assert.equal((await call(a.slice(0,-10)+'badtoken')).status,401);
   const auth=client();const {user}=await signInAnonymously(auth);const unsigned=await user.getIdToken();assert.equal((await call(unsigned)).status,401);await assert.rejects(()=>bridge(unsigned));
 });
 await test('signed wrong issuer/audience/provider/expiry denied by unchanged verifier',async()=>{
   for(const claims of [{iss:'https://securetoken.google.com/demo-wrong-project'},{aud:'demo-wrong-project'},{firebase:{sign_in_provider:'password'}},{exp:Math.floor(Date.now()/1000)-1}])assert.equal((await call(await bridge(owner.token,claims))).status,401);
 });
 await test('server controls role, adult and terms independent of signed provider claims',async()=>{
   assert.equal((await call(await bridge(sender.token,{admin:true,role:'admin',adult:true}),'/v1/admin/overview')).status,403);
   assert.equal((await call(m,'/v1/admin/overview')).status,200);
   assert.equal((await call(y)).status,403);
   await db.prepare("UPDATE accounts SET adult_verified=1,terms_accepted=0 WHERE id='internal-minor'").run();
   assert.equal((await call(y)).status,403);
 });
 let received;
 await test('private Arabic confession belongs only to recipient; second client fetches same inbox, sender cannot publish',async()=>{
   const r=await call(b,'/v1/questions','POST',q('lab_owner','اعتراف خاص تجريبي'));assert.equal(r.status,200);received=r.body.id;
   for(const t of [a,a2]){const r=await call(t,'/v1/inbox');assert.equal(r.status,200);const item=r.body.items.find(i=>i.id===received);assert.equal(item.text,'اعتراف خاص تجريبي');assert.equal(item.sender,null);assert.ok(!JSON.stringify(item).includes(sender.uid))}
   assert.equal((await call(b,'/v1/inbox')).body.items.length,0);
   assert.equal((await call(b,'/v1/questions/'+received+'/publish','POST',{confirmPublic:true,answer:'not permitted'})).status,404);
   assert.equal((await call(a,'/v1/questions/'+received+'/publish','POST',{confirmPublic:true,answer:'not permitted'})).status,409);
   assert.equal((await call(b,'/v1/profiles/lab_owner/answers')).body.items.length,0);
 });
 await test('guest path cannot impersonate owner; opt-in and signed independent proof still required',async()=>{
   assert.equal((await call(null,'/v1/inbox')).status,401);
   assert.equal((await call(null,'/v1/guest/lab_owner/challenge','POST',{adultProof:proof()})).status,403);
   assert.equal((await call(a2,'/v1/me/settings','PATCH',{allowGuest:true})).status,200);
   assert.equal((await call(null,'/v1/guest/lab_owner/challenge','POST',{adultProof:b})).status,401);
   assert.equal((await call(null,'/v1/guest/lab_owner/challenge','POST',{adultProof:proof(false)})).status,403);
   const guest=await call(null,'/v1/guest/lab_owner/challenge','POST',{adultProof:proof()});assert.equal(guest.status,200);
   const body={...q('lab_owner','Synthetic guest confession'),guestToken:guest.body.guestToken};delete body.recipientUsername;
   assert.equal((await call(null,'/v1/guest/lab_sender','POST',body)).status,401);
   const sent=await call(null,'/v1/guest/lab_owner','POST',body);assert.equal(sent.status,200);
   assert.equal((await call(null,'/v1/receipts/'+sent.body.receiptToken)).status,200);
   assert.equal((await call(a,'/v1/inbox')).body.items.find(i=>i.id===sent.body.id).sender,null);
 });
 await test('local SDK sign-out clears that client; deleting service identity revokes both sessions at D1',async()=>{
   await signOut(owner.auth);assert.equal(owner.auth.currentUser,null);assert.equal(second.auth.currentUser.uid,second.uid);
   // Firebase sign-out does not itself revoke already-issued ID tokens.
   assert.equal((await call(a2)).status,200);
   assert.equal((await call(a2,'/v1/me/delete','POST',{confirmation:'DELETE_ACCOUNT'})).status,200);
   for(const t of [a,a2])assert.equal((await call(t)).status,401);
   assert.equal((await call(b,'/v1/profiles/lab_owner')).status,404);
   assert.equal((await db.prepare('SELECT count(*) n FROM firebase_fixture_identities WHERE firebase_uid=?').bind(owner.uid).first()).n,0);
 });
}finally{
 await mf.dispose();
 await Promise.all(apps.map(app=>deleteApp(app)));
}
