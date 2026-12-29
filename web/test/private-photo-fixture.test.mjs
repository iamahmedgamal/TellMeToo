import {test} from 'node:test';
import assert from 'node:assert/strict';
import {photoFixtureEnabled,parsePhotoState,createPhotoFixtureClient,photoFailureCode} from '../src/private-photo-lab.mjs';
const env={DEV:true,VITE_LOCAL_PRIVATE_PHOTO_FIXTURE:'explicit-synthetic-photo-ui'};
const loc=new URL('http://127.0.0.1:4173/?api=local');
const id='00000000-0000-4000-8000-000000000000',token='a'.repeat(43);
test('fixture must be deliberately enabled in dev on exact loopback and local token mode',()=>{
 assert.equal(photoFixtureEnabled(env,loc,true),true);
 for(const [e,l,m] of [[{},loc,true],[{...env,DEV:false},loc,true],[env,new URL('https://127.0.0.1/'),true],[env,new URL('http://localhost/'),true],[env,loc,false]])assert.equal(photoFixtureEnabled(e,l,m),false);
});
test('status rejects unexpected public photo fields, malformed IDs and invalid expiry',()=>{
 assert.deepEqual(parsePhotoState({status:'none'}),{status:'none'});
 assert.deepEqual(parsePhotoState({status:'pending_review',mediaId:id,expiresAt:1}),{status:'pending_review',mediaId:id,expiresAt:1});
 for(const x of [{status:'none',url:'x'},{status:'pending_review',mediaId:'x',expiresAt:1},{status:'pending_review',mediaId:id,expiresAt:-1},{status:'pending_review',mediaId:id,expiresAt:1,url:'x'}])assert.throws(()=>parsePhotoState(x));
});
test('no transport without gate/token/consent; uploads only relative PNG scope, explicit deletion',async()=>{
 const calls=[],fetcher=async(path,options)=>{calls.push({path,options});return new Response('{"status":"none"}',{status:200});};
 const png=new Blob(['synthetic'],{type:'image/png'});
 await assert.rejects(createPhotoFixtureClient({enabled:false,token:()=>token,fetcher}).get());
 await assert.rejects(createPhotoFixtureClient({enabled:true,token:()=>'',fetcher}).get());
 const c=createPhotoFixtureClient({enabled:true,token:()=>token,fetcher});
 assert.throws(()=>c.upload(png,false,id));assert.throws(()=>c.remove(id,false));assert.equal(calls.length,0);
 await c.upload(png,true,id);await c.remove(id,true);
 assert.equal(calls[0].path,'/local-media/v1/me/profile-photo');assert.equal(calls[0].options.headers['X-Profile-Photo-Consent'],'profile-photo-review-v1');assert.equal(calls[0].options.redirect,'error');
 assert.equal(calls[1].path,'/local-media/v1/me/profile-photo/remove');assert.equal(calls[1].options.headers['X-Profile-Photo-Id'],id);assert.ok(!calls[1].options.body);
});

test('only known server error codes reach local copy; oversized expiry rejected',()=>{
 assert.equal(photoFailureCode(429,{error:'photo_daily_quota'}),'photo_daily_quota');assert.equal(photoFailureCode(409,{error:'stale_photo_delete'}),'stale_photo_delete');assert.equal(photoFailureCode(401,{error:'private unexpected text'}),'sign_in_required');assert.equal(photoFailureCode(500,{error:'private unexpected text'}),'photo_request_failed');
 assert.throws(()=>parsePhotoState({status:'pending_review',mediaId:id,expiresAt:Number.MAX_SAFE_INTEGER}));
});
