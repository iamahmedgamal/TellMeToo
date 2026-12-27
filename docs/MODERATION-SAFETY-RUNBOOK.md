# TellMeToo — دليل تشغيل الإشراف والسلامة / Moderation & safety operations runbook

> **Internal operator document — not user-facing, not published.** Describes the
> moderation system as implemented (written at `f10e41c`, re-checked at `2fef20d`, 2026-12-27): synthetic/local only,
> no real users, no staffed moderation yet. **TODO (operator/Ahmed decision)** marks
> everything that must be decided and staffed before any real pilot. Never promise
> coverage, response times, or escalation paths that are not actually staffed.
>
> **وثيقة تشغيل داخلية — ليست للمستخدم ولا منشورة.** تصف نظام الإشراف كما هو مطبق
> عند `2fef20d`: تجريبي/محلي فقط، بلا مستخدمين حقيقيين وبلا فريق إشراف بعد.
> **TODO** = ما يجب حسمه وتوفيره قبل أي تجربة حقيقية. لا تعد بتغطية أو مهل أو
> تصعيد غير موجود فعلًا.

## 0. Non-negotiables / خطوط حمراء
- Private confessions/messages NEVER become public or OBS content (DB-enforced).
  / المصارحة الخاصة لا تصبح علنية أبدًا.
- No sender reveal to anyone — recipient, creator, reporter, or payer. There is
  no reveal feature; do not improvise one from DB access. Internal sender
  identifiers are for block/limit/suspend enforcement only.
  / لا كشف لمرسل مجهول لأي طرف، ولا ارتجال كشف من قاعدة البيانات.
- No fake messages, fake activity, or fake delivery. Paused/limited = say so.
  / لا رسائل وهمية ولا ادعاء تسليم لم يحدث.
- 18+ pilot only; a checkbox is not age proof. / للبالغين فقط؛ التأكيد ليس إثبات عمر.
- Case-scoped access only: private text is viewed only inside its own
  report/screen case. The admin overview/summary is metadata-only by design —
  do not work around it to browse private content.
  / النص الخاص يُرى داخل حالته فقط؛ اللوحة العامة بيانات وصفية فقط.

## 1. What the system does before a human / ما يحدث قبل الإنسان
- **Lexical triage** (deterministic keyword/pattern list, AR+EN, normalised):
  links/emails/long digit runs and threat/self-harm/blackmail/doxxing/sexual/
  child-exploitation indicators → `high` priority, message **held** (recipient
  sees no text). Mild abuse/markup indicators → `normal` priority screen case.
  Triage is a flag, not a verdict; it misses context and coded language.
- **Recipient hidden words** filter matching new messages before the inbox;
  filtered items never resurface, even if the word is later removed, and
  moderation approval cannot restore them. The sender is not told.
- **Blocks** hide prior content and stop new submissions both directions;
  unblocking never restores hidden items.
- **Reports** hide the item for the reporter immediately. Serious reasons
  (`threat`, `doxxing`, `sexual`, `child_safety`) quarantine it globally at
  once; dismissing the case does **not** restore it. Other reasons
  (`harassment`, `hate`, `spam`, `other`) stay visible to others pending review.
- **Public path:** sender consent → recipient confirmation+answer → platform
  case (`publication` / `event_publication`). Nothing public without human
  approval; profile changes likewise open a `profile` case.
- **Capacity guards:** review backlog cap (20 open screen/publication cases),
  per-sender and global daily caps, separate safety budget (reports/blocks/
  safety settings keep working when the normal budget is exhausted). Exhaustion
  returns explicit 429/503 — intake closes honestly rather than queueing unseen.

## 2. Queue workflow / سير العمل في الطابور
1. Open `GET /v1/admin/overview` first: open cases by kind/priority, oldest open
   case age, quota headroom, pause flags. Counts are real records, never
   estimates; `dataMode: synthetic_local` until a real deployment exists.
2. Work `priority=high` first (`GET /v1/admin/reports?priority=high`), then
   normal, oldest first within priority. Case kinds: `screen`, `publication`,
   `event_publication`, `report`, `profile`.
3. Use `?summary=1` for triage lists (metadata only; preview only for eligible
   consented-public items). Open the full case only when deciding it.
4. Decide via `POST /v1/admin/reports/{id}/decision` with one of
   `approve | reject | hide | dismiss | suspend`. The optional free-text note
   is **intentionally not retained** — the decision category is the record.
   **TODO:** if case notes/evidence are ever needed (legal, repeat-offender
   tracking), design retention + access rules first; do not keep notes in
   chats/spreadsheets meanwhile.
5. Every decision and config change lands in the audit log
   (`GET /v1/admin/audit`: reviewer, action, case, time — never reporter or
   anonymous sender). Review the audit log for anomalies.
   **TODO:** audit review cadence and who reviews the reviewers.

### Decision guidance / إرشاد القرار
| Situation | Decision | Notes |
|---|---|---|
| Public item clean, consented, recipient-confirmed | `approve` | Re-check consent + no contact details/PII in text *and* answer/title |
| Public item unsafe, non-consented, or PII-bearing | `reject`/`hide` | Never edit user text into compliance |
| Held private item, triage false positive, not high-risk | `approve` (screen) | Delivers privately only; high-risk triage **cannot** be approved by design |
| Held/reported item abusive/threatening/sexual/doxxing | `hide` or `reject`; consider `suspend` | Severe-reason items stay quarantined even on `dismiss` |
| Report unfounded | `dismiss` | No automatic restoration of quarantined content — deliberate |
| Repeat/credible abuse, evasion, brigading source | `suspend` | Hides existing content from others, blocks the principal; account deletion does not lift it |
| Profile change impersonating/abusive | `reject` | Old approved profile stays live |

- No auto-ban by report count: brigading is a known attack; judge content and
  pattern, not volume. Duplicate reports from one actor key to one case.
- A stale case can never resurrect hidden/rejected/filtered content; if the
  target was deleted, the case closes as `target_removed`.

## 3. Emergency controls / أدوات الطوارئ
`PATCH /v1/admin/config` (admin only, audited):
- `publicationPaused` — stops new public approvals and **clears all OBS
  selections immediately**. First lever for a public-content incident.
- `guestsPaused` — stops guest challenges/sending. First lever for guest abuse.
- `intakePaused` — stops new submissions. Last lever; safety actions
  (report/block/delete) run on the separate safety budget and must stay up.
Creator-side: event `hide` clears the displayed question instantly; `close`
revokes the OBS slug. **TODO:** who is on call, how they are reached, and the
maximum time a public incident may stay visible — do not pilot without this.
**TODO:** incident log location and post-incident review habit.

## 4. Child safety / سلامة الطفل
- `child_safety` reports and child-exploitation triage hits are `high`
  priority and quarantined/held automatically. Never approve, never forward
  the content anywhere except the designated escalation path.
- **TODO (blocking before pilot):** named child-safety contact, lawful
  reporting route for the operating jurisdiction (and platform/store duties),
  evidence-preservation procedure that does not conflict with deletion code
  (today deletion purges content and closes cases — a preservation hold does
  not exist and must be designed, not improvised), and the under-18 discovery
  procedure (close, delete, escalate).
- Do not investigate beyond the case, do not contact the reported person about
  the report, and do not disclose reporter identity.

## 5. Self-harm, threats, crisis / إيذاء النفس والتهديدات
Triage holds self-harm/threat indicators for human review; the product has no
crisis-response feature, no user contact channel, and anonymous senders cannot
be reached. Prepared in code (2026-12-27): crisis resources copy AR+EN with
the verified global directory — Find A Helpline (https://findahelpline.com/),
IASP partner, verified helplines in 150+ countries — as the fallback for any
country. **TODO (blocking before pilot):** verified local crisis contacts for
each pilot jurisdiction shown in-product (global directory alone does not
close this), what a moderator does on a credible imminent-threat case
(law-enforcement route), and staff welfare/rotation for exposure to abusive
content. Never promise rescue or 24h monitoring that is not staffed.

## 6. Staffing, hours, SLAs / الفريق والساعات والمهل
Nothing is staffed today. **TODO (blocking before pilot):** moderator roster
(admin role is DB-assigned only; never share an admin account), coverage hours
published honestly in [TERMS-18PLUS-PILOT.md](TERMS-18PLUS-PILOT.md), target
first-review times by priority (high first), backlog threshold that triggers
`publicationPaused`/`intakePaused`, training on this runbook + privacy limits,
and a second-person check for `suspend` and child-safety cases.
Sizing anchor from code caps: ≤20 open review cases, ≤80 public submissions
and ≤200 guest sends/day globally in the prototype — the pilot must stay small
enough that every public item is genuinely human-reviewed.

**Minimum viable roster (proposal for Ahmed, not a decision):** at least
**two named moderators** — the independent-reviewer rule makes a solo
moderator unable to decide their own/conflicted cases, and `suspend` +
child-safety need a second person, so one person is below minimum even for
a tiny pilot. Each coverage window starts and ends by checking
`priority=high` (oldest age recorded in the handover, §10); no window is
published that is not staffed. Proposed backlog triggers, to be confirmed
by Ahmed: ≥10 open review cases = warn + stop inviting; ≥15 =
`publicationPaused`; 20 is the code cap (new review cases refused 429) —
intake must be paused by a human before the cap does it silently. Proposed
first-review targets inside published hours: high priority same window,
normal within one coverage day; outside published hours the honest state
is "held until review", never auto-approved. If two moderators cannot be
staffed, the pilot does not open — shrink caps or pause intake instead.

## 7. Appeals and user contact / التظلّم والتواصل
No appeal endpoint, support inbox, or user notification of decisions exists in
code today. **TODO (blocking before pilot):** published support/safety contact,
appeal channel + timeframe (or an explicit no-appeal pilot statement in the
terms), decision-notice wording AR/EN, and identity-verification rules for
deletion-after-receipt-expiry requests that never expose an anonymous sender.

## 8. Privacy discipline for operators / انضباط الخصوصية للمشغّل
- Minimum necessary access; no browsing inboxes/profiles out of curiosity; no
  screenshots/exports of private content to personal devices or chats.
- Never put message text, receipt/OBS tokens, or identifiers in logs, tickets,
  or analytics. Push (when built) carries no content or sender identity.
- Retention: the reference backend sweeps only idempotency records older
  than 7 days, expired guest receipts/tokens and week-old usage counters.
  Closed cases, the audit log and block/suspension tombstones have **no
  automatic purge** and no decided retention period yet; the sweep,
  per-actor safety caps, independent-reviewer rule (conflicted reviewer
  gets 403 `independent_reviewer_required`, case hidden from them),
  suspended/ineligible export+delete and delete-scrub were ported to
  worker-d1 in rounds 3–4 (see `HANDOFF.md`).
  **TODO:** retention schedule + purge for cases/audit/tombstones per
  [PRIVACY.md](PRIVACY.md) §7, backup/deletion interaction per
  [ACCOUNT-DELETION.md](ACCOUNT-DELETION.md).
- Any legal/law-enforcement request: **TODO** designated handler and process;
  moderators do not disclose identities ad hoc.

## 9. Pre-pilot gate checklist / بوابات ما قبل التجربة
- [ ] Real auth + re-auth on deletion; real 18+ age assurance (not a checkbox)
- [ ] Staffed moderation with published hours; on-call for public incidents
- [ ] Child-safety contact + lawful reporting + evidence-preservation design
- [ ] Crisis resources + imminent-threat procedure; staff welfare plan
- [ ] Support/appeal contact published; deletion page live at a stable URL
- [ ] Privacy/terms TODOs resolved and published; retention purge implemented
- [ ] Distributed abuse controls (edge rate limit/Turnstile) beyond per-isolate caps
- [ ] Quota/load measured on the real free-tier deployment; pause drills done
- [ ] This runbook rehearsed on synthetic cases end-to-end (report → quarantine
      → decision → audit; publication pause → OBS cleared)

## 10. Shift handover and drill record / تسليم الوردية وسجل التدريب
No shift exists yet; when staffing starts, every handover records (privately,
never in the repo, never with message text or identifiers): date/time
(Africa/Cairo), outgoing/incoming moderator, open cases by kind/priority and
oldest-case age from the admin overview, pause flags currently on and why,
any high-priority or child-safety case awaiting second-person check, quota
headroom, and incidents since last handover. A handover with an unrecorded
pause flag or an unowned high-priority case is incomplete — the incoming
moderator does not accept it silently.
Pre-pilot drill (synthetic cases only, dated record kept with §9 evidence):
report → quarantine → decision → audit entry checked; `publicationPaused`
→ OBS selections cleared; `guestsPaused` and `intakePaused` → explicit
refusals while report/block/delete still succeed; export masking spot-check
(held/hidden/reported received content stays masked); deletion of a
synthetic account → cases closed `target_removed`, audit anonymised,
username reserved. Any drill step that behaves differently from this runbook
reopens the corresponding §9 gate until code or runbook is corrected and
the drill rerun.
