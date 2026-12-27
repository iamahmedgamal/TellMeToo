// Explicit staging-only Web identity seam. No runtime config from URLs, storage or user input.
const PROJECT=/^(?:tellmetoo|qna-social)-staging(?:-[a-z0-9-]{1,24})?$/;
const fail=(code,status)=>Object.assign(new Error(code),{code,status});
export function stagingConfig(env,location){
  const mode=env.VITE_TELLMETOO_MODE;
  const unavailable={mode:'disabled',reason:'staging_not_configured'};
  // A named staging host can never silently show demo data if build vars are missing.
  let stagingHost=false;try{stagingHost=PROJECT.test(new URL(location.origin).hostname.replace(/\.pages\.dev$/,''))&&new URL(location.origin).hostname.endsWith('.pages.dev')}catch{}
  if(!mode||mode==='lab')return stagingHost?unavailable:{mode:'lab'};
  if(mode!=='firebase-staging')return unavailable;
  try{
    const projectId=env.VITE_TELLMETOO_FIREBASE_PROJECT_ID;
    const apiKey=env.VITE_TELLMETOO_FIREBASE_API_KEY;
    const appId=env.VITE_TELLMETOO_FIREBASE_APP_ID;
    const authDomain=env.VITE_TELLMETOO_FIREBASE_AUTH_DOMAIN;
    if(!PROJECT.test(projectId)||!/^AIza[A-Za-z0-9_-]{35}$/.test(apiKey)||!/^1:\d+:web:[a-f0-9]{10,}$/i.test(appId)||authDomain!==projectId+'.firebaseapp.com')return unavailable;
    const origin=new URL(env.VITE_TELLMETOO_STAGING_API_ORIGIN);
    if(origin.protocol!=='https:'||origin.pathname!=='/'||origin.username||origin.password||origin.search||origin.hash||origin.port)return unavailable;
    // Only the isolated named staging Worker; never arbitrary token destination.
    if(!origin.hostname.endsWith('.workers.dev')||origin.hostname.split('.')[0]!==projectId)return unavailable;
    const own=new URL(location.origin);
    const hosted=own.protocol==='https:'&&own.hostname===projectId+'.pages.dev'&&!own.port;
    const dev=env.DEV===true&&own.protocol==='http:'&&['localhost','127.0.0.1'].includes(own.hostname);
    if(!hosted&&!dev)return unavailable;
    return Object.freeze({mode:'staging',projectId,apiOrigin:origin.origin,firebase:Object.freeze({projectId,apiKey,appId,authDomain})});
  }catch{return unavailable}
}
export function scopedApi(config,auth,user,fetcher=fetch){
  const uid=user.uid;let active=true;
  return {mode:'http',close(){active=false},async request(method,path,body,key){
    if(!active||auth.currentUser?.uid!==uid)throw fail('session_ended',401);
    if(!['GET','POST','PATCH'].includes(method)||typeof path!=='string'||!path.startsWith('/v1/'))throw fail('invalid_request');
    const url=new URL(path,config.apiOrigin);
    if(url.origin!==config.apiOrigin||!url.pathname.startsWith('/v1/'))throw fail('invalid_request');
    let token;try{token=await user.getIdToken()}catch{throw fail('sign_in_required',401)}
    if(!active||auth.currentUser?.uid!==uid||typeof token!=='string'||!token)throw fail('session_ended',401);
    const headers={Accept:'application/json',Authorization:'Bearer '+token};
    if(method!=='GET'){headers['Content-Type']='application/json';headers['Idempotency-Key']=key??crypto.randomUUID();}
    let response;try{response=await fetcher(url,{method,headers,body:method==='GET'?undefined:JSON.stringify(Object.fromEntries(Object.entries(body??{}).filter(([k])=>k!=='idempotencyKey'))),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});}catch{throw fail('network_error')}
    if(!active||auth.currentUser?.uid!==uid)throw fail('session_ended',401);
    let data;try{data=await response.json()}catch{throw fail('invalid_response')}
    if(!active||auth.currentUser?.uid!==uid)throw fail('session_ended',401);
    if(!response.ok){const code=data?.error;throw fail(typeof code==='string'&&/^[a-z0-9_]{1,64}$/.test(code)?code:'request_failed',response.status)}
    return data;
  }};
}
export async function initStagingAuth(config,load=async()=>({...await import('firebase/app'),...await import('firebase/auth')}),fetcher=fetch){
  if(config.mode!=='staging')throw fail('staging_not_configured');
  const sdk=await load();
  const app=sdk.initializeApp(config.firebase,'tellmetoo-staging-only');
  // Memory-only sign-in: no token in browser storage, query, logs or demo token field.
  const auth=sdk.initializeAuth(app,{persistence:sdk.inMemoryPersistence,popupRedirectResolver:sdk.browserPopupRedirectResolver});
  let current=null;
  function invalidate(){current?.api.close();current=null}
  return {
    observe(listener){return sdk.onAuthStateChanged(auth,user=>{if(current&&current.user.uid!==user?.uid){invalidate();listener();}})},
    async signIn(){
      invalidate();
      try{
        const result=await sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider());
        const user=result.user;
        if(!user?.uid||auth.currentUser?.uid!==user.uid)throw fail('session_ended',401);
        const api=scopedApi(config,auth,user,fetcher);current={user,api};
        // Only the server's existing mapping/role/eligibility can admit user.
        const me=await api.request('GET','/v1/me');
        if(!me?.profile?.id||!['user','admin','creator'].includes(me.role)||!me.settings)throw fail('invalid_response');
        if(current?.api!==api)throw fail('session_ended',401);
        return {api,me};
      }catch(e){
        invalidate();try{await sdk.signOut(auth)}catch{}
        if(e?.status===401||e?.status===403)throw fail('approval_required',e.status);
        if(e?.code==='network_error'||e?.code==='auth_unavailable'||e?.code==='identity_keys_unavailable')throw fail('staging_unavailable');
        throw fail('sign_in_failed');
      }
    },
    async reauthenticate(){
      const session=current;if(!session||auth.currentUser?.uid!==session.user.uid)throw fail('session_ended',401);
      try{
        const result=await sdk.reauthenticateWithPopup(session.user,new sdk.GoogleAuthProvider());
        if(result.user.uid!==session.user.uid||current!==session||auth.currentUser?.uid!==session.user.uid)throw fail('session_ended',401);
        await session.user.getIdToken(true);
      }catch{throw fail('reauthentication_failed')}
    },
    async signOut(){invalidate();try{await sdk.signOut(auth)}catch{throw fail('sign_out_failed')}}
  }
}
