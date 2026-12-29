import {normalizePrefix} from './discover.mjs';
import {checkMessageSafety} from './content-safety.mjs';
// Internal fixture storage only, no actual accounts or external data. All actions stay in memory.
import {validatePollInput,pollResultsVisible,pollPercent,eventStatus} from './creator.mjs';
export const me={id:'demo-owner',username:'nour-demo',displayName:'نور · تجربة',avatar:null,bio:'أسئلة صغيرة، حكايات كبيرة.'};
export const profiles=[me,{id:'demo-2',username:'salma-demo',displayName:'سلمى · تجربة',avatar:null,bio:'بكتب عن الحاجات البسيطة'},{id:'demo-3',username:'omar-demo',displayName:'عمر · تجربة',avatar:null,bio:'بحب الأسئلة الصريحة'}];
const now='2026-12-26T15:00:00Z';
const copy=x=>structuredClone(x);
// Another profile's stable internal id is never public data (backend
// other_prof_dto parity); the username is the public handle.
export const safeProfile=p=>({username:p.username,displayName:p.displayName,avatar:p.avatar??null,bio:p.bio??''});
const sender=(p)=>p?{username:p.username,displayName:p.displayName}:null;
export const fixtures=[
 {id:'feed-1',kind:'question',text:'إيه عادة بسيطة فرقت معاك السنة دي؟',anonymous:true,sender:null,recipient:sender(profiles[1]),visibility:'public',status:'published',moderation:'approved',createdAt:now,answer:'إني أكتب 3 حاجات كويسة حصلت في اليوم.',reactionCounts:{heart:2,support:0},consentToPublic:true},
 {id:'feed-2',kind:'question',text:'What helps you get started when you feel stuck?',anonymous:false,sender:sender(profiles[1]),recipient:sender(profiles[2]),visibility:'public',status:'published',moderation:'approved',createdAt:now,answer:'Start with a task that takes less than five minutes.',reactionCounts:{heart:0,support:1},consentToPublic:true},
 {id:'in-1',kind:'question',text:'لو عندك يوم فاضي خالص، تحب تقضيه إزاي؟',anonymous:true,sender:null,recipient:sender(me),visibility:'public',status:'pending',moderation:'approved',createdAt:now,answer:null,reactionCounts:{heart:0,support:0},consentToPublic:true},
 {id:'in-2',kind:'confession',text:'كنت متوتر قبل ما أقدم على فرصة جديدة، بس جربت ومبسوط إني عملت كده.',anonymous:true,sender:null,recipient:sender(me),visibility:'private',status:'pending',moderation:'screened',createdAt:now,answer:null,reactionCounts:{heart:0,support:0},consentToPublic:false},
 {id:'in-3',kind:'question',text:'إيه أكتر كتاب عجبك الفترة دي؟',anonymous:false,sender:sender(profiles[1]),recipient:sender(me),visibility:'private',status:'pending',moderation:'screened',createdAt:now,answer:null,reactionCounts:{heart:0,support:0},consentToPublic:false}
];
export const CONFIG_DEFAULT={guestEnabled:false,publicQueueEnabled:true,confessionsEnabled:true,creatorEnabled:false,submissionsPerDay:3,publicDailyCap:80,queueHighWater:20};
export function normalizeUsername(v){return typeof v==='string'?v.trim().toLowerCase():'';}
export function validateSubmission(v){if(!v||typeof v!=='object'||Array.isArray(v))return 'invalid_kind';if(!['question','confession'].includes(v.kind))return 'invalid_kind';if(typeof v.anonymous!=='boolean')return 'identity_required';if(typeof v.text!=='string'||!v.text.trim()||[...v.text.trim()].length>500)return 'invalid_text';if(!['private','public'].includes(v.visibility))return 'invalid_visibility';if(v.kind==='confession'&&(v.visibility!=='private'||v.consentToPublic!==false))return 'confession_private';if(v.visibility==='public'&&v.consentToPublic!==true)return 'consent_required';if(v.visibility==='private'&&v.consentToPublic!==false)return 'invalid_consent';return null;}
export function canPublish(q){return !!q&&q.kind==='question'&&q.visibility==='public'&&q.consentToPublic===true&&q.status==='pending'&&q.moderation==='approved';}
export function publicProjection(q){if(!q||q.kind!=='question'||q.visibility!=='public'||q.status!=='published'||q.moderation!=='approved'||q.consentToPublic!==true)return null;return {...copy(q),sender:q.anonymous===false?copy(q.sender??null):null};}
export function overlayProjection(q){if(!q||q.kind!=='question'||q.visibility!=='public'||q.consentToPublic!==true||q.moderation!=='approved'||!['pending','published'].includes(q.status)||typeof q.text!=='string')return null;return {id:q.id,text:q.text,answer:typeof q.answer==='string'&&q.answer?q.answer:null};}
export function createLab(){let adult=false,role='member',self=copy(me),questions=copy(fixtures),following=new Set(['salma-demo','omar-demo']),blocked=new Set(),reported=new Set(),idem=new Map(),reacted=new Map(),events=[],reports=[{id:'report-demo-1',kind:'report',targetId:'feed-2',reason:'other',priority:'normal',status:'open',preview:'Sample report',createdAt:now}],config={...CONFIG_DEFAULT},settings={allowAnonymous:true,allowGuest:false,acceptQuestions:true},polls=[{id:'poll-demo-1',question:'تحبوا جلسة الأسئلة الجاية تكون عن إيه؟',options:[{id:'poll-demo-1-a',label:'حكايات من الشغل',votes:4},{id:'poll-demo-1-b',label:'أسئلة خفيفة',votes:2}],status:'open',createdAt:now,closedAt:null}],myVotes=new Map(),submitted=0,authored=new Set(),deleted=false,deletedUsername=null,deleteReceipt=null,exportCursors=new Map(),discoverCursors=new Map(),sentCursors=new Map(),privateReplies=new Map(),randomChat={status:'idle',sessionId:null,messages:[]},favorites=new Set(),notifications=[{id:'notif-1',kind:'message',targetId:'in-1',read:false,createdAt:now},{id:'notif-2',kind:'follow',targetId:null,read:false,createdAt:now}];
 const fail=(code)=>{const e=new Error(code);e.code=code;throw e};const find=id=>questions.find(x=>x.id===id);const requireAdult=()=>{if(!adult)fail('adult_required')}; const requireAdmin=()=>{requireAdult();if(role!=='admin')fail('forbidden')};const requireCreator=()=>{requireAdult();if(role!=='creator')fail('forbidden')};const getProfile=name=>deleted&&(name===deletedUsername||name==='deleted_account')?undefined:name===self.username&&!deleted?self:profiles.find(p=>p.username===name&&p.id!==me.id);let sequence=0;
 const unique=prefix=>prefix+'-'+(++sequence);
 // Poll DTO: the per-option breakdown is withheld (null) until 5 votes or
 // close, in the payload itself — not just hidden by the UI.
 const pollDto=poll=>{const totalVotes=poll.options.reduce((n,o)=>n+o.votes,0);const visible=pollResultsVisible({status:poll.status,totalVotes});return {id:poll.id,question:poll.question,status:poll.status,totalVotes,resultsVisible:visible,myVoteOptionId:myVotes.get(poll.id)??null,createdAt:poll.createdAt,closedAt:poll.closedAt,options:poll.options.map(o=>({id:o.id,label:o.label,votes:visible?o.votes:null,percent:visible?pollPercent(o.votes,totalVotes):null}))};};
 const eventDto=e=>({...copy(e),status:eventStatus(e),active:eventStatus(e)==='open'});
 // Honest creator counts: derived from the fixture state at read time,
 // current inbox/published/poll figures only — no estimates, no followers
 // (the lab has no such data, so it does not invent one).
 const creatorStats=()=>{const mine=questions.filter(q=>q.recipient.username===self.username);const live=mine.filter(q=>!['rejected','hidden'].includes(q.status)&&!reported.has(q.id));const published=mine.filter(q=>q.status==='published'&&q.moderation==='approved');return {messagesWithYou:live.length,publishableQuestions:live.filter(q=>q.kind==='question'&&q.visibility==='public'&&q.consentToPublic===true&&q.status==='pending').length,publishedAnswers:published.length,heartsReceived:published.reduce((n,q)=>n+(Number.isFinite(q.reactionCounts?.heart)?q.reactionCounts.heart:0),0),sessionsCreated:events.length,pollsCreated:polls.length,openPolls:polls.filter(p=>p.status==='open').length,pollVotes:polls.reduce((n,p)=>n+p.options.reduce((m,o)=>m+o.votes,0),0)};};
 function replay(key,scope,fn){if(typeof key!=='string'||!key)fail('idempotency_required');const match=idem.get(key);if(match){if(match.scope!==scope)fail('idempotency_conflict');return copy(match.result)}const result=fn();idem.set(key,{scope,result:copy(result)});return copy(result);}
 // --- Data rights parity (backend export_me/delete_account, worker-d1
 // /v1/me/export + /v1/me/delete), adapted to the in-memory fixture model.
 // Export: own sent + received rows, direction labelled, received content
 // the inbox hides (held/hidden/rejected, reported by me, blocked sender)
 // stays masked - export never resurrects it; sent rows stay readable;
 // anonymous senders carry no identity. Bounded pages (limit 1-20) with
 // opaque issued cursors; a forged/foreign cursor is invalid_cursor.
 const plainBody=b=>!!b&&typeof b==='object'&&!Array.isArray(b);
 const exportDto=q=>{
  const received=q.recipient.username===self.username;
  const masked=received&&(['held','hidden','rejected'].includes(q.status)||reported.has(q.id)||(typeof q.sender?.username==='string'&&blocked.has(q.sender.username)));
  const person=v=>v&&typeof v.username==='string'&&typeof v.displayName==='string'?{username:v.username,displayName:v.displayName}:null;
  const count=v=>Number.isFinite(v)&&v>0?Math.floor(v):0;
  return {id:q.id,kind:q.kind,text:masked||typeof q.text!=='string'?null:q.text,
   anonymous:q.anonymous===true,sender:masked||q.anonymous!==false?null:person(q.sender),
   recipient:person(q.recipient),visibility:q.visibility,status:q.status,
   moderation:q.moderation,createdAt:q.createdAt,
   answer:masked||typeof q.answer!=='string'?null:q.answer,
   reactionCounts:{heart:count(q.reactionCounts?.heart),support:count(q.reactionCounts?.support)},
   consentToPublic:q.consentToPublic===true,direction:received?'received':'sent'};
 };
 function hasPendingProfile(){return reports.some(r=>r.kind==='profile'&&r.targetId===self.id&&r.status==='open'&&r.candidate);}
 function handleExport(u){
  if(deleted)fail('sign_in_required');
  requireAdult();
  const rawLimit=u.searchParams.get('limit')||null;
  if(rawLimit!==null&&!/^[0-9]+$/.test(rawLimit))fail('invalid_limit');
  const limit=rawLimit===null?20:Number(rawLimit);
  if(limit<1||limit>20)fail('invalid_limit');
  const rows=questions.filter(q=>q.recipient.username===self.username||authored.has(q.id)||q.sender?.username===self.username);
  let start=0;
  const cursor=u.searchParams.get('cursor')||null;
  if(cursor!==null){
   const beforeId=exportCursors.get(cursor);
   const index=beforeId===undefined?-1:rows.findIndex(q=>q.id===beforeId);
   if(index<0)fail('invalid_cursor');
   start=index+1;
  }
  const page=rows.slice(start,start+limit);
  let nextCursor=null;
  if(start+limit<rows.length){nextCursor=crypto.randomUUID();exportCursors.set(nextCursor,page[page.length-1].id);}
  const account={profile:copy(self),role,settings:copy(settings),
   profilePending:hasPendingProfile()};
  return {account,items:page.map(exportDto),nextCursor};
 }
 // Delete: exact confirmation only, admin accounts delete separately, and
 // the purge removes sent+received messages, events, follows/blocks/reports
 // state and profile drafts/candidates, scrubs case previews/targets that
 // could carry the deleted content or uid, and revokes the demo sign-in.
 // An exact idempotent replay returns the original receipt; any other
 // later export/delete/sign-in is sign_in_required, never a resurrection.
 function handleDelete(body,key){
  const scope=JSON.stringify(['POST','/v1/me/delete',body]);
  const deleteKey=typeof key==='string'&&key?key:plainBody(body)?body.idempotencyKey:undefined;
  if(deleted){
   if(deleteReceipt&&deleteKey===deleteReceipt.key&&scope===deleteReceipt.scope)return copy(deleteReceipt.result);
   if(deleteReceipt&&deleteKey===deleteReceipt.key)fail('idempotency_conflict');
   fail('sign_in_required');
  }
  requireAdult();
  if(typeof deleteKey!=='string'||!deleteKey)fail('idempotency_required');
  const prior=idem.get(deleteKey);
  if(prior)fail(prior.scope===scope?'sign_in_required':'idempotency_conflict');
  if(!plainBody(body)||Object.keys(body).some(k=>!['confirmation','idempotencyKey'].includes(k)))fail('invalid_body');
  if(body.confirmation!=='DELETE_ACCOUNT')fail('explicit_delete_required');
  if(role==='admin')fail('admin_account_separate_deletion');
  const selfId=self.id,selfUsername=self.username;
  const purged=new Set(questions.filter(q=>q.recipient.username===selfUsername||authored.has(q.id)||q.sender?.username===selfUsername).map(q=>q.id));
  for(const [qid,reaction] of reacted){const q=find(qid);if(q&&!purged.has(qid)&&q.reactionCounts?.[reaction]>0)q.reactionCounts[reaction]--;}
  questions=questions.filter(q=>!purged.has(q.id));
  events=[];polls=[];myVotes.clear();following.clear();blocked.clear();reported.clear();reacted.clear();authored.clear();submitted=0;
  for(const r of reports){
   if(r.kind==='profile'&&r.targetId===selfId){r.status='closed';r.decision='target_removed';r.targetId='deleted_account';r.preview=null;delete r.candidate;}
   else if(purged.has(r.targetId)){if(r.status==='open'){r.status='closed';r.decision='target_removed';}r.preview=null;delete r.candidate;}
  }
  settings={allowAnonymous:true,allowGuest:false,acceptQuestions:true};
  deleted=true;deletedUsername=selfUsername;adult=false;role='member';
  self={id:'deleted_account',username:'deleted_account',displayName:'',avatar:null,bio:''};
  const result={deleted:true,messagesDeleted:purged.size};
  deleteReceipt={key:deleteKey,scope,result:copy(result)};
  idem.clear();exportCursors.clear();discoverCursors.clear();
  return copy(result);
 }
 return {
 mode:'synthetic', signIn(input){const {eighteen,role:next='member'}=input&&typeof input==='object'&&!Array.isArray(input)?input:{};if(deleted)fail('sign_in_required');if(eighteen!==true)fail('adult_required');if(!['member','creator','admin'].includes(next))fail('invalid_role');adult=true;role=next;return copy(self);},signOut(){adult=false;role='member';},
 state(){return {adult,role,me:copy(self),config:copy(config),settings:copy(settings)};},
 async request(method,path,body={},key){await Promise.resolve();
  const u=new URL(path,'http://lab.invalid');const p=u.pathname;
  if(method==='GET'&&p==='/v1/me/sent'){
   requireAdult();if(role==='admin')fail('member_required');
   if([...u.searchParams.keys()].some(k=>!['limit','cursor'].includes(k))||u.searchParams.getAll('limit').length>1||u.searchParams.getAll('cursor').length>1)fail('invalid_query');
   const n=Number(u.searchParams.get('limit')||20);if(!Number.isInteger(n)||n<1||n>20)fail('invalid_limit');
   const rows=questions.filter(q=>authored.has(q.id)),cursor=u.searchParams.get('cursor');let start=0;
   if(cursor){const last=sentCursors.get(cursor),i=rows.findIndex(q=>q.id===last);if(i<0)fail('invalid_cursor');start=i+1;}
   const page=rows.slice(start,start+n);let nextCursor=null;if(start+n<rows.length){nextCursor=crypto.randomUUID();sentCursors.set(nextCursor,page.at(-1).id);}
   return {items:page.map(q=>({id:q.id,kind:q.kind,visibility:q.visibility,anonymous:q.anonymous,createdAt:q.createdAt,text:q.text,status:'submitted'})),nextCursor};
  }
  if(method==='GET'&&p==='/v1/me/export')return handleExport(u);
  if(method==='POST'&&p==='/v1/me/delete')return handleDelete(body,key);
  if(method==='GET'&&(p==='/v1/me/social-counts'||/^\/v1\/profiles\/[^/]+\/social-counts$/.test(p))){
   requireAdult();const uname=p==='/v1/me/social-counts'?self.username:decodeURIComponent(p.split('/')[3]);
   if(!getProfile(uname)||blocked.has(uname))fail('not_found');
   // This tab has one synthetic acting account; count only its actual in-memory follow edges.
   return uname===self.username?{followers:0,following:[...following].filter(n=>getProfile(n)&&!blocked.has(n)).length}:{followers:following.has(uname)?1:0,following:0};
  }
  if(method==='GET'&&p==='/v1/me'){requireAdult();return {profile:copy(self),role,config:copy(config),settings:copy(settings),profilePending:hasPendingProfile()};}
  if(method==='GET'&&p.startsWith('/v1/profiles/')){const uname=decodeURIComponent(p.split('/')[3]);const profile=getProfile(uname);if(!profile||blocked.has(uname))fail('not_found');return {profile:safeProfile(profile),acceptQuestions:uname===self.username?settings.acceptQuestions:true,allowAnonymous:uname===self.username?settings.allowAnonymous:true,following:following.has(uname),posts:questions.filter(q=>q.recipient.username===uname&&!reported.has(q.id)&&!(typeof q.sender?.username==='string'&&blocked.has(q.sender.username))).map(publicProjection).filter(Boolean)};}
  if(method==='GET'&&p==='/v1/feed'){requireAdult();return {items:questions.filter(q=>following.has(q.recipient.username)&&!blocked.has(q.recipient.username)&&!reported.has(q.id)&&!(typeof q.sender?.username==='string'&&blocked.has(q.sender.username))).map(publicProjection).filter(Boolean),nextCursor:null};}
  if(method==='GET'&&p==='/v1/inbox'){requireAdult();return {items:questions.filter(q=>q.recipient.username===self.username&&q.status!=='rejected'&&q.status!=='hidden'&&!reported.has(q.id)&&!(typeof q.sender?.username==='string'&&blocked.has(q.sender.username))).map(q=>({...copy(q),favorited:favorites.has(q.id),sender:q.anonymous===false?q.sender:null})),nextCursor:null};}
  if(method==='GET'&&p==='/v1/discover'){requireAdult();const prefix=normalizePrefix(u.searchParams.get('prefix')||'');const limit=Number(u.searchParams.get('limit')||20);if(!Number.isInteger(limit)||limit<1||limit>20)fail('invalid_page');let start=0;const cursor=u.searchParams.get('cursor');if(cursor){const saved=discoverCursors.get(cursor);if(!saved||saved.prefix!==prefix||saved.actor!==self.id)fail('invalid_cursor');start=saved.next;}const rows=profiles.slice(start).map((q,i)=>({q,i:i+start})).filter(({q})=>q.id!==self.id&&!blocked.has(q.username)&&q.username.startsWith(prefix));const selected=rows.slice(0,limit);let nextCursor=null;if(rows.length>limit){nextCursor=crypto.randomUUID();if(discoverCursors.size>=32)discoverCursors.delete(discoverCursors.keys().next().value);discoverCursors.set(nextCursor,{prefix,actor:self.id,next:selected.at(-1).i+1});}return {items:selected.map(({q})=>safeProfile(q)),nextCursor};}
  if(method==='GET'&&p==='/v1/creator/events'){requireCreator();return {items:events.map(eventDto)};}
  if(method==='GET'&&p==='/v1/creator/polls'){requireCreator();return {items:polls.map(pollDto)};}
  if(method==='GET'&&p==='/v1/creator/stats'){requireCreator();return {stats:creatorStats()};}
  if(method==='GET'&&/^\/v1\/creator\/events\/[^/]+\/queue$/.test(p)){requireCreator();const e=events.find(e=>e.id===p.split('/')[4]);if(!e)fail('not_found');return {event:eventDto(e),items:eventStatus(e)!=='open'?[]:questions.filter(q=>q.recipient.username===self.username&&q.kind==='question'&&q.visibility==='public'&&q.consentToPublic===true&&['pending','published','review'].includes(q.status)&&!reported.has(q.id)&&!(typeof q.sender?.username==='string'&&blocked.has(q.sender.username))).map(q=>({...copy(q),sender:q.anonymous===false?q.sender:null}))};}
  if(method==='GET'&&p.startsWith('/v1/obs/')){const e=events.find(e=>e.publicSlug===p.split('/')[3]);const open=!!e&&eventStatus(e)==='open';const sel=open?find(e.selected):null;const suppressed=!!sel&&(reported.has(sel.id)||(typeof sel.sender?.username==='string'&&blocked.has(sel.sender.username)));return {active:open,status:e?eventStatus(e):'ended',startsAt:e?.startsAt??null,endsAt:e?.endsAt??null,item:suppressed?null:overlayProjection(sel)};}
  if(method==='GET'&&/^\/v1\/questions\/[^/]+\/private-replies$/.test(p)){requireAdult();const q=find(p.split('/')[3]);if(!q||(q.recipient.username!==self.username&&!authored.has(q.id)))fail('question_not_found');return {questionId:q.id,items:copy(privateReplies.get(q.id)||[])};}
  if(method==='GET'&&p==='/v1/random-chat/session'){requireAdult();return copy(randomChat);}
  if(method==='GET'&&p==='/v1/notifications'){requireAdult();return {items:copy(notifications),unreadCount:notifications.filter(n=>!n.read).length};}
  if(method==='GET'&&p==='/v1/admin/reports'){requireAdmin();return {items:copy(reports),nextCursor:null};}
  if(method==='GET'&&p==='/v1/admin/config'){requireAdmin();return copy(config);}
  requireAdult();
  if(!plainBody(body))fail('invalid_body');
  return replay(key||body.idempotencyKey,JSON.stringify([role,method,p,body]),()=>{
   if(method==='POST'&&p==='/v1/notifications/read'){for(const n of notifications){if(!body.id||n.id===body.id)n.read=true;}return {ok:true,unreadCount:notifications.filter(n=>!n.read).length};}
   if(method==='POST'&&/^\/v1\/questions\/[^/]+\/favorite$/.test(p)){const q=find(p.split('/')[3]);if(!q||q.recipient.username!==self.username)fail('question_not_found');if(typeof body.favorited!=='boolean')fail('invalid_body');body.favorited?favorites.add(q.id):favorites.delete(q.id);return {id:q.id,favorited:favorites.has(q.id)};}
   if(method==='POST'&&/^\/v1\/questions\/[^/]+\/private-reply$/.test(p)){const q=find(p.split('/')[3]);if(!q||(q.recipient.username!==self.username&&!authored.has(q.id)))fail('question_not_found');if(typeof body.text!=='string'||!body.text.trim()||[...body.text.trim()].length>500)fail('invalid_text');const txt=body.text.trim(),check=checkMessageSafety(txt);if(!check.safe&&check.severity==='high'){reports.push({id:unique('screen'),kind:'screen',targetId:q.id,reason:'sexual',priority:'high',status:'open',preview:txt,createdAt:now});return {id:unique('pr'),questionId:q.id,fromMe:true,authorRole:'recipient',status:'held',blocked:true,reason:check.reason,text:null,createdAt:now};}const item={id:unique('pr'),fromMe:true,authorRole:q.recipient.username===self.username?'recipient':'sender',text:txt,createdAt:now};const list=privateReplies.get(q.id)||[];list.push(item);privateReplies.set(q.id,list);return {id:item.id,questionId:q.id,fromMe:true,authorRole:item.authorRole,status:'delivered',blocked:false,reason:null,text:txt,createdAt:now};}
   if(method==='POST'&&p==='/v1/random-chat/join'){if(randomChat.status==='active')return copy(randomChat);randomChat={status:'active',sessionId:unique('rc'),messages:[{id:unique('rcm'),fromMe:false,text:'أهلاً! أنا متصل مجهول. تحب نتكلم في إيه النهاردة؟',createdAt:now}]};return copy(randomChat);}
   if(method==='POST'&&p==='/v1/random-chat/messages'){if(randomChat.status!=='active')fail('chat_session_not_found');if(typeof body.text!=='string'||!body.text.trim()||[...body.text.trim()].length>500)fail('invalid_text');const txt=body.text.trim(),check=checkMessageSafety(txt);if(!check.safe&&check.severity==='high'){reports.push({id:unique('report'),kind:'report',targetId:randomChat.sessionId,reason:'sexual',priority:'high',status:'open',preview:txt,createdAt:now});return {blocked:true,reason:check.reason,flaggedForReview:true,item:null};}const item={id:unique('rcm'),fromMe:true,text:txt,createdAt:now};randomChat.messages.push(item);return {blocked:false,reason:null,flaggedForReview:!check.safe,item:copy(item)};}
   if(method==='POST'&&p==='/v1/random-chat/leave'){randomChat={status:'idle',sessionId:null,messages:[]};return {status:'idle',sessionId:null};}
   if(method==='POST'&&p==='/v1/random-chat/report'){if(randomChat.status!=='active')fail('chat_session_not_found');if(!['sexual','harassment','child_safety','threat','spam','other'].includes(body.reason))fail('invalid_reason');const cid=unique('report');reports.push({id:cid,kind:'report',targetId:randomChat.sessionId,reason:body.reason,priority:'high',status:'open',preview:null,createdAt:now});randomChat={status:'idle',sessionId:null,messages:[]};return {ok:true,ended:true,caseId:cid};}
   if(method==='PATCH'&&p==='/v1/me/profile'){if(hasPendingProfile())fail('profile_review_pending');const n=normalizeUsername(body.username);if(!/^[a-z0-9_]{3,24}$/.test(n)||typeof body.displayName!=='string'||!body.displayName.trim()||[...body.displayName].length>50||profiles.some(p=>p.username===n&&p.id!==self.id))fail('invalid_profile');const bio=body.bio??self.bio;if(typeof bio!=='string'||[...bio].length>160)fail('invalid_profile');const candidate={...self,username:n,displayName:body.displayName.trim(),bio:bio.trim(),avatar:null};reports.push({id:unique('profile'),kind:'profile',targetId:self.id,reason:'profile_edit',priority:'normal',status:'open',preview:candidate.displayName+' @'+candidate.username,candidate,createdAt:now});return {status:'review',profile:copy(self)};}
   if(method==='POST'&&/^\/v1\/profiles\/[^/]+\/follow$/.test(p)){const n=p.split('/')[3];if(typeof body.follow!=='boolean')fail('invalid_follow');if(!getProfile(n)||n===self.username||blocked.has(n))fail('invalid_profile');body.follow?following.add(n):following.delete(n);return {following:following.has(n)};}
   if(method==='POST'&&/^\/v1\/profiles\/[^/]+\/block$/.test(p)){const n=p.split('/')[3];if(typeof body.blocked!=='boolean')fail('invalid_block');if(n===self.username||!getProfile(n))fail('invalid_profile');if(body.blocked){blocked.add(n);following.delete(n);}else blocked.delete(n);return {blocked:blocked.has(n)};}
   if(method==='POST'&&p==='/v1/questions'){const error=validateSubmission(body);if(error)fail(error);if(submitted>=config.submissionsPerDay)fail('rate_limited');if(body.kind==='confession'&&!config.confessionsEnabled)fail('closed');if(body.visibility==='public'&&(!config.publicQueueEnabled||reports.filter(r=>r.status==='open').length>=config.queueHighWater||questions.filter(q=>q.visibility==='public'&&q.status==='published').length>=config.publicDailyCap))fail('closed');const r=getProfile(body.recipientUsername);if(!r||blocked.has(r.username))fail('not_found');if(r.username===self.username&&!settings.acceptQuestions)fail('recipient_closed');if(r.username===self.username&&body.anonymous&&!settings.allowAnonymous)fail('anonymous_disabled');const q={id:unique('q'),kind:body.kind,text:body.text.trim(),anonymous:body.anonymous,sender:body.anonymous?null:sender(self),recipient:sender(r),visibility:body.visibility,status:'pending',moderation:'screened',createdAt:now,answer:null,reactionCounts:{heart:0,support:0},consentToPublic:body.consentToPublic===true};questions.unshift(q);authored.add(q.id);submitted++;if(q.visibility==='public'){reports.push({id:unique('screen'),kind:'screen',targetId:q.id,reason:'public_question',priority:'normal',status:'open',preview:q.text,createdAt:now});}return {item:copy(q)};}
   if(method==='POST'&&/^\/v1\/questions\/[^/]+\/publish$/.test(p)){const q=find(p.split('/')[3]);if(q?.recipient.username!==self.username||!canPublish(q)||reported.has(q.id)||(typeof q.sender?.username==='string'&&blocked.has(q.sender.username))||body.confirmPublic!==true||typeof body.answer!=='string'||!body.answer.trim()||[...body.answer].length>500)fail('publish_forbidden');q.answer=body.answer.trim();q.status='review';q.moderation='review';reports.push({id:unique('publish'),kind:'publication',targetId:q.id,reason:'recipient_publication',priority:'normal',status:'open',preview:q.text+' / '+q.answer,createdAt:now});return {item:copy(q),status:'review'};}
   if(method==='PATCH'&&p==='/v1/me/settings'){if(Object.keys(body).some(k=>!Object.hasOwn(settings,k))||Object.values(body).some(v=>typeof v!=='boolean')||body.allowGuest===true)fail('invalid_settings');settings={...settings,...body};return copy(settings);}
   if(method==='POST'&&/^\/v1\/questions\/[^/]+\/delete$/.test(p)){if(Object.keys(body).some(k=>!['confirmation','idempotencyKey'].includes(k)))fail('invalid_body');if(body.confirmation!=='DELETE_MESSAGE')fail('explicit_delete_required');const q=find(p.split('/')[3]);if(!q||(q.recipient.username!==self.username&&!authored.has(q.id)&&q.sender?.username!==self.username))fail('question_not_found');questions=questions.filter(x=>x.id!==q.id);authored.delete(q.id);reported.delete(q.id);reacted.delete(q.id);privateReplies.delete(q.id);for(const e of events)if(e.selected===q.id)e.selected=null;for(const r of reports)if(r.targetId===q.id){if(r.status==='open'){r.status='closed';r.decision='target_removed';}r.preview=null;}return {deleted:true};}
   if(method==='POST'&&/^\/v1\/questions\/[^/]+\/block-sender$/.test(p)){const q=find(p.split('/')[3]);if(!q||q.recipient.username!==self.username)fail('forbidden');if(q.sender?.username){blocked.add(q.sender.username);following.delete(q.sender.username);}q.status='rejected';return {ok:true};}
   if(method==='POST'&&/^\/v1\/questions\/[^/]+\/reject$/.test(p)){const q=find(p.split('/')[3]);if(!q||q.recipient.username!==self.username)fail('forbidden');q.status='rejected';return {ok:true};}
   if(method==='POST'&&/^\/v1\/questions\/[^/]+\/react$/.test(p)){const q=find(p.split('/')[3]);if(!publicProjection(q)||reported.has(q.id)||blocked.has(q.recipient.username)||(typeof q.sender?.username==='string'&&blocked.has(q.sender.username))||!['heart','support','none'].includes(body.reaction))fail('forbidden');const old=reacted.get(q.id);if(old)q.reactionCounts[old]--;if(body.reaction!=='none'){q.reactionCounts[body.reaction]++;reacted.set(q.id,body.reaction);}else reacted.delete(q.id);return {reactionCounts:copy(q.reactionCounts),reaction:body.reaction};}
   if(method==='POST'&&p==='/v1/reports'){const target=find(body.targetId);if(!target||(target.recipient.username!==self.username&&!publicProjection(target))||!['sexual','harassment','privacy','minor_safety','threat','spam','other'].includes(body.reason))fail('invalid_report');if(!reported.has(body.targetId)){reported.add(body.targetId);reports.push({id:unique('report'),kind:'report',targetId:body.targetId,reason:body.reason,priority:['sexual','minor_safety','threat'].includes(body.reason)?'high':'normal',status:'open',preview:null,createdAt:now});}return {ok:true,hiddenForYou:true};}
   if(method==='POST'&&p==='/v1/creator/events'){requireCreator();if(Object.keys(body).some(k=>!['title','startsAt','endsAt','idempotencyKey'].includes(k)))fail('invalid_event');if(!config.creatorEnabled||typeof body.title!=='string'||!body.title.trim()||[...body.title].length>80)fail('closed');const parseTime=v=>v===undefined||v===null?null:typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():undefined;const startsAt=parseTime(body.startsAt),endsAt=parseTime(body.endsAt);if(startsAt===undefined||endsAt===undefined)fail('invalid_schedule');if(startsAt&&endsAt&&Date.parse(endsAt)<=Date.parse(startsAt))fail('invalid_schedule');if(endsAt&&!startsAt&&Date.parse(endsAt)<=Date.now())fail('invalid_schedule');if(startsAt&&endsAt&&Date.parse(endsAt)-Date.parse(startsAt)>31*24*3600*1000)fail('invalid_schedule');const e={id:unique('event'),title:body.title.trim(),publicSlug:'demo-overlay-'+crypto.randomUUID(),selected:null,ended:false,startsAt,endsAt};events.unshift(e);return {event:eventDto(e)};}
   if(method==='POST'&&/^\/v1\/creator\/events\/[^/]+\/questions\/[^/]+\/decision$/.test(p)){requireCreator();const e=events.find(e=>e.id===p.split('/')[4]),q=find(p.split('/')[6]);if(!e||eventStatus(e)!=='open'||!q||q.recipient.username!==self.username||q.kind!=='question'||q.visibility!=='public'||q.consentToPublic!==true||reported.has(q.id)||(typeof q.sender?.username==='string'&&blocked.has(q.sender.username)))fail('forbidden');if(body.decision==='approve'){if(q.status!=='pending')fail('conflict');q.creatorApproved=true;q.eventState='approved';}else if(body.decision==='reject'){q.status='rejected';q.eventState='rejected';if(e.selected===q.id)e.selected=null;}else if(body.decision==='publish'){if(!q.creatorApproved||q.eventState!=='approved'||body.confirmPublic!==true)fail('forbidden');q.eventState='review';reports.push({id:unique('event-review'),kind:'event_publication',targetId:q.id,eventId:e.id,reason:'creator_publication',priority:'normal',status:'open',preview:q.text,createdAt:now});}else fail('invalid');return {event:eventDto(e),item:copy(q)};}
   if(method==='POST'&&/^\/v1\/creator\/events\/[^/]+\/hide$/.test(p)){requireCreator();const e=events.find(e=>e.id===p.split('/')[4]);if(!e)fail('not_found');const q=find(e.selected);if(q&&q.eventState==='published')q.eventState='approved';e.selected=null;return {event:eventDto(e)};}
   if(method==='POST'&&/^\/v1\/creator\/events\/[^/]+\/(?:end|close)$/.test(p)){requireCreator();const e=events.find(e=>e.id===p.split('/')[4]);if(!e)fail('not_found');e.ended=true;e.selected=null;return {event:eventDto(e)};}
   if(method==='POST'&&p==='/v1/creator/polls'){requireCreator();const error=validatePollInput(body);if(error)fail(error);const id=unique('poll');const poll={id,question:body.question.trim(),options:body.options.map((label,i)=>({id:id+'-'+(i+1),label:label.trim(),votes:0})),status:'open',createdAt:new Date().toISOString(),closedAt:null};polls.unshift(poll);return {poll:pollDto(poll)};}
   if(method==='POST'&&/^\/v1\/creator\/polls\/[^/]+\/close$/.test(p)){requireCreator();if(Object.keys(body).some(k=>k!=='idempotencyKey'))fail('invalid_body');const poll=polls.find(x=>x.id===decodeURIComponent(p.split('/')[4]));if(!poll)fail('not_found');if(poll.status!=='closed'){poll.status='closed';poll.closedAt=new Date().toISOString();}return {poll:pollDto(poll)};}
   if(method==='POST'&&/^\/v1\/polls\/[^/]+\/vote$/.test(p)){if(Object.keys(body).some(k=>!['optionId','idempotencyKey'].includes(k)))fail('invalid_body');const poll=polls.find(x=>x.id===decodeURIComponent(p.split('/')[3]));if(!poll)fail('not_found');if(poll.status==='closed')fail('poll_closed');const option=poll.options.find(o=>o.id===body.optionId);if(!option)fail('invalid_option');const prior=myVotes.get(poll.id);if(prior&&prior!==option.id)fail('already_voted');if(!prior){option.votes++;myVotes.set(poll.id,option.id);}return {poll:pollDto(poll)};}
   if(method==='POST'&&/^\/v1\/admin\/reports\/[^/]+\/decision$/.test(p)){requireAdmin();const r=reports.find(r=>r.id===p.split('/')[4]);if(!r||r.status!=='open'||!['approve','reject','dismiss','hide','suspend'].includes(body.decision)||typeof body.note!=='string'||!body.note.trim())fail('invalid');r.status='closed';r.decision=body.decision;r.note=body.note.trim();const q=find(r.targetId);if(body.decision==='approve'){if(q&&r.kind==='screen'&&q.status==='pending'&&q.moderation==='screened'){q.moderation='approved';q.status='pending';}else if(q&&r.kind==='publication'&&q.status==='review'&&q.visibility==='public'&&q.kind==='question'&&q.consentToPublic===true){q.moderation='approved';q.status='published';}else if(q&&r.kind==='event_publication'&&q.creatorApproved&&q.eventState==='review'&&['pending','published'].includes(q.status)&&q.visibility==='public'&&q.kind==='question'&&q.consentToPublic===true&&events.some(e=>e.id===r.eventId&&!e.ended)){q.moderation='approved';const e=events.find(e=>e.id===r.eventId&&!e.ended);if(e){e.selected=q.id;q.eventState='published';}}else if(r.kind==='profile'&&r.candidate){const prior=self.username;self=r.candidate;for(const q of questions){if(q.recipient.username===prior)q.recipient=sender(self);if(q.sender?.username===prior)q.sender=sender(self);}}}if(['hide','suspend','reject'].includes(body.decision)){if(q){q.status='hidden';q.moderation='rejected';}for(const e of events)if(e.selected===r.targetId)e.selected=null;}return {ok:true};}
   if(method==='PATCH'&&p==='/v1/admin/config'){requireAdmin();const x={...config,...body};if(Object.keys(body).some(k=>!Object.hasOwn(config,k))||typeof x.guestEnabled!=='boolean'||x.guestEnabled||['publicQueueEnabled','confessionsEnabled','creatorEnabled'].some(k=>typeof x[k]!=='boolean')||!Number.isInteger(x.submissionsPerDay)||x.submissionsPerDay<1||x.submissionsPerDay>10||!Number.isInteger(x.publicDailyCap)||x.publicDailyCap<1||x.publicDailyCap>80||!Number.isInteger(x.queueHighWater)||x.queueHighWater<1||x.queueHighWater>20)fail('invalid_config');config=x;return copy(config);}
   fail('not_found');
  });
 }
 };
}
export function createHttpTransport(base, tokenProvider){return {mode:'http',async request(method,path,body,key){const token=await tokenProvider();const headers={'Accept':'application/json'};if(typeof token==='string'&&token)headers.Authorization='Bearer '+token;if(method!=='GET'){headers['Content-Type']='application/json';headers['Idempotency-Key']=key??crypto.randomUUID();}let res;try{res=await fetch(new URL(path,base),{method,headers,body:method==='GET'?undefined:JSON.stringify(Object.fromEntries(Object.entries(body??{}).filter(([k])=>k!=='idempotencyKey'))),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});}catch{throw Object.assign(Error('network_error'),{code:'network_error'});}let data;try{data=await res.json();}catch{throw Object.assign(Error('invalid_response'),{code:'invalid_response'});}if(!res.ok){const raw=data?.error?.code??data?.error;const code=typeof raw==='string'&&/^[a-z0-9_]{1,64}$/.test(raw)?raw:'request_failed';throw Object.assign(Error(code),{code,status:res.status});}return data;}};}
