import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {composeHint} from '../src/compose.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const main=read('src/main.jsx'),guest=read('src/guest.jsx'),theme=read('src/theme.css'),style=read('src/style.css');

test('compose hint names the first missing requirement; confession never needs consent',()=>{
 assert.equal(composeHint({text:'x',kind:'question',visibility:'private',anonymous:null}),'identity');
 assert.equal(composeHint({text:'  ',kind:'question',visibility:'private',anonymous:true}),'text');
 assert.equal(composeHint({text:'x',kind:'question',visibility:'private',anonymous:true,eventId:'e1'}),'eventPublic');
 assert.equal(composeHint({text:'x',kind:'question',visibility:'public',consent:false,anonymous:true}),'consent');
 assert.equal(composeHint({text:'x',kind:'question',visibility:'public',consent:true,anonymous:false}),null);
 assert.equal(composeHint({text:'x',kind:'confession',visibility:'private',consent:false,anonymous:true}),null);
 assert.equal(composeHint({text:'x',kind:'question',visibility:'private',anonymous:true}),null);
});

function tokens(block){
 const out={};
 for(const m of block.matchAll(/(--[\w-]+):\s*(#[0-9A-Fa-f]{6}|var\((--[\w-]+)\))/g))
  out[m[1]]=m[3]?{ref:m[3]}:m[2];
 return out;
}
function resolve(map,name,seen=new Set()){
 const v=map[name];assert.ok(v,'missing token '+name);
 if(typeof v==='string')return v;
 assert.ok(!seen.has(name),'token cycle '+name);seen.add(name);
 return resolve(map,v.ref,seen);
}
const lum=hex=>{const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
 .map(v=>v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4);
 return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2];};
const ratio=(a,b)=>{const [hi,lo]=[lum(a),lum(b)].sort((x,y)=>y-x);return (hi+0.05)/(lo+0.05);};

test('text token pairs meet WCAG AA 4.5:1 in light and dark themes',()=>{
 const css=read('src/brand-tokens.css');
 const light=tokens(css.slice(css.indexOf(':root{'),css.indexOf(':root[data-theme="dark"]')));
 const dark={...light,...tokens(css.slice(css.indexOf(':root[data-theme="dark"]')))};
 const pairs=[['--ink','--canvas'],['--ink','--paper'],['--muted','--canvas'],['--muted','--paper'],
  ['--rust','--canvas'],['--action-ink','--action-bg'],['--action-ink','--action-hover'],
  ['--selected-ink','--selected-bg'],['--badge-ink','--badge-bg'],['--badge-warm-ink','--sand'],
  ['--notice-ink','--notice-bg'],['--success-ink','--success-bg'],['--feature-label','--feature-bg'],
  ['--feature-muted','--feature-bg'],['--feature-ink','--feature-bg'],['--question-accent','--message-bg'],
  ['--avatar-ink','--avatar-bg'],['--private-ink','--private-bg'],['--rail-ink','--rail-bg'],
  ['--accent-text','--canvas'],['--accent-text','--paper']];
 for(const [name,map] of [['light',light],['dark',dark]])
  for(const [fg,bg] of pairs){
   const r=ratio(resolve(map,fg),resolve(map,bg));
   assert.ok(r>=4.5,`${name} ${fg} on ${bg} is ${r.toFixed(2)}:1`);
  }
 // Non-text UI boundaries/focus need 3:1 against the surface they sit on.
 for(const [name,map] of [['light',light],['dark',dark]])
  for(const fg of ['--field-line','--focus'])
   assert.ok(ratio(resolve(map,fg),resolve(map,'--paper'))>=3,`${name} ${fg} boundary`);
});

test('overlay eyebrow uses the readable feature label token in both stylesheets',()=>{
 assert.ok(!style.includes('.overlay .eyebrow{color:var(--feature-action-bg)}'));
 assert.ok(style.includes('.overlay .eyebrow{color:var(--feature-label)}'));
 assert.ok(theme.includes('.overlay .eyebrow{color:var(--feature-label)}'));
});

test('no raw error codes or unlocalized strings leak into Arabic screens',()=>{
 assert.ok(!main.includes("'+e.code"),'load error must not append a raw code');
 assert.ok(!main.includes("+(e.code||'request_failed')"),'action error must not append a raw code');
 assert.ok(main.includes("phrase(' · خادم HTTP محلي',' · Local HTTP backend')"));
 assert.ok(main.includes('document.title='));
 assert.ok(!main.includes('t[q.status]||q.status')&&!main.includes('t[state]||state'));
});

test('focus management: skip link, current page, heading focus, modal trap survives busy',()=>{
 assert.ok(main.includes('className="skip-link" href="#main"'));
 assert.ok(main.includes("aria-current={page===n?'page':undefined}"));
 assert.ok(main.includes('mainHeading.current?.focus()'));
 assert.ok(main.includes('busyRef')&&main.includes('box.current?.contains(document.activeElement)'));
 assert.ok(!main.includes('},[busy]);'),'modal effect must not re-run (and steal focus) on busy toggles');
 assert.ok(main.includes("aria-label={phrase('إغلاق','Close')}"));
 assert.ok(guest.includes('composeHeading.current?.focus()'));
 assert.ok(guest.includes('deletedHeading.current?.focus()'));
});

test('private vs publishable is explained beside the choice in member and guest compose',()=>{
 for(const src of [main,guest]){
  assert.ok(src.includes('Only the recipient sees it. It will never be published.'));
  assert.ok(src.includes('Confessions are always private, so the publishable option is locked off.'));
  assert.ok(src.includes('aria-describedby'));
 }
});

test('empty and error states exist where lists can be empty or loading can fail',()=>{
 assert.ok(main.includes("{!data.length&&<Empty t={t}/>}"),'discover empty state');
 assert.ok(main.includes("data.length?data.map(card):<Empty t={t}/>"),'detail empty state');
 assert.ok(main.includes('No questions in this session queue yet.'));
 assert.ok(main.includes('loadFailed&&<button onClick={()=>load()}>'),'load failure retry');
 assert.ok(guest.includes("phrase('حاول تاني','Try again')"),'guest profile load retry');
});

test('320px and keyboard CSS guards: wrapping nav labels, summary focus, no clipped bio',()=>{
 assert.ok(theme.includes('.sidebar nav button span{'));
 assert.ok(theme.includes('overflow-wrap:anywhere'));
 assert.ok(theme.includes('summary:focus-visible'));
 assert.ok(!theme.includes('-webkit-line-clamp'),'recipient bio must not be clipped');
 assert.ok(!theme.includes('.guest-form fieldset:disabled{opacity'),'disabled fieldset text stays readable');
 assert.ok(theme.includes('@media(forced-colors:active)'));
 assert.ok(theme.includes('.gate{padding-block-start:92px}'));
});
