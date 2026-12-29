import { check } from './looks.mjs';
// Pictures: a page owner's profile picture and pictures on their replies.
// Anonymous senders never upload. Phones and browsers shrink a picture before it is sent,
// and the server refuses anything bigger than these caps, so the free D1 space lasts.
export const PIC_MAX = { avatar: 80 * 1024, reply: 300 * 1024 };
const MAGIC = {
  'image/jpeg': b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': b => b.length > 12 && String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP',
};
export const picUrl = id => (id ? '/api/pic/' + id : null);
export const validPicId = id => typeof id === 'string' && /^[\w-]{22}$/.test(id);
const pics = env => env.PICS;

// The bytes of an upload, once its size and its first bytes have been checked.
async function picture(api, kind, need) {
  need(kind in PIC_MAX, 404, 'not_found');
  const type = (api.req.headers.get('Content-Type') || '').split(';')[0].trim();
  need(type in MAGIC, 415, 'bad_picture');
  need(Number(api.req.headers.get('Content-Length') || 0) <= PIC_MAX[kind], 413, 'too_large');
  const data = new Uint8Array(await api.req.arrayBuffer());
  need(data.length && data.length <= PIC_MAX[kind], 413, 'too_large'); need(MAGIC[type](data), 415, 'bad_picture');
  return { type, data };
}
async function setAvatar(api, u, { type, data }, { now, randomToken }) {
  const id = randomToken().slice(0, 22);
  await pics(api.env).prepare('INSERT INTO pics VALUES(?,?,?,?,?,?,?)').bind(id, u.id, 'avatar', type, data, now(), 1).run();
  await api.q('UPDATE users SET avatar=? WHERE id=?', id, u.id).run();
  if (u.avatar) await drop(api.env, [u.avatar]);
  return { ...u, avatar: id };
}
// Staff put another picture in place of someone's. A person already looked at this one.
export async function byStaff(api, u, kit) { return setAvatar(api, u, await picture(api, 'avatar', kit.need), kit); }

export async function upload(api, u, kind, { need, now, DAY, randomToken }) {
  const { type, data } = await picture(api, kind, need);
  await api.limit('pic-' + kind, u.id, kind === 'avatar' ? 10 : 40, DAY);
  if (kind === 'avatar') { const next = await setAvatar(api, u, { type, data }, { now, randomToken }); await check(api, u.id, 'avatar', [next.avatar]); return api.me(next); }
  const id = randomToken().slice(0, 22);
  await pics(api.env).prepare('INSERT INTO pics VALUES(?,?,?,?,?,?,?)').bind(id, u.id, kind, type, data, now(), 0).run();
  return { pic: id, url: picUrl(id) };
}

// A reply picture can be attached once, by the person who uploaded it.
export async function claim(env, uid, id, need) {
  need(validPicId(id), 400, 'bad_picture');
  const r = await pics(env).prepare("UPDATE pics SET used=1 WHERE id=? AND uid=? AND kind='reply' AND used=0").bind(id, uid).run();
  need(r.meta.changes, 400, 'bad_picture');
}

export async function drop(env, ids) {
  const list = ids.filter(validPicId);
  for (let i = 0; i < list.length; i += 50) {
    const part = list.slice(i, i + 50);
    await pics(env).prepare(`DELETE FROM pics WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).run();
    await env.DB.prepare(`DELETE FROM pic_checks WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).run();
  }
}
export const dropAll = (env, uid) => pics(env).prepare('DELETE FROM pics WHERE uid=?').bind(uid).run();
export const dropUnused = (env, before) => pics(env).prepare('DELETE FROM pics WHERE used=0 AND created<?').bind(before).run();

// Served by id. Ids are random, so a link works like a key; a suspended account's pictures stop showing.
export async function serve(env, id, headers) {
  const p = await pics(env).prepare('SELECT uid,type,data FROM pics WHERE id=? AND used=1').bind(id).first();
  const u = p && await env.DB.prepare("SELECT (SELECT state FROM pic_checks WHERE id=?2) AS state FROM users WHERE id=?1 AND status='active'").bind(p.uid, id).first();
  if (!u || u.state === 'held') return new Response('not found', { status: 404, headers: { ...headers, 'Cache-Control': 'no-store' } });
  return new Response(new Uint8Array(p.data), { headers: { ...headers, 'Content-Type': p.type, 'Cache-Control': u.state === 'wait' ? 'public, max-age=30' : 'public, max-age=86400', 'Content-Security-Policy': "default-src 'none'", 'Cross-Origin-Resource-Policy': 'cross-origin' } });
}
