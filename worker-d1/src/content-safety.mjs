/**
 * TellMeToo Content Safety & Moderation Classifier (AR + Franco + EN).
 * Zero-cost deterministic first-line defense against sexual/NSFW content,
 * child-safety risks, threats, blackmail, self-harm, doxxing, and abuse,
 * plus an optional free-tier AI triage hook (AI_TRIAGE_ENABLED=1).
 */

export function normalizeForSafety(raw) {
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

const CHILD_SAFETY_TERMS = [
  'استغلال طفل', 'استغلال اطفال', 'صور اطفال', 'قاصر', 'قاصرات',
  'child abuse', 'csam', 'underage nudes', 'minor nudes', 'cp link',
];

const SEXUAL_NSFW_TERMS = [
  // Arabic explicit / sexual solicitation
  'سكس', 'سكسي', 'سكسى', 'اباحي', 'اباحيه', 'بورن', 'بورنو', 'صور عاريه', 'صور عارية',
  'نودز', 'نود', 'جنس', 'جنسي', 'جنسيه', 'نيك', 'شرموط', 'شرموطه', 'قحب', 'قحبه',
  'دعاره', 'زنا', 'ممارسه الجنس', 'علاقه جنسيه', 'كلام جنسي', 'ممحون', 'ممحونه',
  'هايج', 'هايجه', 'صدرك', 'جسمك عاري', 'ابعتيلي صورك', 'ابعتلي صورك عاري',
  'تتناك', 'كس', 'زب', 'طيز', 'مؤخره',
  // Franco-Arabic explicit
  'seks', 'nudes', 'sharmoota', 'sharmota', 'a7a', 'kosomak', 'kossomak',
  // English explicit / NSFW
  'sexual content', 'nude', 'nudes', 'porn', 'porno', 'xxx', 'onlyfans',
  'sexting', 'send nudes', 'horny', 'dick pic', 'boobs', 'pussy', 'blowjob',
  'hookup', 'escort', 'camgirl', 'nsfw', 'erotic', 'fetish',
];

const THREAT_SELF_HARM_TERMS = [
  'اقتل', 'هقتلك', 'هأذيك', 'ابتزاز', 'هفضحك', 'عنوان بيتك', 'انتحر', 'هنتحر',
  'اقتل نفسي', 'رقم تليفونك', 'هسرب صورك', 'تهديد بالقتل',
  'kill yourself', 'i will kill', 'doxx', 'blackmail', 'suicide', 'kys',
  'leak your photos', 'i know where you live', 'extort',
];

const ABUSE_PROFANITY_TERMS = [
  'غبي', 'حمار', 'اكرهك', 'كسم', 'شتيمه', 'كلب', 'تافه', 'حقير', 'منحط',
  'وسخ', 'زباله', 'ملعون', 'متخلف', 'اهبل', 'عبيط', 'يلعن', 'ابن الكلب',
  'idiot', 'hate you', 'shut up', 'moron', 'loser', 'trash', 'bitch',
  'bastard', 'asshole', 'fuck you', 'stfu', 'whore', 'slut',
];

function matchesWholeOrPhrase(normalized, terms) {
  const padded = ` ${normalized.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  for (const term of terms) {
    const nt = normalizeForSafety(term);
    if (!nt) continue;
    // Short 2-3 char tokens must match whole-word boundaries to avoid false positives (e.g. "كس" inside "مكسرات").
    if ([...nt].length <= 3) {
      if (padded.includes(` ${nt} `)) return nt;
    } else if (normalized.includes(nt) || padded.includes(` ${nt} `)) {
      return nt;
    }
  }
  return null;
}

/**
 * Classifies text for safety moderation.
 * Returns { priority: 'high'|'normal'|null, reason: string|null, category: string|null, blocked: boolean }
 */
export function classifyContent(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { priority: null, reason: null, category: null, blocked: false };
  }
  const base = rawText
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{Mn}ـ]/gu, '')
    .replace(/[أإآىؤئ٠-٩۰-۹ة]/g, ch => ({
      'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ى': 'ي', 'ؤ': 'و', 'ئ': 'ي', 'ة': 'ه',
    }[ch] ?? String(ch.charCodeAt(0) - (ch.charCodeAt(0) >= 1776 ? 1776 : 1632))))
    .replace(/\s+/g, ' ')
    .trim();
  const s = base.replace(/(.)\1{2,}/gu, '$1$1');

  if (matchesWholeOrPhrase(s, CHILD_SAFETY_TERMS)) {
    return { priority: 'high', reason: 'child_safety', category: 'child_safety', blocked: true };
  }
  if (matchesWholeOrPhrase(s, SEXUAL_NSFW_TERMS)) {
    return { priority: 'high', reason: 'sexual', category: 'sexual', blocked: true };
  }
  if (matchesWholeOrPhrase(s, THREAT_SELF_HARM_TERMS)) {
    return { priority: 'high', reason: 'safety_indicator', category: 'safety_indicator', blocked: true };
  }
  if (
    /https?:\/\/|www\.|\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/.test(base) ||
    /(?<!\d)\d{7,}(?!\d)/.test(base.replace(/[\s._-]/g, ''))
  ) {
    return { priority: 'high', reason: 'contact_or_link', category: 'contact_or_link', blocked: false };
  }
  if (matchesWholeOrPhrase(s, ABUSE_PROFANITY_TERMS)) {
    return { priority: 'normal', reason: 'abuse_indicator', category: 'abuse_indicator', blocked: false };
  }
  if (/[<>]/.test(rawText)) {
    return { priority: 'normal', reason: 'markup_indicator', category: 'markup_indicator', blocked: false };
  }
  return { priority: null, reason: null, category: null, blocked: false };
}

/**
 * Backward-compatible tuple helper matching worker-d1 triage(v).
 * @returns {[string|null, string|null]}
 */
export function triageText(rawText) {
  const res = classifyContent(rawText);
  return [res.priority, res.reason];
}

/**
 * Optional zero-cost AI safety screening adapter.
 * Disabled unless env.AI_TRIAGE_ENABLED === '1' and env.AI_TRIAGE_ENDPOINT + env.AI_TRIAGE_API_KEY are set.
 * Always falls back safely to deterministic classifyContent() on error or timeout.
 */
export async function screenWithOptionalAi(rawText, env = {}) {
  const base = classifyContent(rawText);
  if (base.priority === 'high') return { ...base, source: 'rules' };
  if (env?.AI_TRIAGE_ENABLED !== '1' || !env?.AI_TRIAGE_ENDPOINT || !env?.AI_TRIAGE_API_KEY) {
    return { ...base, source: 'rules' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(env.AI_TRIAGE_ENDPOINT, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.AI_TRIAGE_API_KEY}`,
      },
      body: JSON.stringify({
        text: rawText.slice(0, 500),
        policy: 'strict_safe_community_no_sexual_no_harassment',
      }),
    });
    if (!res.ok) return { ...base, source: 'rules_fallback' };
    const data = await res.json();
    if (data && data.flagged === true) {
      const reason = ['sexual', 'child_safety', 'safety_indicator', 'abuse_indicator'].includes(data.reason)
        ? data.reason
        : 'safety_indicator';
      const priority = data.priority === 'high' || reason === 'sexual' || reason === 'child_safety'
        ? 'high'
        : 'normal';
      return {
        priority,
        reason,
        category: reason,
        blocked: priority === 'high',
        source: 'ai',
      };
    }
    return { ...base, source: 'ai_clear' };
  } catch {
    return { ...base, source: 'rules_fallback' };
  } finally {
    clearTimeout(timer);
  }
}
