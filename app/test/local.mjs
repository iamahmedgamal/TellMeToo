// npm run dev: the built site on a local Worker, with one ready account.
// Google's popup cannot work here, so the page is opened already signed in.
import { start } from './harness.mjs';
const port = Number(process.env.PORT || 8787), { idToken, mf, db } = await start({ port, dist: true });
await mf.ready;
const base = `http://127.0.0.1:${port}`, post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const res = await post('/api/signup', { idToken: await idToken('local'), handle: 'boss', name: 'منى', birthYear: 1997, terms: true });
const session = res.headers.getSetCookie().find(c => c.startsWith('tmt_s=')).split(';')[0];
const say = ['هو إنت لسه بتكتب شعر ولا بطلت؟', 'كنت بقعد في المدرج ورا مخصوص عشان أشوفك بتضحك', 'بصراحة ردودك في الجروب بتبقى ناشفة شوية، بس إنت أحن واحد لما حد يقع', 'يا حمار رد على التليفون'];
for (const text of say) await post('/api/p/boss', { text, receipt: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url') });
await post('/api/messages/1/reply', { text: 'بطلت من ساعة ما اشتغلت، بس عندي كشكول كامل لو عايز تقرا', public: true }, { Cookie: session });
// Verified, Plus, and a face, so the marks show up when the screens are checked.
await fetch(base + '/api/pics/avatar', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', Cookie: session }, body: await (await import('node:fs/promises')).readFile(new URL('face.jpg', import.meta.url)) });
await db.prepare("UPDATE users SET verified=1, plus_until=? WHERE handle='boss'").bind(Math.floor(Date.now() / 1000) + 30 * 86400).run();
await fetch(base + '/api/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: session }, body: JSON.stringify({ bio: 'بكتب شعر ساعات، وبحب القهوة أكتر من الناس', welcomed: true }) });
// A few other pages with published answers and likes, so Home, Explore and profiles have something in them.
const rid = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
const others = [
  ['sara_m', 'سارة', 'طالبة طب، وبرسم في وقتي الفاضي', [['إيه أكتر حاجة بتخوفك في الكلية؟', 'التشريح أول سنة، دلوقتي بقيت أحبه'], ['بتسمعي إيه وإنتي بتذاكري؟', 'مزيكا من غير كلام، غير كده بتشتت']]],
  ['omar_k', 'عمر خالد', 'كورة وبرمجة وقهوة', [['مين أحسن لاعب في الدوري دلوقتي؟', 'من غير تفكير، جارنا حسن بتاع الدورة الرمضانية'], ['ليه بطلت تنزل صور؟', 'مفيش سبب، بس قلت أريّح شوية']]],
  ['nour_a', 'نور', '', [['لو هتسافري بلد واحدة بس، هتختاري إيه؟', 'اليابان، وأقعد فيها شهر']]],
];
const cookies = {};
for (const [handle, name, bio, qa] of others) {
  const r = await post('/api/signup', { idToken: await idToken('local-' + handle), handle, name, birthYear: 1999, terms: true });
  const c = cookies[handle] = r.headers.getSetCookie().find(c => c.startsWith('tmt_s=')).split(';')[0];
  await fetch(base + '/api/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify({ bio, theme: { sara_m: 'pink', omar_k: 'blue', nour_a: 'green' }[handle] }) });
  for (const [q, a] of qa) {
    await post('/api/p/' + handle, { text: q, receipt: rid() });
    const got = await (await fetch(base + '/api/messages', { headers: { Cookie: c } })).json(); if (!got.items) { console.error(handle, got); process.exit(1); } const id = got.items[0].id;
    await post(`/api/messages/${id}/reply`, { text: a, public: true }, { Cookie: c });
  }
}
for (const h of ['sara_m', 'omar_k']) await post('/api/follow/' + h, {}, { Cookie: session });
await post('/api/follow/boss', {}, { Cookie: cookies.sara }); await post('/api/follow/boss', {}, { Cookie: cookies.nour });
// One message with a name on it, and a starred one, so both show up when the screens are checked.
await post('/api/p/boss', { text: 'أنا عمر، فاكرة لما اتقابلنا في معرض الكتاب؟', receipt: rid(), named: true }, { Cookie: cookies['omar_k'] });
await db.prepare("UPDATE messages SET star=1 WHERE id=2").run();
const { results: pub } = await db.prepare('SELECT id FROM messages WHERE reply_public=1').all();
for (const [i, m] of pub.entries()) for (const c of Object.values(cookies).slice(0, 1 + (i % 3))) await post(`/api/answers/${m.id}/like`, {}, { Cookie: c });
console.log(`${base}/boss\n${session}`);
