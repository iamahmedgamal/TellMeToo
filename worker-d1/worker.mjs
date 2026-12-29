/** TellMeToo D1 core. Library module: deploy src/index.mjs (default export
 * only), never this file directly — workerd rejects its named exports as an
 * entry module. Two mutually exclusive runtime modes, both fail-closed:
 *  - lab: QNA_LOCAL_SYNTHETIC_ONLY='explicit-local-test' + QNA_LOCAL_KEY.
 *    Synthetic opaque tokens and the firebase_fixture_identities table.
 *  - production: QNA_ENVIRONMENT='production' + QNA_KEY secret + an injected
 *    Firebase verifier (src/production.mjs). Firebase JWTs only, mapped via
 *    firebase_identities (migration 0008); synthetic tokens, the fixture
 *    table and guest adult-proof caps are all rejected. Any QNA_LOCAL_*
 *    variable present in production closes the gate (mixed config = down).
 * No seed endpoint and no account auto-provisioning in either mode. */
const te=new TextEncoder(), td=new TextDecoder(), strictTd=new TextDecoder('utf-8',{fatal:true});
const now=()=>Math.floor(Date.now()/1000);
const BUDGET=Object.freeze({normal:6000,safety:1500,safety_actor:500,public_read:6000,public_submit:80,guest_submit:200,guest_challenge:400});
const RETENTION_SECONDS=7*86400;
// Fresh-auth (recent sign-in) gate for sensitive actions. auth_time, not iat:
// a silently refreshed ID token keeps its old auth_time, so only a real
// re-authentication passes. Window mirrors FRESH_AUTH_MAX_AGE_SECONDS in
// auth-verifier/auth/firebase-id-token.ts; keep the two in sync.
// Not exported: workerd rejects non-handler named exports from the entry module.
const FRESH_AUTH_MAX_AGE_SECONDS=300;
function isFreshAuthRoute(method,path){
 if(method==='GET')return path==='/v1/me/export';
 if(method==='PATCH')return ['/v1/me/profile','/v1/me/settings','/v1/me/safety','/v1/admin/config'].includes(path);
 if(method==='POST')return path==='/v1/me/delete'||/^\/v1\/admin\/reports\/[^/]+\/decision$/.test(path);
 return false;
}
const bool=x=>typeof x==='boolean';
const uuid=()=>crypto.randomUUID();
const bad=(status,error)=>{throw Object.assign(new Error('rejected'),{status,error})};
const check=(c,s,e)=>{if(!c)bad(s,e)};
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
// Body-supplied ids must be bounded strings before they reach a D1 bind;
// type-confused ids mask exactly like unknown ids (backend string_id parity).
const stringId=(v,max=128)=>typeof v==='string'&&v.length>=1&&v.length<=max;
// Unsupported methods are 405 JSON + Allow, never a bare 404/501, and are
// answered before auth, query or body handling (backend send_error parity).
// HEAD gets the same headers, including Content-Length, with no body.
function methodNotAllowed(head){
 const body=JSON.stringify({error:'method_not_allowed'});
 return new Response(head?null:body,{status:405,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Allow':'GET, POST, PATCH','Content-Length':String(te.encode(body).length)}});
}
// Total body-read deadline, matching the backend's 10s request read
// deadline: a slow drip inside any per-chunk idle window still times out.
// The local synthetic binding may only shorten it (tests), never extend it.
// Request-line/header slow-loris is the edge runtime's layer, not fetch's.
const BODY_READ_DEADLINE_MS=10000;
function bodyDeadlineMs(env){let n=Number(env.QNA_LOCAL_BODY_DEADLINE_MS);return Number.isFinite(n)&&n>0?Math.min(n,BODY_READ_DEADLINE_MS):BODY_READ_DEADLINE_MS}
// Single gate for fetch + scheduled. Returns null (fail closed) unless the
// env is exactly one coherent mode. Production fetch additionally requires
// the injected verifier; scheduled needs no identity, so it may skip that.
function runtimeMode(env,verifyFixture,requireVerifier=true){
 if(!env||!env.DB)return null;
 if(env.QNA_ENVIRONMENT==='production'){
  if(env.QNA_LOCAL_SYNTHETIC_ONLY||env.QNA_LOCAL_KEY||env.QNA_LOCAL_BODY_DEADLINE_MS)return null;
  if(!/^[0-9a-f]{64}$/.test(env.QNA_KEY||''))return null;
  if(requireVerifier&&typeof verifyFixture!=='function')return null;
  return {name:'production',key:env.QNA_KEY,identityTable:'firebase_identities'};
 }
 if(env.QNA_LOCAL_SYNTHETIC_ONLY==='explicit-local-test'&&/^[0-9a-f]{64}$/.test(env.QNA_LOCAL_KEY||''))
  return {name:'lab',key:env.QNA_LOCAL_KEY,identityTable:'firebase_fixture_identities'};
 return null;
}
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const sha=async(s)=>hex(await crypto.subtle.digest('SHA-256',te.encode(s)));
const stable=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(stable).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
const keys=(b,req,opt=[])=>check(b&&typeof b==='object'&&!Array.isArray(b)&&req.every(k=>Object.hasOwn(b,k))&&Object.keys(b).every(k=>[...req,...opt].includes(k)),400,'invalid_body');
function plain(v,max=500){
 check(typeof v==='string'&&v.trim().length>0&&[...v.trim()].length<=max&&te.encode(v).length<=max*4,400,'invalid_text');
 check(!/[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/u.test(v.replace(/[\n\t]/g,'')),400,'unsafe_control_character');return v.trim()
}
const SAFETY_CHILD=['استغلال طفل','استغلال اطفال','صور اطفال','قاصر','قاصرات','child abuse','csam','underage nudes','minor nudes','cp link'];
const SAFETY_SEXUAL=['سكس','سكسي','سكسى','اباحي','اباحيه','بورن','بورنو','صور عاريه','نودز','نود','جنس','جنسي','جنسيه','نيك','شرموط','شرموطه','قحب','قحبه','دعاره','زنا','ممارسه الجنس','علاقه جنسيه','كلام جنسي','ممحون','ممحونه','هايج','هايجه','تتناك','كس','زب','طيز','seks','nudes','sharmoota','sharmota','kosomak','sexual content','nude','porn','porno','xxx','onlyfans','sexting','send nudes','horny','dick pic','boobs','pussy','blowjob','hookup','escort','nsfw','erotic','fetish'];
const SAFETY_THREAT=['اقتل','هقتلك','هأذيك','ابتزاز','هفضحك','عنوان بيتك','انتحر','هنتحر','اقتل نفسي','رقم تليفونك','kill yourself','i will kill','doxx','blackmail','suicide','kys','leak your photos'];
const SAFETY_ABUSE=['غبي','حمار','اكرهك','كسم','شتيمه','حقير','منحط','وسخ','زباله','idiot','hate you','shut up','fuck you','stfu','bitch','whore','slut'];
function normBase(raw){return String(raw||'').normalize('NFKC').toLowerCase().replace(/[\p{Mn}ـ]/gu,'').replace(/[أإآىؤئ٠-٩۰-۹ة]/g,x=>({أ:'ا',إ:'ا',آ:'ا',ى:'ي',ؤ:'و',ئ:'ي',ة:'ه'}[x]??String(x.charCodeAt(0)-(x.charCodeAt(0)>=1776?1776:1632)))).replace(/\s+/g,' ').trim()}
function normSafety(raw){return normBase(raw).replace(/(.)\1{2,}/gu,'$1$1')}
function hitSafety(norm,terms){let pad=' '+norm.replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';for(let t of terms){let nt=normSafety(t);if(!nt)continue;if([...nt].length<=3){if(pad.includes(' '+nt+' '))return nt}else if(norm.includes(nt)||pad.includes(' '+nt+' '))return nt}return null}
function classifyContent(v){
 if(typeof v!=='string'||!v.trim())return {priority:null,reason:null,blocked:false};
 let base=normBase(v),s=base.replace(/(.)\1{2,}/gu,'$1$1');
 if(hitSafety(s,SAFETY_CHILD))return {priority:'high',reason:'child_safety',blocked:true};
 if(hitSafety(s,SAFETY_SEXUAL))return {priority:'high',reason:'sexual',blocked:true};
 if(hitSafety(s,SAFETY_THREAT))return {priority:'high',reason:'safety_indicator',blocked:true};
 if(/https?:\/\/|www\.|\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/.test(base)||/(?<!\d)\d{7,}(?!\d)/.test(base.replace(/[\s._-]/g,'')))return {priority:'high',reason:'contact_or_link',blocked:false};
 if(hitSafety(s,SAFETY_ABUSE))return {priority:'normal',reason:'abuse_indicator',blocked:false};
 if(/[<>]/.test(v))return {priority:'normal',reason:'markup_indicator',blocked:false};
 return {priority:null,reason:null,blocked:false};
}
const triage=v=>{let r=classifyContent(v);return [r.priority,r.reason]};
// Recipient-specific deterministic whole-word/phrase matching, no AI classification.
function hiddenNormalized(text){return text.normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\p{Mn}ـ]/gu,'').replace(/[أإآىؤئ٠-٩۰-۹]/g,x=>({أ:'ا',إ:'ا',آ:'ا',ى:'ي',ؤ:'و',ئ:'ي'}[x]??String(x.charCodeAt(0)-(x.charCodeAt(0)>=1776?1776:1632)))).replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
function validateHiddenWords(words){check(Array.isArray(words)&&words.length<=20,400,'invalid_hidden_words');let out=[],seen=new Set();for(let item of words){check(typeof item==='string'&&[...item.trim()].length>=1&&[...item.trim()].length<=40&&te.encode(item).length<=160&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/u.test(item),400,'invalid_hidden_word');let raw=item.trim(),norm=hiddenNormalized(raw);check([...norm].length>=1&&[...norm].length<=40,400,'invalid_hidden_word');check(!seen.has(norm),400,'duplicate_hidden_word');seen.add(norm);out.push(raw)}return out}
function hiddenMatch(words,text){let norm=' '+hiddenNormalized(text)+' ';return words.some(w=>norm.includes(' '+hiddenNormalized(w)+' '))}
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
async function crypt(secret){
 const raw=Uint8Array.from(secret.match(/../g),x=>parseInt(x,16));
 const root=await crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const derived=async s=>crypto.subtle.sign('HMAC',root,te.encode(s));
 const mac=await crypto.subtle.importKey('raw',await derived('qna-d1-digest-v1'),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const capKey=await crypto.subtle.importKey('raw',await derived('qna-d1-cap-v1'),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const aes=await crypto.subtle.importKey('raw',await derived('qna-d1-encryption-v1'),'AES-GCM',false,['encrypt','decrypt']);
 return {
  cap:async(purpose,claims,ttl)=>{const body=b64(te.encode(stable({...claims,purpose,exp:now()+ttl,jti:uuid()})));return body+'.'+b64(await crypto.subtle.sign('HMAC',capKey,te.encode(body)))},
  verifyCap:async(token,purpose)=>{try{check(typeof token==='string'&&token.length<=4096,401,'invalid_token');let [body,sig,...rest]=token.split('.');check(!rest.length&&await crypto.subtle.verify('HMAC',capKey,un64(sig),te.encode(body)),401,'invalid_token');let c=JSON.parse(td.decode(un64(body)));check(c.purpose===purpose&&Number.isInteger(c.exp)&&c.exp>=now()&&typeof c.jti==='string',401,'expired_or_wrong_token');return c}catch(e){if(e.status)throw e;bad(401,'invalid_token')}},
  digest:async v=>hex(await crypto.subtle.sign('HMAC',mac,te.encode(stable(v)))),
  box:async(v,aad)=>{const iv=crypto.getRandomValues(new Uint8Array(12));const b=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(aad)},aes,te.encode(stable(v))));return new Uint8Array([...iv,...b]).buffer},
  unbox:async(b,aad)=>{const a=new Uint8Array(b);return JSON.parse(td.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:a.slice(0,12),additionalData:te.encode(aad)},aes,a.slice(12))))},
  cursor:async(c)=>{const body=b64(te.encode(stable(c)));return body+'.'+b64(await crypto.subtle.sign('HMAC',mac,te.encode('cursor:'+body)))},
  readCursor:async(s,actor,scope)=>{try{const [body,sig,...more]=s.split('.');check(!more.length&&await crypto.subtle.verify('HMAC',mac,un64(sig),te.encode('cursor:'+body)),400,'invalid_cursor');const c=JSON.parse(td.decode(un64(body)));check(c.actor===actor&&c.scope===scope&&Number.isSafeInteger(c.before)&&c.exp>=now(),400,'invalid_cursor');return c.before}catch{bad(400,'invalid_cursor')}}
 };
}
const eligibleSQL=`NOT EXISTS(SELECT 1 FROM blocked_principals bp WHERE bp.principal=q.sender OR bp.principal='u:'||q.recipient)
AND (substr(q.sender,1,2)='g:' OR EXISTS(SELECT 1 FROM accounts a WHERE a.id=substr(q.sender,3) AND a.active=1 AND a.adult_verified=1 AND a.terms_accepted=1))
AND EXISTS(SELECT 1 FROM accounts a WHERE a.id=q.recipient AND a.active=1 AND a.adult_verified=1 AND a.terms_accepted=1)
AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=q.sender AND b.dst='u:'||q.recipient) OR (b.dst=q.sender AND b.src='u:'||q.recipient))`;
const visibleSQL=`q.recipient_filtered=0 AND q.status='published' AND q.visibility='public' AND q.public_consent=1 AND q.kind='question' AND q.moderation='approved'`;
const viewerSQL=`NOT EXISTS(SELECT 1 FROM report_keys r WHERE r.actor=? AND r.target_id=q.id)
AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=? AND (b.dst=q.sender OR b.dst='u:'||q.recipient)) OR (b.dst=? AND (b.src=q.sender OR b.src='u:'||q.recipient)))`;
class Store{
 constructor(db,c,verifyFixture,mode='lab'){this.db=db;this.c=c;this.verifyFixture=verifyFixture;this.mode=mode;this.identityTable=mode==='production'?'firebase_identities':'firebase_fixture_identities';this.w=[]}
 stmt(s,...p){return this.db.prepare(s).bind(...p)}
 row(s,...p){return this.stmt(s,...p).first()}
 async list(s,...p){return (await this.stmt(s,...p).all()).results}
 async count(s,...p){return Number(Object.values(await this.row(s,...p))[0])}
 add(s,...p){this.w.push(this.stmt(s,...p))}
 async rev(){return (await this.row('SELECT rev FROM revision WHERE id=1')).rev}
 async auth(req,dataRights=null,freshAuth=false){const h=req.headers.get('Authorization')||'';let a,credential;
 if(this.verifyFixture&&/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(h)){let identity;try{identity=await this.verifyFixture(req)}catch(e){const c=e?.code;if(c==='fresh-auth-required')bad(401,'fresh_auth_required');const un=c==='keys-unavailable'||c==='revocation-unavailable';bad(un?503:401,c==='keys-unavailable'?'identity_keys_unavailable':un?'auth_unavailable':'sign_in_required')};check(identity.provider==='google.com',401,'sign_in_required');
  // Fresh-auth before any account lookup: stale session learns nothing about account state.
  if(freshAuth)check(Number.isSafeInteger(identity.authTime)&&identity.authTime-now()<=300&&now()-identity.authTime<=FRESH_AUTH_MAX_AGE_SECONDS,401,'fresh_auth_required');
  credential=await this.c.digest(['firebase-identity',identity.uid]);a=await this.row(`SELECT a.*,fi.tokens_valid_after_ms FROM accounts a JOIN ${this.identityTable} fi ON fi.uid=a.id WHERE fi.firebase_uid=?`,identity.uid);
  // Revocation cutoff on EVERY protected route incl. export/delete.
  if(a)check(Number.isSafeInteger(identity.authTime)&&Number.isSafeInteger(a.tokens_valid_after_ms)&&a.tokens_valid_after_ms>=0&&identity.authTime*1000>=a.tokens_valid_after_ms,401,'sign_in_required')}
 else{// Production accepts Firebase JWTs only: a synthetic opaque token is
  // rejected even if a synthetic_tokens row exists, and never satisfies
  // fresh-auth. The opaque path below is lab-only.
  if(this.mode==='production')bad(401,freshAuth?'fresh_auth_required':'sign_in_required');
  check(/^Bearer [A-Za-z0-9_-]{43}$/.test(h),401,'sign_in_required');
  if(freshAuth&&this.verifyFixture)bad(401,'fresh_auth_required');
  credential=await sha(h.slice(7));a=await this.row(`SELECT a.* FROM accounts a JOIN synthetic_tokens t ON t.uid=a.id WHERE t.digest=? AND t.expires>=?`,credential,now())}
 // Export/delete stay reachable when suspension or lost adult/terms
 // eligibility blocks every social route (backend auth data_rights parity).
 // A deleted profile is gone for export; delete still resolves the presented
 // credential so an exact idempotent replay can return its original receipt
 // instead of a misleading 401, even though deletion revoked the token and
 // identity-mapping rows. An unresolved credential is only ever a replay
 // candidate: the caller 401s it unless a prior receipt matches it exactly.
 if(dataRights){if(!a){check(dataRights==='delete',401,'sign_in_required');return {id:null,role:'user',credential,unresolved:true}}a.credential=credential;if(dataRights==='export')check(await this.row('SELECT uid FROM profiles WHERE uid=?',a.id),401,'sign_in_required');return a}
 check(a&&a.active,401,'sign_in_required');check(a.adult_verified&&a.terms_accepted,403,'adult_and_rules_required');check(!await this.row('SELECT 1 FROM blocked_principals WHERE principal=?','u:'+a.id),403,'account_suspended');
 if(credential&&await this.row("SELECT 1 FROM sqlite_master WHERE type='table' AND name='provider_suspensions'")){check(!await this.row('SELECT 1 FROM provider_suspensions WHERE provider_digest=?',credential),403,'account_suspended')}
 return a}
 async overview(){
 const snapshot=now(),day=Math.floor(snapshot/86400),byKind={screen:0,publication:0,event_publication:0,report:0,profile:0},byPriority={high:0,normal:0};
 let oldest=null;
 // Grouped aggregate on covering index only; bounded retained cases (not user content tables).
 const rows=await this.list("SELECT kind,priority,count(*) AS n,min(created) AS oldest FROM cases INDEXED BY cases_overview_idx WHERE status='open' GROUP BY kind,priority");
 for(const r of rows){check(Object.hasOwn(byKind,r.kind)&&Object.hasOwn(byPriority,r.priority),503,'overview_unavailable');byKind[r.kind]+=r.n;byPriority[r.priority]+=r.n;oldest=oldest===null?r.oldest:Math.min(oldest,r.oldest)}
 const closedTotal=await this.count("SELECT count(*) FROM cases INDEXED BY cases_overview_idx WHERE status='closed'");
 const amounts=Object.fromEntries((await this.list("SELECT bucket,amount FROM usage WHERE day=? AND actor='global' AND bucket IN ('normal','safety','public_submit','guest_submit','guest_challenge')",day)).map(r=>[r.bucket,r.amount]));
 const metric=k=>({used:amounts[k]??0,limit:BUDGET[k],remaining:Math.max(0,BUDGET[k]-(amounts[k]??0))});
 const quota={normal:metric('normal'),safety:metric('safety'),publicSubmissions:metric('public_submit'),guestSubmissions:metric('guest_submit'),guestChallenges:metric('guest_challenge'),resetAt:(day+1)*86400,countsAsOf:'before_overview_read'};
 return {openCases:Object.values(byKind).reduce((a,b)=>a+b,0),highPriority:byPriority.high,normalUsed:quota.normal.used,normalLimit:quota.normal.limit,safetyUsed:quota.safety.used,safetyLimit:quota.safety.limit,schemaVersion:2,dataMode:this.mode==='production'?'production':'synthetic_local',asOf:snapshot,utcDay:new Date(day*86400000).toISOString().slice(0,10),queue:{byKind,byPriority,oldestOpenCreatedAt:oldest,closedTotal},quota,controls:this.configDto(await this.cfg())};
 }
 async cfg(){return await this.row('SELECT * FROM config WHERE id=1')}
 configDto(c){return {intakePaused:!!c.intake_paused,guestsPaused:!!c.guests_paused,publicationPaused:!!c.publication_paused}}
 async blocked(a,b){if(a===b)return false;return !!await this.row('SELECT 1 FROM blocks WHERE (src=? AND dst=?) OR (src=? AND dst=?)',a,b,b,a)}
 // One EXISTS query per exported row (page is capped at 20) instead of a
 // query per masking reason: suspended sender (blocked principal, or a
 // u: sender whose account is missing/inactive/not adult/terms), blocked
 // pair, or reported by this recipient. Mirrors backend principal_suspended
 // + blocked + report_keys exactly.
 async exportMasked(q,id){
  let sender=q.sender,me='u:'+id;
  let r=await this.row(`SELECT (EXISTS(SELECT 1 FROM blocked_principals WHERE principal=?)
   OR (substr(?,1,2)='u:' AND NOT EXISTS(SELECT 1 FROM accounts WHERE id=substr(?,3) AND active=1 AND adult_verified=1 AND terms_accepted=1))
   OR (?<>? AND EXISTS(SELECT 1 FROM blocks WHERE (src=? AND dst=?) OR (src=? AND dst=?)))
   OR EXISTS(SELECT 1 FROM report_keys WHERE actor=? AND target_id=?)) AS masked`,
   sender,sender,sender,sender,me,sender,me,me,sender,id,q.id);
  return !!r.masked;
 }
 purgeExpired(){
  // Bounded retention sweep queued into the same revision-guarded batch as
  // the request writes (backend purge_expired parity). Idempotency receipts
  // (encrypted responses can embed receipt/guest tokens or private settings)
  // live 7 days, matching guest receipt TTL; expired receipt/guest-token rows
  // and week-old usage counters go too. Moderation cases/audit/block
  // tombstones are safety records with no lab retention period yet and are
  // deliberately not swept. In the mutation path this is queued before the
  // route writes, so an expired idem row is deleted
  // before its replacement insert in the same batch.
  let t=now();
  this.add('DELETE FROM idem WHERE created<?',t-RETENTION_SECONDS);
  this.add('DELETE FROM receipts WHERE expires<=?',t);
  this.add('DELETE FROM used_guest_tokens WHERE expires<=?',t);
  this.add('DELETE FROM usage WHERE day<?',Math.floor(t/86400)-7);
 }
 async prof(username){check(stringId(username,64),404,'profile_not_found');const p=await this.row(`SELECT p.* FROM profiles p JOIN accounts a ON a.id=p.uid WHERE username=? AND a.active=1 AND a.adult_verified=1 AND a.terms_accepted=1 AND NOT EXISTS(SELECT 1 FROM blocked_principals b WHERE b.principal='u:'||p.uid)`,username);check(p,404,'profile_not_found');return p}
 pd(p){return {id:p.uid,username:p.username,displayName:p.display_name,avatar:p.avatar,bio:p.bio}}
 // Another account's stable internal uid is never public data (backend
 // other_prof_dto parity): username is the public handle, and uid
 // correlation must not reach unauthenticated readers or discover browsers.
 // Only /me (own account) keeps pd() with id.
 opd(p){return {username:p.username,displayName:p.display_name,avatar:p.avatar,bio:p.bio}}
 settings(p){return {allowAnonymous:!!p.allow_anonymous,allowGuest:!!p.allow_guest,acceptQuestions:!!p.accept_questions}}
 async me(id){let p=await this.row('SELECT p.*,a.role FROM profiles p JOIN accounts a ON p.uid=a.id WHERE p.uid=?',id);check(p,404,'profile_not_found');return {profile:this.pd(p),role:p.role,settings:this.settings(p),profilePending:!!await this.row('SELECT uid FROM profile_drafts WHERE uid=?',id)}}
 // Authenticated aggregate only. No follower IDs/list and no viewer-dependent count differences.
 async socialCounts(viewer,username=null){
  const target=username===null?viewer:(await this.prof(username)).uid;
  check(!await this.blocked('u:'+viewer,'u:'+target),404,'profile_not_found');
  const count=async(incoming)=>{
   const [own,other]=incoming?['dst','src']:['src','dst'];
   return this.count(`SELECT count(*) FROM follows f
     JOIN accounts a ON a.id=f.${other} JOIN profiles p ON p.uid=a.id
     WHERE f.${own}=? AND a.role='user' AND a.active=1 AND a.adult_verified=1 AND a.terms_accepted=1
       AND NOT EXISTS(SELECT 1 FROM blocked_principals b WHERE b.principal='u:'||a.id)
       AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src='u:'||f.src AND b.dst='u:'||f.dst)
                                                OR (b.src='u:'||f.dst AND b.dst='u:'||f.src))`,target);
  };
  return {followers:await count(true),following:await count(false)};
 }
 async hiddenWords(id){let r=await this.row('SELECT hidden_words FROM recipient_safety WHERE uid=?',id);return r?await this.c.unbox(r.hidden_words,'hidden_words:'+id):[]}
 async safety(id){return {hiddenWords:await this.hiddenWords(id),matchingMode:'normalized_word_or_phrase',appliesTo:'future_incoming',advancedFilterAvailable:false,...(await this.me(id)).settings}}
 async updateSafety(id,b){keys(b,['hiddenWords']);let words=validateHiddenWords(b.hiddenWords);if(words.length)this.add('INSERT INTO recipient_safety VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET hidden_words=excluded.hidden_words',id,await this.c.box(words,'hidden_words:'+id));else this.add('DELETE FROM recipient_safety WHERE uid=?',id);this.audit('u:'+id,'hidden_words_changed','settings');return {...await this.safety(id),hiddenWords:words}}
 async unblockToken(id,token,b){keys(b,[]);check(/^[0-9a-f]{64}$/.test(token),404,'block_not_found');let row=await this.row('SELECT dst FROM blocks WHERE src=? AND handle=?','u:'+id,token);check(row,404,'block_not_found');return this.block(id,row.dst,false)}
 async publicProf(id){const p=await this.row('SELECT username,display_name FROM profiles WHERE uid=?',id);return p?{username:p.username,displayName:p.display_name}:null}
 async dto(q,held=q.status==='held',countsOverride=null){let counts=countsOverride||{heart:0,support:0};if(!countsOverride&&q.status==='published'&&Object.hasOwn(q,'hearts'))counts={heart:q.hearts,support:q.supports};else if(!countsOverride&&q.status==='published')for(let r of await this.list('SELECT reaction,count(*) n FROM reactions WHERE qid=? GROUP BY reaction',q.id))counts[r.reaction]=r.n;return {id:q.id,kind:q.kind,text:held?null:await this.c.unbox(q.body,'question:'+q.id),anonymous:!!q.anonymous,sender:held||q.anonymous||!q.sender.startsWith('u:')?null:(Object.hasOwn(q,'sender_username')?(q.sender_username?{username:q.sender_username,displayName:q.sender_name}:null):await this.publicProf(q.sender.slice(2))),recipient:Object.hasOwn(q,'recipient_username')?(q.recipient_username?{username:q.recipient_username,displayName:q.recipient_name}:null):await this.publicProf(q.recipient),visibility:q.visibility,status:q.status,moderation:q.moderation,createdAt:q.created,answer:held||!q.answer?null:await this.c.unbox(q.answer,'answer:'+q.id),reactionCounts:counts,consentToPublic:!!q.public_consent}}
 async q(id){check(stringId(id),404,'question_not_found');let q=await this.row('SELECT * FROM questions WHERE id=?',id);check(q,404,'question_not_found');return q}
 async eligible(id){return !!await this.row('SELECT 1 FROM questions q WHERE q.id=? AND '+eligibleSQL,id)}
 async visible(id,viewer){return !!await this.row('SELECT 1 FROM questions q WHERE q.id=? AND '+visibleSQL+' AND '+eligibleSQL+' AND '+viewerSQL,id,viewer,'u:'+viewer,'u:'+viewer)}
 audit(actor,action,target){this.add('INSERT INTO audit(actor,action,target,created) VALUES(?,?,?,?)',actor,action,target,now())}
 async use(actor,bucket,cap){let day=Math.floor(now()/86400);let r=await this.row('SELECT amount FROM usage WHERE day=? AND actor=? AND bucket=?',day,actor,bucket);check((r?.amount??0)<cap,429,'quota_'+bucket);this.add('INSERT INTO usage VALUES(?,?,?,1) ON CONFLICT(day,actor,bucket) DO UPDATE SET amount=CASE WHEN amount<? THEN amount+1 ELSE -1 END',day,actor,bucket,cap)}
 async case(kind,target,reason,priority,safety=false){check(await this.count('SELECT count(*) FROM cases')<(safety?15000:10000),429,'moderation_capacity');let id=uuid();this.add('INSERT INTO cases(id,kind,target_id,reason,priority,created) VALUES(?,?,?,?,?,?)',id,kind,target,reason,priority,now());return id}
 async backlog(){check(await this.count("SELECT count(*) FROM cases WHERE status='open' AND kind IN('publication','event_publication','screen')")<20,429,'moderation_backlog')}
 async page(url,actor,scope,sql,params,dto){let lim=Number(url.searchParams.get('limit')||20);check(Number.isInteger(lim)&&lim>=1&&lim<=20,400,'invalid_limit');let token=url.searchParams.get('cursor');let before=token?await this.c.readCursor(token,actor,scope):Number.MAX_SAFE_INTEGER;
 if(sql.startsWith('SELECT q.* FROM'))sql=sql.replace('SELECT q.* FROM',`SELECT q.*,(SELECT username FROM profiles WHERE uid=q.recipient) recipient_username,(SELECT display_name FROM profiles WHERE uid=q.recipient) recipient_name,(SELECT username FROM profiles WHERE uid=substr(q.sender,3)) sender_username,(SELECT display_name FROM profiles WHERE uid=substr(q.sender,3)) sender_name,(SELECT count(*) FROM reactions WHERE qid=q.id AND reaction='heart') hearts,(SELECT count(*) FROM reactions WHERE qid=q.id AND reaction='support') supports FROM`);else if(sql.startsWith('SELECT * FROM questions'))sql=sql.replace('SELECT * FROM questions',`SELECT q.*,(SELECT username FROM profiles WHERE uid=q.recipient) recipient_username,(SELECT display_name FROM profiles WHERE uid=q.recipient) recipient_name,(SELECT username FROM profiles WHERE uid=substr(q.sender,3)) sender_username,(SELECT display_name FROM profiles WHERE uid=substr(q.sender,3)) sender_name,(SELECT count(*) FROM reactions WHERE qid=q.id AND reaction='heart') hearts,(SELECT count(*) FROM reactions WHERE qid=q.id AND reaction='support') supports FROM questions q`);let rows=await this.list(sql,...params,before,lim+1);return {items:await Promise.all(rows.slice(0,lim).map(dto)),nextCursor:rows.length>lim?await this.c.cursor({actor,scope,before:rows[lim-1].seq,exp:now()+3600}):null}}
 async submit(id,b,guest=false){keys(b,['recipientUsername','text','kind','visibility','anonymous','consentToPublic'],['eventId']);
 // Non-string recipient masks like an unknown profile, before intake state.
 check(stringId(b.recipientUsername,64),404,'profile_not_found');
 // A present eventId must be a real id: ""/0/null/false used to read as
 // absent and silently drop the event binding (backend event_present parity).
 let eventPresent=Object.hasOwn(b,'eventId'),eventId=stringId(b.eventId)?b.eventId:null;
 check(!(await this.cfg()).intake_paused,503,'intake_paused');let p=await this.prof(b.recipientUsername),owner=p.uid,sender=guest?id:'u:'+id;
 check(owner!==id&&p.accept_questions&&!await this.blocked(sender,'u:'+owner)&&!await this.row('SELECT 1 FROM blocked_principals WHERE principal=?',sender),403,'recipient_unavailable');
 check(bool(b.anonymous)&&bool(b.consentToPublic)&&['question','confession'].includes(b.kind)&&['public','private'].includes(b.visibility),400,'invalid_question');
 if(b.anonymous)check(p.allow_anonymous,403,'anonymous_disabled');
 if(guest)check(p.allow_guest&&!(await this.cfg()).guests_paused&&b.anonymous,403,'guest_disabled');
 if(b.kind==='confession')check(b.visibility==='private'&&!b.consentToPublic&&!eventPresent,400,'confession_always_private');
 if(b.visibility==='public')check(b.kind==='question'&&b.consentToPublic,400,'public_consent_required');else check(!b.consentToPublic&&!eventPresent,400,'private_immutable');
 if(eventPresent){check(eventId!==null,404,'event_unavailable');let ev=await this.row('SELECT * FROM events WHERE id=? AND owner=? AND active=1',eventId,owner);check(ev&&b.visibility==='public'&&this.eventWindowOpen(ev),404,'event_unavailable')}
 check(await this.count('SELECT count(*) FROM questions')<5000,429,'question_capacity');
 check(await this.count("SELECT count(*) FROM questions WHERE recipient=? AND status IN('pending','held','review')",owner)<50,429,'recipient_queue_full');
 await this.use(sender,'submit',guest?3:20);
 check(await this.count('SELECT count(*) FROM questions WHERE sender=? AND created>?',sender,now()-3600)<(guest?3:5),429,'hourly_send_limit');
 check(await this.count('SELECT count(*) FROM questions WHERE sender=? AND recipient=? AND created>?',sender,owner,now()-(guest?3600:86400))<(guest?1:2),429,'recipient_send_limit');
 if(guest)await this.use('global','guest_submit',BUDGET.guest_submit);
 if(b.visibility==='public'){await this.use('global','public_submit',BUDGET.public_submit);await this.backlog()}
 let body=plain(b.text),[priority,reason]=triage(body),qid=uuid(),filtered=hiddenMatch(await this.hiddenWords(owner),body),status=filtered?'hidden':priority?'held':'pending';
 this.add('INSERT INTO questions(id,recipient,sender,body,kind,visibility,anonymous,public_consent,status,moderation,created,event_id,event_state,recipient_filtered) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',qid,owner,sender,await this.c.box(body,'question:'+qid),b.kind,b.visibility,+b.anonymous,+b.consentToPublic,status,filtered?'filtered':priority?'held':'screened',now(),eventId,filtered?'rejected':'pending',+filtered);
 // A recipient-filtered row can never be released to the recipient, so a
 // normal-priority screen case would only expose its private text in an
 // admin preview and consume the public backlog (backend submit parity).
 // High priority still gets a safety case (suspend/reject decisions).
 if(priority&&(!filtered||priority==='high'))await this.case('screen',qid,reason,priority);if(status==='pending')await this.notify(owner,'message',qid);this.audit(sender,'submission',qid);let out={id:qid,status:filtered?'pending':status};if(guest){let raw=b64(crypto.getRandomValues(new Uint8Array(32)));this.add('INSERT INTO receipts VALUES(?,?,?)',await sha(raw),qid,now()+604800);out.receiptToken=raw}return out;
 }
 async publish(id,qid,b){keys(b,['answer','confirmPublic']);check(b.confirmPublic===true,400,'explicit_public_confirmation_required');let q=await this.q(qid);check(q.recipient===id,404,'question_not_found');
 // Content the owner reported is hidden for them everywhere else
 // (inbox/feed/answers/export/react); publishing must not resurrect it
 // into the public feed. Masked as not found (backend publish parity).
 check(!await this.row('SELECT 1 FROM report_keys WHERE actor=? AND target_id=?',id,qid),404,'question_not_found');check(q.status==='pending'&&q.kind==='question'&&q.visibility==='public'&&q.public_consent&&await this.eligible(qid),409,'publication_not_allowed');check(!(await this.cfg()).publication_paused,503,'publication_paused');await this.backlog();let a=plain(b.answer),[p,r]=triage(a);this.add("UPDATE questions SET answer=?,status='review',moderation='review' WHERE id=?",await this.c.box(a,'answer:'+qid),qid);let caseId=await this.case('publication',qid,r||'public_review',p||'normal');this.audit('u:'+id,'publish_requested',qid);return {id:qid,status:'review',caseId}}
 hide(qid,status='hidden'){this.add("UPDATE questions SET status=?,moderation='rejected',event_state='rejected' WHERE id=?",status,qid);this.add('UPDATE events SET selected=NULL WHERE selected=?',qid)}
 async report(id,b){keys(b,['targetId','reason']);check(stringId(b.targetId),404,'question_not_found');check(['harassment','hate','threat','doxxing','sexual','child_safety','spam','other'].includes(b.reason),400,'invalid_report_reason');let q=await this.q(b.targetId);check(q.recipient===id||await this.visible(q.id,id),404,'question_not_found');let prior=await this.row('SELECT case_id FROM report_keys WHERE actor=? AND target_id=?',id,q.id);if(prior)return {caseId:prior.case_id,status:'received',hiddenForYou:true};let high=['threat','doxxing','sexual','child_safety'].includes(b.reason);let caseId=await this.case('report',q.id,b.reason,high?'high':'normal',true);this.add('INSERT INTO report_keys VALUES(?,?,?)',id,q.id,caseId);if(high)this.hide(q.id);this.audit('u:'+id,'report',caseId);return {caseId,status:'received',hiddenForYou:true}}
 async block(id,target,blocked){let a='u:'+id;check(a!==target,400,'invalid_block');if(blocked){this.add('INSERT OR IGNORE INTO blocks(src,dst,handle) VALUES(?,?,?)',a,target,hex(crypto.getRandomValues(new Uint8Array(32))));if(target.startsWith('u:'))this.add('DELETE FROM follows WHERE (src=? AND dst=?) OR (src=? AND dst=?)',id,target.slice(2),target.slice(2),id);this.add("UPDATE questions SET status='hidden',moderation='rejected',event_state='rejected' WHERE (sender=? AND 'u:'||recipient=?) OR (sender=? AND 'u:'||recipient=?)",a,target,target,a);this.add("UPDATE events SET selected=NULL WHERE selected IN(SELECT id FROM questions WHERE status='hidden')")}else this.add('DELETE FROM blocks WHERE src=? AND dst=?',a,target);this.audit(a,blocked?'block':'unblock','principal');return {blocked}}
 async modDto(c){if(c.kind==='profile'){let d=await this.row('SELECT * FROM profile_drafts WHERE case_id=?',c.id);return {id:c.id,kind:c.kind,targetId:c.target_id,reason:c.reason,priority:c.priority,status:c.status,createdAt:c.created,preview:c.status==='open'&&d?{username:d.username,displayName:d.display_name,avatar:d.avatar,bio:d.bio}:null}}let q=await this.row('SELECT * FROM questions WHERE id=?',c.target_id);return {id:c.id,kind:c.kind,targetId:c.target_id,reason:c.reason,priority:c.priority,status:c.status,createdAt:c.created,preview:c.status==='open'&&q?{text:await this.c.unbox(q.body,'question:'+q.id),kind:q.kind,visibility:q.visibility,answer:q.answer&&(c.kind==='publication'||c.kind==='report'&&q.visibility==='public')?await this.c.unbox(q.answer,'answer:'+q.id):null,...(c.kind==='event_publication'?{eventTitle:(await this.row('SELECT title FROM events WHERE id=?',q.event_id))?.title??null}:{})}:null}}
 async modSummary(c){
  const out={id:c.id,kind:c.kind,reason:c.reason,priority:c.priority,status:c.status,preview:null,previewMode:'metadata_only',createdAt:c.created};
  if(c.status!=='open'||!['publication','event_publication'].includes(c.kind))return out;
  const q=await this.row("SELECT * FROM questions WHERE id=? AND recipient_filtered=0 AND kind='question' AND visibility='public' AND public_consent=1",c.target_id);
  if(!q||['held','rejected','hidden'].includes(q.status))return out;
  const text=await this.c.unbox(q.body,'question:'+q.id);if(triage(text)[0])return out;
  const preview={text,kind:'question',visibility:'public',answer:null};
  if(c.kind==='publication'){if(q.status!=='review'||!q.answer)return out;const answer=await this.c.unbox(q.answer,'answer:'+q.id);if(triage(answer)[0])return out;preview.answer=answer}
  else{if(q.event_state!=='review')return out;const ev=await this.row('SELECT title FROM events WHERE id=? AND owner=? AND active=1',q.event_id,q.recipient);if(!ev||triage(ev.title)[0])return out;preview.eventTitle=ev.title}
  out.preview=preview;out.previewMode='consented_public';return out;
 }
 async caseConflict(admin,c){
  // Independent review (backend case_conflict parity): a moderator who is
  // the profile owner, question sender/recipient (incl. event creator) or
  // reporter is a party to the case and must neither see its preview nor
  // decide it. A missing question still leaves the reporter check.
  if(c.kind==='profile')return c.target_id===admin;
  let q=await this.row('SELECT sender,recipient FROM questions WHERE id=?',c.target_id);
  if(q&&(q.recipient===admin||q.sender==='u:'+admin))return true;
  return !!await this.row('SELECT 1 FROM report_keys WHERE case_id=? AND actor=?',c.id,admin);
 }
 async decide(id,cid,b){keys(b,['decision'],['note']);let d=b.decision;check(['approve','reject','hide','dismiss','suspend'].includes(d),400,'invalid_decision');if('note'in b)check(typeof b.note==='string'&&b.note.length<=200,400,'invalid_note');let c=await this.row("SELECT * FROM cases WHERE id=? AND status='open'",cid);check(c,404,'case_not_found');check(!await this.caseConflict(id,c),403,'independent_reviewer_required');if(c.kind==='profile'){let draft=await this.row('SELECT * FROM profile_drafts WHERE case_id=?',cid);check(draft,409,'profile_draft_missing');check(['approve','reject','suspend'].includes(d),400,'invalid_case_decision');if(d==='approve'){check(!triage(draft.display_name+' '+draft.bio)[0],409,'unsafe_public_content');check(!await this.row('SELECT uid FROM profiles WHERE username=? AND uid<>?',draft.username,c.target_id),409,'username_taken');this.add('UPDATE profiles SET username=?,display_name=?,avatar=?,bio=? WHERE uid=?',draft.username,draft.display_name,draft.avatar,draft.bio,c.target_id);this.add('INSERT OR IGNORE INTO username_history VALUES(?,?)',await this.c.digest(['username',draft.username]),c.target_id)}else if(d==='suspend')this.add('UPDATE accounts SET active=0 WHERE id=?',c.target_id);this.add('DELETE FROM profile_drafts WHERE case_id=?',cid);this.add("UPDATE cases SET status='closed',reviewer=?,decision=? WHERE id=?",id,d,cid);this.audit('u:'+id,'moderation_'+d,cid);return {id:cid,status:'closed',decision:d}}check(['screen','publication','report','event_publication'].includes(c.kind),501,'not_ported');let q=await this.q(c.target_id);
 if(d==='suspend'){this.add('INSERT OR IGNORE INTO blocked_principals VALUES(?)',q.sender);let uid=q.sender.startsWith('u:')?q.sender.slice(2):null;if(uid){this.add('UPDATE accounts SET active=0 WHERE id=?',uid);if(await this.row("SELECT 1 FROM sqlite_master WHERE type='table' AND name='provider_suspensions'")){let fi=await this.row(`SELECT firebase_uid FROM ${this.identityTable} WHERE uid=?`,uid);if(fi?.firebase_uid)this.add('INSERT OR IGNORE INTO provider_suspensions(provider_digest,reason,created) VALUES(?,?,?)',await this.c.digest(['firebase-identity',fi.firebase_uid]),c.reason||'suspended',now())}}this.hide(q.id)}
 else if(d==='reject'||d==='hide'){if(c.kind==='event_publication'){this.add("UPDATE questions SET event_state='rejected' WHERE id=?",q.id);this.add('UPDATE events SET selected=NULL WHERE selected=?',q.id)}else this.hide(q.id,d==='reject'?'rejected':'hidden')}
 else if(d==='dismiss')check(c.kind==='report',400,'invalid_case_decision');
 else {check(['screen','publication','event_publication'].includes(c.kind),400,'invalid_case_decision');check(await this.eligible(q.id)&&!['hidden','rejected'].includes(q.status),409,'publication_not_allowed');let [p]=triage(await this.c.unbox(q.body,'question:'+q.id));
 if(c.kind==='screen'){check(q.status==='held'&&p!=='high',409,'unsafe_content_requires_rejection');this.add("UPDATE questions SET status='pending',moderation='approved' WHERE id=?",q.id)}
 else{check(!(await this.cfg()).publication_paused,503,'publication_paused');check(q.kind==='question'&&q.visibility==='public'&&q.public_consent&&!p,409,'unsafe_public_content');if(c.kind==='publication'){check(q.status==='review'&&q.answer&&!triage(await this.c.unbox(q.answer,'answer:'+q.id))[0],409,'unsafe_public_content');this.add("UPDATE questions SET status='published',moderation='approved' WHERE id=?",q.id)}else{check(q.event_state==='review'&&q.status!=='held',409,'creator_approval_required');let ev=await this.row('SELECT * FROM events WHERE id=? AND owner=? AND active=1',q.event_id,q.recipient);check(ev&&!triage(ev.title)[0],409,'event_unavailable');if(ev.selected)this.add("UPDATE questions SET event_state='approved' WHERE id=? AND event_state='published'",ev.selected);this.add("UPDATE questions SET event_state='published' WHERE id=?",q.id);this.add('UPDATE events SET selected=? WHERE id=?',q.id,ev.id)}}}
 this.add("UPDATE cases SET status='closed',reviewer=?,decision=? WHERE id=?",id,d,cid);this.audit('u:'+id,'moderation_'+d,cid);return {id:cid,status:'closed',decision:d}}



 async patchProfile(id,b){keys(b,['username','displayName','avatar','bio']);check(typeof b.username==='string'&&/^[a-z0-9_]{3,24}$/.test(b.username),400,'invalid_username');let name=plain(b.displayName,48);check(typeof b.bio==='string',400,'invalid_bio');let bio=b.bio.trim()?plain(b.bio,160):'';check(['initials','teal','sand','olive','slate','coral'].includes(b.avatar),400,'avatar_placeholder_only');check(!await this.row('SELECT uid FROM profile_drafts WHERE uid=?',id),409,'profile_review_pending');check(!await this.row('SELECT uid FROM profiles WHERE username=? AND uid<>?',b.username,id)&&!await this.row('SELECT uid FROM profile_drafts WHERE username=?',b.username)&&!await this.row('SELECT uid FROM username_history WHERE username=? AND uid<>?',await this.c.digest(['username',b.username]),id),409,'username_taken');let [p,r]=triage(name+' '+bio),cid=await this.case('profile',id,r||'profile_review',p||'normal');this.add('INSERT INTO profile_drafts VALUES(?,?,?,?,?,?)',id,b.username,name,b.avatar,bio,cid);this.audit('u:'+id,'profile_review',cid);return {status:'review',profile:(await this.me(id)).profile}}
 async react(id,qid,b){keys(b,['reaction']);check(['heart','support','none'].includes(b.reaction),400,'invalid_reaction');check(await this.visible(qid,id),404,'question_not_found');let counts={heart:0,support:0};for(let r of await this.list('SELECT reaction,count(*) n FROM reactions WHERE qid=? GROUP BY reaction',qid))counts[r.reaction]=r.n;let prior=await this.row('SELECT reaction FROM reactions WHERE qid=? AND actor=?',qid,id);if(prior)counts[prior.reaction]--;if(b.reaction==='none')this.add('DELETE FROM reactions WHERE qid=? AND actor=?',qid,id);else{counts[b.reaction]++;this.add('INSERT INTO reactions VALUES(?,?,?) ON CONFLICT(qid,actor) DO UPDATE SET reaction=excluded.reaction',qid,id,b.reaction)}return {id:qid,reactionCounts:counts}}
 async deleteMessage(id,qid,b){keys(b,['confirmation']);check(b.confirmation==='DELETE_MESSAGE',400,'explicit_delete_required');let q=await this.q(qid);check(q.recipient===id||q.sender==='u:'+id,404,'question_not_found');this.purge('id=?',[qid]);this.audit('u:'+id,'delete_message',qid);return {deleted:true}}
 async deleteAccount(id,b){keys(b,['confirmation']);check(b.confirmation==='DELETE_ACCOUNT',400,'explicit_delete_required');let a=await this.row('SELECT role FROM accounts WHERE id=?',id);check(a?.role==='user',409,'admin_account_separate_deletion');check(await this.row('SELECT uid FROM profiles WHERE uid=?',id),401,'sign_in_required');let p='u:'+id,n=await this.count('SELECT count(*) FROM questions WHERE recipient=? OR sender=?',id,p);this.add('UPDATE accounts SET active=0 WHERE id=?',id);if(await this.row("SELECT 1 FROM sqlite_master WHERE type='table' AND name='private_replies'")){this.add('DELETE FROM private_replies WHERE sender_uid=? OR question_id IN (SELECT id FROM questions WHERE recipient=? OR sender=?)',id,id,p);this.add('DELETE FROM random_chat_queue WHERE uid=?',id);this.add('DELETE FROM random_chat_messages WHERE sender_uid=? OR session_id IN (SELECT id FROM random_chat_sessions WHERE user_a=? OR user_b=?)',id,id,id);this.add("UPDATE random_chat_sessions SET status='ended',ended_at=? WHERE status='active' AND (user_a=? OR user_b=?)",now(),id,id)}this.purge('recipient=? OR sender=?',[id,p]);this.add('DELETE FROM reactions WHERE actor=?',id);this.add('DELETE FROM follows WHERE src=? OR dst=?',id,id);this.add('DELETE FROM blocks WHERE src=? OR dst=?',p,p);this.add('DELETE FROM report_keys WHERE actor=?',id);this.add('DELETE FROM blocked_principals WHERE principal=?',p);this.add("UPDATE cases SET status='closed',decision='target_removed',target_id='deleted_account' WHERE kind='profile' AND target_id=?",id);this.add('DELETE FROM profile_drafts WHERE uid=?',id);this.add('DELETE FROM recipient_safety WHERE uid=?',id);this.add('DELETE FROM profiles WHERE uid=?',id);this.add("UPDATE username_history SET uid='deleted_account' WHERE uid=?",id);if(await this.row("SELECT 1 FROM sqlite_master WHERE type='table' AND name='polls'")){this.add('DELETE FROM poll_votes WHERE voter=? OR poll_id IN (SELECT id FROM polls WHERE owner=?)',id,id);this.add('DELETE FROM poll_options WHERE poll_id IN (SELECT id FROM polls WHERE owner=?)',id);this.add('DELETE FROM polls WHERE owner=?',id)}this.add('DELETE FROM events WHERE owner=?',id);this.add('DELETE FROM idem WHERE actor=?',p);this.add('DELETE FROM usage WHERE actor=?',p);this.add("UPDATE audit SET actor='deleted_account' WHERE actor=?",p);this.add("UPDATE audit SET target='deleted_account' WHERE target=?",id);this.add('DELETE FROM synthetic_tokens WHERE uid=?',id);this.add(`DELETE FROM ${this.identityTable} WHERE uid=?`,id);if(this.mode==='production')this.add('DELETE FROM firebase_fixture_identities WHERE uid=?',id);this.audit('deleted_account','account_deleted','deleted_account');return {deleted:true,messagesDeleted:n}}
 async guestPrincipal(proof){// No trusted age-proof issuer exists yet, and the
  // master QNA_KEY must never be shared with one to mint caps. Guest proof
  // therefore fails closed in production until a dedicated issuer lane lands;
  // signed-in 18+/terms accounts are unaffected.
  if(this.mode==='production')bad(403,'guest_disabled');
  let c=await this.c.verifyCap(proof,'adult_guest');check(c.adult===true&&c.terms===true&&typeof c.handle==='string'&&c.handle.length>=16&&c.handle.length<=128,403,'adult_and_rules_required');return 'g:'+await this.c.digest(['guest-abuse',c.handle])}
 async guestChallenge(username,principal){let p=await this.prof(username),cfg=await this.cfg();check(p.allow_guest&&p.allow_anonymous&&p.accept_questions&&!cfg.guests_paused&&!cfg.intake_paused,403,'guest_disabled');check(!await this.blocked(principal,'u:'+p.uid)&&!await this.row('SELECT 1 FROM blocked_principals WHERE principal=?',principal),403,'recipient_unavailable');await this.use(principal,'guest_challenge',10);await this.use('global','guest_challenge',BUDGET.guest_challenge);return {guestToken:await this.c.cap('guest_send',{principal,recipient:p.uid},180)}}
 async guestSend(username,c,b){let p=await this.prof(username);check(c.recipient===p.uid&&typeof c.principal==='string'&&/^g:[0-9a-f]{64}$/.test(c.principal),401,'guest_scope_mismatch');check(!await this.row('SELECT 1 FROM used_guest_tokens WHERE jti=?',c.jti),409,'guest_token_used');this.add('INSERT INTO used_guest_tokens VALUES(?,?)',c.jti,c.exp);return this.submit(c.principal,{...b,recipientUsername:username},true)}
 async receipt(raw){check(/^[A-Za-z0-9_-]{43}$/.test(raw),404,'receipt_not_found');let q=await this.row('SELECT q.* FROM receipts r JOIN questions q ON q.id=r.qid WHERE r.token_hash=? AND r.expires>?',await sha(raw),now());check(q,404,'receipt_not_found');let pub=await this.row('SELECT 1 FROM questions q WHERE q.id=? AND '+visibleSQL+' AND '+eligibleSQL,q.id);return {status:q.recipient_filtered?'pending':q.status,published:pub?await this.dto(q):null}}
 purge(where,params){check(['id=?','recipient=? OR sender=?'].includes(where),500,'invalid_purge');let sub='SELECT id FROM questions WHERE '+where;this.add('UPDATE events SET selected=NULL WHERE selected IN ('+sub+')',...params);this.add('DELETE FROM reactions WHERE qid IN ('+sub+')',...params);this.add('DELETE FROM receipts WHERE qid IN ('+sub+')',...params);this.add('DELETE FROM report_keys WHERE target_id IN ('+sub+')',...params);this.add("UPDATE cases SET status='closed',decision='target_removed' WHERE status='open' AND kind<>'profile' AND target_id IN ("+sub+')',...params);this.add('DELETE FROM questions WHERE '+where,...params)}
 async receiptDelete(raw,b){keys(b,['confirmation']);check(b.confirmation==='DELETE_MESSAGE',400,'explicit_delete_required');let r=await this.row('SELECT qid FROM receipts WHERE token_hash=? AND expires>?',await sha(raw),now());check(r,404,'receipt_not_found');this.purge('id=?',[r.qid]);this.audit('guest_receipt','delete_message',r.qid);return {deleted:true}}
 // Event window [opens_at, closes_at) in epoch seconds; NULL = unbounded
 // on that side, so pre-0007 events (and rows read before the migration is
 // applied, where the columns are simply absent) stay always open.
 eventWindowOpen(e){let t=now();return (e.opens_at==null||t>=e.opens_at)&&(e.closes_at==null||t<e.closes_at)}
 eventDto(e){let t=now(),opens=e.opens_at??null,closes=e.closes_at??null;return {id:e.id,title:e.title,publicSlug:e.slug,active:!!e.active,selectedId:e.selected,createdAt:e.created,opensAt:opens,closesAt:closes,startsAt:opens,endsAt:closes,windowState:opens!==null&&t<opens?'scheduled':closes!==null&&t>=closes?'closed':'open'}}
 async eventOwner(id,eid){let e=await this.row('SELECT * FROM events WHERE owner=? AND id=? AND active=1',id,eid);check(e,404,'event_not_found');return e}
 async createEvent(id,b){keys(b,['title'],['opensAt','closesAt','startsAt','endsAt']);let title=plain(b.title,80);check(!triage(title)[0],400,'unsafe_event_title');let opens=b.opensAt??b.startsAt??null,closes=b.closesAt??b.endsAt??null,t=now(),bound=t+366*86400;check(opens===null||Number.isSafeInteger(opens)&&opens>=0&&opens<=bound,400,'invalid_event_window');check(closes===null||Number.isSafeInteger(closes)&&closes>t&&closes<=bound,400,'invalid_event_window');check(opens===null||closes===null||closes>opens,400,'invalid_event_window');check(await this.count('SELECT count(*) FROM events WHERE owner=? AND active=1',id)<5&&await this.count('SELECT count(*) FROM events')<1000,429,'event_capacity');let e={id:uuid(),owner:id,title,slug:b64(crypto.getRandomValues(new Uint8Array(32))),active:1,selected:null,created:t,opens_at:opens,closes_at:closes};if(opens===null&&closes===null)this.add('INSERT INTO events(id,owner,title,slug,created) VALUES(?,?,?,?,?)',e.id,id,title,e.slug,e.created);else this.add('INSERT INTO events(id,owner,title,slug,created,opens_at,closes_at) VALUES(?,?,?,?,?,?,?)',e.id,id,title,e.slug,e.created,opens,closes);this.audit('u:'+id,'event_created',e.id);return this.eventDto(e)}
 async eventDecision(id,eid,qid,b){keys(b,['decision'],['confirmPublic']);let ev=await this.eventOwner(id,eid);let q=await this.q(qid);check(q.recipient===id&&q.event_id===eid&&q.kind==='question'&&q.visibility==='public'&&q.public_consent&&!['held','rejected','hidden'].includes(q.status)&&await this.eligible(qid)&&!await this.row('SELECT 1 FROM report_keys WHERE actor=? AND target_id=?',id,qid),404,'event_question_not_found');let result;
 if(b.decision==='reject'){result='rejected';this.add('UPDATE events SET selected=NULL WHERE id=? AND selected=?',eid,qid)}
 else if(b.decision==='approve'){check(q.event_state==='pending',409,'event_transition_invalid');result='approved'}
 else if(b.decision==='publish'){check(b.confirmPublic===true,400,'explicit_public_confirmation_required');check(this.eventWindowOpen(ev),409,'event_not_open');check(q.event_state==='approved',409,'creator_approval_required');check(!(await this.cfg()).publication_paused,503,'publication_paused');await this.backlog();await this.case('event_publication',qid,'event_public_review','normal');result='review'}
 else bad(400,'invalid_decision');this.add('UPDATE questions SET event_state=? WHERE id=?',result,qid);this.audit('u:'+id,'creator_'+result,qid);return {id:qid,eventState:result}}
 async eventHide(id,eid,close){let e=await this.eventOwner(id,eid);if(e.selected)this.add("UPDATE questions SET event_state='approved' WHERE id=? AND event_state='published'",e.selected);this.add('UPDATE events SET selected=NULL,active=? WHERE id=?',close?0:1,eid);this.audit('u:'+id,close?'event_closed':'event_hidden',eid);return {id:eid,selectedId:null,active:!close}}
 async obs(slug){check(/^[A-Za-z0-9_-]{43}$/.test(slug),404,'obs_not_found');let e=await this.row('SELECT * FROM events WHERE slug=? AND active=1',slug);check(e,404,'obs_not_found');if(!e.selected||!this.eventWindowOpen(e)||triage(e.title)[0]||(await this.cfg()).publication_paused)return {question:null};let q=await this.row(`SELECT q.* FROM questions q WHERE q.id=? AND q.event_id=? AND q.event_state='published' AND q.kind='question' AND q.visibility='public' AND q.public_consent=1 AND q.recipient_filtered=0 AND q.status NOT IN ('held','rejected','hidden') AND NOT EXISTS(SELECT 1 FROM report_keys r WHERE r.actor=? AND r.target_id=q.id) AND ${eligibleSQL}`,e.selected,e.id,e.owner);if(!q)return {question:null};let text=await this.c.unbox(q.body,'question:'+q.id);return triage(text)[0]?{question:null}:{question:{text},eventTitle:e.title}}
 // --- Competitor round 6: creator polls + creator stats (migration 0007).
 // One vote per account, changeable while open; the voter id is never
 // projected. Aggregate counts (per-option and total) are suppressed for
 // everyone, creator included, until the poll has >=5 votes or is closed,
 // so a small sample cannot deanonymise a voter. Account deletion purges
 // owned polls/options and cast votes (guarded by a sqlite_master probe in
 // deleteAccount so pre-0007 local harnesses keep working).
 pollDto(p,creator,options,myVote){
  let total=options.reduce((a,o)=>a+o.n,0),visible=p.status==='closed'||total>=5;
  return {id:p.id,question:p.question,title:p.question,creator,status:p.status,createdAt:p.created,closedAt:p.closed_at??null,
   options:options.map(o=>({id:String(o.idx),index:o.idx,label:o.label,text:o.label,votes:visible?o.n:null,percent:visible?(total?Math.round(100*o.n/total):0):null})),
   totalVotes:visible?total:null,resultsVisible:visible,myVote:myVote??null,myOptionId:myVote==null?null:String(myVote),myVoteOptionId:myVote==null?null:String(myVote)};
 }
 async pollOptions(pollId){return this.list('SELECT o.idx,o.label,count(v.voter) AS n FROM poll_options o LEFT JOIN poll_votes v ON v.poll_id=o.poll_id AND v.option_idx=o.idx WHERE o.poll_id=? GROUP BY o.idx,o.label ORDER BY o.idx',pollId)}
 async pollView(viewerId,p){
  let mine=await this.row('SELECT option_idx FROM poll_votes WHERE poll_id=? AND voter=?',p.id,viewerId);
  return this.pollDto(p,await this.publicProf(p.owner),await this.pollOptions(p.id),mine?mine.option_idx:null);
 }
 async pollForViewer(id,pollId){
  check(stringId(pollId),404,'poll_not_found');
  let p=await this.row('SELECT * FROM polls WHERE id=?',pollId);check(p,404,'poll_not_found');
  // Mask exactly like an unknown poll when the creator is no longer
  // eligible or a block exists in either direction.
  check(await this.row(`SELECT 1 FROM accounts a WHERE a.id=? AND a.active=1 AND a.adult_verified=1 AND a.terms_accepted=1 AND NOT EXISTS(SELECT 1 FROM blocked_principals bp WHERE bp.principal='u:'||a.id)`,p.owner),404,'poll_not_found');
  if(p.owner!==id)check(!await this.blocked('u:'+id,'u:'+p.owner),404,'poll_not_found');
  return p;
 }
 async createPoll(id,b){
  keys(b,['options'],['question','title']);check(('question' in b)^('title' in b),400,'invalid_poll_title');
  check(Array.isArray(b.options)&&b.options.length>=2&&b.options.length<=4,400,'invalid_poll_options');
  let question=plain(b.question??b.title,200),labels=b.options.map(o=>plain(o,80)),seen=new Set();
  for(let label of labels){let norm=hiddenNormalized(label);check(norm.length>0,400,'invalid_poll_options');check(!seen.has(norm),400,'duplicate_poll_option');seen.add(norm)}
  // Safety screen: same deterministic triage as event titles; any flag
  // (contact/link, safety, abuse, markup) rejects the whole poll.
  check(!triage(question+' '+labels.join(' '))[0],400,'unsafe_poll_content');
  check(!(await this.cfg()).publication_paused,503,'publication_paused');
  check(await this.count("SELECT count(*) FROM polls WHERE owner=? AND status='open'",id)<5&&await this.count('SELECT count(*) FROM polls')<1000,429,'poll_capacity');
  let p={id:uuid(),owner:id,question,status:'open',created:now(),closed_at:null};
  this.add('INSERT INTO polls(id,owner,question,status,created,closed_at) VALUES(?,?,?,?,?,NULL)',p.id,id,question,'open',p.created);
  labels.forEach((label,idx)=>this.add('INSERT INTO poll_options(poll_id,idx,label) VALUES(?,?,?)',p.id,idx,label));
  this.audit('u:'+id,'poll_created',p.id);
  return this.pollDto(p,await this.publicProf(id),labels.map((label,idx)=>({idx,label,n:0})),null);
 }
 async closePoll(id,pollId,b){
  keys(b,[]);check(stringId(pollId),404,'poll_not_found');
  let p=await this.row('SELECT * FROM polls WHERE id=? AND owner=?',pollId,id);check(p,404,'poll_not_found');
  // Idempotent: closing an already-closed poll returns it unchanged
  // (original closedAt preserved); results become visible on first close.
  if(p.status!=='closed'){p={...p,status:'closed',closed_at:now()};this.add("UPDATE polls SET status='closed',closed_at=? WHERE id=? AND status='open'",p.closed_at,p.id);this.audit('u:'+id,'poll_closed',p.id)}
  return this.pollView(id,p);
 }
 async getPoll(id,pollId){return this.pollView(id,await this.pollForViewer(id,pollId))}
 async votePoll(id,pollId,b){
  keys(b,[],['optionIndex','optionId']);check(('optionIndex' in b)^('optionId' in b),400,'invalid_option');if('optionId' in b){check(typeof b.optionId==='string'&&/^\d+$/.test(b.optionId),400,'invalid_option');b={optionIndex:Number(b.optionId)}}
  let p=await this.pollForViewer(id,pollId);
  check(p.owner!==id,403,'poll_owner_cannot_vote');
  check(p.status==='open',409,'poll_closed');
  let options=await this.pollOptions(p.id);
  check(Number.isInteger(b.optionIndex)&&options.some(o=>o.idx===b.optionIndex),400,'invalid_option');
  let prior=await this.row('SELECT option_idx FROM poll_votes WHERE poll_id=? AND voter=?',p.id,id);
  if(prior)options[prior.option_idx].n--;
  options[b.optionIndex].n++;
  // No audit row for votes: it would link a voter to a poll for no gain.
  this.add('INSERT INTO poll_votes(poll_id,voter,option_idx,created,updated) VALUES(?,?,?,?,?) ON CONFLICT(poll_id,voter) DO UPDATE SET option_idx=excluded.option_idx,updated=excluded.updated',p.id,id,b.optionIndex,now(),now());
  return this.pollDto(p,await this.publicProf(p.owner),options,b.optionIndex);
 }
 // Creator stats: counts only. No ids, usernames, text or voter data, and
 // poll votes are summed only over polls whose results are already visible
 // (closed or >=5 votes) so stats cannot bypass small-cell suppression.
 async creatorStats(id){
  let ev=await this.row('SELECT count(*) total,sum(active=1) active FROM events WHERE owner=?',id);
  let po=await this.row("SELECT count(*) total,sum(status='open') open,sum(status='closed') closed FROM polls WHERE owner=?",id);
  let visibleVotes=await this.count('SELECT count(*) FROM poll_votes v JOIN polls p ON p.id=v.poll_id WHERE p.owner=? AND (p.status=\'closed\' OR (SELECT count(*) FROM poll_votes v2 WHERE v2.poll_id=p.id)>=5)',id);
  let q=await this.row("SELECT sum(recipient_filtered=0 AND status NOT IN('hidden','rejected')) received,sum(recipient_filtered=0 AND status='pending') pending,sum(status='published') published FROM questions WHERE recipient=?",id);
  let {followers}=await this.socialCounts(id);
  const n=v=>Number(v||0);
  return {events:{total:n(ev.total),active:n(ev.active)},polls:{total:n(po.total),open:n(po.open),closed:n(po.closed),visibleVotes},questions:{received:n(q.received),pending:n(q.pending),published:n(q.published)},followers,messagesWithYou:n(q.received),publishableQuestions:n(q.pending),publishedAnswers:n(q.published),heartsReceived:await this.count("SELECT count(*) FROM reactions r JOIN questions qq ON qq.id=r.qid WHERE qq.recipient=? AND qq.recipient_filtered=0 AND qq.status='published' AND r.reaction='heart'",id),sessionsCreated:n(ev.total),pollsCreated:n(po.total),openPolls:n(po.open),pollVotes:visibleVotes};
 }
 // --- Private Replies (anonymous-safe 1:1 thread, never published) ---
 async listPrivateReplies(id,qid){
  let q=await this.q(qid),isRecipient=q.recipient===id,isSender=q.sender==='u:'+id;
  check(isRecipient||isSender,404,'question_not_found');
  if(q.sender.startsWith('u:'))check(!await this.blocked(q.sender,'u:'+q.recipient),404,'question_not_found');
  let rows=await this.list("SELECT * FROM private_replies WHERE question_id=? AND status='delivered' ORDER BY created ASC LIMIT 50",q.id);
  let items=await Promise.all(rows.map(async r=>({id:r.id,fromMe:r.sender_uid===id,authorRole:r.author_role,text:await this.c.unbox(r.body,'private_reply:'+r.id),createdAt:r.created})));
  return {questionId:q.id,items};
 }
 async sendPrivateReply(id,qid,b){
  keys(b,['text']);
  let q=await this.q(qid),isRecipient=q.recipient===id,isSender=q.sender==='u:'+id;
  check(isRecipient||isSender,404,'question_not_found');
  check(!['hidden','rejected'].includes(q.status),403,'reply_unavailable');
  if(q.sender.startsWith('u:'))check(!await this.blocked(q.sender,'u:'+q.recipient),403,'reply_unavailable');
  if(isSender){
   let opened=await this.count("SELECT count(*) FROM private_replies WHERE question_id=? AND author_role='recipient' AND status='delivered'",q.id);
   check(opened>0,403,'recipient_reply_first');
  }
  let body=plain(b.text,500),cls=classifyContent(body),rid=uuid(),t=now(),role=isRecipient?'recipient':'sender';
  let blocked=cls.blocked===true,status=blocked?'held':'delivered';
  this.add('INSERT INTO private_replies(id,question_id,sender_uid,author_role,body,status,created) VALUES(?,?,?,?,?,?,?)',rid,q.id,id,role,await this.c.box(body,'private_reply:'+rid),status,t);
  if(cls.priority){await this.case('screen',q.id,cls.reason||'safety_indicator',cls.priority,cls.priority==='high')}
  if(!blocked){
   if(isRecipient&&q.sender.startsWith('u:'))await this.notify(q.sender.slice(2),'private_reply',q.id);
   else if(isSender)await this.notify(q.recipient,'private_reply',q.id);
  }
  this.audit('u:'+id,blocked?'private_reply_blocked':'private_reply',q.id);
  return {id:rid,questionId:q.id,fromMe:true,authorRole:role,status,blocked,reason:blocked?cls.reason:null,text:blocked?null:body,createdAt:t};
 }
 // --- Anonymous Random Chat (mutual anonymity + strict zero-tolerance safety) ---
 async activeRandomSession(id){
  return await this.row("SELECT * FROM random_chat_sessions WHERE status='active' AND (user_a=? OR user_b=?) ORDER BY created DESC LIMIT 1",id,id);
 }
 async randomChatSession(id){
  let sess=await this.activeRandomSession(id);
  if(!sess){
   let waiting=!!await this.row('SELECT 1 FROM random_chat_queue WHERE uid=?',id);
   return {status:waiting?'waiting':'idle',sessionId:null,messages:[]};
  }
  let rows=await this.list('SELECT * FROM random_chat_messages WHERE session_id=? ORDER BY created ASC LIMIT 80',sess.id);
  let messages=await Promise.all(rows.map(async r=>({id:r.id,fromMe:r.sender_uid===id,text:await this.c.unbox(r.body,'random_chat:'+r.id),createdAt:r.created})));
  return {status:'active',sessionId:sess.id,messages};
 }
 async randomChatJoin(id,b){
  keys(b,[]);
  let existing=await this.activeRandomSession(id);
  if(existing)return this.randomChatSession(id);
  let p='u:'+id;
  let partner=await this.row(`SELECT q.uid FROM random_chat_queue q JOIN accounts a ON a.id=q.uid WHERE q.uid<>? AND a.active=1 AND a.terms_accepted=1 AND NOT EXISTS(SELECT 1 FROM blocked_principals bp WHERE bp.principal='u:'||q.uid) AND NOT EXISTS(SELECT 1 FROM blocks bl WHERE (bl.src=? AND bl.dst='u:'||q.uid) OR (bl.dst=? AND bl.src='u:'||q.uid)) ORDER BY q.joined_at ASC LIMIT 1`,id,p,p);
  let t=now();
  if(partner){
   let sid=uuid();
   this.add('DELETE FROM random_chat_queue WHERE uid IN (?,?)',id,partner.uid);
   this.add("INSERT INTO random_chat_sessions(id,user_a,user_b,status,created) VALUES(?,?,?,'active',?)",sid,partner.uid,id,t);
   await this.notify(partner.uid,'chat_match',sid);
   this.audit(p,'random_chat_matched',sid);
   return {status:'active',sessionId:sid,messages:[]};
  }
  this.add('INSERT OR REPLACE INTO random_chat_queue(uid,joined_at) VALUES(?,?)',id,t);
  return {status:'waiting',sessionId:null,messages:[]};
 }
 async randomChatSend(id,b){
  keys(b,['text']);
  let sess=await this.activeRandomSession(id);
  check(sess,404,'chat_session_not_found');
  let body=plain(b.text,500),cls=classifyContent(body),t=now();
  if(cls.blocked){
   await this.case('report',sess.id,cls.reason||'safety_indicator','high',true);
   this.audit('u:'+id,'random_chat_blocked_content',sess.id);
   return {blocked:true,reason:cls.reason,flaggedForReview:true,item:null};
  }
  let mid=uuid();
  this.add('INSERT INTO random_chat_messages(id,session_id,sender_uid,body,created) VALUES(?,?,?,?,?)',mid,sess.id,id,await this.c.box(body,'random_chat:'+mid),t);
  if(cls.priority){await this.case('screen',sess.id,cls.reason||'abuse_indicator',cls.priority,false)}
  return {blocked:false,reason:null,flaggedForReview:!!cls.priority,item:{id:mid,fromMe:true,text:body,createdAt:t}};
 }
 async randomChatLeave(id,b){
  keys(b,[]);
  let t=now();
  this.add('DELETE FROM random_chat_queue WHERE uid=?',id);
  let sess=await this.activeRandomSession(id);
  if(sess){
   this.add("UPDATE random_chat_sessions SET status='ended',ended_at=? WHERE id=?",t,sess.id);
   this.audit('u:'+id,'random_chat_left',sess.id);
  }
  return {status:'idle',sessionId:null};
 }
 async randomChatReport(id,b){
  keys(b,['reason']);
  check(['sexual','harassment','child_safety','threat','spam','other'].includes(b.reason),400,'invalid_reason');
  let sess=await this.activeRandomSession(id);
  check(sess,404,'chat_session_not_found');
  let partnerUid=sess.user_a===id?sess.user_b:sess.user_a,t=now();
  this.add("UPDATE random_chat_sessions SET status='reported',ended_at=? WHERE id=?",t,sess.id);
  let handle=await this.c.digest(['block-handle','u:'+id,'u:'+partnerUid]);
  this.add('INSERT OR IGNORE INTO blocks(src,dst,handle) VALUES(?,?,?)','u:'+id,'u:'+partnerUid,handle);
  let cid=await this.case('report',sess.id,b.reason,'high',true);
  if(b.reason==='child_safety')this.add('INSERT OR IGNORE INTO preservation_holds(case_id,target_id,reason,created) VALUES(?,?,?,?)',cid,sess.id,b.reason,t);
  this.audit('u:'+id,'random_chat_reported',sess.id);
  return {ok:true,ended:true,caseId:cid};
 }
 // --- Privacy-safe Notifications & Inbox Favorites (migration 0011) ---
 async notify(uid,kind,targetId=null){
  if(!uid)return;
  if(await this.row("SELECT 1 FROM sqlite_master WHERE type='table' AND name='notifications'")){
   this.add('INSERT INTO notifications(id,uid,kind,target_id,read,created) VALUES(?,?,?,?,0,?)',uuid(),uid,kind,targetId,now());
   this.add('DELETE FROM notifications WHERE uid=? AND id NOT IN (SELECT id FROM notifications WHERE uid=? ORDER BY created DESC, rowid DESC LIMIT 200)',uid,uid);
  }
 }
 async listNotifications(id){
  if(!await this.row("SELECT 1 FROM sqlite_master WHERE type='table' AND name='notifications'"))return {items:[],unreadCount:0};
  let rows=await this.list('SELECT id,kind,target_id,read,created FROM notifications WHERE uid=? ORDER BY created DESC LIMIT 40',id);
  let unread=await this.count('SELECT count(*) FROM notifications WHERE uid=? AND read=0',id);
  return {items:rows.map(r=>({id:r.id,kind:r.kind,targetId:r.target_id,read:!!r.read,createdAt:r.created})),unreadCount:unread};
 }
 async markNotificationsRead(id,b){
  keys(b,[],['id']);
  if(!await this.row("SELECT 1 FROM sqlite_master WHERE type='table' AND name='notifications'"))return {ok:true,unreadCount:0};
  if(b.id){check(stringId(b.id),400,'invalid_id');this.add('UPDATE notifications SET read=1 WHERE uid=? AND id=?',id,b.id)}
  else this.add('UPDATE notifications SET read=1 WHERE uid=? AND read=0',id);
  return {ok:true,unreadCount:0};
 }
 async toggleFavorite(id,qid,b){
  keys(b,['favorited']);check(bool(b.favorited),400,'invalid_body');
  let q=await this.q(qid);check(q.recipient===id,404,'question_not_found');
  if(await this.row("SELECT 1 FROM sqlite_master WHERE type='table' AND name='inbox_favorites'")){
   if(b.favorited)this.add('INSERT OR REPLACE INTO inbox_favorites(uid,question_id,created) VALUES(?,?,?)',id,q.id,now());
   else this.add('DELETE FROM inbox_favorites WHERE uid=? AND question_id=?',id,q.id);
  }
  return {id:q.id,favorited:b.favorited};
 }
}
async function route(s,a,req,url,b){
 let id=a.id,path=url.pathname,m=req.method,p='u:'+id,x;
 if(path.startsWith('/v1/admin/'))check(a.role==='admin',403,'admin_required');
 if(m==='GET'&&path==='/v1/me')return s.me(id);
 if(m==='GET'&&path==='/v1/notifications')return s.listNotifications(id);
 if(m==='POST'&&path==='/v1/notifications/read')return s.markNotificationsRead(id,b);
 if(m==='GET'&&path==='/v1/me/social-counts')return s.socialCounts(id);
 if(m==='GET'&&(x=path.match(/^\/v1\/profiles\/([^/]+)\/social-counts$/)))return s.socialCounts(id,x[1]);
 if(m==='GET'&&(x=path.match(/^\/v1\/profiles\/([^/]+)$/))){let q=await s.prof(x[1]);check(!await s.blocked(p,'u:'+q.uid),404,'profile_not_found');return {profile:s.opd(q),...s.settings(q),allowGuest:!!q.allow_guest&&!(await s.cfg()).guests_paused,following:!!await s.row('SELECT 1 FROM follows WHERE src=? AND dst=?',id,q.uid)}}
 if(m==='GET'&&path==='/v1/me/safety')return s.safety(id);
 if(m==='PATCH'&&path==='/v1/me/safety')return s.updateSafety(id,b);
 if(m==='GET'&&path==='/v1/me/blocks')return s.page(url,id,'blocks','SELECT rowid AS seq,handle FROM blocks WHERE src=? AND rowid<? ORDER BY rowid DESC LIMIT ?',[p],r=>({blockToken:r.handle,labelKey:'blocked_sender'}));
 if(m==='POST'&&(x=path.match(/^\/v1\/me\/blocks\/([^/]+)\/unblock$/)))return s.unblockToken(id,x[1],b);
 if(m==='PATCH'&&path==='/v1/me/settings'){keys(b,[],['allowAnonymous','allowGuest','acceptQuestions']);check(Object.keys(b).length&&Object.values(b).every(bool),400,'invalid_settings');let q=await s.me(id),map={allowAnonymous:'allow_anonymous',acceptQuestions:'accept_questions',allowGuest:'allow_guest'};for(let k of Object.keys(b))s.add('UPDATE profiles SET '+map[k]+'=? WHERE uid=?',+b[k],id);s.audit(p,'settings',id);return {...q.settings,...b}}
 if(m==='POST'&&(x=path.match(/^\/v1\/profiles\/([^/]+)\/follow$/))){keys(b,['follow']);check(bool(b.follow),400,'invalid_follow');let dst=(await s.prof(x[1])).uid;check(id!==dst&&!await s.blocked(p,'u:'+dst),403,'follow_unavailable');s.add(b.follow?'INSERT OR IGNORE INTO follows VALUES(?,?)':'DELETE FROM follows WHERE src=? AND dst=?',id,dst);if(b.follow)await s.notify(dst,'follow',null);return {following:b.follow}}
 if(m==='GET'&&path==='/v1/discover'){let prefix=url.searchParams.get('prefix')||'';check(!prefix||/^[a-z0-9_]{2,24}$/.test(prefix),400,'invalid_prefix');return s.page(url,id,'discover:'+prefix,`SELECT p.rowid AS seq,p.* FROM profiles p JOIN accounts a ON a.id=p.uid WHERE p.username LIKE ? ESCAPE '!' AND p.uid<>? AND a.role='user' AND a.active=1 AND a.adult_verified=1 AND a.terms_accepted=1 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=? AND b.dst='u:'||p.uid) OR (b.dst=? AND b.src='u:'||p.uid)) AND NOT EXISTS(SELECT 1 FROM blocked_principals b WHERE b.principal='u:'||p.uid) AND p.rowid<? ORDER BY p.rowid DESC LIMIT ?`,[prefix.replace(/_/g,'!_')+'%',id,p,p],q=>s.opd(q))}
 if(m==='POST'&&path==='/v1/questions')return s.submit(id,b);
 // Sender's own submitted copy only. Never reveal recipient state, identity,
 // current profile, filtering, moderation, replies, reads or delivery.
 if(m==='GET'&&path==='/v1/me/sent'){
  check(a.role==='user',403,'member_required');
  check([...url.searchParams.keys()].every(k=>['limit','cursor'].includes(k))&&url.searchParams.getAll('limit').length<=1&&url.searchParams.getAll('cursor').length<=1,400,'invalid_query');
  return s.page(url,id,'sent-history','SELECT q.seq,q.id,q.kind,q.visibility,q.anonymous,q.created,q.body FROM questions q WHERE q.sender=? AND q.seq<? ORDER BY q.seq DESC LIMIT ?',[p],async q=>({id:q.id,kind:q.kind,visibility:q.visibility,anonymous:!!q.anonymous,createdAt:q.created,text:await s.c.unbox(q.body,'question:'+q.id),status:'submitted'}));
 }
 if(m==='GET'&&path==='/v1/inbox')return s.page(url,id,'inbox',`SELECT q.* FROM questions q WHERE q.recipient=? AND q.recipient_filtered=0 AND q.status NOT IN('hidden','rejected') AND ${eligibleSQL} AND NOT EXISTS(SELECT 1 FROM report_keys r WHERE r.actor=? AND r.target_id=q.id) AND q.seq<? ORDER BY q.seq DESC LIMIT ?`,[id,id],q=>s.dto(q));
 if(m==='GET'&&path==='/v1/feed')return s.page(url,id,'feed',`SELECT q.* FROM questions q JOIN follows f ON f.dst=q.recipient AND f.src=? WHERE ${visibleSQL} AND ${eligibleSQL} AND ${viewerSQL} AND q.seq<? ORDER BY q.seq DESC LIMIT ?`,[id,id,p,p],q=>s.dto(q));
 if(m==='GET'&&(x=path.match(/^\/v1\/profiles\/([^/]+)\/answers$/))){let q=await s.prof(x[1]);check(!await s.blocked(p,'u:'+q.uid),404,'profile_not_found');return s.page(url,id,'answers:'+q.uid,`SELECT q.* FROM questions q WHERE q.recipient=? AND ${visibleSQL} AND ${eligibleSQL} AND ${viewerSQL} AND q.seq<? ORDER BY q.seq DESC LIMIT ?`,[q.uid,id,p,p],q=>s.dto(q))}
 if(m==='GET'&&(x=path.match(/^\/v1\/questions\/([^/]+)\/private-replies$/)))return s.listPrivateReplies(id,x[1]);
 if(m==='POST'&&(x=path.match(/^\/v1\/questions\/([^/]+)\/private-reply$/)))return s.sendPrivateReply(id,x[1],b);
 if(m==='POST'&&(x=path.match(/^\/v1\/questions\/([^/]+)\/favorite$/)))return s.toggleFavorite(id,x[1],b);
 if(m==='GET'&&path==='/v1/random-chat/session')return s.randomChatSession(id);
 if(m==='POST'&&path==='/v1/random-chat/join')return s.randomChatJoin(id,b);
 if(m==='POST'&&path==='/v1/random-chat/messages')return s.randomChatSend(id,b);
 if(m==='POST'&&path==='/v1/random-chat/leave')return s.randomChatLeave(id,b);
 if(m==='POST'&&path==='/v1/random-chat/report')return s.randomChatReport(id,b);
 if(m==='POST'&&(x=path.match(/^\/v1\/questions\/([^/]+)\/publish$/)))return s.publish(id,x[1],b);
 if(m==='POST'&&(x=path.match(/^\/v1\/questions\/([^/]+)\/reject$/))){keys(b,[]);let q=await s.q(x[1]);check(q.recipient===id,404,'question_not_found');s.hide(q.id,'rejected');s.audit(p,'reject',q.id);return {id:q.id,status:'rejected'}}
 if(m==='POST'&&(x=path.match(/^\/v1\/questions\/([^/]+)\/block-sender$/))){keys(b,[]);let q=await s.q(x[1]);check(q.recipient===id,404,'question_not_found');return s.block(id,q.sender,true)}
 if(m==='POST'&&(x=path.match(/^\/v1\/profiles\/([^/]+)\/block$/))){keys(b,['blocked']);check(bool(b.blocked),400,'invalid_block');return s.block(id,'u:'+(await s.prof(x[1])).uid,b.blocked)}
 if(m==='POST'&&path==='/v1/reports')return s.report(id,b);


 if(m==='PATCH'&&path==='/v1/me/profile')return s.patchProfile(id,b);
 if(m==='GET'&&path==='/v1/me/export')return {account:await s.me(id),...await s.page(url,id,'export','SELECT * FROM questions WHERE ((recipient=? AND recipient_filtered=0) OR sender=?) AND seq<? ORDER BY seq DESC LIMIT ?',[id,p],async q=>{
  // Received content the inbox hides (held, hidden/rejected, reported by
  // this recipient, blocked pair, suspended sender) stays masked in export
  // too; export never resurrects blocked or moderation-hidden private text.
  // Row metadata/direction remain; sent rows are the author's own copy.
  let received=q.recipient===id;
  let masked=received&&(['held','hidden','rejected'].includes(q.status)||await s.exportMasked(q,id));
  return {...await s.dto(q,masked),...(q.recipient_filtered?{status:'pending',moderation:'screened'}:{}),direction:received?'received':'sent'};
 })};
 if(m==='POST'&&path==='/v1/me/delete')return s.deleteAccount(id,b);
 if(m==='POST'&&(x=path.match(/^\/v1\/questions\/([^/]+)\/delete$/)))return s.deleteMessage(id,x[1],b);
 if(m==='POST'&&(x=path.match(/^\/v1\/questions\/([^/]+)\/react$/)))return s.react(id,x[1],b);
 if(m==='GET'&&path==='/v1/admin/overview')return s.overview();
 if(m==='POST'&&path==='/v1/creator/events')return s.createEvent(id,b);
 if(m==='GET'&&path==='/v1/creator/events')return s.page(url,id,'events','SELECT * FROM events WHERE owner=? AND seq<? ORDER BY seq DESC LIMIT ?',[id],e=>s.eventDto(e));
 if(m==='GET'&&(x=path.match(/^\/v1\/creator\/events\/([^/]+)\/queue$/))){let e=await s.eventOwner(id,x[1]);return {event:s.eventDto(e),...await s.page(url,id,'event:'+e.id,`SELECT q.* FROM questions q WHERE q.event_id=? AND q.recipient=? AND q.visibility='public' AND q.kind='question' AND q.public_consent=1 AND q.recipient_filtered=0 AND q.status NOT IN('hidden','rejected','held') AND NOT EXISTS(SELECT 1 FROM report_keys r WHERE r.actor=? AND r.target_id=q.id) AND ${eligibleSQL} AND q.seq<? ORDER BY q.seq DESC LIMIT ?`,[e.id,id,id],async q=>({...await s.dto(q),eventState:q.event_state}))}}
 if(m==='POST'&&(x=path.match(/^\/v1\/creator\/events\/([^/]+)\/questions\/([^/]+)\/decision$/)))return s.eventDecision(id,x[1],x[2],b);
 if(m==='POST'&&(x=path.match(/^\/v1\/creator\/events\/([^/]+)\/(hide|close)$/))){keys(b,[]);return s.eventHide(id,x[1],x[2]==='close')}
 if(m==='POST'&&path==='/v1/creator/polls')return s.createPoll(id,b);
 if(m==='GET'&&path==='/v1/creator/polls')return s.page(url,id,'creator-polls','SELECT * FROM polls WHERE owner=? AND seq<? ORDER BY seq DESC LIMIT ?',[id],poll=>s.pollView(id,poll));
 if(m==='POST'&&(x=path.match(/^\/v1\/creator\/polls\/([^/]+)\/close$/)))return s.closePoll(id,x[1],b);
 if(m==='GET'&&path==='/v1/creator/stats')return s.creatorStats(id);
 if(m==='GET'&&(x=path.match(/^\/v1\/polls\/([^/]+)$/)))return s.getPoll(id,x[1]);
 if(m==='POST'&&(x=path.match(/^\/v1\/polls\/([^/]+)\/vote$/)))return s.votePoll(id,x[1],b);
 if(m==='GET'&&(x=path.match(/^\/v1\/profiles\/([^/]+)\/polls$/))){let q=await s.prof(x[1]);check(!await s.blocked(p,'u:'+q.uid),404,'profile_not_found');return s.page(url,id,'profile-polls:'+q.uid,'SELECT * FROM polls WHERE owner=? AND seq<? ORDER BY seq DESC LIMIT ?',[q.uid],poll=>s.pollView(id,poll))}
 if(m==='GET'&&path==='/v1/admin/reports'){let pr=url.searchParams.get('priority'),summary=url.searchParams.get('summary');check(!pr||['normal','high'].includes(pr),400,'invalid_priority');check(summary===null||summary==='1',400,'invalid_summary');let mode=summary==='1';return s.page(url,id,(mode?'mod-summary:':'mod:')+(pr||'all'),"SELECT c.* FROM cases c LEFT JOIN questions q ON q.id=c.target_id AND c.kind<>'profile' WHERE c.status='open'"+(pr?' AND c.priority=?':'')+" AND NOT (c.kind='profile' AND c.target_id=?) AND (q.id IS NULL OR (q.recipient<>? AND q.sender<>?)) AND NOT EXISTS(SELECT 1 FROM report_keys r WHERE r.case_id=c.id AND r.actor=?) AND c.seq<? ORDER BY c.seq DESC LIMIT ?",[...(pr?[pr]:[]),id,id,p,id],c=>mode?s.modSummary(c):s.modDto(c))}
 if(m==='POST'&&(x=path.match(/^\/v1\/admin\/reports\/([^/]+)\/decision$/)))return s.decide(id,x[1],b);
 if(m==='GET'&&path==='/v1/admin/config')return s.configDto(await s.cfg());
 if(m==='PATCH'&&path==='/v1/admin/config'){keys(b,[],['intakePaused','publicationPaused','guestsPaused']);check(Object.keys(b).length&&Object.values(b).every(bool),400,'invalid_config');let cfg=s.configDto(await s.cfg()),map={intakePaused:'intake_paused',publicationPaused:'publication_paused',guestsPaused:'guests_paused'};for(let k of Object.keys(b))s.add('UPDATE config SET '+map[k]+'=? WHERE id=1',+b[k]);if(b.publicationPaused){s.add("UPDATE questions SET event_state='approved' WHERE event_state='published' AND id IN (SELECT selected FROM events WHERE selected IS NOT NULL)");s.add('UPDATE events SET selected=NULL')}s.audit(p,'config_update','policy');return {...cfg,...b}}
 if(m==='GET'&&path==='/v1/admin/audit')return s.page(url,id,'mod_audit',"SELECT * FROM audit WHERE (action LIKE 'moderation_%' OR action='config_update') AND seq<? ORDER BY seq DESC LIMIT ?",[],r=>({action:r.action,targetId:r.target,reviewerId:r.actor.startsWith('u:')?r.actor.slice(2):null,createdAt:r.created}));
 bad(404,'not_found');
}
let attemptSlot=-1,attemptNormal=0,attemptSafety=0;
function attempt(safety){let slot=Math.floor(now()/60);if(slot!==attemptSlot){attemptSlot=slot;attemptNormal=0;attemptSafety=0}if(safety){check(attemptSafety<500,429,'request_attempt_capacity');attemptSafety++}else{check(attemptNormal<2000,429,'request_attempt_capacity');attemptNormal++}}
// Unauthenticated read budgets are keyed per source+object, never one shared
// bucket: a third party must not exhaust the daily allowance for every
// profile/OBS/receipt viewer (backend client_address parity). On Cloudflare
// CF-Connecting-IP is set/overwritten by the edge, so a client cannot spoof
// it through the edge; X-Forwarded-For is deliberately never trusted. The
// raw source is only ever HMAC-digested into the usage actor, never stored.
function sourceOf(req){let ip=req.headers.get('CF-Connecting-IP')||'';return /^[0-9a-fA-F.:]{3,45}$/.test(ip)?ip:'local'}
// Unauthenticated public reads charge the isolated public_read global
// bucket, never the normal budget authenticated work relies on (or vice
// versa); per-actor ops cap still applies (backend budget parity). The
// cap is checked before the handler, as backend budget() runs first, but
// only committed on success: a 404 read rolls its unit back there, and
// here readCommit is simply never reached on handler error.
async function checkPublicRead(s){let r=await s.row("SELECT amount FROM usage WHERE day=? AND actor='global' AND bucket='public_read'",Math.floor(now()/86400));check((r?.amount??0)<BUDGET.public_read,429,'quota_public_read')}
async function readCommit(s,revision,actor,safety,out,publicRead=false){s.purgeExpired();await s.use('global',safety?'safety':publicRead?'public_read':'normal',safety?BUDGET.safety:publicRead?BUDGET.public_read:BUDGET.normal);await s.use(actor,safety?'safety_ops':'ops',safety?BUDGET.safety_actor:160);try{await s.db.batch([s.stmt('UPDATE revision SET rev=CASE WHEN rev=? THEN rev ELSE -1 END WHERE id=1',revision),...s.w])}catch(e){if(await s.rev()!==revision)bad(409,'retry_conflict');if(String(e?.message||'').includes('usage_limit'))bad(429,'quota_exhausted');bad(503,'storage_unavailable')}return json(out)}
export async function fetchHandler(req,env,verifyFixture,readRetried=false){
 // Lab gate or production gate (see runtimeMode); anything else is down.
 // Production without an injected Firebase verifier is down, never a lab.
 let mode=runtimeMode(env,verifyFixture);
 if(!mode)return json({error:'not_available'},404);
 let url=new URL(req.url),m=req.method;
 // Unsupported methods are 405 before auth/query/body, on any path; the
 // mode gate above still wins when neither lab nor production is enabled.
 if(!['GET','POST','PATCH'].includes(m))return methodNotAllowed(m==='HEAD');
 // Public capabilities stay scoped in both modes; guest proof is lab-only (see guestPrincipal).
 if(!url.pathname.startsWith('/v1/'))return json({error:'not_available'},404);
 let read=m==='GET';
 try{
 let isSafety=url.pathname.startsWith('/v1/admin/')||/\/(reports|block|block-sender|hide|reject|close|delete|export|safety|blocks|unblock)$/.test(url.pathname);attempt(isSafety);
 check(url.pathname.length<=400&&url.search.length<=4096&&!url.hash,400,'invalid_path');let qs=[...url.searchParams.keys()];check(qs.length<=6&&new Set(qs).size===qs.length,400,'invalid_query');let requestedLimit=url.searchParams.get('limit');if(requestedLimit)check(/^[+-]?\d+$/.test(requestedLimit.trim())&&Number(requestedLimit)>=1&&Number(requestedLimit)<=20,400,'invalid_limit');
 // A present-but-malformed Authorization header fails closed on every
 // route, incl. public OBS/receipt/guest: it must never silently
 // downgrade to an anonymous read (backend parity). Duplicate headers
 // are merged by the fetch Headers API into one comma-joined value,
 // which fails this shape as 401 invalid_token (backend answers 400
 // for duplicates it can see separately; neither path downgrades).
 if(req.headers.has('Authorization'))check(/^Bearer [A-Za-z0-9._-]{1,4096}$/.test(req.headers.get('Authorization')),401,'invalid_token');
 let s=new Store(env.DB,await crypt(mode.key),verifyFixture,mode.name);
 let revision=await s.rev(),b={};
 let obs=url.pathname.match(/^\/v1\/obs\/([^/]+)$/);if(read&&obs){await checkPublicRead(s);let out=await s.obs(obs[1]);return await readCommit(s,revision,'obs:'+(await s.c.digest(['obs',obs[1],sourceOf(req)])).slice(0,16),false,out,true)}
 let a=null;
 let guestRoute=url.pathname.match(/^\/v1\/guest\/([^/]+)(\/challenge)?$/),receiptRoute=url.pathname.match(/^\/v1\/receipts\/([^/]+)(\/delete)?$/),profileRoute=url.pathname.match(/^\/v1\/profiles\/([^/]+)(\/answers)?$/);
 if(read){let out,readActor,readSafety=isSafety,publicRead=false;if(receiptRoute&&!receiptRoute[2]){readSafety=false;publicRead=true;await checkPublicRead(s);out=await s.receipt(receiptRoute[1]);readActor='receipt:'+(await s.c.digest(['receipt',receiptRoute[1],sourceOf(req)])).slice(0,16)}else if(profileRoute&&!req.headers.has('Authorization')){readSafety=false;publicRead=true;if(profileRoute[2]){let principal=await s.guestPrincipal(req.headers.get('X-Adult-Guest-Proof'));await checkPublicRead(s);let profile=await s.prof(profileRoute[1]);readActor=principal;check(!await s.blocked(principal,'u:'+profile.uid)&&!await s.row('SELECT 1 FROM blocked_principals WHERE principal=?',principal),404,'profile_not_found');out=await s.page(url,principal,'answers:'+profile.uid,`SELECT q.* FROM questions q WHERE q.recipient=? AND ${visibleSQL} AND ${eligibleSQL} AND ${viewerSQL} AND q.seq<? ORDER BY q.seq DESC LIMIT ?`,[profile.uid,'-',principal,principal],q=>s.dto(q))}else {await checkPublicRead(s);let profile=await s.prof(profileRoute[1]);readActor='public_profile:'+(await s.c.digest(['public_profile',sourceOf(req)])).slice(0,16);out={profile:s.opd(profile),...s.settings(profile),allowGuest:!!profile.allow_guest&&!(await s.cfg()).guests_paused,following:false}}}else {a=await s.auth(req,url.pathname==='/v1/me/export'?'export':null,isFreshAuthRoute(m,url.pathname));readActor='u:'+a.id;out=await route(s,a,req,url,b)}return await readCommit(s,revision,readActor,readSafety,out,publicRead)}
 let key=req.headers.get('Idempotency-Key');
 check((req.headers.get('Content-Type')||'').split(';')[0]==='application/json',415,'json_required');let reader=req.body?.getReader();
 if(reader){
  // Total deadline across every chunk (408 parity): each read races only
  // the time left, so dripping a byte inside the window cannot extend it.
  // A stream that errors/aborts mid-body is a truncated body (400), the
  // same shape the backend gives a short read; neither path writes.
  let parts=[],n=0,deadline=Date.now()+bodyDeadlineMs(env);
  try{
   for(;;){
    let remaining=deadline-Date.now();check(remaining>0,408,'request_timeout');
    let timer,result;
    try{result=await Promise.race([reader.read(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(new Error('rejected'),{status:408,error:'request_timeout'})),remaining)})])}
    catch(e){if(e?.status===408)throw e;bad(400,'invalid_body')}
    finally{clearTimeout(timer)}
    if(result.done)break;
    n+=result.value.length;if(n>8192){await reader.cancel().catch(()=>{});bad(413,'request_size')}parts.push(result.value);
   }
  }catch(e){if(e?.status===408)reader.cancel().catch(()=>{});throw e}
  let data=new Uint8Array(n),off=0;for(let r of parts){data.set(r,off);off+=r.length}check(n>0,413,'request_size');try{b=JSON.parse(strictTd.decode(data))}catch{bad(400,'invalid_body')}
 }else bad(413,'request_size');
 let actor,rpath=m+' '+url.pathname,run,guestCap,budgetSafety=isSafety;
 check(b&&typeof b==='object'&&!Array.isArray(b),400,'invalid_body');
 if(m==='POST'&&guestRoute){budgetSafety=false;let username=guestRoute[1];if(guestRoute[2]){keys(b,['adultProof']);actor=await s.guestPrincipal(b.adultProof);run=()=>s.guestChallenge(username,actor)}else{keys(b,['guestToken','text','kind','visibility','anonymous','consentToPublic'],['eventId']);guestCap=await s.c.verifyCap(b.guestToken,'guest_send');let profile=await s.prof(username);check(guestCap.recipient===profile.uid&&typeof guestCap.principal==='string'&&/^g:[0-9a-f]{64}$/.test(guestCap.principal),401,'guest_scope_mismatch');actor=guestCap.principal;delete b.guestToken;run=()=>s.guestSend(username,guestCap,b)}}
 else if(m==='POST'&&receiptRoute&&receiptRoute[2]){budgetSafety=true;keys(b,['confirmation']);check(b.confirmation==='DELETE_MESSAGE',400,'explicit_delete_required');check(/^[A-Za-z0-9_-]{43}$/.test(receiptRoute[1]),404,'receipt_not_found');actor='receipt:'+await s.c.digest(receiptRoute[1]);rpath='POST /v1/receipt-delete';run=()=>s.receiptDelete(receiptRoute[1],b)}
 else{let dataRights=m==='POST'&&url.pathname==='/v1/me/delete'?'delete':null;a=await s.auth(req,dataRights,isFreshAuthRoute(m,url.pathname));
 // Account-delete receipt/budget rows key on a keyed digest, never the raw
 // uid being erased (backend mutate_actor parity). The worker's credential
 // rows are revoked by deletion itself, so the digest binds the presented
 // credential instead of the uid: exact replay with that credential returns
 // the original result, and no token/mapping row has to survive to find it.
 actor=dataRights?'account-delete:'+await s.c.digest(['account-delete',a.credential]):'u:'+a.id;run=()=>route(s,a,req,url,b)}
 check(key&&/^[A-Za-z0-9_-]{8,80}$/.test(key),400,'idempotency_key_required');
 let digest=await s.c.digest(b),aad='idem:'+actor+':'+rpath+':'+key;
 async function replayCommitted(){
   // Handle an exact winner on another isolate only; reauthorize and re-read a stable revision.
   const replayRev=await s.rev();if(a)await s.auth(req,m==='POST'&&url.pathname==='/v1/me/delete'?'delete':null,isFreshAuthRoute(m,url.pathname));
   if(guestCap)check(guestCap.exp>=now(),401,'expired_or_wrong_token');
   const winner=await s.row('SELECT digest,response FROM idem WHERE actor=? AND route=? AND key=?',actor,rpath,key);
   check(winner,409,'retry_conflict');check(winner.digest===digest,409,'idempotency_key_reused');
   const replay=await s.c.unbox(winner.response,aad);check(await s.rev()===replayRev,409,'retry_conflict');return json(replay)
 }
 let prior=await s.row('SELECT * FROM idem WHERE actor=? AND route=? AND key=?',actor,rpath,key);
 // Retention: an idem receipt older than 7 days is expired (backend purges
 // before lookup), so it neither replays nor conflicts; purgeExpired()
 // below deletes it in the same batch, before the replacement insert.
 if(prior&&prior.created<now()-RETENTION_SECONDS)prior=null;
 if(prior){check(prior.digest===digest,409,'idempotency_key_reused');let out=await s.c.unbox(prior.response,aad);if(revision!==await s.rev())return await replayCommitted();return json(out)}
 if(a?.unresolved)bad(401,'sign_in_required');
 let safety=budgetSafety;
 try{s.purgeExpired();check(await s.count('SELECT count(*) FROM idem WHERE created>=?',now()-RETENTION_SECONDS)<(safety?30000:20000),429,'receipt_capacity');
 // Per-actor caps on both buckets: one account/source cannot drain the
 // shared safety reserve that reports/blocks/deletes/admin rely on.
 await s.use('global',safety?'safety':'normal',safety?BUDGET.safety:BUDGET.normal);await s.use(actor,safety?'safety_ops':'ops',safety?BUDGET.safety_actor:160);
 let out=await run();
 s.add('INSERT INTO idem VALUES(?,?,?,?,?,?)',actor,rpath,key,digest,await s.c.box(out,aad),now());
 // D1 batch is transactional; negative revision violates CHECK and rolls back every statement.
 // No partial writes, orphan cases, double charge, stale approvals. All writes use this guard.
 await s.db.batch([s.stmt('UPDATE revision SET rev=CASE WHEN rev=? THEN rev+1 ELSE -1 END WHERE id=1',revision),...s.w]);return json(out)}
 catch(e){if(await s.rev()!==revision)return await replayCommitted();if(e.status)throw e;if(String(e?.message||'').includes('usage_limit'))bad(429,'quota_exhausted');bad(503,'storage_unavailable')}
 }catch(e){if(read&&e.error==='retry_conflict'&&!readRetried)return fetchHandler(req,env,verifyFixture,true);return json({error:e.status?e.error:'storage_unavailable'},e.status||503)}
}
// ---------------------------------------------------------------------------
// Self-running automations + in-app AI triage (Ahmed architecture, 2026-12-27).
// Principle: the app must keep running on automations/APIs alone; no agent is
// needed at request time and nothing here depends on Muse being available.
// Hard rules, enforced in code below and covered by test/automations.test.mjs:
//  * Cron jobs are idempotent, bounded-batch, fail-closed behind the same lab
//    gate as fetch, and never decide a moderation case (human review only).
//  * AI output is queue priority + labels for a human. It can only RAISE
//    priority, never lower a rule hit, never publish, never close a case and
//    never change visibility (private can never become public here).
//  * The AI key lives only in a server secret env var; it is never sent to a
//    client and never committed. No key / quota / error => deterministic
//    rule-based fallback, so the queue keeps working at zero cost.
//  * Private-visibility text is NOT sent to an external provider unless the
//    operator explicitly opts in (AI_TRIAGE_INCLUDE_PRIVATE=1); rules still
//    run locally on it. Crisis routing escalates to a human + resources copy.
// No new tables/migration: counters reuse audit + usage, escalation reuses
// cases.priority (high|normal only, matching the admin overview contract).
const clampInt=(v,def,min,max)=>{let n=Number.parseInt(v,10);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):def};
const AI_LABELS=Object.freeze(['crisis','threat','harassment','hate','sexual','child_safety','doxxing','spam','contact_or_link','abuse','markup','other']);
const CRISIS_COPY=Object.freeze({
 ar:'لو في خطر فوري على حياتك، اتصل برقم الطوارئ المحلي أو روح لأقرب طوارئ، وكلم شخص تثق فيه دلوقتي. تقدر تلاقي خط مساعدة موثّق في بلدك من دليل Find A Helpline. إحنا بنراجع البلاغ ده بأولوية عالية وبشكل بشري.',
 en:'If you are in immediate danger, call your local emergency number or go to the nearest emergency department, and contact someone you trust now. Find a verified helpline in your country via the Find A Helpline directory. A human reviewer is prioritising this case.',
 // Global directory verified 2026-12-27: IASP (International Association
 // for Suicide Prevention) partners with ThroughLine's Find A Helpline,
 // verified helplines in 150+ countries. No local hotline number is
 // invented; Ahmed/operator still inserts verified local contacts for the
 // pilot jurisdictions before launch, and this directory is the fallback
 // for every other country (TellMeToo is global, not one jurisdiction).
 globalDirectory:Object.freeze({name:'Find A Helpline',url:'https://findahelpline.com/',iasp:'https://www.iasp.info/crisis-centres-helplines/',verified:'2026-12-27'}),
 verifiedLocalContacts:null,operatorAction:'insert_verified_local_crisis_contacts_before_launch'});
function normalizeForRules(v){return String(v).normalize('NFKC').toLowerCase().replace(/[\p{Mn}ـ]/gu,'').replace(/[أإآىؤئ٠-٩۰-۹]/g,x=>({أ:'ا',إ:'ا',آ:'ا',ى:'ي',ؤ:'و',ئ:'ي'}[x]??String(x.charCodeAt(0)-(x.charCodeAt(0)>=1776?1776:1632)))).replace(/\s+/g,' ')}
const CRISIS_PHRASES=['انتحر','الانتحار','عايز اموت','عاوز اموت','مش عايز اعيش','مش عاوز اعيش','انهي حياتي','اقتل نفسي','اذي نفسي','suicide','kill myself','end my life','want to die','self harm','self-harm','hurt myself'];
const SPAM_PHRASES=['اربح','ربح مضمون','عرض خاص','خصم كبير','free money','crypto giveaway','استثمر دلوقتي','اكسب فلوس'];
// Deterministic fallback: existing lexical triage() plus crisis/spam labels.
export function ruleTriage(text){
 let s=normalizeForRules(text),[priority,reason]=triage(String(text)),labels=new Set();
 if(reason==='contact_or_link')labels.add('contact_or_link');
 else if(reason==='sexual')labels.add('sexual');
 else if(reason==='child_safety')labels.add('child_safety');
 else if(reason==='safety_indicator')labels.add('other');
 else if(reason==='abuse_indicator')labels.add('abuse');
 else if(reason==='markup_indicator')labels.add('markup');
 let crisis=CRISIS_PHRASES.some(x=>s.includes(x));
 if(crisis){labels.add('crisis');priority='high';reason=reason||'crisis_indicator'}
 let words=s.split(' ').filter(Boolean),repeated=words.length>=8&&words.some(w=>w.length>2&&words.filter(x=>x===w).length>=5);
 if(SPAM_PHRASES.some(x=>s.includes(x))||repeated||/(.)\1{7,}/u.test(s)){labels.add('spam');priority=priority||'normal';reason=reason||'spam_indicator'}
 return {priority:priority||'normal',labels:[...labels],crisis,reason:reason||null};
}
// PII minimisation before any provider call: minimal text only, no ids, no
// sender/recipient, contact details replaced by signal-preserving tokens.
export function redactForAi(text){
 let s=String(text).slice(0,500);
 s=s.replace(/https?:\/\/\S+|www\.\S+/gi,'[link]')
    .replace(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi,'[email]')
    .replace(/@[\p{L}\p{N}_]{2,}/gu,'[handle]')
    .replace(/(?:\+?\d[\s._-]?){7,}\d/g,'[phone]');
 return [...s].slice(0,500).join('');
}
function aiResult(rules,extra={}){
 let crisis=rules.crisis||extra.labels?.includes('crisis')||false;
 let labels=[...new Set([...rules.labels,...(extra.labels||[])])].filter(l=>AI_LABELS.includes(l));
 if(crisis&&!labels.includes('crisis'))labels.push('crisis');
 return {priority:(rules.priority==='high'||extra.priority==='high'||crisis)?'high':'normal',
  labels,crisis,source:extra.source||'rules',fallbackReason:extra.fallbackReason||null,
  confidence:typeof extra.confidence==='number'?extra.confidence:null,
  // Invariants: triage only. A human decides; nothing publishes or changes
  // visibility from here, whatever the provider returns.
  humanReviewRequired:true,autoPublish:false,visibilityChange:null,decision:null,
  crisisResources:crisis?CRISIS_COPY:null};
}
// Provider-agnostic AI triage (OpenAI-compatible chat-completions shape, which
// free tiers such as Groq/OpenRouter/Gemini-compat expose). Server-side only.
// opts: {fetchImpl, reserve: async()=>bool daily-budget reservation,
//        includePrivateHandledByCaller:true}
export async function aiTriage(text,env={},opts={}){
 let rules=ruleTriage(text);
 if(env.AI_TRIAGE_ENABLED!=='1')return aiResult(rules,{fallbackReason:'ai_disabled'});
 let key=env.AI_TRIAGE_API_KEY,url=env.AI_TRIAGE_URL,model=env.AI_TRIAGE_MODEL;
 if(!key||!url||!model)return aiResult(rules,{fallbackReason:'ai_unconfigured'});
 let parsed;try{parsed=new URL(url)}catch{return aiResult(rules,{fallbackReason:'ai_bad_url'})}
 if(parsed.protocol!=='https:'||parsed.username||parsed.password)return aiResult(rules,{fallbackReason:'ai_bad_url'});
 if(opts.reserve&&!(await opts.reserve()))return aiResult(rules,{fallbackReason:'budget_exhausted'});
 let timeoutMs=clampInt(env.AI_TRIAGE_TIMEOUT_MS,3000,250,5000);
 let fetchImpl=opts.fetchImpl||fetch,ctrl=new AbortController(),timer;
 try{
  let call=fetchImpl(url,{method:'POST',signal:ctrl.signal,redirect:'error',
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
   body:JSON.stringify({model,temperature:0,max_tokens:120,messages:[
    {role:'system',content:'You triage anonymous Q&A content for a HUMAN moderator. Reply with JSON only: {"priority":"high|normal","labels":[...],"confidence":0..1}. Labels allowed: '+AI_LABELS.join(',')+'. You never decide publication, visibility or removal.'},
    {role:'user',content:redactForAi(text)}]})});
  let res=await Promise.race([call,new Promise((_,rej)=>{timer=setTimeout(()=>{ctrl.abort();rej(Object.assign(new Error('timeout'),{code:'timeout'}))},timeoutMs)})]);
  if(!res||res.ok!==true)return aiResult(rules,{fallbackReason:'provider_http_'+(res?.status??'error')});
  let data=await res.json(),content=data?.choices?.[0]?.message?.content;
  let obj=typeof content==='string'?JSON.parse(content.replace(/^```(?:json)?|```$/g,'').trim()):data;
  if(!obj||typeof obj!=='object'||!Array.isArray(obj.labels)||!obj.labels.every(l=>AI_LABELS.includes(l))||!['high','normal','low'].includes(obj.priority))return aiResult(rules,{fallbackReason:'invalid_response'});
  let confidence=typeof obj.confidence==='number'&&obj.confidence>=0&&obj.confidence<=1?obj.confidence:null;
  return aiResult(rules,{source:'ai',priority:obj.priority,labels:obj.labels,confidence});
 }catch(e){return aiResult(rules,{fallbackReason:e?.code==='timeout'||e?.name==='AbortError'?'timeout':'provider_error'})}
 finally{clearTimeout(timer)}
}
async function cronCount(db,sql,...p){let r=await db.prepare(sql).bind(...p).first();return Number(Object.values(r)[0])}
// One scheduled run. Safe to run repeatedly / concurrently with fetch: every
// write is an idempotent predicate (expired rows, open+normal+aged cases);
// it deliberately does not bump the fetch revision, so a cron tick cannot
// 409 an in-flight user mutation, and priority-only escalation cannot make a
// stale fetch decision unsafe. Each job is isolated: one failure is counted
// in jobErrors and never blocks the others or the audit counter row.
export async function runScheduledAutomations(env={},opts={}){
 let summary={ok:false,skipped:null,dryRun:false,retention:{idem:0,receipts:0,guestTokens:0,usage:0,syntheticTokens:0},
  escalatedAged:0,overdueHigh:0,ai:{candidates:0,reviewed:0,escalated:0,crisis:0,spam:0,providerCalls:0,fallbacks:0,skippedPrivate:0,errors:0},
  health:null,jobErrors:[]};
 let mode=runtimeMode(env,null,false);
 if(!mode){summary.skipped='gate_closed';return summary}
 let db=env.DB,t=opts.now??now();
 // Production cron is dry-run unless the operator explicitly sets
 // QNA_CRON_DRY_RUN='0'; the lab keeps its opt-in dry-run.
 let dryRun=opts.dryRun??(mode.name==='production'?env.QNA_CRON_DRY_RUN!=='0':env.QNA_CRON_DRY_RUN==='1');summary.dryRun=dryRun;
 let batch=clampInt(opts.batch??env.QNA_CRON_BATCH,200,1,500);
 // Hard cap 10 (was 50): Workers Free allows 50 subrequests/invocation and
 // each external case costs up to 3 (provider fetch + budget reserve +
 // priority update) on top of ~11 fixed health/sweep/ageing/audit queries,
 // so 20-50 cases in one tick would throw mid-run on the free plan.
 let aiBatch=clampInt(opts.aiBatch??env.QNA_CRON_AI_BATCH,10,0,10);
 let escalateAfter=clampInt(env.QNA_CRON_ESCALATE_AFTER_SECONDS,86400,3600,7*86400);
 let overdueAfter=clampInt(env.QNA_CRON_OVERDUE_HIGH_SECONDS,14400,900,7*86400);
 const job=async(name,fn)=>{try{await fn()}catch{summary.jobErrors.push(name)}};
 // Health / self-check (reads only): queue shape + operator pause switches.
 await job('health',async()=>{
  let cfg=await db.prepare('SELECT intake_paused,guests_paused,publication_paused FROM config WHERE id=1').first();
  let q=await db.prepare("SELECT count(*) open_cases,sum(priority='high') high_cases,min(created) oldest FROM cases WHERE status='open'").first();
  summary.health={configPresent:!!cfg,intakePaused:!!cfg?.intake_paused,guestsPaused:!!cfg?.guests_paused,publicationPaused:!!cfg?.publication_paused,
   openCases:Number(q.open_cases||0),highCases:Number(q.high_cases||0),oldestOpenAgeSeconds:q.oldest==null?null:Math.max(0,t-q.oldest)};
  summary.overdueHigh=await cronCount(db,"SELECT count(*) FROM cases WHERE status='open' AND priority='high' AND created<?",t-overdueAfter);
 });
 // Retention + stale guest/token cleanup (bounded, same periods as the
 // in-request purgeExpired; cases/audit/blocks are safety records with no
 // lab retention period yet and are deliberately not swept).
 const sweeps=[['idem','idem','created<?',t-RETENTION_SECONDS],['receipts','receipts','expires<=?',t],
  ['guestTokens','used_guest_tokens','expires<=?',t],['usage','usage','day<?',Math.floor(t/86400)-7],
  ['syntheticTokens','synthetic_tokens','expires<=?',t]];
 for(let [name,table,where,param] of sweeps)await job('retention_'+name,async()=>{
  if(dryRun){summary.retention[name]=await cronCount(db,`SELECT count(*) FROM (SELECT 1 FROM ${table} WHERE ${where} LIMIT ?)`,param,batch);return}
  let r=await db.prepare(`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE ${where} LIMIT ?)`).bind(param,batch).run();
  summary.retention[name]=Number(r.meta?.changes||0);
 });
 // AI/rule triage of the moderation backlog: oldest normal cases first.
 // Escalates priority only; never closes, approves, publishes or unhides.
 await job('ai_triage',async()=>{
  if(!aiBatch)return;
  let rows=(await db.prepare(`SELECT c.id case_id,c.kind,q.id qid,q.body,q.visibility,q.recipient_filtered FROM cases c JOIN questions q ON q.id=c.target_id
   WHERE c.status='open' AND c.priority='normal' AND c.kind IN ('screen','publication','event_publication','report')
   ORDER BY c.created ASC LIMIT ?`).bind(aiBatch).all()).results;
  summary.ai.candidates=rows.length;
  if(dryRun)return; // dry-run never spends provider quota
  let c=await crypt(mode.key);
  if(!c){summary.ai.errors+=rows.length;return}
  let dailyLimit=clampInt(env.AI_TRIAGE_DAILY_LIMIT,200,1,1000),day=Math.floor(t/86400);
  for(let row of rows){
   try{
    let text=await c.unbox(row.body,'question:'+row.qid);
    // Private AND recipient-filtered text stay local (deterministic rules
    // only) unless the operator explicitly opted in; filtered rows can
    // never be released, so their text must not leave for a provider.
    let external=(row.visibility!=='private'&&!row.recipient_filtered)||env.AI_TRIAGE_INCLUDE_PRIVATE==='1';
    if(!external)summary.ai.skippedPrivate++;
    let result=external?await aiTriage(text,env,{fetchImpl:opts.fetchImpl,reserve:async()=>{
      let r=await db.prepare(`INSERT INTO usage(day,actor,bucket,amount) VALUES(?,'automation','ai_triage',1)
       ON CONFLICT(day,actor,bucket) DO UPDATE SET amount=amount+1 WHERE amount<?`).bind(day,dailyLimit).run();
      if(Number(r.meta?.changes||0)>0){summary.ai.providerCalls++;return true}return false}})
     :aiResult(ruleTriage(text),{fallbackReason:'private_rules_only'});
    summary.ai.reviewed++;
    if(result.fallbackReason)summary.ai.fallbacks++;
    if(result.crisis)summary.ai.crisis++;
    if(result.labels.includes('spam'))summary.ai.spam++;
    if(result.priority==='high'){
     let r=await db.prepare("UPDATE cases SET priority='high' WHERE id=? AND status='open' AND priority='normal'").bind(row.case_id).run();
     summary.ai.escalated+=Number(r.meta?.changes||0);
    }
   }catch{summary.ai.errors++}
  }
 });
 // Moderation queue ageing: normal cases waiting too long become high so a
 // human sees them first. Idempotent; already-high cases are untouched.
 await job('ageing_escalation',async()=>{
  if(dryRun){summary.escalatedAged=await cronCount(db,"SELECT count(*) FROM (SELECT 1 FROM cases WHERE status='open' AND priority='normal' AND created<? LIMIT ?)",t-escalateAfter,batch);return}
  let r=await db.prepare(`UPDATE cases SET priority='high' WHERE id IN
   (SELECT id FROM cases WHERE status='open' AND priority='normal' AND created<? ORDER BY created ASC LIMIT ?)`).bind(t-escalateAfter,batch).run();
  summary.escalatedAged=Number(r.meta?.changes||0);
 });
 summary.ok=summary.jobErrors.length===0;
 // Audit counters only: no text, no ids, one row per real run.
 if(!dryRun)await job('audit',async()=>{
  let target=`cron:v1:ret=${Object.values(summary.retention).reduce((a,b)=>a+b,0)},aged=${summary.escalatedAged},aiEsc=${summary.ai.escalated},crisis=${summary.ai.crisis},open=${summary.health?.openCases??-1},high=${summary.health?.highCases??-1},overdue=${summary.overdueHigh},err=${summary.jobErrors.length}`.slice(0,200);
  await db.prepare("INSERT INTO audit(actor,action,target,created) VALUES('automation','cron_run',?,?)").bind(target,t).run();
 });
 return summary;
}
// Lab default export: no injected verifier, so production fetch stays down
// through this entry; only the explicit synthetic lab can serve. The
// deployable production entry is src/index.mjs. scheduled() runs the same
// fail-closed gate as fetch (production cron included) with no agent online.
export default {fetch(req,env){return fetchHandler(req,env)},scheduled(event,env,ctx){let run=runScheduledAutomations(env);ctx?.waitUntil?.(run);return run}};
