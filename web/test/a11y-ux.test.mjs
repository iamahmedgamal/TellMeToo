import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {composeHint,guestVerifyHint,gateHint} from '../src/compose.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const main=read('src/main.jsx'),guest=read('src/guest.jsx'),theme=read('src/theme.css'),style=read('src/style.css'),ux=read('src/ux.jsx'),index=read('index.html'),catalog=read('src/i18n-catalog.mjs'),picker=read('src/language-picker.jsx');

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
 assert.ok(main.includes("phrase(' · سيرفر محلي',' · local server')"));
 assert.ok(main.includes('document.title='));
 assert.ok(!main.includes('t[q.status]||q.status')&&!main.includes('t[state]||state'));
});

test('focus management: skip link, current page, heading focus, modal trap survives busy',()=>{
 assert.ok(main.includes('className="skip-link" href="#main"'));
 assert.ok(main.includes("aria-current={activeTab===n?'page':undefined}"));assert.ok(main.includes("const activeTab=page==='sent'||page==='notifications'?'inbox':['settings','creator','overlay'].includes(page)?'profile':page"));
 assert.ok(main.includes('mainHeading.current?.focus()'));
 assert.ok(main.includes('busyRef')&&main.includes('box.current?.contains(document.activeElement)'));
 assert.ok(!main.includes('},[busy]);'),'modal effect must not re-run (and steal focus) on busy toggles');
 assert.ok(main.includes("aria-label={phrase('إغلاق','Close')}"));
 assert.ok(guest.includes('composeHeading.current?.focus()'));
 assert.ok(guest.includes('deletedHeading.current?.focus()'));
});

test('private vs publishable is explained beside the choice in member and guest compose',()=>{
 assert.ok(main.includes('Only the recipient sees it. It will never be published.'));
 assert.ok(main.includes('Confessions are always private, so the publishable option is locked off.'));
 assert.ok(catalog.includes('Only the recipient sees it. It will never be published.'));
 assert.ok(catalog.includes('Confessions are always private, so the publishable option is locked off.'));
 for(const src of [main,guest])assert.ok(src.includes('aria-describedby'));
 assert.ok(guest.includes('t.privateDesc')&&guest.includes('t.confessionLocked'));
});

test('empty and error states exist where lists can be empty or loading can fail',()=>{
 assert.ok(main.includes("<DiscoverPanel")&&readFileSync(new URL("../src/discover.jsx",import.meta.url),"utf8").includes("No matching accounts."),'discover empty state');
 assert.ok(main.includes("data.length?data.map(card):<Empty t={t} visual={true}/>"),'detail empty state');
 assert.ok(main.includes('No questions in this session queue yet.'));
 assert.ok(main.includes('loadFailed&&<button onClick={()=>load()}>'),'load failure retry');
 assert.ok(guest.includes('t.tryAgain')&&catalog.includes("'Try again'"),'guest profile load retry');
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

test('guest verify and lab gate name the first missing requirement',()=>{
 assert.equal(guestVerifyHint({adult:false,rules:false,proof:''}),'adult');
 assert.equal(guestVerifyHint({adult:true,rules:false,proof:'x'}),'rules');
 assert.equal(guestVerifyHint({adult:true,rules:true,proof:'  '}),'proof');
 assert.equal(guestVerifyHint({adult:true,rules:true,proof:'x',online:false}),'offline');
 assert.equal(guestVerifyHint({adult:true,rules:true,proof:'x'}),null);
 assert.equal(gateHint({checked:false,needsToken:true,token:''}),'adult');
 assert.equal(gateHint({checked:true,needsToken:true,token:' '}),'token');
 assert.equal(gateHint({checked:true,needsToken:false,token:''}),null);
 assert.equal(gateHint({checked:true,needsToken:true,token:'x'}),null);
 for(const [src,id] of [[guest,'guestVerifyHint'],[main,'gateHint']]){
  assert.ok(src.includes(`id="${id}"`)&&src.includes('aria-live="polite"'),id+' live hint');
  assert.ok(src.includes(`aria-describedby={`),id+' describedby wiring');
 }
});

test('language picker is labelled in the screen locale, options are native names',()=>{
 for(const src of [main,guest])assert.ok(src.includes('<LanguagePicker'));
 assert.ok(main.includes('label={t.language}')&&guest.includes('label={t.language}'));
 assert.ok(picker.includes('aria-label={label}'));
 assert.ok(picker.includes('l.nativeName')&&picker.includes('lang={l.id}')&&picker.includes('dir={l.dir}'));
});

test('guest compose: skip link, counter is described, no wrong-voice suggestion filler',()=>{
 assert.ok(guest.includes('className="skip-link" href="#guest-main"'));
 assert.ok(guest.includes('id="guest-main" tabIndex={-1}'));
 assert.ok(!guest.includes('INVITATION_IDEAS'),
  'guest compose must not insert the recipient-voice invitation prompt as a suggestion');
 assert.ok(guest.includes('aria-describedby="guestCharCount"'));
 assert.ok(guest.includes('aria-expanded={confirmDelete}'));
});

test('member compose/inbox: dir=auto fields, counters, labelled inbox articles',()=>{
 assert.ok(main.includes('<textarea dir="auto" aria-label={phrase("رسالتك","Your message")} aria-describedby="composeCharCount"'));
 assert.ok(main.includes('aria-describedby="answerCharCount"'));
 assert.ok(ux.includes('aria-describedby="invitationCharCount"'));
 assert.ok(main.includes('<h3 className="sr-only">'),'inbox article heading for SR navigation');
 assert.ok(main.includes('No private messages here right now.'));
 assert.ok(main.includes('No publishable questions here right now.'));
 assert.ok(main.includes('className="sr-only" role="status"'),'filter result is announced to SR without a visible third count');
 assert.ok(main.includes('autoCapitalize="none"'),'username field must not autocapitalize');
});

test('shell: bilingual noscript, dark theme-color, stored language before paint',()=>{
 assert.ok(index.includes('<p lang="en" dir="ltr">Turn on JavaScript'));
 assert.ok(index.includes('<p lang="ar" dir="rtl">'));
 assert.ok(index.includes('media="(prefers-color-scheme: dark)" content="#12151C"'));
 assert.ok(index.includes("localStorage.getItem('qna-lab-lang')||navigator.language"));
 assert.ok(index.includes("['ar','he','fa','ur']"));
 assert.ok(theme.includes('.char-count{font-variant-numeric:tabular-nums}'));
});

test('round-5 visual QA: member compose box first, hint order follows form',()=>{
 // Real 320px Chromium shots: choices-first made the member compose modal
 // 1108px tall with the textarea below four stacked choice buttons; guest
 // compose already puts the box first, member compose now matches.
 const compose=main.slice(main.indexOf("{m.type==='compose'&&<>"));
 const box=compose.indexOf('aria-describedby="composeCharCount"');
 assert.ok(box>0&&box<compose.indexOf("phrase('نوع الرسالة','Message type')"),
  'message textarea precedes type choices');
 assert.ok(box<compose.indexOf("phrase('تبعت إزاي؟'"),
  'message textarea precedes identity choices');
 assert.equal(composeHint({text:'',kind:'question',visibility:'private',anonymous:null}),'text',
  'empty box is named before identity, matching the new form order');
});

test('round-5 visual QA: sticky header, 320 choices, RTL arrow, link input',()=>{
 // Measured on shots: sticky sidebar 71px, theme/lang row at y=46 under it.
 assert.ok(theme.includes('html{scroll-padding-block-start:112px}'));
 assert.ok(theme.includes('.choices{flex-wrap:nowrap}'));
 assert.ok(theme.includes('.choices button{flex:1 1 0;min-width:0;padding-inline:8px}'));
 assert.ok(theme.includes('[dir=rtl] .icon-arrow{transform:scaleX(-1)}'));
 assert.ok(main.includes("className={'icon-'+name}"),'icons carry a name class for RTL mirroring');
 assert.ok(theme.includes('input:not([type=checkbox]):not([type=radio])[readonly]{font-size:14px}'));
});

test('flows audit: no duplicated or dead controls, safety gates intact',()=>{
 const safety=read('src/safety.jsx');
 // Pause/resume lives once, on the profile next to the link (not inbox+profile+settings).
 assert.equal((main.match(/<IntakeControl/g)||[]).length,1,'single intake control');
 assert.ok(!main.includes("phrase('استقبال أسئلة جديدة','Accept new questions')"),'no duplicate accept-questions switch in settings');
 // No not-available filler sections.
 assert.ok(!safety.includes('Advanced filtering')&&!ux.includes('Advanced filtering'));
 // Confession private lock + consent + report/block + 18+ gate remain.
 assert.ok(main.includes('Confessions are always private, so the publishable option is locked off.'));
 assert.ok(guest.includes('t.confessionLocked')&&catalog.includes('Confessions are always private, so the publishable option is locked off.'));
 assert.ok(main.includes('consentToPublic:visibility===\'public\'&&consent'));
 assert.ok(main.includes("type:'report'")&&main.includes("type:'blockSender'"));
 assert.ok(main.includes('t.adultConfirm')&&guest.includes('t.adultConfirm')&&catalog.includes('community safety rules'));
 // Event compose starts publishable instead of forcing a switch step.
 assert.ok(main.includes("useState(m.eventId?'public':'private')"));
 // Account deletion still requires typed confirmation; message deletion is one explicit confirm.
 assert.ok(main.includes('DELETE_ACCOUNT')&&!main.includes("placeholder={m.type==='deleteMessage'"));
});
