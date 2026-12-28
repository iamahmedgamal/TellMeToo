import test from 'node:test';
import assert from 'node:assert/strict';
import {profileReviewState,isProfileReviewAccepted,isProfileReviewPendingError} from '../src/profile-review.mjs';
import {createLab} from '../src/lab.mjs';
test('moderation flag parses only authenticated explicit booleans; write acknowledgment is not approval',()=>{
 assert.equal(profileReviewState({profilePending:true}),'pending');
 assert.equal(profileReviewState({profilePending:false}),'ready');
 for(const bad of [null,{}, {profilePending:'false'}, {profilePending:0}, {profilePending:null}])assert.equal(profileReviewState(bad),'unknown');
 assert.equal(isProfileReviewAccepted({status:'review'}),true);
 for(const bad of [null,{}, {status:'published'}, {status:'approved'}])assert.equal(isProfileReviewAccepted(bad),false);
 assert.equal(isProfileReviewPendingError({code:'profile_review_pending'}),true);
 assert.equal(isProfileReviewPendingError({code:'network_error'}),false);
});
test('lab profile pending parity: one candidate, old public profile, independent review state released',async()=>{
 const a=createLab();a.signIn({eighteen:true});
 const get=path=>a.request('GET',path);
 const body={username:'nour_new',displayName:'Demo Name',bio:'Draft bio',avatar:null};
 assert.equal((await get('/v1/me')).profilePending,false);
 await a.request('PATCH','/v1/me/profile',body,'first');
 const pending=await get('/v1/me');assert.equal(pending.profilePending,true);assert.equal(pending.profile.username,'nour-demo');
 assert.deepEqual(await a.request('PATCH','/v1/me/profile',body,'first'),{status:'review',profile:pending.profile}); // replay is unchanged
 await assert.rejects(a.request('PATCH','/v1/me/profile',{...body,bio:'Other'},'second'),/profile_review_pending/);
 const pub=await get('/v1/profiles/nour-demo');assert.equal(pub.profile.username,'nour-demo');assert.ok(!Object.hasOwn(pub,'profilePending'));assert.ok(!JSON.stringify(pub).includes('Draft bio'));
 a.signIn({eighteen:true,role:'admin'});
 const review=(await get('/v1/admin/reports')).items.filter(r=>r.kind==='profile'&&r.status==='open');assert.equal(review.length,1);
 await a.request('POST','/v1/admin/reports/'+review[0].id+'/decision',{decision:'reject',note:'Synthetic check'},'review');
 assert.equal((await get('/v1/me')).profilePending,false);
 assert.equal((await get('/v1/me')).profile.username,'nour-demo');
});
