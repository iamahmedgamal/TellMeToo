// Draws the picture people post to a story. Same poster as the page itself.
import { WORD, BUBBLE, CORNER, QMARK, QDOT, QW } from './brand.mjs';
import { T, lastConfig } from './lib.mjs';
export const COLORS = { yellow: '#FFC815', red: '#FF6B4A', green: '#2DBE7E', blue: '#7DB2FF', pink: '#FF9DC5' };
const W = 1080, H = 1920;
// Story looks: the page's own poster, a night one, and a white page with a coloured frame.
export const LOOKS = ['poster', 'night', 'frame'];
export const storyLook = () => lastConfig?.storyTemplates === false ? 'poster' : LOOKS.includes(localStorage.getItem('story')) ? localStorage.getItem('story') : 'poster';
export const setStoryLook = v => localStorage.setItem('story', v);
const palette = (look, c) => look === 'night' ? { bg: '#000', ink: c, paper: c, text: '#000', mark: c, markQ: '#000' }
  : look === 'frame' ? { bg: '#fff', ink: '#000', paper: c, text: '#000', mark: '#000', markQ: c, frame: c }
  : { bg: c, ink: '#000', paper: '#fff', text: '#000', mark: '#000', markQ: c };

function wrap(c, text, width) {
  const out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (c.measureText(next).width <= width) { line = next; continue; }
      if (line) out.push(line);
      line = word;
      while (c.measureText(line).width > width) { let n = [...line].length; while (c.measureText([...line].slice(0, n).join('')).width > width) n--; out.push([...line].slice(0, n).join('')); line = [...line].slice(n).join(''); }
    }
    out.push(line);
  }
  return out;
}
function fit(c, text, font, width, height, max, min, lead) {
  for (let size = max; ; size -= 4) { c.font = font.replace('$', size); const lines = wrap(c, text, width); if (lines.length * size * lead <= height || size <= min) return { lines, size, height: lines.length * size * lead }; }
}
const rtl = s => /[\u0590-\u08ff]/.test(s);
function block(c, { lines, size }, x, y, width, lead) {
  const right = rtl(lines.join('')); c.direction = right ? 'rtl' : 'ltr'; c.textAlign = right ? 'right' : 'left'; c.textBaseline = 'alphabetic';
  lines.forEach((l, i) => c.fillText(l, right ? x + width : x, y + size * lead * i + size));
}

// An answer is a small conversation: what arrived, what you said back over it, and how to send your own.
function slip(c, x, y, w, h, fill, fold) {
  const f = 80;
  c.fillStyle = fill; c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h); c.lineTo(x + f, y + h); c.lineTo(x, y + h - f); c.fill();
  c.fillStyle = fold; c.beginPath(); c.moveTo(x, y + h - f); c.lineTo(x + f, y + h - f); c.lineTo(x + f, y + h); c.fill();
}
function conversation(c, k, look, { title, note, img, url }) {
  const pad = 90, inner = W - pad * 2, top = 230, room = 1220;
  const q = fit(c, title, '$px Lalezar, "IBM Plex Sans Arabic"', inner - 140, img ? 260 : 440, img ? 76 : 104, 40, 1.18);
  const body = note && fit(c, note, '600 $px "IBM Plex Sans Arabic"', inner - 210, img ? 210 : 520, img ? 56 : 78, 32, 1.45);
  const qh = 60 + 40 + 24 + q.height + 70;
  const spare = room - qh - (body?.height || 0) - 170;
  const ph = img ? Math.min(img.height * (inner - 210) / img.width, spare) : 0, iw = img ? img.width * ph / img.height : 0;
  const rh = 80 + (body?.height || 0) + (img ? ph + (body ? 36 : 0) : 0) + 90;
  const y = top + Math.max(0, (room - qh - rh + 30) / 2);
  const paper = look === 'poster' ? '#fff' : k.paper, dark = look === 'night' ? '#fff' : '#000', onBlock = look === 'night' ? '#000' : '#fff';
  slip(c, pad, y, inner, qh, paper, look === 'night' ? '#fff' : '#000');
  c.fillStyle = '#000'; c.globalAlpha = .55; c.font = '600 36px "IBM Plex Sans Arabic"';
  block(c, { lines: [T('وصلني', 'Sent to me')], size: 36 }, pad + 70, y + 54, inner - 140, 1); c.globalAlpha = 1;
  c.font = `${q.size}px Lalezar, "IBM Plex Sans Arabic"`; block(c, q, pad + 70, y + 124, inner - 140, 1.18);
  const ry = y + qh - 30, rx = pad + 70, rw = inner - 70;
  slip(c, rx, ry, rw, rh, dark, look === 'night' ? k.ink : look === 'frame' ? k.paper : k.bg);
  c.fillStyle = onBlock;
  if (body) { c.font = `600 ${body.size}px "IBM Plex Sans Arabic"`; block(c, body, rx + 70, ry + 70, rw - 140, 1.45); }
  if (img) c.drawImage(img, rx + 70 + (rw - 140 - iw) / 2, ry + 80 + (body ? body.height + 36 : 0), iw, ph);
  // The way in for whoever sees the story.
  c.textAlign = 'center'; c.fillStyle = k.ink; c.font = '62px Lalezar, "IBM Plex Sans Arabic"';
  c.direction = rtl(T('ا', 'a')) ? 'rtl' : 'ltr'; c.fillText(T('ابعتلي إنت كمان من غير اسمك', 'Send me one too, no name needed'), W / 2, H - 420);
  if (!url) return;
  c.direction = 'ltr'; let s = 48; do c.font = `600 ${s -= 2}px "IBM Plex Sans Arabic"`; while (c.measureText(url).width > inner - 120);
  const pw = c.measureText(url).width + 100;
  c.fillStyle = paper; c.beginPath(); c.roundRect((W - pw) / 2, H - 382, pw, 100, 50); c.fill();
  c.fillStyle = '#000'; c.fillText(url, W / 2, H - 315);
}

export async function drawCard({ theme, title, note, url, pic, answer, look = storyLook() }) {
  await Promise.all([document.fonts.load('80px Lalezar', 'أA'), document.fonts.load('600 40px "IBM Plex Sans Arabic"', 'أA'), document.fonts.load('400 40px "IBM Plex Sans Arabic"', 'أA')]);
  // The reply picture, if any. It is on our own site, so the canvas stays exportable.
  let img = null;
  if (pic) try { img = await createImageBitmap(await (await fetch(pic)).blob()); } catch {}
  const el = document.createElement('canvas'); el.width = W; el.height = H; const k = palette(look, COLORS[theme] || COLORS.yellow), c = el.getContext('2d'), ink = k.ink, pad = 90, inner = W - pad * 2;
  c.fillStyle = k.bg; c.fillRect(0, 0, W, H);
  if (k.frame) { c.strokeStyle = k.frame; c.lineWidth = 56; c.strokeRect(28, 28, W - 56, H - 56); }
  c.fillStyle = ink;
  if (answer) conversation(c, k, look, { title, note, img, url });
  else {
  const reply = note || img;
  // Short words get big type; the space is the poster's, not empty margin.
  const head = fit(c, title, '$px Lalezar, "IBM Plex Sans Arabic"', inner, reply ? (img ? 380 : 520) : 720, reply ? 150 : 168, 56, 1.12);
  const body = note && fit(c, note, '600 $px "IBM Plex Sans Arabic"', inner - 140, img ? 300 : 640, img ? 72 : 96, 34, 1.4);
  const pw = inner - 140, ph = img ? Math.min(img.height * pw / img.width, (note ? 760 : 980) - (body?.height || 0)) : 0, iw = img ? Math.min(pw, img.width * ph / img.height) : 0;
  const paper = reply ? (body ? body.height : 0) + (img ? ph + (body ? 40 : 0) : 0) + (img ? 190 : 150) : 300;
  const y = Math.max(200, (H - 260 - head.height - 70 - paper) / 2);
  c.font = `${head.size}px Lalezar, "IBM Plex Sans Arabic"`; block(c, head, pad, y, inner, 1.12);
  // The slip of paper, with its folded corner.
  const top = y + head.height + 70, f = 96;
  c.fillStyle = k.paper; c.beginPath(); c.moveTo(pad, top); c.lineTo(W - pad, top); c.lineTo(W - pad, top + paper); c.lineTo(pad + f, top + paper); c.lineTo(pad, top + paper - f); c.fill();
  c.fillStyle = look === 'poster' ? ink : look === 'night' ? '#fff' : '#000'; c.beginPath(); c.moveTo(pad, top + paper - f); c.lineTo(pad + f, top + paper - f); c.lineTo(pad + f, top + paper); c.fill();
  c.fillStyle = k.text;
  if (reply) {
    if (body) { c.font = `600 ${body.size}px "IBM Plex Sans Arabic"`; block(c, body, pad + 70, top + 60, pw, 1.4); }
    if (img) { const iy = top + 60 + (body ? body.height + 40 : 0), ix = pad + 70 + (pw - iw) / 2; c.drawImage(img, ix, iy, iw, ph); c.strokeStyle = k.text; c.lineWidth = 4; c.strokeRect(ix, iy, iw, ph); }
  }
  else { c.font = '600 46px "IBM Plex Sans Arabic"'; block(c, { lines: [T('اكتبلي من غير اسمك', 'Write to me, no name needed')], size: 46 }, pad + 70, top + 62, inner - 140, 1); c.textAlign = 'center'; c.direction = 'ltr'; let s = 56; do c.font = `600 ${s -= 2}px "IBM Plex Sans Arabic"`; while (c.measureText(url).width > inner - 230); c.fillText(url, W / 2 + 20, top + 210); }
  // Where to reply, next to the logo, so the picture still leads back to the page.
  if (url && reply) { c.fillStyle = ink; c.direction = 'ltr'; c.textAlign = 'right'; let s = 44; do c.font = `600 ${s -= 2}px "IBM Plex Sans Arabic"`; while (c.measureText(url).width > inner - 470); c.fillText(url, W - pad, H - 150); }
  }
  c.fillStyle = k.mark;
  c.save(); c.translate(pad - 12, H - 220); c.fill(new Path2D(BUBBLE)); c.fillStyle = look === 'night' ? '#fff' : look === 'frame' ? (COLORS[theme] || COLORS.yellow) : '#fff'; c.fill(new Path2D(CORNER));
  c.strokeStyle = c.fillStyle = k.markQ; c.lineWidth = QW; c.lineCap = c.lineJoin = 'round'; c.stroke(new Path2D(QMARK)); c.beginPath(); c.arc(QDOT.cx, QDOT.cy, QDOT.r, 0, 7); c.fill(); c.restore();
  c.save(); c.fillStyle = ink; c.translate(pad + 92, H - 206); c.scale(.76, .76); c.fill(new Path2D(WORD)); c.restore();
  // toBlob waits for the browser to be idle, which can outlast the tap that lets us open the share sheet.
  return new Blob([Uint8Array.from(atob(el.toDataURL('image/png').split(',')[1]), ch => ch.charCodeAt(0))], { type: 'image/png' });
}

export async function shareCard(blob, text) {
  const file = new File([blob], 'tellmetoo.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], text }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tellmetoo.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return 'saved';
}
