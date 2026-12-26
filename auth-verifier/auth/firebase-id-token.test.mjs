import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFirebaseVerifier,extractBearer,FirebaseAuthError} from './firebase-id-token.ts';
const projectId='example-qna-staging', start=1700000000000, t=start/1000;
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const pair=async kid=>{
 const {privateKey,publicKey}=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 return {privateKey,jwk:{...await crypto.subtle.exportKey('jwk',publicKey),kid,alg:'RS256',use:'sig'}};
};
const a=await pair('test-a'),b=await pair('test-b');
const claims={iss:`https://securetoken.google.com/${projectId}`,aud:projectId,sub:'fictional-uid-1',user_id:'fictional-uid-1',iat:t,exp:t+3600,auth_time:t-30,firebase:{sign_in_provider:'google.com'},email:'fictional@example.invalid',admin:true};
const token=async({key=a,header={},payload={},drop=[]}={})=>{
 const c={...claims,...payload};for(const k of drop)delete c[k];
 const s=encode({alg:'RS256',kid:key.jwk.kid,typ:'JWT',...header})+'.'+encode(c);
 const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(s));return s+'.'+Buffer.from(sig).toString('base64url');
};
const fixture=()=>{
 let n=0,now=start,keys=[a.jwk],status=200,control='public,max-age=60',age=null;
 const verifier=createFirebaseVerifier({projectId,now:()=>now,fetcher:async(url,init)=>{n++;assert.equal(url,'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');assert.equal(init.redirect,'error');if(status===-1)throw Error('network');return new Response(JSON.stringify({keys}),{status,headers:{'Cache-Control':control,...(age===null?{}:{Age:String(age)})}});}});
 return {verifier,get calls(){return n},advance:x=>now+=x,keys:x=>keys=x,status:x=>status=x,cache:x=>control=x,age:x=>age=x};
};
const reject=(v,part,code='invalid-token')=>assert.rejects(()=>v(part),e=>e instanceof FirebaseAuthError&&e.code===code);
test('authenticates exact Firebase UID; no PII/admin roles returned',async()=>{const f=fixture();assert.deepEqual(await f.verifier(await token()),{uid:claims.sub,authTime:t-30,issuedAt:t,expiresAt:t+3600,provider:'google.com'});assert.equal(f.calls,1);});
for(const [name,opts] of Object.entries({
 'wrong issuer':{payload:{iss:'https://accounts.google.com'}},'wrong project':{payload:{aud:'other-project'}},'array audience':{payload:{aud:[projectId]}},'missing subject':{drop:['sub']},'empty subject':{payload:{sub:''}},'oversize subject':{payload:{sub:'a'.repeat(129)}},'mismatched user_id':{payload:{user_id:'attacker'}},'expired':{payload:{exp:t}},'future iat':{payload:{iat:t+1}},'future auth':{payload:{auth_time:t+1}},'missing auth_time':{drop:['auth_time']},'string iat':{payload:{iat:String(t)}},'none alg':{header:{alg:'none'}},'HS256':{header:{alg:'HS256'}},'bad kid':{header:{kid:'../../metadata'}},'jku injection':{header:{jku:'https://example.invalid'}},'embedded jwk':{header:{jwk:a.jwk}},'critical unknown':{header:{crit:['unknown']}},'tenant':{payload:{firebase:{tenant:'other',sign_in_provider:'google.com'}}}
})){test('reject '+name,async()=>{const f=fixture();await reject(f.verifier,await token(opts));});}
test('reject wrong RSA signature even with valid kid',async()=>{const f=fixture();await reject(f.verifier,await token({key:b,header:{kid:a.jwk.kid}}));});
test('reject malformed and noncanonical token',async()=>{const f=fixture();for(const x of ['xx.x.x','abc.abc.abc','a'.repeat(17000),'a..b','a.b.c.d']) await reject(f.verifier,x);assert.equal(f.calls,0);});
test('strict authorization bearer, no query/cookie/multiple tokens',async()=>{const x=await token();assert.equal(extractBearer(new Headers({Authorization:'Bearer '+x})),x);for(const h of [new Headers(),new Headers({Cookie:x}),new Headers({Authorization:x}),new Headers({Authorization:'Bearer '+x+', Bearer '+x})])assert.throws(()=>extractBearer(h),FirebaseAuthError);});
test('cache known kid and single flight under burst',async()=>{const f=fixture(),x=await token();await Promise.all(Array.from({length:20},()=>f.verifier(x)));assert.equal(f.calls,1);});
test('rotation refresh on unknown kid after guard; old key removed',async()=>{const f=fixture();await f.verifier(await token());f.advance(31000);f.keys([b.jwk]);assert.equal((await f.verifier(await token({key:b}))).uid,claims.sub);await reject(f.verifier,await token());assert.equal(f.calls,2);});
test('random kid burst bounded by one refresh',async()=>{const f=fixture();await f.verifier(await token());f.advance(31000);const arr=await Promise.all(Array.from({length:10},(_,i)=>token({header:{kid:'bad-'+i}})));await Promise.all(arr.map(x=>reject(f.verifier,x)));assert.equal(f.calls,2);});
test('expired cache fails closed on network outage and backs off',async()=>{const f=fixture(),x=await token();await f.verifier(x);f.advance(61000);f.status(-1);await reject(f.verifier,x,'keys-unavailable');await reject(f.verifier,x,'keys-unavailable');assert.equal(f.calls,2);});
test('HTTP 500, empty and duplicate keys fail closed',async()=>{const x=await token();for(const tweak of [f=>f.status(500),f=>f.keys([]),f=>f.keys([a.jwk,a.jwk])]){const f=fixture();tweak(f);await reject(f.verifier,x,'keys-unavailable');}});
test('max-age and Age reduce cache lifetime',async()=>{const f=fixture(),x=await token();f.age(59);await f.verifier(x);f.advance(2000);await f.verifier(x);assert.equal(f.calls,2);});
test('no-store does not reuse keys',async()=>{const f=fixture(),x=await token();f.cache('no-store');await f.verifier(x);await f.verifier(x);assert.equal(f.calls,2);});
