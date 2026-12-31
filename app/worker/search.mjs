import { face } from './insight.mjs';
import { kept } from './insight.mjs';

// One search box for the whole desk. Private messages are never searched: only published answers,
// reported words, and the support talks staff already read.
const DAY = 86400, MODEL = '@cf/google/gemma-4-26b-a4b-it', AI_PER_DAY = 300, SHOW = 8;
const now = () => Math.floor(Date.now() / 1000);

// Arabic is written many ways for the same word, so both sides are folded before comparing.
export const fold = s => String(s ?? '').toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
  .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/\s+/g, ' ').trim();

const ASK = q => `A staff member is searching the admin panel of a social Q&A app (Egyptian Arabic and English users) for: "${q}".
List up to 6 other short search terms with the same or a very close meaning: synonyms, Egyptian and Modern Standard Arabic forms, English, and Arabic written in Latin letters if fitting.
Answer with a JSON array of strings only.`;
export async function widenByModel(env, q) {
  if (!env.AI) return [];
  const r = await env.AI.run(MODEL, { messages: [{ role: 'user', content: ASK(q) }], max_tokens: 120, temperature: 0, chat_template_kwargs: { enable_thinking: false } });
  const said = String(r?.choices?.[0]?.message?.content ?? r?.response ?? ''), list = said.match(/\[[\s\S]*\]/)?.[0];
  try { return JSON.parse(list); } catch { return []; }
}

// Close meanings come from the model once per phrase and are kept for a week, with a daily cap.
async function widen(api, q) {
  if (q.length < 2 || /^[\w.@+-]+$/.test(q) && /[@\d_]/.test(q)) return [];
  try {
    return (await kept(api, 'search:' + fold(q), 7 * DAY, async () => {
      const slot = Math.floor(now() / DAY), k = 'search-ai:' + slot;
      const n = (await api.q('INSERT INTO hits VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n', k, (slot + 1) * DAY).first()).n;
      if (n > AI_PER_DAY) return { terms: [] };
      const got = await api.thinker(api.env, q);
      return { terms: (Array.isArray(got) ? got : []).filter(t => typeof t === 'string').map(t => t.trim()).filter(t => t && t.length <= 40).slice(0, 6) };
    })).terms;
  } catch (e) { console.error('search widen', e?.name); return []; }
}

// The same folding in SQL, for the columns the database searches itself.
const sqlFold = col => [['أ', 'ا'], ['إ', 'ا'], ['آ', 'ا'], ['ة', 'ه'], ['ى', 'ي'], ['ؤ', 'و'], ['ئ', 'ي'], ['ـ', '']].reduce((s, [a, b]) => `replace(${s},'${a}','${b}')`, `lower(coalesce(${col},''))`);
const score = (text, exact, near) => { const t = fold(text); if (!t) return 0; return (t.includes(exact) ? 3 : 0) + near.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0); };
const best = (rows, n = SHOW) => { const hit = rows.filter(r => r.score > 0).sort((a, b) => b.score - a.score || b.at - a.at); return { total: hit.length, items: hit.slice(0, n).map(({ score, ...r }) => r) }; };
const cut = (s, n = 160) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

export async function search(api, need, may) {
  const q = String(api.url.searchParams.get('q') || '').trim().slice(0, 80);
  need(q.length >= 2, 400, 'too_short');
  const smart = api.url.searchParams.get('smart') !== '0', extra = smart ? await widen(api, q) : [];
  const exact = fold(q), near = [...new Set([exact, ...exact.split(' ').filter(w => w.length > 1), ...extra.map(fold)])].filter(Boolean);
  const out = { q, terms: extra };

  if (may('people')) {
    // Names, usernames and emails are plain columns, so the database finds them; folding is done on both sides where it can be.
    const raw = [...new Set([q.toLowerCase(), exact, ...extra.map(t => t.toLowerCase())])].slice(0, 8), like = raw.map(() => `(lower(u.handle) LIKE ? OR ${sqlFold('u.name')} LIKE ? OR lower(coalesce(u.email,'')) LIKE ? OR ${sqlFold('u.bio')} LIKE ? OR u.id=?)`).join(' OR ');
    const { results } = await api.q(`SELECT u.id,u.handle,u.name,u.avatar,u.verified,u.plus_until,u.test,u.email,u.bio,u.status,u.created AS at FROM users u WHERE ${like} LIMIT 200`, ...raw.flatMap(t => [`%${t}%`, `%${t}%`, `%${t}%`, `%${t}%`, t])).all();
    out.people = best(results.map(u => ({ ...face(api, u), email: u.email ?? null, status: u.status, at: u.at, score: (fold(u.handle) === exact.replace(/^@/, '') ? 10 : 0) + score(`${u.handle} ${u.name} ${u.email ?? ''}`, exact, near) * 2 + score(u.bio, exact, near) })));
  }
  if (may('content')) {
    const { results } = await api.q(`SELECT m.id,m.uid,m.body,m.reply,m.replied AS at,m.likes,u.handle,u.name,u.avatar,u.verified,u.plus_until,u.test,u.email FROM messages m JOIN users u ON u.id=m.uid WHERE m.reply_public=1 ORDER BY m.replied DESC LIMIT 400`).all();
    out.answers = best(await Promise.all(results.map(async m => {
      const text = await api.keys.open(m.body, 'msg:' + m.uid), reply = await api.keys.open(m.reply, 'reply:' + m.uid);
      return { id: m.id, at: m.at, likes: m.likes, text: cut(text), reply: cut(reply), by: face(api, m), score: score(`${text} ${reply}`, exact, near) };
    })));
  }
  if (may('safety')) {
    const { results } = await api.q('SELECT r.id,r.kind,r.uid,r.reason,r.body,r.status,r.created AS at,u.handle FROM reports r LEFT JOIN users u ON u.id=r.uid ORDER BY r.id DESC LIMIT 300').all();
    out.reports = best(await Promise.all(results.map(async r => {
      const shown = await api.keys.open(r.body, 'report:' + r.uid), page = r.kind === 'page' ? JSON.parse(shown || '{}') : null;
      const text = page ? [page.name, page.prompt, page.answer?.text, page.answer?.reply].filter(Boolean).join(' · ') : shown;
      return { id: r.id, kind: r.kind, reason: r.reason, open: r.status === 'open', at: r.at, handle: r.handle ?? null, text: cut(text), score: score(`${text ?? ''} ${r.handle ?? ''}`, exact, near) };
    })));
  }
  if (may('support')) {
    const { results } = await api.q('SELECT s.id,s.uid,s.staff,s.text,s.at,u.handle,u.name,u.avatar,u.verified,u.plus_until,u.test,u.email FROM support s JOIN users u ON u.id=s.uid ORDER BY s.id DESC LIMIT 300').all();
    const seen = new Set();
    const rows = await Promise.all(results.map(async r => { const text = await api.keys.open(r.text, 'support:' + r.uid); return { id: r.uid, at: r.at, mine: !!r.staff, text: cut(text), by: face(api, r), score: score(text, exact, near) }; }));
    // One line per person: their best matching message.
    out.support = best(rows.sort((a, b) => b.score - a.score || b.at - a.at).filter(r => r.score > 0 && !seen.has(r.id) && seen.add(r.id)));
  }
  return out;
}
