import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeTheme,resolveTheme,loadTheme,storeTheme,applyTheme,isGuestLoopback} from '../src/theme.mjs';
import {canGuestSend,guestPayload,stableDraft,validUsername} from '../src/guest.mjs';
test('three explicit theme preferences, invalid fallback and system resolution',()=>{
 assert.equal(normalizeTheme('unknown'),'system');assert.equal(resolveTheme('system',true),'dark');assert.equal(resolveTheme('system',false),'light');
 assert.equal(resolveTheme('light',true),'light');assert.equal(resolveTheme('dark',false),'dark');
 const data={};const storage={getItem:k=>data[k],setItem:(k,v)=>data[k]=v};storeTheme(storage,'dark');assert.equal(loadTheme(storage),'dark');
 const root={dataset:{},style:{}};assert.equal(applyTheme('system',root,true),'dark');assert.equal(root.dataset.theme,'dark');assert.equal(root.style.colorScheme,'dark');
});
test('blocked theme storage falls back to system without throwing',()=>{
 const bad={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};assert.equal(loadTheme(bad),'system');assert.doesNotThrow(()=>storeTheme(bad,'light'));
});
test('guest mode only accepts explicitly local loopback and valid handle',()=>{
 assert.equal(isGuestLoopback(new URL('http://127.0.0.1:4281/u/lab_creator?api=local')),true);
 assert.equal(isGuestLoopback(new URL('https://example.com/u/lab_creator?api=local')),false);
 assert.equal(isGuestLoopback(new URL('http://localhost/u/lab_creator')),false);
 assert.equal(validUsername('lab_creator'),true);assert.equal(validUsername('../secret'),false);
});
test('all real recipient flags must permit guests',()=>{
 assert.equal(canGuestSend({allowGuest:true,allowAnonymous:true,acceptQuestions:true}),true);
 for(const k of ['allowGuest','allowAnonymous','acceptQuestions'])assert.equal(canGuestSend({allowGuest:true,allowAnonymous:true,acceptQuestions:true,[k]:false}),false);
 assert.equal(canGuestSend({}),false);
});
test('guest payload keeps identity anonymous and confessions strictly private; explicit public consent',()=>{
 const d={text:' Fictional text ',kind:'question',visibility:'private',consent:false};
 assert.deepEqual(guestPayload(d),{text:'Fictional text',kind:'question',visibility:'private',anonymous:true,consentToPublic:false});
 assert.equal(guestPayload({...d,kind:'confession',visibility:'public',consent:true}),null);
 assert.equal(guestPayload({...d,visibility:'public'}),null);assert.equal(guestPayload({...d,text:'   '}),null);
 assert.equal(guestPayload({...d,text:'x'.repeat(501)}),null);
 assert.equal(guestPayload({...d,visibility:'public',consent:true}).consentToPublic,true);
});
test('same guest authorization, send or receipt deletion draft reuses request key',()=>{
 const ref={current:null};let i=0;const gen=()=>String(++i);
 assert.equal(stableDraft(ref,{text:'same'},gen),'1');assert.equal(stableDraft(ref,{text:'same'},gen),'1');assert.equal(stableDraft(ref,{text:'different'},gen),'2');
});
