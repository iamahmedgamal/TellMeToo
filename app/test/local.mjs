// npm run dev: the built site on a local Worker, with one ready account.
// Google's popup cannot work here, so the page is opened already signed in.
import { start } from './harness.mjs';
const port = Number(process.env.PORT || 8787), { idToken, mf, db } = await start({ port, dist: true });
await mf.ready;
const base = `http://127.0.0.1:${port}`, post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const res = await post('/api/signup', { idToken: await idToken('local'), handle: 'boss', name: 'منى', birthYear: 1997, terms: true });
const session = res.headers.getSetCookie()[0].split(';')[0];
const say = ['هو إنت لسه بتكتب شعر ولا بطلت؟', 'كنت بقعد في المدرج ورا مخصوص عشان أشوفك بتضحك', 'بصراحة ردودك في الجروب بتبقى ناشفة شوية، بس إنت أحن واحد لما حد يقع', 'يا حمار رد على التليفون'];
for (const text of say) await post('/api/p/boss', { text, receipt: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url') });
await post('/api/messages/1/reply', { text: 'بطلت من ساعة ما اشتغلت، بس عندي كشكول كامل لو عايز تقرا', public: true }, { Cookie: session });
// Verified, Plus, and a face, so the marks show up when the screens are checked.
await fetch(base + '/api/pics/avatar', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', Cookie: session }, body: await (await import('node:fs/promises')).readFile(new URL('face.jpg', import.meta.url)) });
await db.prepare("UPDATE users SET verified=1, plus_until=? WHERE handle='boss'").bind(Math.floor(Date.now() / 1000) + 30 * 86400).run();
console.log(`${base}/boss\n${session}`);
