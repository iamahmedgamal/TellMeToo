# Admin overview v2 and privacy summary — local synthetic contract
Exact integration base 9adc582394c55a19cc58ff9afedd2550a556b38d, safety backend matching 3a192615. Existing routes remain; no extra overview or fake analytics. All requests local only, admin bearer/verified adult/terms plus server-role and safety reserve required. No new production auth, data, or deployment.
## GET /v1/admin/overview
Preserves existing fields openCases, highPriority, normalUsed, normalLimit, safetyUsed, safetyLimit. New fields:
```json
{
  "schemaVersion": 2,
  "dataMode": "synthetic_local",
  "asOf": 0,
  "utcDay": "<UTC YYYY-MM-DD>",
  "openCases": 0,
  "highPriority": 0,
  "normalUsed": 0,
  "normalLimit": 6000,
  "safetyUsed": 0,
  "safetyLimit": 1500,
  "queue": {
    "byKind": {"screen":0,"publication":0,"event_publication":0,"report":0,"profile":0},
    "byPriority": {"high":0,"normal":0},
    "oldestOpenCreatedAt": null,
    "closedTotal": 0
  },
  "quota": {
    "normal": {"used":0,"limit":6000,"remaining":6000},
    "safety": {"used":0,"limit":1500,"remaining":1500},
    "publicSubmissions": {"used":0,"limit":80,"remaining":80},
    "guestSubmissions": {"used":0,"limit":200,"remaining":200},
    "guestChallenges": {"used":0,"limit":400,"remaining":400},
    "resetAt": 0,
    "countsAsOf": "before_overview_read"
  },
  "controls": {"intakePaused":false,"guestsPaused":false,"publicationPaused":false}
}
```
Example shape only; timestamp placeholders are not metrics. Runtime counts measured from actual local records, no invented visitors/downloads/DAU/engagement. dataMode explicitly synthetic_local; never label these production metrics. asOf and timestamps are Unix seconds, UTC day and midnight reset. closedTotal = all retained closed cases, not today or lifetime beyond retention. oldestOpenCreatedAt=null for empty; show “no open cases”, not an invented time. Unknown priority/kind fails 503 overview_unavailable, no fabricated zeros on error. Controls actual stored pause flags from server; existing PATCH /admin/config remains.
Quotas are application configured daily operation limits (normal/safety/public/guest/challenge), not Cloudflare account invoices, Firebase quota or global traffic. Snapshot excludes this request’s own safety unit; successful overview still consumes one safety operation, so next refresh may be +1. Snapshot assembled from bounded indexed counts and local usage; concurrent read usage may advance after the query. Do not call it exact provider telemetry. Use manual refresh, no live listener/polling. Normal exhaustion still leaves safety reserve, but safety exhaustion returns 429 with no false metrics.
Queries: one covering-index grouped count/min(created) on open cases, one covering-index count on closed retained cases, one PK indexed day+global+five buckets point lookup, one config row. New index cases_overview_idx(status,kind,priority,created), migration 0004 only. No content, users, profiles, senders, emails, messages, receipts, audit rows or full table scans. Index range must traverse matching retained case entries, not constant-time; existing 10k/15k case caps bound scope. Actual local EXPLAIN QUERY PLAN assertions SEARCH + covering case index, indexed usage, no SCAN cases/usage or temp B-tree. Hosted D1 CPU/quota still untested.
## GET /v1/admin/reports?summary=1
Same existing paginated admin queue, optional priority, limit<=20, signed cursor. Summary cursor separate from original moderator cursor. Only exact value 1 accepted if summary present; blank, duplicate or other value 400 (never fallback to private detail); absent retains original authorized moderator contract. Items:
```json
{"id":"<opaque case ID>","kind":"report","reason":"harassment","priority":"normal","status":"open","preview":null,"previewMode":"metadata_only","createdAt":0}
```
No targetId or underlying sender/recipient/profile id/name/email, even for profile cases. metadata_only for all report/private/screen/profile/unsafe/filtered/closed, no body transmitted by summary. For open eligible consented **public** publication/event-publication in valid review state and existing conservative lexical guard safe text/answer/title, previewMode consented_public contains preview {text,kind:"question",visibility:"public",answer:string|null,eventTitle?:string}. This limited safe preview is for explicit human review, not semantic/AI/PII guarantee; context-sensitive PII may evade lexical guard. Client sanitizes, never auto-approve, and should disable approve for metadata_only (dedicated authorized human detail flow separately, do not auto-fetch default report endpoint from overview). Legacy privileged moderator route remains for existing actual moderation only and may contain required private evidence; no secret content by default dashboard summary. Existing admin decisions unchanged; role/ownership enforced backend.
Tests: shared AdminOverviewContract seven cases executed on actual Python HTTP and local Workerd D1 HTTP; role+empty shape, actual 5 case kinds/counts, guest/public quotas, close retained total, privacy safe/unsafe/blank/duplicate summary, separate cursors, query plan, exhausted reserve. Real production data, provider or hosted load unverified.
