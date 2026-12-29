// Voice replies: Plus only, short and compressed (Opus or AAC at a low bitrate), kept beside the pictures
// in the PICS database. The length cap is a dashboard setting (voiceSeconds, 30 by default, 60 at most).
const MAGIC = {
  'audio/webm': b => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
  'audio/ogg': b => String.fromCharCode(...b.subarray(0, 4)) === 'OggS',
  'audio/mp4': b => b.length > 12 && String.fromCharCode(...b.subarray(4, 8)) === 'ftyp',
};
// About 32 kbit/s at most, plus room for the container.
export const voiceMax = secs => secs * 4096 + 16 * 1024;
export const voiceUrl = id => (id ? '/api/voice/' + id : null);
export const validVoiceId = id => typeof id === 'string' && /^[\w-]{22}$/.test(id);

export async function uploadVoice(api, u, s, { need, now, DAY, randomToken }) {
  need(s.voice, 403, 'feature_off');
  need(u.plus_until > now(), 403, 'plus_only');
  const type = (api.req.headers.get('Content-Type') || '').split(';')[0].trim();
  need(type in MAGIC, 415, 'bad_voice');
  const cap = Math.min(60, Math.max(5, s.voiceSeconds | 0));
  const secs = Number(api.req.headers.get('X-Seconds'));
  need(Number.isFinite(secs) && secs > 0 && secs <= cap + 1, 400, 'too_long');
  need(Number(api.req.headers.get('Content-Length') || 0) <= voiceMax(cap), 413, 'too_large');
  const data = new Uint8Array(await api.req.arrayBuffer());
  need(data.length > 64 && data.length <= voiceMax(cap), 413, 'too_large'); need(MAGIC[type](data), 415, 'bad_voice');
  await api.limit('voice', u.id, 40, DAY);
  const id = randomToken().slice(0, 22);
  await api.env.PICS.prepare('INSERT INTO voices VALUES(?,?,?,?,?,?,0)').bind(id, u.id, type, data, Math.round(Math.min(secs, cap)), now()).run();
  return { voice: id, url: voiceUrl(id), secs: Math.round(Math.min(secs, cap)) };
}
// Attached once, by the person who recorded it. Returns its length.
export async function claimVoice(env, uid, id, need) {
  need(validVoiceId(id), 400, 'bad_voice');
  const r = await env.PICS.prepare('UPDATE voices SET used=1 WHERE id=? AND uid=? AND used=0 RETURNING secs').bind(id, uid).first();
  need(r, 400, 'bad_voice'); return r.secs;
}
export async function dropVoices(env, ids) {
  const list = ids.filter(validVoiceId);
  for (let i = 0; i < list.length; i += 50) { const part = list.slice(i, i + 50); await env.PICS.prepare(`DELETE FROM voices WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).run(); }
}
export const dropAllVoices = (env, uid) => env.PICS.prepare('DELETE FROM voices WHERE uid=?').bind(uid).run();
export const dropUnusedVoices = (env, before) => env.PICS.prepare('DELETE FROM voices WHERE used=0 AND created<?').bind(before).run();
export async function serveVoice(env, id, headers) {
  const v = await env.PICS.prepare('SELECT uid,type,data FROM voices WHERE id=? AND used=1').bind(id).first();
  const ok = v && await env.DB.prepare("SELECT 1 FROM users WHERE id=? AND status='active'").bind(v.uid).first();
  if (!ok) return new Response('not found', { status: 404, headers: { ...headers, 'Cache-Control': 'no-store' } });
  return new Response(new Uint8Array(v.data), { headers: { ...headers, 'Content-Type': v.type, 'Cache-Control': 'public, max-age=86400', 'Content-Security-Policy': "default-src 'none'", 'Cross-Origin-Resource-Policy': 'cross-origin', 'Accept-Ranges': 'none' } });
}
