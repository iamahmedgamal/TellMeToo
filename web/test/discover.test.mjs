import test from 'node:test';import assert from 'node:assert/strict';
import {normalizePrefix,discoverPath,discoverPage} from '../src/discover.mjs';
import {createLab} from '../src/lab.mjs';
test('handle normalization, no wildcard, email, short or invalid cursor',()=>{
 assert.equal(normalizePrefix(' @SaL '),'sal');assert.equal(normalizePrefix(''),'');
 for(const v of ['a','a%','@','a+b','ali@example.test','أحمد','a*','x'.repeat(25)]){assert.throws(()=>normalizePrefix(v))}
 assert.equal(discoverPath('sa','opaque.token',10),'/v1/discover?limit=10&prefix=sa&cursor=opaque.token');
 assert.throws(()=>discoverPath('sa',null,21));
});
test('public projection excludes private IDs and fails closed on repeated cursor',()=>{
 const row={username:'sample',displayName:'Synthetic',bio:'',avatar:'initials',id:'hidden',email:'private@example.test'};
 const page=discoverPage({items:[row],nextCursor:'opaque'});assert.deepEqual(Object.keys(page.items[0]),['username','displayName','bio','avatar']);
 assert.throws(()=>discoverPage({items:[],nextCursor:'opaque'},'opaque'));
 assert.throws(()=>discoverPage({items:[{}],nextCursor:null}));
});
test('synthetic actual search and scoped pagination, block suppresses row',async()=>{
 const api=createLab();await assert.rejects(()=>api.request('GET',discoverPath('sa')),/adult_required/);
 api.signIn({eighteen:true});
 assert.deepEqual((await api.request('GET',discoverPath('sal'))).items.map(p=>p.username),['salma-demo']);
 assert.equal((await api.request('GET',discoverPath('zz'))).items.length,0);
 const first=await api.request('GET',discoverPath('',null,1));assert.equal(first.items.length,1);assert.ok(first.nextCursor);
 const second=await api.request('GET',discoverPath('',first.nextCursor,1));assert.equal(second.items.length,1);assert.notEqual(second.items[0].username,first.items[0].username);
 await assert.rejects(()=>api.request('GET',discoverPath('sal',first.nextCursor,1)),/invalid_cursor/);
 await api.request('POST','/v1/profiles/salma-demo/block',{blocked:true},'fixture-block-key');
 assert.equal((await api.request('GET',discoverPath('sal'))).items.length,0);
});
