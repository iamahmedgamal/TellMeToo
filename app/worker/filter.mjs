// First pass over every message. It matches whole words, so "جنسية" (nationality)
// or "صدري" (my chest) are never mistaken for something else.
//   block  – never delivered: sexual solicitation, child abuse, threats, extortion
//   filter – delivered to the recipient's filtered folder: insults, links, numbers
//   care   – delivered normally; the sender is shown where to find help
const LETTERS = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ؤ': 'و', 'ئ': 'ي', 'ة': 'ه', 'گ': 'ك', 'ڤ': 'ف' };

export function normalize(text) {
  return String(text).normalize('NFKC').toLowerCase()
    .replace(/[\p{Mn}\p{Cf}ـ]/gu, '')
    .replace(/[أإآٱىؤئةگڤ]/g, c => LETTERS[c])
    .replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660)
    .replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6f0)
    .replace(/(\p{L})\1{2,}/gu, '$1');
}
const words = text => text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const PREFIX = /^(?:وال|بال|فال|كال|لل|ال|و|ف|ب|ل|يا)(?=.{2,})/;
const compile = list => {
  const terms = list.map(t => words(normalize(t)));
  return { one: new Set(terms.filter(t => !t.includes(' '))), many: terms.filter(t => t.includes(' ')) };
};
const hit = (text, { one, many }) => {
  const line = words(text);
  if (many.some(t => ` ${line} `.includes(` ${t} `))) return true;
  return line.split(' ').some(w => one.has(w) || one.has(w.replace(PREFIX, '')));
};

// What staff can switch off from the dashboard, one by one. Child abuse and threats are not on offer.
const CHILD = compile(['صور اطفال عريانه', 'سكس اطفال', 'csam', 'child porn', 'cp link', 'underage nudes', 'minor nudes']);
export const BUILTIN = {};
const SEXUAL = compile(BUILTIN.sexual = ['سكس', 'نيك', 'نيكك', 'انيكك', 'هنيكك', 'تتناك', 'بورن', 'بورنو', 'نودز', 'زبي', 'كسك',
  'ابعتي صورك عريانه', 'ابعتيلي صورك عريانه', 'ابعت صورك عريان', 'صوره عريانه', 'كلام جنسي', 'علاقه جنسيه',
  'send nudes', 'send me nudes', 'nudes', 'dick pic', 'blowjob', 'sexting', 'porn', 'neek', 'aneekek']);
const THREAT = compile(['هقتلك', 'هموتك', 'هدبحك', 'هفضحك', 'هنزل صورك', 'هنشر صورك', 'هسرب صورك', 'عارف بيتك فين', 'هاجيلك البيت',
  'روح انتحر', 'روحي انتحري', 'موت نفسك', 'موتي نفسك', 'اقتل نفسك', 'اقتلي نفسك',
  'kill yourself', 'kys', 'i will kill you', "i'll kill you", 'leak your photos', 'leak your pics', 'i know where you live']);
const ABUSE = compile(BUILTIN.insults = ['شرموط', 'شرموطه', 'شراميط', 'قحبه', 'متناك', 'متناكه', 'خول', 'عرص', 'معرص', 'كسم', 'كسمك', 'كس امك', 'احا',
  'ابن الكلب', 'ابن كلب', 'بنت الكلب', 'ابن المتناكه', 'ابن الوسخه', 'ابن العرص', 'يا كلب', 'يا كلبه', 'يا حمار', 'يا حماره', 'يا حيوان',
  'يا وسخ', 'يا وسخه', 'يا زباله', 'يا حقير', 'يا حقيره', 'يا غبي', 'يا غبيه', 'يا متخلف', 'يا متخلفه',
  'kosomak', 'kossomak', 'sharmoota', 'sharmouta', 'khawal', 'a7a', '3ars',
  'bitch', 'whore', 'slut', 'cunt', 'faggot', 'retard', 'fuck you', 'stfu', 'asshole']);
const CARE = compile(['هنتحر', 'عايز انتحر', 'عايزه انتحر', 'نفسي اموت', 'بفكر انتحر', 'بفكر في الانتحار', 'هموت نفسي', 'هقتل نفسي', 'اقتل نفسي', 'باذي نفسي',
  'kill myself', 'suicidal', 'end my life', 'want to die', 'hurt myself', 'self harm']);

// The built-in list without the words staff allowed.
const without = (list, allow) => {
  if (!allow?.length) return list;
  const skip = new Set(allow.map(w => words(normalize(w))));
  return { one: new Set([...list.one].filter(t => !skip.has(t))), many: list.many.filter(t => !skip.has(t)) };
};

export function screen(raw, { allowWords, filterLinks = true, filterNumbers = true } = {}) {
  const text = normalize(raw);
  if (hit(text, CHILD)) return { action: 'block', reason: 'child' };
  if (hit(text, THREAT)) return { action: 'block', reason: 'threat' };
  if (hit(text, without(SEXUAL, allowWords))) return { action: 'block', reason: 'sexual' };
  if (hit(text, CARE)) return { action: 'care' };
  if (hit(text, without(ABUSE, allowWords))) return { action: 'filter', reason: 'abuse' };
  if (filterLinks && /https?:|www\.|\b[a-z0-9-]+\.(?:com|net|org|me|io|app|link|ly|xyz|gg|co)\b/.test(text)) return { action: 'filter', reason: 'link' };
  if (filterNumbers && /\d{8,}/.test(text.replace(/(?<=\d)[\s().+-]+(?=\d)/g, ''))) return { action: 'filter', reason: 'number' };
  return { action: 'ok' };
}

export function matchesHidden(raw, list) {
  return !!list?.length && hit(normalize(raw), compile(list));
}
