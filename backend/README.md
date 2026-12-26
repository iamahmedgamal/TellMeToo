# Internal Arabic-first social Q&A + confessions backend
**Status: source + local synthetic HTTP QA only; no product name, public launch, deployed worker, accounts, GitHub repository, paid service, AI API, external sign-in or real user data.**

This independently runnable SQLite reference implements the shared web/Android API boundary for the unnamed social Q&A project. It follows the market and technical reports dated 2026-12-26 and the explicit adult-only safety direction. The old projects (Rafeeq/CVLineo/ReadVoxa/Beehive) are not touched.

## Run
Python 3.12, cryptography 50.0.0 used. Tests create an ephemeral SQLite store+actual HTTP server, generated synthetic adult/minor/admin tokens and fictional Arabic content. No network except loopback.

```sh
cd backend
python3 -B -m unittest -v test_server.py
```

Optional local integration with the sibling web/native QA adapters:
```sh
export QNA_LAB_KEY=$(python3 -c 'import secrets;print(secrets.token_hex(32))')
python3 -B server.py --port 8182 --fixtures
```
The server binds 127.0.0.1 only, default SQLite in memory. Explicit --fixtures prints the local-only synthetic credential bundle LAB_SYNTHETIC_ONLY (lab_creator, lab_sender, lab_moderator, signed adultGuestProof). No HTTP endpoint mints account or adult-proof tokens; only the trusted test fixture issuer does. Never expose this local fixture service or copy printed tokens to production. --fixtures requires in-memory DB. No demo records inserted without explicit fixture switch. Stop server after testing.

## Trust and visibility invariants

- **18+** and terms acceptance verified by server-side account fixture; not a real proof of age. Real auth provider, appropriate age-assurance flow, adult-only access across web/Android and neutral prompt required before launch. Guest browser sending is off by default; owner must turn it on AND accept anonymous questions, and independently signed trusted adult/terms proof required. A birthday field or unauthenticated boolean is not proof. No new-child account paths.
- Account roles user/admin are assigned by trusted local seeding only. Every privileged request verifies signed synthetic account token, active account, adult eligibility and terms. Admin role read from database, not caller claims. No real account registration, no actual Firebase token verification, no access to live credentials.
- Public questions require sender explicit visibility=public + consentToPublic=true, low-risk screen / approved screen, recipient explicit confirmation, THEN independent platform moderation approval. Questions stay nonpublic during submission and review. **Private confessions and all private questions are permanently private; never convertible into public/OBS content.** Low-risk private deliveries may appear in recipient's private inbox; uncertain/high-risk held and text is null. High-risk content cannot be approved to deliver in this lab; flagged normal content can be reviewed for private delivery only. Every new public text/answer is manually reviewed, deterministic screening is not proof of safety. No client can directly assign approved/published. 
- Anonymity is recipient-facing, not absolute untraceability: no anonymous sender identifiers, name/avatar, link, metadata, device, location, IP, or fake hint in DTOs, feed, receipts, moderation preview or OBS. Stored internal principals only for block/misuse prevention; guest handle purpose-specific HMAC, stable within test identity and independent of name. No deanonymization sale, hints, paywalled safety, fake engagement or manufactured users/messages. Public named sender only when sender explicitly chooses named. Disclose actual limited abuse records before send. No raw messages in analytics/logs/push. Public content may be copied outside app; do not claim to prevent screenshots.
- Report/block accessible to recipient or authorized public viewer; object owners checked. Block sender from message ID without revealing their identity; bidirectional block enforces new submissions, published views, event queue and existing selection visibility. Unblocking never restores hidden content. Reports hidden immediately for reporter; serious reason from eligible viewer quarantines globally, no automatic restoration on dismiss. Credible abuse requires human review, not brigading/auto-ban on count. Suspend actor server-side; hides existing content from other inbox/feed/OBS. 
- Creator event Q queue only public-consented event questions. Creator approves, then chooses publish with explicit consent, then independent platform reviewer approves. Event displays exactly one chosen sanitized public-consented question; no private inbox content, no sender/recipient IDs, profile, answer, links/HTML/media, credentials or automatic display. Public OBS slug is random read-only; hide/close/pause remove selection immediately from backend response; close revokes slug. Token can be copied by viewer; don't claim secrecy. No automatic public social wall publication from OBS selection. 
- Case-scoped admin review only (flag/report/publication/event/profile). Private text is shown to moderator only for its flagged/reported case; creator cannot access other inbox or moderation queue. Moderator audit shows reviewer attribution/action/case IDs only, never hidden sender/reporter. General audit stores minimal actor/action/target/time internally, no raw text, no free-form note retention. Optional note accepted only for UI compatibility and intentionally ignored/not logged; operator reason categories are the retained decision. 
- Profiles use unique ASCII username, Arabic Unicode display name/bio, curated color/initials avatar placeholders. Public profile text changes held for independent review. Old names reserved via HMAC tombstone to avoid wrong-recipient old link; no reuse to another account in lab. No avatar URL/upload, no picture feature, no photo or media messages. No open chat, DMs, random matching, public comments, private reply chain, video/audio, contact syncing.
- Reactions heart/support/none supportive only; unique viewer-message pair and counts. Feed only follows (no universal firehose). Discovery is username prefix only authenticated adult, bounded results, no email/phone/contact search. Public profile landing header only without authenticated eligibility; actual answer list requires an adult account or signed guest eligibility proof. OBS explicit public-display projection only.
- Export own data via paged local API; owner or original sender can explicitly delete/withdraw message, scoped guest receipt can withdraw; account deletion requires explicit confirmation and revokes account, clears profile, messages, events, likes, follows and data. Linked external real identity deletion/reauth and legal safety evidence retention, backups and downstream copies remain integration gates. Lab uses secure_delete + encryption but does not promise forensic erasure of all media or copied content. 
- User-visible errors honest: pending/review/held vs sent/published, 429 or pause never fakes delivery. Safety budget separate reserve; real infrastructure quota can still fail; give static support contact and local block draft/notice rather than claiming report delivered. Report capacity not intentionally monetized or capped by normal usage, duplicate report keyed to prior case. No automatic moderation by AI; no private data to public AI services.

## API contract (same for web/native, local HTTP under /v1)

Success HTTP 200 direct object, errors `{error:"stable_code"}`. Auth `Authorization: Bearer <synthetic fixture token>` (except limited public/guest routes). POST/PATCH JSON and Idempotency-Key required (8–80 URL-safe arbitrary chars, generate random once per intended action; exact retries reuse key). Different body under same scoped actor/route/key returns 409; operation receipt and mutation atomic; capacity fail-closed. Cursor opaque signed scoped to actor/resource; `limit=1..20`, lists `{items:[...],nextCursor:<string|null>}`, cursor expiration 1h. UTC timestamps epoch seconds. Body cap 8 KiB. Content strings rendered as **text**, never innerHTML/markdown or auto-link. No CORS open endpoint; web same-origin reverse-proxy in lab only.

Profile DTO `{id,username,displayName,avatar,bio}`; id public profile id unrelated to anonymous attribution. Question DTO `{id,kind,text,anonymous,sender:null|{username,displayName},recipient:{username,displayName},visibility,status,moderation,createdAt,answer,reactionCounts:{heart,support},consentToPublic}`. All question states lower-case: pending, held, review, published, rejected, hidden. Held text/sender null; moderation screened/held/review/approved/rejected. Public feed always published/approved/public + consent. Event state pending/approved/review/published/rejected independent from social publication.

| Route | Body / response |
|---|---|
| GET /me | {profile,role,settings:{allowAnonymous,allowGuest,acceptQuestions},profilePending} |
| PATCH /me/profile | {username,displayName,avatar,bio} -> {status:"review",profile:currentApproved} |
| PATCH /me/settings | any explicit booleans allowAnonymous,allowGuest,acceptQuestions -> settings |
| GET /profiles/{username} | public landing {profile,acceptQuestions,allowAnonymous,allowGuest,following} |
| GET /profiles/{username}/answers | adult bearer OR X-Adult-Guest-Proof signed eligibility; public question list |
| GET /discover?prefix=ab | signed-in adult profile list; prefix public username only |
| POST /profiles/{username}/follow | {follow:boolean} -> {following} |
| POST /profiles/{username}/block | {blocked:boolean} -> {blocked} |
| GET /feed | follows-only public question list |
| POST /questions | {recipientUsername,text,kind:"question"|"confession",visibility:"public"|"private",anonymous:boolean,consentToPublic:boolean,eventId?:string} -> {id,status} |
| GET /inbox | recipient-only private list; no held raw text |
| POST /questions/{id}/publish | {answer,confirmPublic:true} -> {id,status:"review",caseId}; platform review required |
| POST /questions/{id}/reject | {} recipient only, status rejected |
| POST /questions/{id}/react | {reaction:"heart"|"support"|"none"} -> {id,reactionCounts} public visible only |
| POST /questions/{id}/block-sender | {}, recipient only, {blocked:true}; no identity |
| POST /questions/{id}/delete | {confirmation:"DELETE_MESSAGE"} owner/authenticated author only |
| POST /reports | {targetId,reason:"harassment"|"hate"|"threat"|"doxxing"|"sexual"|"child_safety"|"spam"|"other"} -> {caseId,status:"received",hiddenForYou:true} |
| POST /guest/{username}/challenge | {adultProof} signed synthetic independent proof -> {guestToken}, owner opt-in required; key |
| POST /guest/{username} | {guestToken,text,kind,visibility,anonymous:true,consentToPublic,eventId?} -> {id,status,receiptToken}; token one-use scoped recipient, retries reuse key from same handle even refreshed guest token |
| GET /receipts/{token} | scoped 7-day secret {status,published:null|publicDTO}; no private text |
| POST /receipts/{token}/delete | {confirmation:"DELETE_MESSAGE"} explicit anonymous author's withdrawal |
| GET /creator/events | event list |
| POST /creator/events | {title} -> {id,title,publicSlug,active,selectedId,createdAt} |
| GET /creator/events/{id}/queue | owner only {event,items:[questionDTO+eventState],nextCursor} |
| POST /creator/events/{id}/questions/{questionId}/decision | {decision:"approve"|"reject"|"publish",confirmPublic?:boolean}; {id,eventState}; publish queues platform review |
| POST /creator/events/{id}/hide | {} immediate selection clear, {id,selectedId:null,active:true} |
| POST /creator/events/{id}/close | {} revoke slug, active false |
| GET /obs/{publicSlug} | {question:null} OR {question:{text},eventTitle}; no identifiers |
| GET /admin/reports?priority=high | admin-only open case list; priority optional high/normal; {id,kind,targetId,reason,priority,status,preview,createdAt} kind screen/publication/event_publication/report/profile |
| POST /admin/reports/{id}/decision | admin-only {decision:"approve"|"reject"|"hide"|"dismiss"|"suspend",note?:string}; {id,status:"closed",decision}; note not retained |
| GET /admin/audit | admin-only list of moderation/config actions {action,targetId,reviewerId,createdAt}, no hidden sender or reporter |
| GET /admin/config | {intakePaused,guestsPaused,publicationPaused} |
| PATCH /admin/config | booleans from prior row; publication pause clears OBS selections |
| GET /admin/overview | aggregate openCases,highPriority,normalUsed,normalLimit,safetyUsed,safetyLimit |
| GET /me/export | {account,items:[ownQuestionDTO+direction:"sent"|"received"],nextCursor}; held inbound text hidden |
| POST /me/delete | {confirmation:"DELETE_ACCOUNT"} explicit; {deleted:true,messagesDeleted}; lab account revoked |

Guest challenges are signed scope with TTL, not actual device fingerprints. Receipt token and guest handle not publicly shared. No store-side real login or JWT secrets generated from HTTP. Authenticated real Firebase/Google, device/app token checks, secret management and adulthood eligibility must replace synthetic seeder before deployment.

## Cost and platform implementation gates

Current prototype maximum 300 fixture accounts, 5,000 messages, 1,000 events, 50 pending inbox items/account, 80 public submissions and 200 guest sends/day globally; review queue backlog 20; verified sender 20/day, 5/hour, max2/recipient/day; guest 3/day, max1/recipient/hour; max5 active events/account; 6,000 successful normal dynamic ops/day global with 1,500 separate safety reserve, max160 normal/account/day, bounded idempotency/cases 20k/10k plus safety headroom. No continuous feed/inbox listeners or automatic polling, no media. Anonymous source attempt budget before DB (local in-memory one minute, keyed digest no raw source retained); production edge/anti-bot quotas and protective challenge required. Invalid requests, scanner evasion, distributed spam, provider hard cap, actual report availability and p95 cost must be tested on real infrastructure. When budget or moderation capacity exhausted, return explicit 429/503, close intake and leave local drafts not sent. Never fake success. Normal quota cannot consume safety reserve. If provider hard cap fails even safety operation, show failure and static support/deletion fallbacks, no unrecorded report claim.

This SQLite ref uses serial transactions and revision/idempotency, not direct Cloudflare D1 deployment. `schema-d1.sql` is an additive D1-oriented starting schema with unsupported local PRAGMAs removed. D1 transactional API requires batch/conditional atomic statements or tested Durable Object coordination; cannot issue BEGIN/COMMIT from binding. Port encryption to verified WebCrypto AES-GCM with managed key, signed state/cursors, indexes and guarded writes; ensure actor/receipt races remain linearizable after port. No Worker provisioned. Actual free Cloudflare Workers/D1 usage is account-shared: research report cites free Workers request caps and CPU budget, D1 row/storage caps. Measure p95 CPU <10ms and actual physical reads/writes/caches; safe admission 100 invite-only beta no broader claim. No paid upgrades, no multiple accounts to bypass quota. Start pause-first with real moderation staff coverage. Model instance memory limiter is NOT distributed rate limit. Lab FK/transactions and synthetic fixtures only; migration, backup/restore/purge and D1 race tests must be verified separately.
- Official refs for production technical validation: [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 transactions](https://developers.cloudflare.com/d1/best-practices/query-d1/), [Play UGC policy](https://support.google.com/googleplay/android-developer/answer/9876937), [Play age restricted anonymous apps](https://support.google.com/googleplay/android-developer/answer/16302250), [Play child safety standards](https://support.google.com/googleplay/android-developer/answer/9878809), [Play account deletion](https://support.google.com/googleplay/android-developer/answer/13327111). Market/technical reports provided these references. Before launch verify current rules and local privacy/retention with appropriate accountable owner; not a legal determination.
- Operational moderation: separate creator vs platform controls; actual public rules and privacy terms (including limited anonymous safety records), designated child-safety contact, case-scoped policy/appeal and lawful reporting, staff hours/no 24h false promise, abuse/on-call capacity and emergency support path, crisis/support links safely chosen for local jurisdiction. Age verification across Android/web guest required with Play minor-blocking controls, no trusting simple self-asserted DOB; adult-only does not permit prohibited UGC. No public beta until actual auth, security tests, safety escalation, revocation and appropriate privacy deletion/retention approved. User photo upload remains disabled; no identifying media at launch; avatar only placeholder. 
- User experience gates: actual Android/web client against local service (separate lanes), RTL/large-font/TalkBack/dark/light, synthetic flows then closed invite, offline queue honest (not silently sent), no WebView credential capture, no secret URLs in logs, direct-user data export and confirmed delete, no public deploy.

**No public launch claim.** All tests synthetic; actual provider, age verification, legal/platform compliance, D1/Cloudflare port, real moderation coverage, actual device/browser integration and signed store builds remain required.
