import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseAuthEnv,requireFirebaseStagingEnv,createFirebaseVerifierFromEnv,AuthConfigError,FRESH_AUTH_MAX_AGE_SECONDS} from './firebase-id-token.ts';

// Env contract: fail-closed mode selection for the staging entrypoint.
// Synthetic values only; no real project, account or credential anywhere.
const staging={TELLMETOO_AUTH_MODE:'firebase-staging',FIREBASE_PROJECT_ID:'tellmetoo-staging-0001'};
const lab={TELLMETOO_AUTH_MODE:'lab-synthetic',QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'};
const bad=(env,variable)=>assert.throws(()=>parseAuthEnv(env),
  e=>e instanceof AuthConfigError&&e.code==='auth-config-invalid'&&e.message===`Invalid auth configuration: ${variable}`);

test('staging happy path: defaults skew 60, lifetime 3900, synthetic forbidden, frozen',()=>{
  const c=parseAuthEnv({...staging});
  assert.deepEqual({...c},{mode:'firebase-staging',projectId:'tellmetoo-staging-0001',
    clockSkewSeconds:60,maxTokenLifetimeSeconds:3900,syntheticTokensAllowed:false,
    freshAuthMaxAgeSeconds:FRESH_AUTH_MAX_AGE_SECONDS});
  assert.ok(Object.isFrozen(c));
  assert.equal(requireFirebaseStagingEnv({...staging}).mode,'firebase-staging');
});
test('staging explicit skew/lifetime accepted as strings or integers, bounds inclusive',()=>{
  const c=parseAuthEnv({...staging,FIREBASE_CLOCK_SKEW_SECONDS:'0',FIREBASE_MAX_TOKEN_LIFETIME_SECONDS:7200});
  assert.equal(c.clockSkewSeconds,0);assert.equal(c.maxTokenLifetimeSeconds,7200);
  const d=parseAuthEnv({...staging,FIREBASE_CLOCK_SKEW_SECONDS:300,FIREBASE_MAX_TOKEN_LIFETIME_SECONDS:'60'});
  assert.equal(d.clockSkewSeconds,300);assert.equal(d.maxTokenLifetimeSeconds,60);
});
test('no default mode: missing, unknown, cased or padded mode fails closed',()=>{
  for(const env of [{},{TELLMETOO_AUTH_MODE:''},{TELLMETOO_AUTH_MODE:'production'},
    {TELLMETOO_AUTH_MODE:'Firebase-Staging'},{TELLMETOO_AUTH_MODE:' firebase-staging'},
    {TELLMETOO_AUTH_MODE:true},null,[],'firebase-staging'])
    bad(env,env&&typeof env==='object'&&!Array.isArray(env)?'TELLMETOO_AUTH_MODE':'env');
});
test('staging rejects fictional, demo, missing and malformed project IDs',()=>{
  for(const p of [undefined,'','example-qna-staging','demo-tellmetoo','TellMeToo-Staging',
    'tellmetoo_staging','-tellmetoo','tellmetoo-','ab1',42])
    bad({TELLMETOO_AUTH_MODE:'firebase-staging',FIREBASE_PROJECT_ID:p},'FIREBASE_PROJECT_ID');
});
test('staging makes synthetic path and fixture key unreachable',()=>{
  bad({...staging,QNA_LOCAL_SYNTHETIC_ONLY:'explicit-local-test'},'QNA_LOCAL_SYNTHETIC_ONLY');
  bad({...staging,QNA_LOCAL_SYNTHETIC_ONLY:'anything'},'QNA_LOCAL_SYNTHETIC_ONLY');
  bad({...staging,FIXTURE_PUBLIC_JWK:{kid:'x'}},'FIXTURE_PUBLIC_JWK');
  // Empty synthetic flag is unset, not enabled.
  assert.equal(parseAuthEnv({...staging,QNA_LOCAL_SYNTHETIC_ONLY:''}).syntheticTokensAllowed,false);
});
test('skew and lifetime reject out-of-range and non-canonical spellings',()=>{
  for(const v of ['301','-1','1.5',' 60','60 ','0x10','1e2','+60','060',301,-1,1.5,true])
    bad({...staging,FIREBASE_CLOCK_SKEW_SECONDS:v},'FIREBASE_CLOCK_SKEW_SECONDS');
  for(const v of ['59','7201','0','abc',59,7201,3900.5])
    bad({...staging,FIREBASE_MAX_TOKEN_LIFETIME_SECONDS:v},'FIREBASE_MAX_TOKEN_LIFETIME_SECONDS');
});
test('lab requires the explicit flag and never accepts a real project',()=>{
  const c=parseAuthEnv({...lab});
  assert.deepEqual([c.mode,c.projectId,c.clockSkewSeconds,c.syntheticTokensAllowed],
    ['lab-synthetic','example-qna-staging',0,true]);
  assert.equal(parseAuthEnv({...lab,FIREBASE_PROJECT_ID:'example-qna-staging'}).projectId,'example-qna-staging');
  bad({TELLMETOO_AUTH_MODE:'lab-synthetic'},'QNA_LOCAL_SYNTHETIC_ONLY');
  bad({TELLMETOO_AUTH_MODE:'lab-synthetic',QNA_LOCAL_SYNTHETIC_ONLY:'yes'},'QNA_LOCAL_SYNTHETIC_ONLY');
  bad({...lab,FIREBASE_PROJECT_ID:'tellmetoo-staging-0001'},'FIREBASE_PROJECT_ID');
});
test('staging gate refuses lab configuration outright',()=>{
  assert.throws(()=>requireFirebaseStagingEnv({...lab}),
    e=>e instanceof AuthConfigError&&e.message.endsWith('TELLMETOO_AUTH_MODE'));
});
test('error messages name the variable and never echo the value',()=>{
  const secret='mis-pasted-secret-value';
  try{parseAuthEnv({TELLMETOO_AUTH_MODE:'firebase-staging',FIREBASE_PROJECT_ID:secret});assert.fail()}
  catch(e){assert.ok(!e.message.includes(secret))}
  try{parseAuthEnv({...staging,FIREBASE_CLOCK_SKEW_SECONDS:secret});assert.fail()}
  catch(e){assert.ok(!e.message.includes(secret))}
});
test('unrelated Worker bindings are ignored, not rejected',()=>{
  const c=parseAuthEnv({...staging,DB:{},QNA_LOCAL_KEY:'f'.repeat(64),AI_TRIAGE_API_KEY:'x'});
  assert.equal(c.mode,'firebase-staging');
});
test('verifier built from env verifies only the configured project',async()=>{
  const {privateKey,publicKey}=await crypto.subtle.generateKey(
    {name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk={...await crypto.subtle.exportKey('jwk',publicKey),kid:'env-key',alg:'RS256',use:'sig'};
  const start=1700000000000,t=start/1000,encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const sign=async aud=>{const s=encode({alg:'RS256',kid:'env-key',typ:'JWT'})+'.'+encode(
    {iss:`https://securetoken.google.com/${aud}`,aud,sub:'fictional-uid',iat:t,exp:t+600,auth_time:t,
     firebase:{sign_in_provider:'google.com'}});
    return s+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',privateKey,new TextEncoder().encode(s))).toString('base64url')};
  let calls=0;
  const verify=createFirebaseVerifierFromEnv({...staging},{now:()=>start,
    fetcher:async()=>{calls++;return Response.json({keys:[jwk]},{headers:{'Cache-Control':'max-age=60'}})}});
  assert.equal((await verify(await sign('tellmetoo-staging-0001'))).uid,'fictional-uid');
  // A token for the fictional lab project is not this staging project.
  await assert.rejects(async()=>verify(await sign('example-qna-staging')),e=>e.code==='invalid-token');
  assert.equal(calls,1);
  assert.throws(()=>createFirebaseVerifierFromEnv({}),AuthConfigError);
});
