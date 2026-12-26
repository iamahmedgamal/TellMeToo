import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 LOCALES, SCREENS, canonicalTag, resolveLocale, negotiate, fallbackChain,
 resolveScreenLocale, screenCoverage, translate, coreWords, coverageReport,
 validateCatalog, formatNumber, formatDateTime, formatRelative,
 pluralCategory, formatPlural, formatMoney, directionForTag,
 moderationPlan, moderationMatrix, isRTL
} from '../src/i18n.mjs';
import {KEYS, CATALOG} from '../src/i18n-catalog.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const REQUIRED = ['es','fr','de','pt','tr','id','hi','ja','ko','zh-Hans','ru','ur','fa','he'];

test('registry: ar/en full plus every required major language, BCP 47 ids', () => {
 const ids = LOCALES.map(l => l.id);
 assert.deepEqual(ids.slice(0, 2), ['ar', 'en']);
 for (const id of REQUIRED) assert.ok(ids.includes(id), 'missing ' + id);
 assert.equal(ids.length, 16);
 for (const l of LOCALES) {
  assert.equal(canonicalTag(l.id), l.id, l.id + ' is canonical BCP 47');
  assert.ok(l.nativeName && l.englishName && l.script, l.id + ' names/script');
  assert.ok(['rtl', 'ltr'].includes(l.dir), l.id + ' dir');
 }
});

test('direction: ar/he/fa/ur are RTL, the rest LTR, also from raw tags', () => {
 for (const id of ['ar', 'he', 'fa', 'ur']) assert.equal(isRTL(id), true, id);
 for (const id of ['en','es','fr','de','pt','tr','id','hi','ja','ko','zh-Hans','ru'])
  assert.equal(isRTL(id), false, id);
 assert.equal(directionForTag('ur-PK'), 'rtl');
 assert.equal(directionForTag('he-IL'), 'rtl');
 assert.equal(directionForTag('ps-AF'), 'rtl'); // unregistered RTL still mirrors
 assert.equal(directionForTag('es-MX'), 'ltr');
 assert.equal(directionForTag('not a tag!!'), 'ltr');
});

test('catalog: complete core/gate/guest strings for all 16 locales, exact counts', () => {
 assert.deepEqual(validateCatalog(), []);
 assert.equal(KEYS.length, 134);
 for (const row of coverageReport()) {
  assert.equal(row.catalogKeys, 134, row.id);
  assert.equal(row.catalogTotal, 134, row.id);
 }
 // Safety-critical copy is actually translated, never copied English.
 for (const id of REQUIRED) {
  for (const key of ['sub', 'adultConfirm', 'guestPrivacy', 'gateIntro', 'privateDesc'])
   assert.notEqual(translate(id, key), translate('en', key), `${id}:${key}`);
 }
 assert.ok(translate('en', 'guestPrivacy').includes('they can screenshot your message'));
 assert.ok(translate('ar', 'guestPrivacy').includes('يقدر ياخد سكرين شوت من رسالتك'));
});

test('coverage matrix is honest: core locales do not claim app/admin/safety/share', () => {
 for (const id of ['ar', 'en'])
  assert.deepEqual(screenCoverage(id),
   {gate:'full', guest:'full', app:'full', admin:'full', safety:'full', share:'full'}, id);
 for (const id of REQUIRED)
  assert.deepEqual(screenCoverage(id),
   {gate:'full', guest:'full', app:'none', admin:'none', safety:'none', share:'none'}, id);
 assert.deepEqual(SCREENS, ['gate', 'guest', 'app', 'admin', 'safety', 'share']);
});

test('no mixed screens: uncovered screens fall back whole, covered screens stay', () => {
 for (const id of REQUIRED) {
  for (const screen of ['gate', 'guest']) {
   const r = resolveScreenLocale(id, screen);
   assert.equal(r.id, id, `${id}/${screen}`);
   assert.equal(r.fellBack, false);
  }
  for (const screen of ['app', 'admin', 'safety', 'share']) {
   const r = resolveScreenLocale(id, screen);
   assert.equal(r.id, 'en', `${id}/${screen} whole-screen fallback`);
   assert.equal(r.fellBack, true);
   assert.equal(r.requestedId, id);
   assert.deepEqual(r.chain, ['en']);
  }
 }
 // Arabic never falls back; English is the global fallback, not Arabic.
 assert.equal(resolveScreenLocale('ar', 'app').id, 'ar');
 assert.deepEqual(fallbackChain('es', 'gate'), ['es', 'en']);
 assert.throws(() => resolveScreenLocale('es', 'nope'), /unknown_screen/);
});

test('translate throws instead of silently mixing a fallback string in', () => {
 assert.throws(() => translate('es', 'no_such_key'), /unknown_key/);
 assert.throws(() => translate('xx', 'sub'), /unknown_locale/);
 assert.throws(() => translate('en', 'fallbackNotice'), /missing_variable/);
 assert.ok(translate('en', 'fallbackNotice', {language: 'Español'}).includes('Español'));
 assert.equal(coreWords('fr').language, 'Langue');
 assert.equal(coreWords('he').dir, undefined); // words only, no registry leak
});

test('BCP 47 resolution: region kept for formatting, script mismatch refused', () => {
 assert.equal(resolveLocale('es-MX').id, 'es');
 assert.equal(resolveLocale('es-MX').formattingTag, 'es-MX');
 assert.equal(resolveLocale('pt-BR').id, 'pt');
 assert.equal(resolveLocale('zh-CN').id, 'zh-Hans');
 assert.equal(resolveLocale('zh-Hans-SG').id, 'zh-Hans');
 // Traditional Chinese must not silently receive Simplified copy.
 assert.equal(resolveLocale('zh-Hant-TW').id, 'en');
 assert.equal(resolveLocale('zh-Hant-TW').match, 'script-mismatch');
 assert.equal(resolveLocale('zh-TW').id, 'en');
 assert.equal(resolveLocale('ar-MA').id, 'ar');
 assert.equal(resolveLocale('he-IL').dir, 'rtl');
 assert.equal(resolveLocale('ur-PK').dir, 'rtl');
 assert.equal(resolveLocale('fa-IR').dir, 'rtl');
 assert.equal(resolveLocale('iw-IL').id, 'he'); // legacy ISO code canonicalizes
 assert.equal(resolveLocale('in-ID').id, 'id');
 assert.equal(resolveLocale('it-IT').id, 'en');
 assert.equal(resolveLocale('it-IT').match, 'unsupported');
 assert.equal(resolveLocale('').id, 'en');
 assert.equal(resolveLocale(null).id, 'en');
 assert.equal(resolveLocale('!!garbage!!').id, 'en');
});

test('negotiation skips unsupported preferences instead of defaulting early', () => {
 assert.equal(negotiate(['it-IT', 'fr-FR']).id, 'fr');
 assert.equal(negotiate(['zh-Hant-TW', 'ja-JP']).id, 'ja'); // script mismatch skipped
 assert.equal(negotiate(['ar-EG']).id, 'ar');
 assert.equal(negotiate([]).id, 'en');
 assert.equal(negotiate(undefined).id, 'en');
});

test('Intl numbers, plurals, dates, time zones follow the locale', () => {
 assert.equal(formatNumber('de', 1234.5), '1.234,5');
 assert.equal(formatNumber('en', 1234.5), '1,234.5');
 assert.equal(formatNumber('en', NaN), '—');
 // Plural systems genuinely differ; no English one/other assumption.
 assert.deepEqual(
  [...new Set([0,1,2,3,11,100].map(n => pluralCategory('ar', n)))].sort(),
  ['few','many','one','other','two','zero']);
 assert.equal(pluralCategory('ja', 1), 'other');
 assert.equal(pluralCategory('ru', 2), 'few');
 assert.equal(formatPlural('en', 1, {one:'{count} message', other:'{count} messages'}), '1 message');
 assert.equal(formatPlural('en', 5, {one:'{count} message', other:'{count} messages'}), '5 messages');
 assert.throws(() => formatPlural('en', 1, {one:'x'}), /plural_other_required/);
 // Same instant, explicit zones: display carries the zone, never assumes UTC/Cairo.
 const instant = Date.UTC(2026, 0, 15, 12, 0);
 const tokyo = formatDateTime('en', instant, {timeZone: 'Asia/Tokyo'});
 const newYork = formatDateTime('en', instant, {timeZone: 'America/New_York'});
 assert.notEqual(tokyo, newYork);
 assert.match(tokyo, /GMT\+9|JST/);
 assert.match(newYork, /GMT-5|EST/);
 assert.equal(formatDateTime('en', 'not-a-date'), '—');
 assert.ok(formatRelative('es', -1, 'day').length > 0);
 assert.notEqual(formatRelative('es', -1, 'day'), formatRelative('en', -1, 'day'));
});

test('no currency assumption: money requires an explicit ISO currency', () => {
 assert.throws(() => formatMoney('en', 10), /currency_required/);
 assert.throws(() => formatMoney('en', 10, 'pounds'), /currency_required/);
 assert.ok(formatMoney('de', 10, 'EUR').includes('€'));
 assert.ok(formatMoney('ja', 1000, 'JPY').length > 0);
 const src = read('src/i18n.mjs');
 assert.ok(!/currency:\s*'(EGP|USD)'/.test(src), 'no default currency in code');
});

test('moderation plan is honest: UI language is not review staffing', () => {
 for (const id of REQUIRED) {
  const plan = moderationPlan(id);
  assert.equal(plan.reviewState, 'planned-not-staffed', id);
  assert.equal(plan.publicAutoApprove, false, id);
  assert.equal(plan.machineTranslationRole, 'triage-aid-only-never-sole-basis', id);
 }
 for (const id of ['ar', 'en'])
  assert.equal(moderationPlan(id).publicAutoApprove, false, id + ' never auto-approves');
 assert.equal(moderationMatrix().length, 16);
 assert.throws(() => moderationPlan('xx'), /unknown_locale/);
});

test('wiring guard: gate and guest render from the catalog, not phrase()', () => {
 const main = read('src/main.jsx'), guest = read('src/guest.jsx');
 const gate = main.slice(main.indexOf('if(!adult)return'), main.indexOf('return <div className="shell">'));
 assert.ok(gate.length > 0 && !gate.includes('phrase('), 'gate has no ar/en phrase() left');
 assert.ok(!guest.includes('phrase('), 'guest has no ar/en phrase() left');
 assert.ok(guest.includes('t.guestPrivacy') && guest.includes('t.adultConfirm'));
 assert.ok(main.includes('resolveScreenLocale(requestedTag,screen)'));
 assert.ok(main.includes('effective.fellBack'), 'fallback notice is shown, not silent');
 assert.ok(main.includes('document.documentElement.dir=effective.dir'));
 assert.ok(main.includes('document.documentElement.lang=effective.id'));
 // Legacy phrase() remains only where whole-screen ar/en resolution applies.
 assert.ok(main.includes("const phrase=(a,b)=>ar?a:b"));
});

test('language picker is registry-driven and extensible', () => {
 const picker = read('src/language-picker.jsx');
 assert.ok(picker.includes('LOCALES.map'));
 assert.ok(picker.includes('l.nativeName'));
 assert.ok(picker.includes('lang={l.id}'));
 assert.ok(picker.includes('dir={l.dir}'));
 const main = read('src/main.jsx'), guest = read('src/guest.jsx');
 assert.ok((main.match(/<LanguagePicker/g) || []).length >= 2, 'gate + app picker');
 assert.ok(guest.includes('<LanguagePicker'), 'guest picker');
 assert.ok(!main.includes('setLang(') && !guest.includes('setLang('), 'binary toggle gone');
});

test('pre-paint shell respects stored/browser language and RTL set', () => {
 const index = read('index.html');
 assert.ok(index.includes("localStorage.getItem('qna-lab-lang')||navigator.language"));
 assert.ok(index.includes("['ar','he','fa','ur']"));
 const manifest = JSON.parse(read('public/manifest.webmanifest'));
 assert.equal(manifest.lang, undefined, 'manifest assumes no language');
 assert.equal(manifest.dir, undefined, 'manifest assumes no direction');
});
