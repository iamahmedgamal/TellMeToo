# TellMeToo — global i18n foundation

Ahmed's direction: TellMeToo is for everyone globally, not Arabs/Egyptians
only. This document is the contract; `web/src/i18n.mjs` (registry, resolution,
Intl formatting), `web/src/i18n-catalog.mjs` (message catalog), and
`web/src/language-picker.jsx` implement it. Guard tests:
`web/test/i18n-global.test.mjs`.

## The one rule: no mixed screens

A screen renders in exactly one locale. If the requested locale does not
fully cover a screen, the **whole screen** falls back
(requested → English) and says so in a visible notice. Strings are never
filled in one by one from another language: `translate()` throws on a
missing locale/key/variable so a gap fails tests instead of leaking English
into a Spanish screen.

Sanctioned exceptions, and only these:

- user-generated content (names, bios, messages) with `dir="auto"`;
- the brand name TellMeToo, usernames, and links;
- the language picker, whose options are each language's native name with
  its own `lang`/`dir` — people find their language by its own name;
- the bilingual `<noscript>` notice.

## Registry and BCP 47

Sixteen locales are registered: `ar`, `en` (full), and `es`, `fr`, `de`,
`pt`, `tr`, `id`, `hi`, `ja`, `ko`, `zh-Hans`, `ru`, `ur`, `fa`, `he`
(core). Each registry row carries BCP 47 id, native name, English name,
direction, script, status, and a default Intl formatting tag.

Resolution (`resolveLocale` / `negotiate`):

1. exact id (`zh-Hans`);
2. language + script (`zh-Hans-SG` → `zh-Hans`);
3. language, only when the script is compatible (`es-MX` → `es`,
   `pt-BR` → `pt`, `ar-MA` → `ar`, legacy `iw-IL` → `he`, `in-ID` → `id`);
4. English, the global fallback — never an assumed regional default.

A script mismatch never silently serves the wrong script: `zh-Hant-TW` and
`zh-TW` do **not** receive Simplified Chinese; they fall back whole-screen
to English until a Traditional catalog exists. Region is preserved for Intl
formatting (`es-MX` formats as Mexican Spanish) even though the catalog is
shared per language. Negotiation walks the stored preference, then
`navigator.languages`, skipping unsupported or script-mismatched entries
instead of defaulting early. The stored preference is a BCP 47 tag under the
existing `qna-lab-lang` key, so old `ar`/`en` values keep working.

Direction: `ar`, `he`, `fa`, `ur` are RTL; the rest LTR. Layout uses logical
CSS properties so RTL mirrors without per-language styles. `document.lang`
and `document.dir` always describe the locale the current screen is actually
rendered in (the effective locale), not merely the requested one — including
when a screen has fallen back. The pre-paint shell script applies the
stored/browser language and the RTL set before first paint; the PWA manifest
declares no language or direction.

## Coverage — exact, computed, honest

The catalog holds **134 keys**: core shell vocabulary, the 18+ gate, and the
complete guest (no-account) screen including its error copy. Every locale
below provides **134/134**. What differs is screen coverage: the legacy
`phrase(ar, en)` corpus still powers app/admin/safety/share, so those
screens are full only in Arabic and English. For the other fourteen
languages the gate and guest screens render fully in-language today, and the
remaining screens fall back whole-screen to English with a notice naming the
requested language. That is a deliberate, visible state — not a half-mixed
screen pretending to be translated.

| Locale | Language | Dir | Status | Catalog | Screens |
|---|---|---|---|---|---|
| ar | Arabic | rtl | full | 134/134 | gate:full guest:full app:full admin:full safety:full share:full |
| en | English | ltr | full | 134/134 | gate:full guest:full app:full admin:full safety:full share:full |
| es | Spanish | ltr | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| fr | French | ltr | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| de | German | ltr | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| pt | Portuguese | ltr | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| tr | Turkish | ltr | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| id | Indonesian | ltr | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| hi | Hindi | ltr | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| ja | Japanese | ltr | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| ko | Korean | ltr | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| zh-Hans | Chinese (Simplified) | ltr | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| ru | Russian | ltr | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| ur | Urdu | rtl | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| fa | Persian | rtl | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |
| he | Hebrew | rtl | core | 134/134 | gate:full guest:full app:none admin:none safety:none share:none |

`coverageReport()` recomputes this table from the catalog; the tests assert
the exact counts and that safety-critical strings (tagline, 18+ confirmation,
screenshot disclosure, gate intro, private description) are genuinely
translated in every core language, not copied English.

Translation quality note: core/gate/guest strings were written per language
in plain, literal UI language, keeping the safety promises intact (private
never publishes, screenshots possible, no absolute anonymity, 18+). They
still need native-speaker review before any public launch in that language —
especially `ur`, `fa`, and `he` — and dialect variants (e.g. `ar-MA`,
`es-419`, `pt-BR` copy differences) are future catalogs, not silent reuse
beyond formatting.

## Intl formatting: dates, numbers, plurals, time zones, money

All formatting goes through `Intl` with the effective locale's formatting
tag (`formatNumber`, `formatDate`, `formatDateTime`, `formatRelative`,
`formatList`, `pluralCategory`/`formatPlural`):

- Numbers use the locale's grouping/decimal marks and numbering system.
  Arabic keeps Latin digits (`ar-EG-u-nu-latn`) to match existing product
  copy; no other locale gets a forced numbering system.
- Plurals use `Intl.PluralRules` — Arabic's six categories, Russian's
  few/many, Japanese's single `other` — never an English one/other
  assumption. A missing category falls to `other` **within the same
  locale**; `other` is mandatory and its absence throws.
- Dates/times default to the viewer's own time zone and always display the
  zone name (`timeZoneName: 'short'`). Nothing assumes UTC or Cairo; the
  admin dashboard previously forced UTC and now shows viewer-local time with
  its zone. An explicit IANA zone can be passed when the data carries one.
- Money has **no default currency anywhere**. `formatMoney` throws without
  an explicit ISO 4217 code taken from the data itself; there is no EGP or
  USD assumption in code (guard-tested).
- Calendars, week starts, and hour cycles are whatever the locale chooses;
  the product does not pin a Gregorian-only world beyond Intl defaults.

## Language picker

`LanguagePicker` is registry-driven: options appear automatically when a
locale is registered with a complete catalog. It replaces the old ar/en
toggle on the gate, guest, and app screens. Its label ("Language") renders
in the screen's effective locale; the selected value is the requested
locale, so a user who picked Spanish still sees Español selected on an
English fallback screen, next to the notice explaining why.

## Adding a language or completing a screen

1. Add the registry row (BCP 47 id, native/English names, dir, script).
2. Add a complete catalog array aligned to `KEYS`. Tests fail until every
   key exists, is non-empty, and keeps placeholder parity with English.
3. The picker, negotiation, direction, and formatting work immediately.
4. To promote a locale from `core` to `full`, translate the remaining
   screens (app/admin/safety/share) into catalog keys, delete their
   `phrase()` calls, and flip `status` — the coverage matrix and fallback
   follow automatically. Never flip status ahead of the strings.

## Moderation languages plan

UI language is not review staffing, and the code says so:
`moderationPlan(locale)` reports every core language as
`planned-not-staffed`, and **no language auto-approves public content** —
including Arabic and English.

- **Routing by content language, not UI language.** Detect from script plus
  a language classifier, with the author's declared language as a hint;
  code-switching and dialect are expected, not edge cases. Queues are
  partitioned by language + script so a reviewer only sees what they can
  actually read.
- **Fluent human review before publication.** Public answers/questions in a
  language without confirmed fluent reviewer coverage stay held for review;
  they are never auto-approved and never approved on machine translation
  alone. Machine translation is a triage aid only — prioritization and
  routing — never the sole basis for an approve/reject/suspend decision.
- **Safety priority crosses languages.** Child-safety, threat, and doxxing
  signals escalate immediately regardless of language staffing; protective
  actions (hide/reject) do not wait for a fluent reviewer, while approvals
  do.
- **Per-language launch gate.** Before the full app is marketed in a
  language: fluent reviewer coverage for its queue, a moderation glossary
  (slang, reclaimed terms, dialect), report/appeal copy in-language, and
  sampled QA of decisions in that language. Appeals are answered in the
  language of the appeal.
- **Order of work.** Staff by actual queue volume per language once real
  traffic exists; until then, core languages are gate/guest-complete for
  users, with public content held rather than waved through.

## Known limits (stated, not hidden)

- App/admin/safety/share copy remains ar/en `phrase()` until migrated to
  catalog keys screen by screen; the fallback notice covers the gap.
- Share-card artwork text is ar/en; it renders inside the app screen, which
  already falls back whole-screen, so no mixed card is produced.
- No Traditional Chinese, no dialect catalogs, and no native-speaker sign-off
  yet for the fourteen core languages.
- Server-side messages (emails, push) are out of scope here; they must adopt
  the same registry and no-mixed rule when built.
