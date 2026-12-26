# TellMeToo docs — index and status

Internal prototype documentation. Nothing here is a published policy or a public
launch claim: no public service, no real accounts, synthetic data only.
Policy drafts below describe what the code actually does at `f10e41c`
(2026-12-26) and mark undecided operator/Ahmed decisions as **TODO**; they must
not be published until those TODOs are resolved, the features they describe are
wired for real users (auth, age assurance, staffed moderation), and the texts
are appropriately reviewed.

## User-facing drafts (Arabic + English)
- [PRIVACY.md](PRIVACY.md) — privacy policy draft for the 18+ pilot: what is
  stored, honest anonymity limits, moderation visibility, retention gaps.
- [ACCOUNT-DELETION.md](ACCOUNT-DELETION.md) — account/data deletion page draft:
  what deletion removes immediately, what remains and why, current limits.
- [TERMS-18PLUS-PILOT.md](TERMS-18PLUS-PILOT.md) — 18+ pilot terms draft:
  eligibility, content rules, private/public boundary, enforcement.

## Operator documents
- [MODERATION-SAFETY-RUNBOOK.md](MODERATION-SAFETY-RUNBOOK.md) — moderation and
  safety operations: queue workflow, decision guidance, emergency pauses,
  child-safety/crisis gaps, pre-pilot gate checklist.
- [STAGING-SETUP.md](STAGING-SETUP.md) — isolated staging handoff (deny-all
  Worker, placeholder identifiers, migration order 0001–0004).
- [PRODUCT-LAUNCH-CHECKLIST.md](PRODUCT-LAUNCH-CHECKLIST.md) — integration
  checkpoint and P0/P1 launch gates.
- [INTEGRATED-SAFETY-REVIEW.md](INTEGRATED-SAFETY-REVIEW.md) — synthetic
  safety/admin verification evidence and remaining release gates.
- [TELLMETOO-BRAND.md](TELLMETOO-BRAND.md) — approved identity: TellMeToo,
  cobalt `#2748CF`, «اسأل. صارح. اتواصل.» / "Ask. Tell. Connect."
- `wrangler-staging.example.jsonc`, `verify-staging-schema.sql` — placeholder
  staging config example and read-only schema checks (not deployable as-is).

## Standing product rules (do not reinvent)
Private confessions never become public/OBS content; no fake messages; no paid
(or free) sender reveal; 18+ pilot; zero-cost operation; synthetic data only
until the launch gates in the checklist and runbook are met.
