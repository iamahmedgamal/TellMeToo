import {test} from 'node:test';
import assert from 'node:assert/strict';
import {splitInbox,canExportAnswer,fitLines,creatorState,renderCard} from '../src/share.mjs';
import {createLab,fixtures} from '../src/lab.mjs';
test('private questions stay in the private section; confession can never enter public section',()=>{
 const groups=splitInbox([...fixtures.slice(2),{...fixtures[3],visibility:'public',consentToPublic:true}]);
 assert.deepEqual(groups.public.map(q=>q.id),['in-1']);
 assert.ok(groups.private.some(q=>q.id==='in-3'));
 assert.ok(groups.private.every(q=>q.kind==='confession'||q.visibility==='private'));
});
test('share export accepts approved published answers only; no private, review, held or missing answer',()=>{
 assert.equal(canExportAnswer(fixtures[0]),true);
 for(const patch of [{visibility:'private'},{status:'review'},{moderation:'held'},{consentToPublic:false},{answer:null},{kind:'confession'}])assert.equal(canExportAnswer({...fixtures[0],...patch}),false);
});
test('line-wrapping preserves long unbroken words and explicit paragraphs',()=>{
 const ctx={measureText:s=>({width:[...s].length*10})};
 const lines=fitLines(ctx,'abc def\nabcdefghijklmnop',70);
 assert.deepEqual(lines,['abc def','abcdefg','hijklmn','op']);
 assert.ok(lines.every(l=>ctx.measureText(l).width<=70));
});
test('creator review state is authoritative, never treats requested publication as display',()=>{
 assert.equal(creatorState({id:'1',eventState:'review',creatorApproved:true},{selected:'1'}),'review');
 assert.equal(creatorState({id:'1',creatorApproved:true},{}),'approved');
 assert.equal(creatorState({id:'1'},{selected:'1'}),'published');
});
test('share renderer refuses unknown card dimensions instead of generating unreviewed format',()=>{
 assert.throws(()=>renderCard({}, {type:'invitation',format:'unknown'}),/invalid_format/);
});
test('profile receive pause and anonymous preferences are enforced on new self-targeted fixture submissions',async()=>{
 const a=createLab();a.signIn({eighteen:true});const req=(m,p,b)=>a.request(m,'/v1'+p,b,crypto.randomUUID());
 const q={recipientUsername:'nour-demo',kind:'question',text:'Test question',anonymous:true,visibility:'private',consentToPublic:false};
 await req('PATCH','/me/settings',{acceptQuestions:false});
 assert.equal((await req('GET','/profiles/nour-demo')).acceptQuestions,false);
 await assert.rejects(req('POST','/questions',q),/recipient_closed/);
 await req('PATCH','/me/settings',{acceptQuestions:true,allowAnonymous:false});
 await assert.rejects(req('POST','/questions',q),/anonymous_disabled/);
 assert.ok((await req('POST','/questions',{...q,anonymous:false})).item);
});
test('report removes item for reporter immediately; repeat does not duplicate case',async()=>{
 const a=createLab();a.signIn({eighteen:true});const req=(m,p,b)=>a.request(m,'/v1'+p,b,crypto.randomUUID());
 await req('POST','/reports',{targetId:'feed-1',reason:'harassment'});
 await req('POST','/reports',{targetId:'feed-1',reason:'harassment'});
 assert.ok(!(await req('GET','/feed')).items.some(q=>q.id==='feed-1'));
 a.signIn({eighteen:true,role:'admin'});
 assert.equal((await req('GET','/admin/reports')).items.filter(r=>r.targetId==='feed-1').length,1);
});
