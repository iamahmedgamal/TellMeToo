// Trial-link mode: the public Cloudflare trial host serves the real app UI
// shell over the in-memory synthetic lab. No account, no server, no real
// user data: every action stays in this browser tab and is labelled trial.
// This is NOT a launch build and must never be wired to real auth or data.
import {profiles,safeProfile} from './lab.mjs';
import {guestPayload} from './guest.mjs';
// Demo usernames carry a hyphen (nour-demo), which the real guest
// username contract rejects; the trial client accepts its own fixtures.
const validTrialUsername=name=>typeof name==='string'&&/^[a-z0-9_-]{3,24}$/.test(name);

export const TRIAL_HOST='tellmetoo-trial.ahmedgamalhq.workers.dev';

// Trial mode is explicit: the one trial host, or loopback with ?trial=1 so
// the exact trial surface can be screenshot-reviewed before deploying.
export function isTrialHost(location){
 if(!location||typeof location.hostname!=='string')return false;
 if(location.hostname===TRIAL_HOST)return true;
 const loopback=['localhost','127.0.0.1','[::1]','::1'].includes(location.hostname);
 return loopback&&new URLSearchParams(location.search||'').get('trial')==='1';
}

const fail=code=>{throw Object.assign(Error(code),{code})};

// Local stand-in for the guest HTTP client, backed only by the synthetic
// demo profiles. Sending a trial guest message stores nothing anywhere:
// the receipt lives in this closure until the tab closes.
export function createTrialGuestClient(){
 const receipts=new Map();
 return {
  async profile(username){
   if(!validTrialUsername(username))fail('invalid_profile');
   const found=profiles.find(p=>p.username===username);
   if(!found)fail('recipient_unavailable');
   return {profile:safeProfile(found),acceptQuestions:true,allowAnonymous:true,allowGuest:true};
  },
  async challenge(username,adultProof){
   if(!validTrialUsername(username))fail('invalid_profile');
   if(!profiles.some(p=>p.username===username))fail('recipient_unavailable');
   if(typeof adultProof!=='string'||!adultProof.trim())fail('adult_and_rules_required');
   return {guestToken:'trial-local-capability'};
  },
  async send(username,guestToken,body){
   if(!validTrialUsername(username))fail('invalid_profile');
   if(guestToken!=='trial-local-capability')fail('invalid_token');
   const payload=guestPayload(body);
   if(!payload)fail('invalid_response');
   // 43-char receipt shape matches the real guest client contract.
   const receiptToken=(crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')).slice(0,43);
   receipts.set(receiptToken,{username,status:'pending',kind:payload.kind,visibility:payload.visibility});
   return {receiptToken,status:'pending'};
  },
  async receipt(receiptToken){
   const found=receipts.get(receiptToken);
   if(!found)fail('receipt_not_found');
   return {status:found.status};
  },
  async remove(receiptToken){
   if(!receipts.delete(receiptToken))fail('receipt_not_found');
   return {deleted:true};
  }
 };
}
