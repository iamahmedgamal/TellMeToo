import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFirebaseVerifier,extractBearer,FirebaseAuthError,assertAuthNotRevoked,assertFreshAuth,createRevocationChecker,FRESH_AUTH_MAX_AGE_SECONDS} from './firebase-id-token.ts';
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
const fixture=(opts={})=>{
 let n=0,now=start,keys=[a.jwk],status=200,control='public,max-age=60',age=null,body=null;
 const verifier=createFirebaseVerifier({projectId,...opts,now:()=>now,fetcher:async(url,init)=>{n++;assert.equal(url,'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');assert.equal(init.redirect,'error');if(status===-1)throw Error('network');return new Response(body??JSON.stringify({keys}),{status,headers:{'Cache-Control':control,...(age===null?{}:{Age:String(age)})}});}});
 return {verifier,get calls(){return n},advance:x=>now+=x,keys:x=>keys=x,status:x=>status=x,cache:x=>control=x,age:x=>age=x,body:x=>body=x};
};
// Sign exact JSON text, for duplicate-key / smuggled-claim tokens JSON.stringify cannot build.
const rawToken=async(headerText,payloadText,key=a)=>{
 const s=Buffer.from(headerText).toString('base64url')+'.'+Buffer.from(payloadText).toString('base64url');
 const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(s));
 return s+'.'+Buffer.from(sig).toString('base64url');
};
const headerText=JSON.stringify({alg:'RS256',kid:a.jwk.kid,typ:'JWT'});
const payloadText=(extra='')=>`{"iss":"https://securetoken.google.com/${projectId}","aud":"${projectId}","sub":"fictional-uid-1","iat":${t},"exp":${t+3600},"auth_time":${t-30},"firebase":{"sign_in_provider":"google.com"}${extra}}`;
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

// --- Expiry and replay -----------------------------------------------------
// An ID token is a bearer credential: reuse inside its lifetime is expected
// behaviour, not a verifier bug. The bounds are exp, the lifetime cap, and
// the caller's revocation cutoff / fresh-auth gate below.
test('same token is reusable until exp, then replay is rejected',async()=>{
 const f=fixture(),x=await token({payload:{exp:t+60}});
 assert.equal((await f.verifier(x)).uid,claims.sub);
 assert.equal((await f.verifier(x)).uid,claims.sub);
 f.advance(59000);
 assert.equal((await f.verifier(x)).uid,claims.sub);
 f.advance(1000); // now == exp
 await reject(f.verifier,x);
 f.advance(3600000);
 await reject(f.verifier,x);
});
test('lifetime cap rejects long-lived replayable tokens, boundary accepted',async()=>{
 const f=fixture();
 await reject(f.verifier,await token({payload:{exp:t+3901}}));
 await reject(f.verifier,await token({payload:{iat:t-86400,auth_time:t-86400,exp:t+3600}}));
 assert.equal((await f.verifier(await token({payload:{iat:t-300,auth_time:t-300,exp:t+3600}}))).expiresAt,t+3600);
});
test('configured lifetime cap and invalid verifier options fail at construction',async()=>{
 const f=fixture({maxTokenLifetimeSeconds:600});
 await reject(f.verifier,await token({payload:{exp:t+601}}));
 assert.equal((await f.verifier(await token({payload:{exp:t+600}}))).uid,claims.sub);
 for(const opts of [{maxTokenLifetimeSeconds:59},{maxTokenLifetimeSeconds:7201},{maxTokenLifetimeSeconds:600.5},{clockSkewSeconds:-1},{clockSkewSeconds:301},{clockSkewSeconds:1.5},{projectId:'Bad_Project'}])
  assert.throws(()=>createFirebaseVerifier({projectId,...opts}),Error);
});
test('clock skew tolerates issuer lead for iat/auth_time but never extends exp',async()=>{
 const f=fixture({clockSkewSeconds:60});
 assert.equal((await f.verifier(await token({payload:{iat:t+60,auth_time:t+60,exp:t+3660}}))).uid,claims.sub);
 await reject(f.verifier,await token({payload:{iat:t+61,auth_time:t,exp:t+3661}}));
 await reject(f.verifier,await token({payload:{exp:t}}));
 const strict=fixture();
 await reject(strict.verifier,await token({payload:{iat:t+30,auth_time:t+30,exp:t+3630}}));
});
for(const [name,opts] of Object.entries({
 'fractional exp':{payload:{exp:t+3600.5}},'fractional iat':{payload:{iat:t-0.5}},
 'fractional auth_time':{payload:{auth_time:t-30.5}},'string exp':{payload:{exp:String(t+3600)}},
 'missing exp':{drop:['exp']},'missing iat':{drop:['iat']},
 'exp before iat':{payload:{iat:t-10,auth_time:t-10,exp:t-20}},
 'auth_time after iat':{payload:{iat:t-100,auth_time:t-50}},
 'zero iat':{payload:{iat:0,auth_time:0}},
})){test('reject '+name,async()=>{const f=fixture();await reject(f.verifier,await token(opts));});}
test('auth_time equal to iat is accepted',async()=>{
 const f=fixture();
 assert.equal((await f.verifier(await token({payload:{auth_time:t}}))).authTime,t);
});
// --- Audience / issuer exactness -------------------------------------------
for(const [name,opts] of Object.entries({
 'audience trailing space':{payload:{aud:projectId+' '}},
 'audience case':{payload:{aud:projectId.toUpperCase()}},
 'audience number':{payload:{aud:12345}},'audience null':{payload:{aud:null}},
 'missing audience':{drop:['aud']},
 'issuer trailing slash':{payload:{iss:`https://securetoken.google.com/${projectId}/`}},
 'issuer http':{payload:{iss:`http://securetoken.google.com/${projectId}`}},
 'issuer project suffix':{payload:{iss:`https://securetoken.google.com/${projectId}-evil`}},
 'issuer extra path':{payload:{iss:`https://securetoken.google.com/${projectId}/extra`}},
 'issuer lookalike host':{payload:{iss:`https://securetoken.google.com.evil.invalid/${projectId}`}},
 'missing issuer':{drop:['iss']},
})){test('reject '+name,async()=>{const f=fixture();await reject(f.verifier,await token(opts));assert.equal(f.calls,0);});}
// --- Header / claim smuggling ----------------------------------------------
test('reject duplicate keys in header, payload and nested firebase object',async()=>{
 const f=fixture();
 await reject(f.verifier,await rawToken(`{"alg":"RS256","kid":"${a.jwk.kid}","kid":"${a.jwk.kid}","typ":"JWT"}`,payloadText()));
 await reject(f.verifier,await rawToken(headerText,payloadText(`,"aud":"other-project"`)));
 await reject(f.verifier,await rawToken(headerText,payloadText().replace('"sign_in_provider":"google.com"','"sign_in_provider":"password","sign_in_provider":"google.com"')));
 // Escaped spelling of the same key still collides.
 await reject(f.verifier,await rawToken(headerText,payloadText(`,"au\\u0064":"other-project"`)));
 await reject(f.verifier,await rawToken(headerText,payloadText(`,"__proto__":{"admin":true}`)));
});
test('valid nested claims, escapes and repeated keys in sibling objects accepted',async()=>{
 const f=fixture();
 const x=await rawToken(headerText,payloadText(`,"note":"a\\"b\\\\c{d}","pair":[{"x":1},{"x":2}],"deep":{"a":{"b":{"c":[true,null,1.5e3]}}}`));
 assert.equal((await f.verifier(x)).uid,claims.sub);
});
for(const [name,opts] of Object.entries({
 'extra header cty':{header:{cty:'JWT'}},'x5t thumbprint header':{header:{'x5t#S256':'abc'}},
 'x5u header':{header:{x5u:'https://example.invalid/cert.pem'}},
 'missing typ':{header:{typ:undefined}},'lowercase typ':{header:{typ:'jwt'}},
 'subject with space':{payload:{sub:'fictional uid',user_id:'fictional uid'}},
 'subject with tab':{payload:{sub:'fictional\tuid',user_id:'fictional\tuid'}},
 'provider not a string':{payload:{firebase:{sign_in_provider:123}}},
 'provider oversize':{payload:{firebase:{sign_in_provider:'g'.repeat(129)}}},
 'firebase not an object':{payload:{firebase:'google.com'}},
})){test('reject '+name,async()=>{const f=fixture();await reject(f.verifier,await token(opts));});}
// --- JWKS hardening ----------------------------------------------------------
test('JWKS exponent, key_ops, modulus parity and body size fail closed',async()=>{
 const x=await token();
 const evenModulus=Buffer.from(a.jwk.n,'base64url');evenModulus[evenModulus.length-1]&=0xfe;
 const tweaks=[
  f=>f.keys([{...a.jwk,e:'AQ'}]),                       // e = 1
  f=>f.keys([{...a.jwk,e:Buffer.from([1,0,2]).toString('base64url')}]), // even e
  f=>f.keys([{...a.jwk,e:Buffer.from([0,1,0,1]).toString('base64url')}]), // non-canonical e
  f=>f.keys([{...a.jwk,key_ops:['sign']}]),
  f=>f.keys([{...a.jwk,key_ops:[]}]),
  f=>f.keys([{...a.jwk,n:evenModulus.toString('base64url')}]),
  f=>f.body(JSON.stringify({keys:[a.jwk],pad:'x'.repeat(70000)})),
  f=>f.body(`{"keys":${JSON.stringify([a.jwk])},"keys":[]}`), // duplicate top-level key
  f=>f.body('[]'),
  f=>f.body('not json'),
 ];
 for(const tweak of tweaks){const f=fixture();tweak(f);await reject(f.verifier,x,'keys-unavailable');}
 const ok=fixture();ok.keys([{...a.jwk,key_ops:['verify']}]);
 assert.equal((await ok.verifier(x)).uid,claims.sub);
});
// --- Bearer extraction -------------------------------------------------------
test('bearer scheme is case-insensitive but spacing is exact',async()=>{
 const x=await token();
 assert.equal(extractBearer(new Headers({Authorization:'bearer '+x})),x);
 // The Headers constructor itself trims leading/trailing HTTP whitespace
 // before extractBearer runs; that still yields exactly one token.
 assert.equal(extractBearer(new Headers({Authorization:' Bearer '+x+' '})),x);
 for(const value of ['Bearer  '+x,'Bearer\t'+x,'Bearer','Basic '+x])
  assert.throws(()=>extractBearer(new Headers({Authorization:value})),FirebaseAuthError);
});
// --- Revocation cutoff and fresh-auth gate (caller-owned policy) -------------
test('revocation cutoff rejects replay of a still-unexpired token',async()=>{
 const f=fixture();
 const identity=await f.verifier(await token());
 assertAuthNotRevoked(identity,null);
 assertAuthNotRevoked(identity,0);
 assertAuthNotRevoked(identity,identity.authTime*1000);
 assert.throws(()=>assertAuthNotRevoked(identity,identity.authTime*1000+1),FirebaseAuthError);
 // Suspension one minute after sign-in: signature and exp are still fine.
 assert.throws(()=>assertAuthNotRevoked(identity,(identity.authTime+60)*1000),FirebaseAuthError);
 for(const bad of [Number.NaN,-1,Infinity])
  assert.throws(()=>assertAuthNotRevoked(identity,bad),FirebaseAuthError);
});
test('fresh-auth gate uses auth_time, with an exact boundary',async()=>{
 const f=fixture();
 const identity=await f.verifier(await token()); // auth_time = t-30
 assert.equal(FRESH_AUTH_MAX_AGE_SECONDS,300);
 assertFreshAuth(identity,FRESH_AUTH_MAX_AGE_SECONDS,start);
 assertFreshAuth(identity,30,start);
 assert.throws(()=>assertFreshAuth(identity,29,start),FirebaseAuthError);
 assert.throws(()=>assertFreshAuth(identity,300,start+3600000),FirebaseAuthError);
 for(const bad of [-1,86401,1.5])
  assert.throws(()=>assertFreshAuth(identity,bad,start),Error);
});
test('stale fresh-auth is a distinct re-auth signal, not an invalid token',async()=>{
 const f=fixture();
 // Refreshed session: iat/exp are current, auth_time is an hour old. The
 // token verifies; only the sensitive-action gate rejects it, and the code
 // must tell the client to re-authenticate rather than sign in from scratch.
 const identity=await f.verifier(await token({payload:{iat:t,auth_time:t-3600,exp:t+600}}));
 assert.throws(()=>assertFreshAuth(identity,FRESH_AUTH_MAX_AGE_SECONDS,start),
  e=>e instanceof FirebaseAuthError&&e.code==='fresh-auth-required');
 // Missing/malformed/far-future auth_time fails closed with the same code.
 for(const bad of [{},{authTime:undefined},{authTime:'recent'},{authTime:t+301},{authTime:1.5},null])
  assert.throws(()=>assertFreshAuth(bad,300,start),
   e=>e instanceof FirebaseAuthError&&e.code==='fresh-auth-required');
});

// --- Revocation check boundary (authoritative lookup, fail closed) ---------
const identityAt=async()=>{const f=fixture();return f.verifier(await token());};
const codeIs=code=>e=>e instanceof FirebaseAuthError&&e.code===code;
test('revocation checker passes active account with no or boundary cutoff',async()=>{
 const identity=await identityAt();
 await createRevocationChecker(async()=>({status:'active',tokensValidAfterMs:null}))(identity);
 await createRevocationChecker(async()=>({status:'active',tokensValidAfterMs:identity.authTime*1000}))(identity);
});
test('revocation checker rejects disabled/revoked/suspended/deleted/unknown indistinguishably',async()=>{
 const identity=await identityAt();
 for(const state of [{status:'disabled',tokensValidAfterMs:null},{status:'revoked',tokensValidAfterMs:null},
   {status:'suspended',tokensValidAfterMs:null},{status:'deleted',tokensValidAfterMs:null},null])
  await assert.rejects(createRevocationChecker(async()=>state)(identity),codeIs('invalid-token'));
});
test('revocation checker rejects pre-cutoff token; fresh sign-in after cutoff passes',async()=>{
 const identity=await identityAt();
 const cutoff=(identity.authTime+60)*1000; // revoked 60s after sign-in, token unexpired
 await assert.rejects(createRevocationChecker(async()=>({status:'active',tokensValidAfterMs:cutoff}))(identity),codeIs('invalid-token'));
 await createRevocationChecker(async()=>({status:'active',tokensValidAfterMs:cutoff}))({...identity,authTime:identity.authTime+61});
});
test('revocation checker fails closed 503-style on lookup throw, sync throw and malformed state',async()=>{
 const identity=await identityAt();
 const lookups=[async()=>{throw Error('db down')},()=>{throw Error('sync')},
  async()=>({status:'active'}),async()=>({status:'active',tokensValidAfterMs:1.5}),
  async()=>({status:'active',tokensValidAfterMs:-1}),async()=>({status:'mystery',tokensValidAfterMs:null}),
  async()=>({tokensValidAfterMs:null}),async()=>'active',async()=>[],async()=>42];
 for(const lookup of lookups)
  await assert.rejects(createRevocationChecker(lookup)(identity),codeIs('revocation-unavailable'));
});
test('revocation checker times out, aborts the lookup signal, and never passes',async()=>{
 const identity=await identityAt();let seenSignal;
 const check=createRevocationChecker((uid,signal)=>{seenSignal=signal;return new Promise(()=>{});},{timeoutMs:100});
 await assert.rejects(check(identity),codeIs('revocation-unavailable'));
 assert.equal(seenSignal.aborted,true);
});
test('revocation checker never caches: disabling between calls takes effect at once',async()=>{
 const identity=await identityAt();let state={status:'active',tokensValidAfterMs:null},calls=0;
 const check=createRevocationChecker(async()=>{calls++;return state;});
 await check(identity);
 state={status:'disabled',tokensValidAfterMs:null};
 await assert.rejects(check(identity),codeIs('invalid-token'));
 assert.equal(calls,2);
});
test('revocation checker rejects malformed identity without calling the lookup',async()=>{
 let calls=0;const check=createRevocationChecker(async()=>{calls++;return {status:'active',tokensValidAfterMs:null};});
 for(const bad of [null,undefined,{},{uid:'',authTime:t},{uid:'a b',authTime:t},{uid:'ok',authTime:1.5},{uid:'ok'}])
  await assert.rejects(check(bad),codeIs('invalid-token'));
 assert.equal(calls,0);
});
test('revocation checker validates its policy at construction',async()=>{
 assert.throws(()=>createRevocationChecker(null),Error);
 for(const timeoutMs of [0,99,10001,1.5,Number.NaN])
  assert.throws(()=>createRevocationChecker(async()=>null,{timeoutMs}),Error);
});
test('revocation cutoff rejects a fractional cutoff instead of rounding it away',async()=>{
 const identity=await identityAt();
 assert.throws(()=>assertAuthNotRevoked(identity,identity.authTime*1000+0.5),FirebaseAuthError);
});

// --- High-risk gaps: header injection, claim shape, JWKS hardening, cache ---
for(const [name,opts] of Object.entries({
 'x5u header':{header:{x5u:'https://example.invalid/cert.pem'}},
 'x5c header':{header:{x5c:['MIIBsynthetic']}},
 'b64 header':{header:{b64:false}},
 'non-JWT typ':{header:{typ:'at+jwt'}},
 'oversize kid':{header:{kid:'k'.repeat(129)}},
 'control character subject':{payload:{sub:'uid\u0007x',user_id:'uid\u0007x'}},
 'auth_time after iat':{payload:{auth_time:t,iat:t-10}},
 'exp not after iat':{payload:{exp:t,iat:t-10,auth_time:t-20}},
 'fractional iat':{payload:{iat:t-0.5}}
})){test('reject '+name,async()=>{const f=fixture();await reject(f.verifier,await token(opts));assert.equal(f.calls,0);});}
test('reject firebase claim not an object',async()=>{
 // Shape is checked after signature verification, so a key fetch may happen;
 // the token is still rejected and no identity is returned.
 const f=fixture();await reject(f.verifier,await token({payload:{firebase:'google.com'}}));
});
test('missing kid rejected before key fetch',async()=>{
 const f=fixture(),x=await token(),[h,p]=x.split('.');
 const header=JSON.parse(Buffer.from(h,'base64url'));delete header.kid;
 const s=encode(header)+'.'+p;
 const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',a.privateKey,new TextEncoder().encode(s));
 await reject(f.verifier,s+'.'+Buffer.from(sig).toString('base64url'));assert.equal(f.calls,0);
});
test('provider is null, never invented, when claim missing; malformed provider rejected',async()=>{
 for(const opts of [{payload:{firebase:{}}},{drop:['firebase']}]){
  const f=fixture();assert.equal((await f.verifier(await token(opts))).provider,null);
 }
 for(const sign_in_provider of [42,'','google com','x'.repeat(129)]){
  const f=fixture();await reject(f.verifier,await token({payload:{firebase:{sign_in_provider}}}));
 }
});
test('JWKS hardening: wrong kty/alg/use, oversize, malformed and small modulus fail closed',async()=>{
 const x=await token();
 const tweaks=[
  f=>f.keys([{...a.jwk,kty:'EC'}]),
  f=>f.keys([{...a.jwk,alg:'RS384'}]),
  f=>f.keys([{...a.jwk,use:'enc'}]),
  f=>f.keys(Array.from({length:33},(_,i)=>({...a.jwk,kid:'k'+i}))),
 ];
 for(const tweak of tweaks){const f=fixture();tweak(f);await reject(f.verifier,x,'keys-unavailable');}
 // 1024-bit RSA key must not be accepted as a signing key.
 const {privateKey,publicKey}=await crypto.subtle.generateKey(
  {name:'RSASSA-PKCS1-v1_5',modulusLength:1024,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},
  true,['sign','verify']);
 const smallJwk={...await crypto.subtle.exportKey('jwk',publicKey),kid:'test-small',alg:'RS256',use:'sig'};
 const f=fixture();f.keys([smallJwk]);
 const s=encode({alg:'RS256',kid:'test-small',typ:'JWT'})+'.'+encode(claims);
 const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',privateKey,new TextEncoder().encode(s));
 await reject(f.verifier,s+'.'+Buffer.from(sig).toString('base64url'),'keys-unavailable');
});
test('JWKS oversize or non-JSON body fails closed',async()=>{
 const x=await token();
 for(const body of [JSON.stringify({keys:[a.jwk],pad:'x'.repeat(70000)}),'<html>nope</html>',JSON.stringify({keys:{}})]){
  let calls=0;
  const verifier=createFirebaseVerifier({projectId,now:()=>start,fetcher:async()=>{
   calls++;return new Response(body,{status:200,headers:{'Cache-Control':'public,max-age=60'}});}});
  await reject(verifier,x,'keys-unavailable');assert.equal(calls,1);
 }
});
test('truncated, padded or extended signature rejected',async()=>{
 const x=await token(),[h,p,s]=x.split('.');
 const extended=Buffer.concat([Buffer.from(s,'base64url'),Buffer.from([0])]).toString('base64url');
 for(const bad of [h+'.'+p+'.'+s.slice(0,-4),h+'.'+p+'.'+s+'=',h+'.'+p+'.'+extended]){
  const f=fixture();await reject(f.verifier,bad);
 }
});
test('token expiring during key fetch is rejected after retrieval',async()=>{
 let now=start;
 const verifier=createFirebaseVerifier({projectId,now:()=>now,fetcher:async()=>{
  now+=3601_000; // clock passes exp while keys are in flight
  return new Response(JSON.stringify({keys:[a.jwk]}),
   {status:200,headers:{'Cache-Control':'public,max-age=60'}});}});
 await reject(verifier,await token());
});
test('max-age is clipped to one day',async()=>{
 const f=fixture();f.cache('public,max-age=999999');
 // Fresh short-lived token per step: the lifetime cap rightly rejects one
 // token spanning the whole day, so cache age is probed with new tokens.
 const at=offset=>token({payload:{iat:t+offset,auth_time:t+offset-30,exp:t+offset+3600}});
 await f.verifier(await at(0));f.advance(86399_000);await f.verifier(await at(86399));
 assert.equal(f.calls,1);f.advance(2000);await f.verifier(await at(86401));assert.equal(f.calls,2);
});
test('invalid Age, Age beyond max-age and no-cache never reuse keys',async()=>{
 const x=await token();
 for(const tweak of [f=>f.age('soon'),f=>f.age(120),f=>f.cache('public,no-cache,max-age=60')]){
  const f=fixture();tweak(f);await f.verifier(x);await f.verifier(x);assert.equal(f.calls,2);
 }
});
test('bearer scheme is case-insensitive but spacing is strict',async()=>{
 const x=await token();
 assert.equal(extractBearer(new Headers({Authorization:'bearer '+x})),x);
 for(const bad of ['Bearer  '+x,'Bearer\t'+x,'Basic '+x]){
  assert.throws(()=>extractBearer(new Headers({Authorization:bad})),FirebaseAuthError);
 }
});
test('invalid configured project IDs throw at construction',()=>{
 for(const pid of ['Example-QNA','ab','-example-qna','example-qna-','example_qna','a'.repeat(64),'']){
  assert.throws(()=>createFirebaseVerifier({projectId:pid}),/Invalid configured project ID/);
 }
});
test('JWKS no-body fallback cap counts bytes, not characters',async()=>{
 // 40000 two-byte characters = 80000 bytes > 64 KiB cap, while the
 // character count alone is under it; must still fail closed.
 const verifier=createFirebaseVerifier({projectId,now:()=>start,fetcher:async()=>({
  ok:true,headers:new Headers({'Cache-Control':'public,max-age=60'}),body:null,
  text:async()=>'é'.repeat(40000)})});
 await reject(verifier,await token(),'keys-unavailable');
});
