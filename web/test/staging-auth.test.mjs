import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stagingConfig,scopedApi,initStagingAuth} from '../src/staging-auth.mjs';
const env={
 VITE_TELLMETOO_MODE:'firebase-staging',VITE_TELLMETOO_FIREBASE_PROJECT_ID:'tellmetoo-staging',
 VITE_TELLMETOO_FIREBASE_API_KEY:'AIza'+'A'.repeat(35),VITE_TELLMETOO_FIREBASE_APP_ID:'1:1234567890:web:abcd1234abcd1234',
 VITE_TELLMETOO_FIREBASE_AUTH_DOMAIN:'tellmetoo-staging.firebaseapp.com',
 VITE_TELLMETOO_STAGING_API_ORIGIN:'https://tellmetoo-staging.example-account.workers.dev'
},loc={origin:'https://tellmetoo-staging.pages.dev'};
const cfg=stagingConfig(env,loc);
const user={uid:'synthetic',getIdToken:async()=> 'synthetic-token'};
const me={profile:{id:'opaque-internal',username:'qa_user'},role:'user',settings:{acceptQuestions:true,allowGuest:false}};
test('staging config is explicit, exact isolated project and origin; malformed fails closed',()=>{
 assert.equal(stagingConfig({},loc).mode,'disabled');assert.equal(stagingConfig({VITE_TELLMETOO_MODE:'lab'},loc).mode,'disabled');assert.equal(stagingConfig({},{origin:'http://127.0.0.1:5173'}).mode,'lab');assert.equal(cfg.mode,'staging');
 for(const overrides of [{VITE_TELLMETOO_MODE:'typo'},{VITE_TELLMETOO_FIREBASE_PROJECT_ID:'production-project'},{VITE_TELLMETOO_FIREBASE_AUTH_DOMAIN:'malicious.example'},{VITE_TELLMETOO_STAGING_API_ORIGIN:'https://malicious.example'},{VITE_TELLMETOO_STAGING_API_ORIGIN:'https://tellmetoo-staging.example-account.workers.dev/path'},{VITE_TELLMETOO_FIREBASE_API_KEY:''}])
  assert.equal(stagingConfig({...env,...overrides},loc).mode,'disabled');
 assert.equal(stagingConfig(env,{origin:'https://production.pages.dev'}).mode,'disabled');
 assert.equal(stagingConfig(env,{origin:'http://127.0.0.1:5173'}).mode,'disabled');
 assert.equal(stagingConfig({...env,DEV:true},{origin:'http://127.0.0.1:5173'}).mode,'staging');
});
test('strict scoped transport authenticates same UID, no redirects/storage/referrer, mutation idempotency',async()=>{
 const auth={currentUser:user};let seen;
 const api=scopedApi(cfg,auth,user,async(url,options)=>{seen={url:String(url),options};return Response.json({ok:true})});
 assert.deepEqual(await api.request('POST','/v1/questions',{text:'synthetic',idempotencyKey:'omit'},'exact-key'),{ok:true});
 assert.equal(seen.url,cfg.apiOrigin+'/v1/questions');assert.equal(seen.options.headers.Authorization,'Bearer synthetic-token');assert.equal(seen.options.headers['Idempotency-Key'],'exact-key');assert.equal(seen.options.redirect,'error');assert.equal(seen.options.credentials,'omit');assert.equal(seen.options.cache,'no-store');assert.equal(seen.options.referrerPolicy,'no-referrer');assert.deepEqual(JSON.parse(seen.options.body),{text:'synthetic'});
 for(const path of ['https://evil.test/v1/me','/v1/../private','//evil.test/v1/me'])await assert.rejects(api.request('GET',path),/invalid_request/);
 auth.currentUser={uid:'other'};await assert.rejects(api.request('GET','/v1/me'),/session_ended/);
});
test('old account response cannot become next account state after close or change',async()=>{
 const auth={currentUser:user};let release;const pending=new Promise(r=>release=r);
 const api=scopedApi(cfg,auth,user,async()=>{await pending;return Response.json(me)});
 const request=api.request('GET','/v1/me');await Promise.resolve();api.close();auth.currentUser={uid:'other'};release();
 await assert.rejects(request,/session_ended/);
});
function sdkFixture(){
 const auth={currentUser:null};let fn,signouts=0,reauths=0,initializations=0;
 class GoogleAuthProvider{}
 const sdk={GoogleAuthProvider,inMemoryPersistence:{kind:'memory'},browserPopupRedirectResolver:{},initializeApp(config,name){assert.equal(name,'tellmetoo-staging-only');initializations++;return{}},initializeAuth(a,options){assert.equal(options.persistence,sdk.inMemoryPersistence);return auth},async signInWithPopup(){auth.currentUser=user;fn?.(user);return{user}},async signOut(){signouts++;auth.currentUser=null;fn?.(null)},onAuthStateChanged(a,cb){fn=cb;return()=>{fn=null}},async reauthenticateWithPopup(u){assert.equal(u,user);reauths++;return{user}}};
 return {sdk,auth,emit:u=>{auth.currentUser=u;fn?.(u)},counts:()=>({initializations,signouts,reauths})};
}
test('only approved server mapping enters actual product; role is server-owned and no signup endpoint',async()=>{
 const f=sdkFixture(),calls=[];
 const c=await initStagingAuth(cfg,async()=>f.sdk,async(url,op)=>{calls.push([url.pathname,op.method]);return Response.json(me)});
 let ended=0;c.observe(()=>ended++);
 const session=await c.signIn();assert.equal(session.me.role,'user');assert.deepEqual(calls,[['/v1/me','GET']]);
 await c.reauthenticate();assert.equal(f.counts().reauths,1);
 f.emit({uid:'changed'});assert.equal(ended,1);await assert.rejects(session.api.request('GET','/v1/inbox'),/session_ended/);
 await c.signOut();assert.equal(f.auth.currentUser,null);
});
test('unknown/age denied mapping signs out, no demo fallback; disabled config never imports',async()=>{
 for(const status of [401,403,503]){
  const f=sdkFixture();const c=await initStagingAuth(cfg,async()=>f.sdk,async()=>Response.json({error:status===503?'auth_unavailable':'sign_in_required'},{status}));
  await assert.rejects(c.signIn(),status===503?/staging_unavailable/:/approval_required/);
  assert.equal(f.auth.currentUser,null);assert.equal(f.counts().signouts,1);
 }
 let imported=false;await assert.rejects(initStagingAuth({mode:'disabled'},async()=>{imported=true}),/staging_not_configured/);assert.equal(imported,false);
});
