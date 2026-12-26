// Global i18n foundation: locale registry, BCP 47 negotiation, whole-screen
// fallback, and Intl formatting. See docs/I18N-GLOBAL.md.
//
// The rule that shapes everything here: NO MIXED SCREENS. A screen renders in
// exactly one locale. If the requested locale does not fully cover a screen,
// the whole screen falls back (requested -> en) instead of filling gaps
// string by string. The only sanctioned exceptions are user-generated content
// (dir="auto"), the brand name, usernames/links, and the language picker,
// whose options are each language's own native name.
import {CATALOG, KEYS} from './i18n-catalog.mjs';

export const DEFAULT_LOCALE = 'en'; // global fallback, never a regional guess
export const STORAGE_KEY = 'qna-lab-lang'; // stores a BCP 47 tag, e.g. "es-MX"
export const SCREENS = ['gate', 'guest', 'app', 'admin', 'safety', 'share'];

// Registry. Adding a language = one row here + a complete catalog array;
// the test guard fails until core/gate/guest coverage is complete.
// status: 'full' = every screen; 'core' = core/gate/guest complete, the
// remaining screens fall back whole-screen to English (honest, not mixed).
// formatting: default Intl tag when no region was requested. Arabic keeps
// Latin digits to match the existing product copy; no locale gets a forced
// currency, calendar, or numbering system beyond that.
export const LOCALES = [
 {id:'ar',      nativeName:'العربية',   englishName:'Arabic',     dir:'rtl', script:'Arab', status:'full', formatting:'ar-EG-u-nu-latn'},
 {id:'en',      nativeName:'English',   englishName:'English',    dir:'ltr', script:'Latn', status:'full', formatting:'en'},
 {id:'es',      nativeName:'Español',   englishName:'Spanish',    dir:'ltr', script:'Latn', status:'core', formatting:'es'},
 {id:'fr',      nativeName:'Français',  englishName:'French',     dir:'ltr', script:'Latn', status:'core', formatting:'fr'},
 {id:'de',      nativeName:'Deutsch',   englishName:'German',     dir:'ltr', script:'Latn', status:'core', formatting:'de'},
 {id:'pt',      nativeName:'Português', englishName:'Portuguese', dir:'ltr', script:'Latn', status:'core', formatting:'pt'},
 {id:'tr',      nativeName:'Türkçe',    englishName:'Turkish',    dir:'ltr', script:'Latn', status:'core', formatting:'tr'},
 {id:'id',      nativeName:'Bahasa Indonesia', englishName:'Indonesian', dir:'ltr', script:'Latn', status:'core', formatting:'id'},
 {id:'hi',      nativeName:'हिन्दी',     englishName:'Hindi',      dir:'ltr', script:'Deva', status:'core', formatting:'hi'},
 {id:'ja',      nativeName:'日本語',     englishName:'Japanese',   dir:'ltr', script:'Jpan', status:'core', formatting:'ja'},
 {id:'ko',      nativeName:'한국어',     englishName:'Korean',     dir:'ltr', script:'Kore', status:'core', formatting:'ko'},
 {id:'zh-Hans', nativeName:'简体中文',   englishName:'Chinese (Simplified)', dir:'ltr', script:'Hans', status:'core', formatting:'zh-Hans'},
 {id:'ru',      nativeName:'Русский',   englishName:'Russian',    dir:'ltr', script:'Cyrl', status:'core', formatting:'ru'},
 {id:'ur',      nativeName:'اردو',      englishName:'Urdu',       dir:'rtl', script:'Arab', status:'core', formatting:'ur'},
 {id:'fa',      nativeName:'فارسی',     englishName:'Persian',    dir:'rtl', script:'Arab', status:'core', formatting:'fa'},
 {id:'he',      nativeName:'עברית',     englishName:'Hebrew',     dir:'rtl', script:'Hebr', status:'core', formatting:'he'}
];
const BY_ID = new Map(LOCALES.map(l => [l.id, l]));
const RTL_LANGUAGES = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv', 'ckb', 'mzn', 'az-Arab']);

export const localeInfo = id => BY_ID.get(id) || null;
export const isRTL = id => localeInfo(id)?.dir === 'rtl';

// Per-screen coverage: 'full' means the screen can render entirely in the
// locale. Derived from status so the matrix can never claim more than the
// catalog + legacy phrase() corpus actually cover.
export function screenCoverage(id) {
 const info = localeInfo(id);
 if (!info) throw Error('unknown_locale:' + id);
 const core = {gate:'full', guest:'full'};
 return Object.fromEntries(SCREENS.map(s =>
   [s, info.status === 'full' || core[s] === 'full' ? 'full' : 'none']));
}

// Canonicalize a BCP 47 tag; returns null for garbage instead of throwing
// into UI code. Legacy stored values "ar"/"en" keep working.
export function canonicalTag(tag) {
 if (typeof tag !== 'string' || !tag.trim()) return null;
 try { return new Intl.Locale(tag.trim()).toString(); } catch { return null; }
}

// Resolve any requested tag to a registered locale.
// Matching order: exact id -> language+script -> language (only when the
// script is compatible) -> DEFAULT_LOCALE. A script mismatch never silently
// serves the wrong script: zh-Hant / zh-TW do NOT get Simplified Chinese,
// sr-Cyrl-style cases fall back whole-screen to English. Region is kept for
// Intl formatting (es-MX formats as Mexican Spanish) even though the catalog
// is shared per language.
export function resolveLocale(requested) {
 const tag = canonicalTag(requested);
 if (!tag) return resolved(DEFAULT_LOCALE, null, 'default');
 const loc = new Intl.Locale(tag);
 if (BY_ID.has(tag)) return resolved(tag, tag, 'exact');
 const langScript = loc.script ? `${loc.language}-${loc.script}` : null;
 if (langScript && BY_ID.has(langScript)) return resolved(langScript, tag, 'language-script');
 const byLanguage = LOCALES.find(l => new Intl.Locale(l.id).language === loc.language);
 if (byLanguage) {
   const wantedScript = loc.script || new Intl.Locale(tag).maximize().script;
   const catalogScript = byLanguage.script;
   // Jpan/Kore are composite scripts; treat them as compatible with their parts.
   const compatible = !wantedScript || wantedScript === catalogScript ||
     (catalogScript === 'Jpan' && ['Jpan','Hira','Kana','Han'].includes(wantedScript)) ||
     (catalogScript === 'Kore' && ['Kore','Hang','Han'].includes(wantedScript)) ||
     (catalogScript === 'Arab' && wantedScript === 'Arab');
   if (compatible) return resolved(byLanguage.id, tag, 'language');
   return resolved(DEFAULT_LOCALE, tag, 'script-mismatch');
 }
 return resolved(DEFAULT_LOCALE, tag, 'unsupported');
}
function resolved(id, requestedTag, match) {
 const info = BY_ID.get(id);
 // Keep the requested region for formatting only when it resolved to that
 // language; a fallback screen formats in its own locale, not the requested one.
 const formattingTag = match === 'default' || match === 'unsupported' || match === 'script-mismatch'
   ? info.formatting
   : (id === 'ar' ? info.formatting : requestedTag || info.formatting);
 return {id, requestedTag, match, dir: info.dir, nativeName: info.nativeName,
   englishName: info.englishName, status: info.status, formattingTag};
}

// Negotiate from an ordered preference list (navigator.languages, stored
// value first). Unsupported entries are skipped, not treated as English,
// so ["it-IT", "fr-FR"] lands on French.
export function negotiate(tags) {
 for (const tag of tags || []) {
   const r = resolveLocale(tag);
   if (!['unsupported','default','script-mismatch'].includes(r.match)) return r;
 }
 return resolveLocale(DEFAULT_LOCALE);
}

// Fallback chain for a screen, whole-screen only: [requested, en] filtered
// to locales that fully cover the screen. Never a per-string chain.
export function fallbackChain(requested, screen) {
 if (!SCREENS.includes(screen)) throw Error('unknown_screen:' + screen);
 const {id} = resolveLocale(requested);
 return [...new Set([id, DEFAULT_LOCALE])]
   .filter(candidate => screenCoverage(candidate)[screen] === 'full');
}
export function resolveScreenLocale(requested, screen) {
 const chain = fallbackChain(requested, screen);
 const id = chain[0];
 const base = resolveLocale(requested);
 const fellBack = id !== base.id;
 return {...(fellBack ? resolveLocale(id) : base), screen, fellBack,
   requestedId: base.id, chain};
}

// --- Catalog access -------------------------------------------------------
// translate() throws on a missing locale/key/variable. That is deliberate:
// a missing string must fail tests/build, not quietly render English inside
// an otherwise Spanish screen.
const KEY_INDEX = new Map(KEYS.map((k, i) => [k, i]));
export function translate(localeId, key, vars) {
 const rows = CATALOG[localeId];
 if (!rows) throw Error('unknown_locale:' + localeId);
 const i = KEY_INDEX.get(key);
 if (i === undefined) throw Error('unknown_key:' + key);
 let text = rows[i];
 if (typeof text !== 'string' || !text.trim()) throw Error(`missing_string:${localeId}:${key}`);
 for (const [name, value] of Object.entries(vars || {}))
   text = text.replaceAll('{' + name + '}', String(value));
 if (/\{[a-zA-Z]+\}/.test(text)) throw Error(`missing_variable:${localeId}:${key}`);
 return text;
}
export const translator = localeId => (key, vars) => translate(localeId, key, vars);
// Core vocabulary as an object (the old WORDS shape) for the shell.
export function coreWords(localeId) {
 const info = localeInfo(localeId);
 if (!info) throw Error('unknown_locale:' + localeId);
 return Object.fromEntries(KEYS.map(k =>
   [k, translate(localeId, k, k === 'fallbackNotice' ? {language: info.nativeName} : undefined)]));
}

// Exact coverage, for docs/tests/reporting. Counts are computed, not claimed.
export function coverageReport() {
 return LOCALES.map(info => {
   const rows = CATALOG[info.id] || [];
   const translated = KEYS.filter((_, i) => typeof rows[i] === 'string' && rows[i].trim()).length;
   return {id: info.id, englishName: info.englishName, dir: info.dir,
     status: info.status, catalogKeys: translated, catalogTotal: KEYS.length,
     screens: screenCoverage(info.id)};
 });
}
export function validateCatalog() {
 const problems = [];
 for (const info of LOCALES) {
   const rows = CATALOG[info.id];
   if (!rows) { problems.push(info.id + ':no-catalog'); continue; }
   if (rows.length !== KEYS.length)
     problems.push(`${info.id}:length ${rows.length} != ${KEYS.length}`);
   KEYS.forEach((key, i) => {
     if (typeof rows[i] !== 'string' || !rows[i].trim())
       problems.push(`${info.id}:${key}:empty`);
   });
   // Placeholder parity with English, so {language} survives translation.
   const placeholders = s => [...String(s).matchAll(/\{([a-zA-Z]+)\}/g)].map(m => m[1]).sort().join(',');
   KEYS.forEach((key, i) => {
     if (placeholders(rows[i]) !== placeholders(CATALOG.en[i]))
       problems.push(`${info.id}:${key}:placeholders`);
   });
 }
 for (const id of Object.keys(CATALOG))
   if (!BY_ID.has(id)) problems.push(id + ':catalog-without-registry');
 return problems;
}

// --- Intl formatting ------------------------------------------------------
// All formatters take an explicit locale (a resolved formattingTag). Time
// zone defaults to the viewer's own zone and is always displayable via
// timeZoneName; nothing assumes Egypt, UTC, EGP, or a Gregorian-only world
// beyond what the locale itself chooses.
const tagOf = locale => (typeof locale === 'string' ? locale : locale?.formattingTag) || DEFAULT_LOCALE;
export const userTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function formatNumber(locale, value, options) {
 if (!Number.isFinite(value)) return '—';
 return new Intl.NumberFormat(tagOf(locale), options).format(value);
}
export function formatDate(locale, value, {timeZone = userTimeZone(), ...options} = {}) {
 const date = value instanceof Date ? value : new Date(value);
 if (Number.isNaN(date.getTime())) return '—';
 return new Intl.DateTimeFormat(tagOf(locale),
   {dateStyle: 'medium', timeZone, ...options}).format(date);
}
export function formatDateTime(locale, value, {timeZone = userTimeZone(), ...options} = {}) {
 const date = value instanceof Date ? value : new Date(value);
 if (Number.isNaN(date.getTime())) return '—';
 // timeZoneName cannot combine with dateStyle/timeStyle in Intl, so use
 // explicit fields; the zone is always shown next to the time.
 return new Intl.DateTimeFormat(tagOf(locale),
   {year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric',
    minute: '2-digit', timeZone, timeZoneName: 'short', ...options}).format(date);
}
export function formatRelative(locale, value, unit) {
 return new Intl.RelativeTimeFormat(tagOf(locale), {numeric: 'auto'}).format(value, unit);
}
export function pluralCategory(locale, count) {
 return new Intl.PluralRules(tagOf(locale)).select(count);
}
// forms: {zero, one, two, few, many, other} as the locale requires. 'other'
// is mandatory; a missing category falls to 'other' within the same locale,
// never to another language's plural rule.
export function formatPlural(locale, count, forms) {
 if (!forms || typeof forms.other !== 'string') throw Error('plural_other_required');
 const form = forms[pluralCategory(locale, count)] ?? forms.other;
 return form.replaceAll('{count}', formatNumber(locale, count));
}
export function formatList(locale, items) {
 return new Intl.ListFormat(tagOf(locale), {style: 'long', type: 'conjunction'}).format(items);
}
// Money only with an explicit ISO 4217 currency from the data itself.
// There is no default currency anywhere in this product.
export function formatMoney(locale, amount, currency) {
 if (!currency || !/^[A-Z]{3}$/.test(currency)) throw Error('currency_required');
 if (!Number.isFinite(amount)) return '—';
 return new Intl.NumberFormat(tagOf(locale), {style: 'currency', currency}).format(amount);
}
export function directionForTag(tag) {
 const canonical = canonicalTag(tag);
 if (!canonical) return 'ltr';
 const loc = new Intl.Locale(canonical);
 const registered = BY_ID.get(canonical) || LOCALES.find(l => new Intl.Locale(l.id).language === loc.language);
 if (registered && (!loc.script || registered.script === loc.script)) return registered.dir;
 if (loc.script === 'Arab' || loc.script === 'Hebr' || loc.script === 'Thaa') return 'rtl';
 return RTL_LANGUAGES.has(loc.language) ? 'rtl' : 'ltr';
}

// --- Moderation language plan (data; policy in docs/I18N-GLOBAL.md) -------
// Honest state: UI copy exists for every registry locale, but that does NOT
// mean content in that language can be reviewed today. 'core' locales are
// planned-not-staffed: public content in them must not be auto-approved.
export function moderationPlan(localeId) {
 const info = localeInfo(localeId);
 if (!info) throw Error('unknown_locale:' + localeId);
 const established = info.status === 'full';
 return {
   locale: info.id, language: info.englishName, script: info.script, dir: info.dir,
   reviewState: established ? 'existing-review-copy' : 'planned-not-staffed',
   publicAutoApprove: false, // no language auto-approves public content
   machineTranslationRole: 'triage-aid-only-never-sole-basis',
   launchGate: established
     ? 'fluent reviewer coverage confirmed for the queue before scale-up'
     : 'fluent reviewer + glossary + appeal copy in-language before the full app is marketed in this language'
 };
}
export const moderationMatrix = () => LOCALES.map(l => moderationPlan(l.id));
