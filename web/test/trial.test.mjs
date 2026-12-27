import test from 'node:test';
import assert from 'node:assert/strict';
import {isTrialHost,createTrialGuestClient,TRIAL_HOST} from '../src/trial.mjs';

test('trial host is explicit: trial workers.dev or loopback ?trial=1 only',()=>{
 assert.equal(isTrialHost({hostname:TRIAL_HOST,search:''}),true);
 assert.equal(isTrialHost({hostname:'127.0.0.1',search:'?trial=1'}),true);
 assert.equal(isTrialHost({hostname:'localhost',search:'?trial=1'}),true);
 assert.equal(isTrialHost({hostname:'127.0.0.1',search:''}),false);
 assert.equal(isTrialHost({hostname:'127.0.0.1',search:'?api=local'}),false);
 assert.equal(isTrialHost({hostname:'tellmetoo.example.com',search:'?trial=1'}),false);
 assert.equal(isTrialHost({hostname:'evil-'+TRIAL_HOST,search:''}),false);
 assert.equal(isTrialHost(null),false);
});

test('trial guest client serves only synthetic demo profiles',async()=>{
 const client=createTrialGuestClient();
 const out=await client.profile('nour-demo');
 assert.equal(out.profile.username,'nour-demo');
 assert.equal(out.acceptQuestions,true);
 assert.equal(out.allowGuest,true);
 await assert.rejects(()=>client.profile('some-real-person'),/recipient_unavailable/);
 await assert.rejects(()=>client.profile('BAD NAME'),/invalid_profile/);
});

test('trial guest send stays local: receipt, status, delete',async()=>{
 const client=createTrialGuestClient();
 const {guestToken}=await client.challenge('salma-demo','trial');
 const sent=await client.send('salma-demo',guestToken,{text:'سؤال تجريبي',kind:'confession',visibility:'private',consent:false});
 assert.match(sent.receiptToken,/^[A-Za-z0-9_-]{43}$/);
 assert.equal(sent.status,'pending');
 assert.deepEqual(await client.receipt(sent.receiptToken),{status:'pending'});
 assert.deepEqual(await client.remove(sent.receiptToken),{deleted:true});
 await assert.rejects(()=>client.receipt(sent.receiptToken),/receipt_not_found/);
});

test('trial guest client refuses bad tokens and public confessions',async()=>{
 const client=createTrialGuestClient();
 await assert.rejects(()=>client.challenge('salma-demo',''),/adult_and_rules_required/);
 await assert.rejects(
  ()=>client.send('salma-demo','wrong',{text:'x',kind:'question',visibility:'private',consent:false}),
  /invalid_token/);
 const {guestToken}=await client.challenge('salma-demo','trial');
 await assert.rejects(
  ()=>client.send('salma-demo',guestToken,{text:'x',kind:'confession',visibility:'public',consent:true}),
  /invalid_response/);
});
