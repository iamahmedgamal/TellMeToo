# TellMeToo docs — index, status and gate map

Internal lab documentation. Nothing here is a published policy or a public
launch claim: no public service, no real accounts, synthetic data only.
`HANDOFF.md` (repo root) is the exact state note; if a doc here disagrees
with it, the handoff wins and the doc is stale.

Policy drafts describe what the code does and mark undecided operator/Ahmed
decisions as **TODO**. They were first written against `f10e41c` and
re-checked against `2fef20d` (2026-12-27, round 5): retention sweep, export
masking, independent reviewer, delete-scrub, source-digest usage counters
and the suspension-after-deletion gap. They must not be published until every TODO is resolved, the
features they describe are wired for real users (auth, age assurance,
staffed moderation), worker-d1 parity debts in `HANDOFF.md` are closed for
whichever stack serves real users, and the texts are appropriately reviewed.
No doc here makes a legal claim; governing law, jurisdiction duties and
final legal wording are open TODOs, not settled text.

## Read in this order

1. [PRODUCT-LAUNCH-CHECKLIST.md](PRODUCT-LAUNCH-CHECKLIST.md) — the exact
   P0/P1 gates. Nothing launches by vibes: each gate names its pass evidence.
2. [STAGING-SETUP.md](STAGING-SETUP.md) — isolated staging checklist
   (deny-all Worker, placeholder identifiers, migration order 0001–0008,
   stop/abort rules, evidence record). Auth wiring sequence:
   `../auth-verifier/STAGING-WIRING-CHECKLIST.md`.
3. [MODERATION-SAFETY-RUNBOOK.md](MODERATION-SAFETY-RUNBOOK.md) — queue
   workflow, decision guidance, emergency pauses, child-safety/crisis gaps,
   pre-pilot gate checklist.
4. [STAGING-GATES-CHECKLIST.md](STAGING-GATES-CHECKLIST.md) — consolidated
   gate board (Firebase/staging, age proof, human moderation, Cloudflare
   quota, privacy/deletion pages, automations/AI) with Ahmed-vs-Muse owners and zero-cost
   routes, quota/cost guardrails, rollback matrix and evidence template.
   [visual-proof/](visual-proof/README.md) — 2026-12-27 re-shoot
   historical Muse screenshot and DOM evidence. Current canonical visual evidence and limitations are in the root HANDOFF.md.
5. User-facing drafts below, then [TELLMETOO-BRAND.md](TELLMETOO-BRAND.md).

## User-facing drafts (Arabic + English, internal only)

- [PRIVACY.md](PRIVACY.md) — privacy policy draft for the 18+ pilot: what is
  stored, honest anonymity limits, moderation visibility, retention sweep
  and its gaps.
- [ACCOUNT-DELETION.md](ACCOUNT-DELETION.md) — account/data deletion page
  draft: what deletion removes immediately, what remains and why, current
  limits.
- [TERMS-18PLUS-PILOT.md](TERMS-18PLUS-PILOT.md) — 18+ pilot terms draft:
  eligibility, content rules, private/public boundary, enforcement.

## Operator documents

- [MODERATION-SAFETY-RUNBOOK.md](MODERATION-SAFETY-RUNBOOK.md) — see above.
- [STAGING-SETUP.md](STAGING-SETUP.md) — see above.
- [PRODUCT-LAUNCH-CHECKLIST.md](PRODUCT-LAUNCH-CHECKLIST.md) — see above.
- [TELLMETOO-BRAND.md](TELLMETOO-BRAND.md) — approved identity: TellMeToo,
  cobalt `#2748CF`, «اسأل. صارح. اتواصل.» / "Ask. Tell. Connect."
- [APK-CI-PROOF.md](APK-CI-PROOF.md) — native APK proof state: no VM
  toolchain, lab identity, release disabled; free CI debug-build proposal (docs only; no workflow file committed).
- `wrangler-staging.example.jsonc`, `verify-staging-schema.sql` — placeholder
  staging config example and read-only schema checks (not deployable as-is).

## Historical checkpoints (evidence for their tree, not current proof)

- [INTEGRATED-SAFETY-REVIEW.md](INTEGRATED-SAFETY-REVIEW.md),
  [TELLMETOO-INTEGRATED-REVIEW.md](TELLMETOO-INTEGRATED-REVIEW.md),
  [TELLMETOO-PREMIUM-REVIEW.md](TELLMETOO-PREMIUM-REVIEW.md) — dated review
  evidence for the exact commits they name. Test counts and screenshots in
  them do not prove the current tree; current proof is in `HANDOFF.md`.

## Open decisions (Ahmed/operator; full TODOs live in each draft)

Age-assurance mechanism and under-18 procedure · support/safety/appeal
contact and response times · moderation roster, hours, on-call, SLAs ·
child-safety contact, lawful reporting route, evidence-preservation design ·
crisis resources and imminent-threat procedure · retention periods for
cases/audit/tombstones and backup deletion window · deletion grace period
vs immediate, re-authentication, out-of-app deletion channel · governing
law and final legal wording · pilot limit numbers · staging resource
inventory and app ID/origin/support email (private channel only).

## Standing product rules (do not reinvent)

Private confessions never become public/OBS content; no fake messages; no
paid (or free) sender reveal; 18+ pilot; zero-cost operation; synthetic data
only until the launch gates in the checklist and runbook are met.
