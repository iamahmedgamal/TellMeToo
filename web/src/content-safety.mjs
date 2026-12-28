/**
 * Client-side TellMeToo Content Safety pre-screen (AR + Franco + EN).
 * Gives instant respectful feedback before sending; server-side screening
 * in worker-d1/src/content-safety.mjs remains the authoritative enforcement layer.
 */

export function normalizeSafetyText(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{Mn}ـ]/gu, '')
    .replace(/[أإآىؤئ٠-٩۰-۹ة]/g, ch => ({
      'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ى': 'ي', 'ؤ': 'و', 'ئ': 'ي', 'ة': 'ه',
    }[ch] ?? String(ch.charCodeAt(0) - (ch.charCodeAt(0) >= 1776 ? 1776 : 1632))))
    .replace(/(.)\1{2,}/gu, '$1$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const BLOCKED_SEXUAL_OR_HARM = [
  'استغلال طفل', 'استغلال اطفال', 'صور اطفال',
  'سكس', 'سكسي', 'اباحي', 'اباحيه', 'بورن', 'بورنو', 'صور عاريه', 'نودز',
  'جنس', 'جنسي', 'جنسيه', 'نيك', 'شرموط', 'شرموطه', 'قحب', 'قحبه', 'دعاره',
  'ممارسه الجنس', 'علاقه جنسيه', 'كلام جنسي', 'ممحون', 'ممحونه', 'هايج', 'هايجه',
  'تتناك', 'كس', 'زب', 'طيز', 'seks', 'nudes', 'sharmoota', 'sharmota', 'kosomak',
  'sexual content', 'nude', 'porn', 'porno', 'xxx', 'onlyfans', 'sexting',
  'send nudes', 'horny', 'dick pic', 'boobs', 'pussy', 'blowjob', 'nsfw',
  'اقتل', 'هقتلك', 'ابتزاز', 'هفضحك', 'عنوان بيتك', 'انتحر', 'هنتحر',
  'kill yourself', 'i will kill', 'doxx', 'blackmail', 'suicide', 'kys',
];

const ABUSE_TERMS = [
  'غبي', 'حمار', 'اكرهك', 'كسم', 'شتيمه', 'حقير', 'منحط', 'وسخ', 'زباله',
  'idiot', 'hate you', 'shut up', 'fuck you', 'stfu', 'bitch', 'whore', 'slut',
];

function hitTerm(norm, list) {
  const padded = ` ${norm.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  for (const raw of list) {
    const t = normalizeSafetyText(raw);
    if (!t) continue;
    if ([...t].length <= 3) {
      if (padded.includes(` ${t} `)) return t;
    } else if (norm.includes(t) || padded.includes(` ${t} `)) {
      return t;
    }
  }
  return null;
}

export function checkMessageSafety(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { safe: true, severity: null, reason: null };
  }
  const norm = normalizeSafetyText(text);
  if (hitTerm(norm, BLOCKED_SEXUAL_OR_HARM)) {
    return { safe: false, severity: 'high', reason: 'sexual_or_harm' };
  }
  if (hitTerm(norm, ABUSE_TERMS)) {
    return { safe: false, severity: 'normal', reason: 'abuse' };
  }
  return { safe: true, severity: null, reason: null };
}
