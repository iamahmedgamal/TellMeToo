// This client accepts a signed, synthetic adult proof from the local fixture runner.
// It never creates an eligibility proof or supplies a user account token. No capability persists.
// RegExp.test coerces its argument (null->'null', 123->'123', ['creator']->
// 'creator'), so type-check first: only a real string can be a username.
export const validUsername=name=>typeof name==='string'&&/^[a-z0-9_]{3,24}$/.test(name);
export const canGuestSend=p=>p?.acceptQuestions===true&&p?.allowAnonymous===true&&p?.allowGuest===true;
export function guestPayload(input) {
 // A non-object draft or non-string text (number/array/object/boolean) is
 // not a message; never String()-coerce it into one.
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const {text,kind,visibility,consent}=input;
 if(typeof text!=='string')return null;
 const value=text.trim();
 if(!value||[...value].length>500)return null;
 if(!['question','confession'].includes(kind)||!['private','public'].includes(visibility))return null;
 if(kind==='confession'&&visibility!=='private')return null;
 if(visibility==='public'&&consent!==true)return null;
 return {text:value,kind,visibility,anonymous:true,consentToPublic:visibility==='public'&&consent===true};
}
export function stableDraft(ref,payload,makeKey=()=>crypto.randomUUID()){
 const signature=JSON.stringify(payload);
 if(ref.current?.signature!==signature)ref.current={signature,key:makeKey()};
 return ref.current.key;
}
export function guestClient(base){
 async function call(method,path,body,key){
  const headers={Accept:'application/json'};
  if(method!=='GET'){headers['Content-Type']='application/json';headers['Idempotency-Key']=key}
  let res;
  try{res=await fetch(new URL(path,base),{method,headers,body:method==='GET'?undefined:JSON.stringify(body),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'})}
  catch{throw Object.assign(Error('network_error'),{code:'network_error'})}
  let data;try{data=await res.json()}catch{throw Object.assign(Error('invalid_response'),{code:'invalid_response'})}
  if(!res.ok){const raw=data?.error?.code??data?.error;const code=typeof raw==='string'&&raw?raw:'request_failed';throw Object.assign(Error(code),{code,status:res.status})}
  return data;
 }
 const profilePath=u=>{if(!validUsername(u))throw Error('invalid_profile');return '/v1/profiles/'+encodeURIComponent(u)};
 const guestPath=u=>{if(!validUsername(u))throw Error('invalid_profile');return '/v1/guest/'+encodeURIComponent(u)};
 const receiptPath=r=>{if(typeof r!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(r))throw Error('invalid_receipt');return '/v1/receipts/'+encodeURIComponent(r)};
 return {
  profile:u=>call('GET',profilePath(u)),
  challenge:(u,adultProof,key)=>call('POST',guestPath(u)+'/challenge',{adultProof},key),
  send:(u,guestToken,body,key)=>call('POST',guestPath(u),{...body,guestToken},key),
  receipt:r=>call('GET',receiptPath(r)),
  remove:(r,key)=>call('POST',receiptPath(r)+'/delete',{confirmation:'DELETE_MESSAGE'},key)
 };
}
