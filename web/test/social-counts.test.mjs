import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseSocialCounts} from '../src/social-counts.mjs';
import {createLab} from '../src/lab.mjs';
test('counts response only nonnegative safe integers; missing is not zero',()=>{
 for(const bad of [null,[],{}, {followers:0},{followers:0,following:-1},{followers:0,following:'0'},{followers:0,following:0,uid:'secret'},{followers:Number.MAX_SAFE_INTEGER+1,following:0}])assert.equal(parseSocialCounts(bad),null);
 assert.deepEqual(parseSocialCounts({followers:0,following:1}),{followers:0,following:1});
});
test('synthetic tab counts follow/unfollow/block, age gate and no fabricated followers',async()=>{
 const a=createLab(),get=p=>a.request('GET','/v1'+p),mut=(p,b)=>a.request('POST','/v1'+p,b,crypto.randomUUID());
 await assert.rejects(get('/me/social-counts'),/adult_required/);
 await assert.rejects(get('/profiles/salma-demo/social-counts'),/adult_required/);
 a.signIn({eighteen:true,role:'member'});
 assert.deepEqual(await get('/me/social-counts'),{followers:0,following:2});
 assert.deepEqual(await get('/profiles/salma-demo/social-counts'),{followers:1,following:0});
 await mut('/profiles/salma-demo/follow',{follow:false});
 assert.deepEqual(await get('/me/social-counts'),{followers:0,following:1});
 assert.deepEqual(await get('/profiles/salma-demo/social-counts'),{followers:0,following:0});
 await mut('/profiles/omar-demo/block',{blocked:true});
 await assert.rejects(get('/profiles/omar-demo/social-counts'),/not_found/);
 assert.deepEqual(await get('/me/social-counts'),{followers:0,following:0});
});
