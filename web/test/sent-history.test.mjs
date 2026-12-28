import {test} from 'node:test';import assert from 'node:assert/strict';
import {parseSentHistory,appendSentHistory,sentHistoryPath} from '../src/sent-history.mjs';import {createLab} from '../src/lab.mjs';
const row={id:'a',kind:'question',visibility:'private',anonymous:true,text:'My fictional question',createdAt:1798450000,status:'submitted'};
test('strict sender-owned DTO rejects any recipient, moderation, reply, identity or receipt field',()=>{
 assert.equal(parseSentHistory({items:[row],nextCursor:null}).items[0].text,row.text);
 for(const extra of [{sender:'x'},{recipient:'x'},{moderation:'approved'},{reply:'x'},{read:true},{status:'delivered'},{kind:'confession',visibility:'public'}])assert.throws(()=>parseSentHistory({items:[{...row,...extra}],nextCursor:null}));
 assert.throws(()=>parseSentHistory({items:[row,row],nextCursor:null}));
 assert.throws(()=>appendSentHistory([row],'abc',{items:[{...row,id:'b'}],nextCursor:'abc'}));
 assert.equal(sentHistoryPath('a?b'),'/v1/me/sent?limit=20&cursor=a%3Fb');
});
test('lab sent history contains authored submissions only; pagination and ownership separate',async()=>{
 const a=createLab();a.signIn({eighteen:true});assert.deepEqual(await a.request('GET','/v1/me/sent'),{items:[],nextCursor:null});
 const send=(text,anonymous,key)=>a.request('POST','/v1/questions',{recipientUsername:'salma-demo',text,kind:'question',anonymous,visibility:'private',consentToPublic:false},key);
 await send('Synthetic first',true,'s1');await send('Synthetic second',false,'s2');
 const first=await a.request('GET','/v1/me/sent?limit=1');assert.equal(first.items[0].text,'Synthetic second');assert.ok(first.nextCursor);
 const next=await a.request('GET','/v1/me/sent?limit=1&cursor='+encodeURIComponent(first.nextCursor));assert.equal(next.items[0].text,'Synthetic first');assert.ok(next.items[0].anonymous);assert.equal(next.nextCursor,null);
 assert.throws(()=>parseSentHistory({items:[{...next.items[0],recipient:'leak'}],nextCursor:null}));
 await assert.rejects(a.request('GET','/v1/me/sent?cursor=alien'));a.signOut();await assert.rejects(a.request('GET','/v1/me/sent'));
});
