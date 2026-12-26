# Competitor matrix — anonymous Q&A / confessions

Internal research note, 2026-12-27. **TellMeToo is an internal lab with
synthetic data only — not a launched service, no real users, no staffed
moderation, no proven age assurance.** Nothing here claims TellMeToo is
safer or better than any operating product; a lab cannot prove that.
Comparisons are about which mechanics to adopt, gate, or refuse.

Status words for TellMeToo:

- **Implemented (lab)** — built and tested locally on synthetic data
  (see `../HANDOFF.md`); not proven with real users, real identity, or
  hosted infrastructure.
- **Planned / gated** — intended, but blocked on a launch gate in
  `PRODUCT-LAUNCH-CHECKLIST.md` (age assurance, moderation roster,
  staging, legal pages). Not available to anyone today.
- **Rejected (unsafe)** — deliberately not building it, paid or free.

Regulator items below are **allegations / settlement terms as described
by the regulator**, not findings repeated as fact about current behaviour.

## Products

| Product | Format | Lesson / risk for TellMeToo | Source |
|---|---|---|---|
| NGL | Anonymous messages via a shared link, promoted through social stories | FTC/LA DA action alleged fake-looking messages used to sell paid sender "hints" and marketing to teens despite an 18+ claim; settlement barred under-18 use. Paid hints and seeded/fake activity are the monetisation trap of this category. | [FTC, Jul 2024](https://www.ftc.gov/business-guidance/blog/2024/07/anonymous-messaging-app-targeting-teens-read-disturbing-allegations-ftc-los-angeles-da-action) |
| Sendit (Iconic Hearts) | Anonymous prompts/questions shared to Snapchat/Instagram stories | FTC case page for the same pattern: alleged deceptive prompts/messages pushing paid features. Story-game virality does not excuse manufactured messages. | [FTC case 232-3029](https://www.ftc.gov/legal-library/browse/cases-proceedings/232-3029-iconic-hearts-holdings-inc-us-v) |
| YOLO | Anonymous questions inside Snapchat (Snap Kit) | Snap suspended YOLO/LMK in May 2021 after a bullying lawsuit, then barred anonymous-messaging integrations in Mar 2022. Platform dependence + teen audience + weak filtering ended it. | [search summary of Snap policy](https://plsconfess.com/alternatives/yolo) |
| Ask.fm | Public anonymous Q&A profiles | The original cautionary tale: anonymous questions to (often young) profile owners, repeated bullying controversies, eventual shutdown. Public-by-default anonymous intake needs moderation before publication, not after harm. | [Wikipedia](https://en.wikipedia.org/wiki/Ask.fm) |
| Sarahah | Anonymous feedback inbox via personal link | Viral Arabic-origin feedback app; removed from app stores in 2018 amid bullying concerns. A bare inbox with no recipient controls is not a safety model. | [Wikipedia](https://en.wikipedia.org/wiki/Sarahah) |
| صارحني variants — Sarhny | Arabic anonymous-message link service, feature page in EN/AR | Shows durable Arabic demand for the link-inbox format. Feature claims on its own page were not independently audited here; do not copy monetisation (e.g. any reveal/hint upsell) without checking. | [sarhny.com/en/features](https://sarhny.com/en/features) |
| صارحني variants — Sarahni | Arabic anonymous-message link service | Same demand signal; same unaudited-claims caveat. TellMeToo's Arabic-first angle is not, by itself, differentiation. | [sarahni.me](https://sarahni.me/) |
| Tellonym | Anonymous messages/questions to a profile, with recipient control features | Closest control-set reference: recipient-side controls (blocking/reporting and related settings) are table stakes, documented in its help centre. Controls must exist before intake opens, not as a later add-on. | [Tellonym help — control features](https://help.tellonym.me/en/control-features/) |
| CuriousCat | Anonymous Q&A profile, follow creators, trending topics | Public Q&A + discovery can work as a creator surface, but discovery amplifies whatever moderation misses; its own pages foreground report/block and visibility toggles. | [curiouscat.me](https://curiouscat.me/) |
| Marshmallow (マシュマロ) | Japanese anonymous question box, AI filtering of hostile messages before delivery, recipient-set acceptance scope | Strongest filtering-first reference: pre-delivery filtering levels and acceptance scope (anyone / logged-in / followers / closed). Filtering quality in Arabic is unproven for TellMeToo — do not claim parity. | [Marshmallow help](https://help.marshmallow-qa.com/en/Tips-for-using-Marshmallow-6b1d3f25510ea40e226561ee) |
| Gas | School-locked anonymous compliment polls (pre-written positive prompts only) | Positive-only, no free text removed much abuse surface; still teen/school-graph based, acquired by Discord Jan 2023 and shut down 7 Nov 2023. Constrained prompts are interesting; a school graph is not. | [TechCrunch, Oct 2023](https://techcrunch.com/2023/10/19/discord-kills-gas-anonymous-compliments-app-bought-nine-months-ago/) |
| Whisper | Public anonymous confession feed (text over image), pseudonymous private replies | Confessions-as-public-content plus location/privacy failures and exposed data; service discontinued. A public stranger confession feed is a different, riskier product than a private confession to a chosen recipient. | [Wikipedia](https://en.wikipedia.org/wiki/Whisper_(app)) |
| Monkey | Random stranger live video chat | Adjacent, not a model: random video with strangers concentrates nudity/grooming risk and age-check failure. Nothing here transfers to TellMeToo. | [Monkey safety overview](https://www.avira.com/en/blog/monkey-app) |
| Poparazzi | Friends post photos of you; you cannot post your own; hidden like/follower counts, no comments | Adjacent social-graph lesson: removing self-posting/comments cut some pressure but made profiles depend on friends posting, and auto-following phone contacts raised privacy concerns; discontinued 30 Jun 2023. Hidden counts are worth considering; contact auto-import and others-post-for-you are not. | [Wikipedia](https://en.wikipedia.org/wiki/Poparazzi) |

## Feature decisions

| Mechanic (seen in) | TellMeToo status | Note |
|---|---|---|
| Personal link → anonymous inbox (NGL, Sarahah, Sarhny/Sarahni, Tellonym) | Implemented (lab) | Guest send is gated: real 18+ age assurance and abuse limits are launch gates, a checkbox is not proof. |
| Public Q&A profile + answers (Ask.fm, CuriousCat, Tellonym) | Implemented (lab), gated | Publication needs recipient confirmation plus platform moderation; discovery/feed stay gated on staffed moderation. |
| Private confession to a chosen recipient | Implemented (lab) | Standing rule: a private confession/message can never become public or OBS content. |
| Recipient controls: block sender, report, hide, pause intake (Tellonym, CuriousCat) | Implemented (lab) | Safety actions must keep working when normal rate budgets are exhausted (launch checklist). |
| Acceptance scope: anyone / logged-in / followers / closed (Marshmallow) | Planned / gated | Guest opt-in/pause exists in lab; finer scope is not proven end-to-end. |
| Pre-delivery hostile-message filtering (Marshmallow) | Planned / gated | AI/rule triage exists in lab for human review only (can raise priority, never publish/close; private text not sent externally by default). Advanced filtering is honestly absent until built and proven in Arabic. |
| Creator events with moderated display / OBS (creator Q&A generally) | Implemented (lab), gated | Consent chain (recipient + platform approval, selected text only); real OBS flow on staging is unproven. |
| Positive-only pre-written prompts/polls (Gas) | Implemented (lab, round 6) | Polls + labelled prompt packs implemented 18+ lab, results hidden <5 votes; no school graph. |
| Hidden like/follower counts, no public comments (Poparazzi) | Implemented (lab, round 6) | Pressure-reduction worth testing; not a safety feature by itself. |
| Paid or free sender reveal / "hints" (NGL, Sendit allegations) | **Rejected (unsafe)** | No reveal, no hints, no identity-adjacent upsell, ever. |
| Fake/seeded messages, fake activity, bot prompts dressed as people | **Rejected (unsafe)** | No fake messages or fake activity; an empty inbox stays empty. |
| Marketing to / designing for teens, school graph (NGL allegations, YOLO, Gas, Ask.fm) | **Rejected (unsafe)** | 18+ pilot only; under-18 discovery/exclusion is a launch gate. |
| Public stranger confession feed (Whisper) | **Rejected (unsafe)** | Confessions are private to the chosen recipient; public content is consented Q&A only. |
| Random stranger video/chat (Monkey) | **Rejected (unsafe)** | Out of scope entirely. |
| Others post photos/content to your profile; auto-follow phone contacts (Poparazzi) | **Rejected (unsafe)** | No contact import, no posting onto someone else's profile. |
| Location-based discovery / nearby people (Whisper-era pattern) | **Rejected (unsafe)** | No location discovery; coarse location was part of Whisper's privacy failures. |
| "Screenshot-proof" or absolute-anonymity claims | **Rejected (unsafe)** | Copy must disclose screenshots/copying are possible; anonymity is recipient-facing, not absolute (moderation/legal process exist). |

## What this does not prove

- Operating competitors have real users, real moderation operations and
  real abuse data; TellMeToo has synthetic tests. Lab test counts are
  not a safety outcome.
- Arabic filtering quality, age-assurance effectiveness, moderation
  staffing/SLA, hosted quota and legal readiness are all open gates in
  `PRODUCT-LAUNCH-CHECKLIST.md` and `STAGING-GATES-CHECKLIST.md`.
- Sarhny/Sarahni feature and monetisation claims, and current Tellonym
  control details, should be re-checked on the live pages before any
  decision that depends on them; this note records the source URLs, not
  an audit.
