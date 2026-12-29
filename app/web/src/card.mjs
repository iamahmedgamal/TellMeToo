// Draws the picture people post to a story. Same poster as the page itself.
import { SHEET, FOLD, WORD } from './brand.mjs';
import { T } from './lib.mjs';
export const COLORS = { yellow: '#FFC815', red: '#FF6B4A', green: '#2DBE7E', blue: '#7DB2FF', pink: '#FF9DC5' };
const W = 1080, H = 1920;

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

export async function drawCard({ theme, title, note, url }) {
  await Promise.all([document.fonts.load('80px Lalezar', 'أA'), document.fonts.load('600 40px "IBM Plex Sans Arabic"', 'أA'), document.fonts.load('400 40px "IBM Plex Sans Arabic"', 'أA')]);
  const el = document.createElement('canvas'); el.width = W; el.height = H; const c = el.getContext('2d'), ink = '#000', pad = 90, inner = W - pad * 2;
  c.fillStyle = COLORS[theme]; c.fillRect(0, 0, W, H);
  c.fillStyle = ink;
  const head = fit(c, title, '$px Lalezar, "IBM Plex Sans Arabic"', inner, note ? 460 : 720, note ? 116 : 168, 56, 1.12);
  const body = note && fit(c, note, '400 $px "IBM Plex Sans Arabic"', inner - 140, 640, 64, 34, 1.5);
  const paper = note ? body.height + 190 : 300, y = Math.max(250, (H - 300 - head.height - 70 - paper) / 2);
  c.font = `${head.size}px Lalezar, "IBM Plex Sans Arabic"`; block(c, head, pad, y, inner, 1.12);
  // The slip of paper, with its folded corner.
  const top = y + head.height + 70, f = 96;
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(pad, top); c.lineTo(W - pad, top); c.lineTo(W - pad, top + paper); c.lineTo(pad + f, top + paper); c.lineTo(pad, top + paper - f); c.fill();
  c.fillStyle = ink; c.beginPath(); c.moveTo(pad, top + paper - f); c.lineTo(pad + f, top + paper - f); c.lineTo(pad + f, top + paper); c.fill();
  if (note) { c.font = `400 ${body.size}px "IBM Plex Sans Arabic"`; block(c, body, pad + 70, top + 60, inner - 140, 1.5); }
  else { c.font = '600 46px "IBM Plex Sans Arabic"'; block(c, { lines: [T('اكتبلي من غير اسمك', 'Write to me, no name needed')], size: 46 }, pad + 70, top + 62, inner - 140, 1); c.textAlign = 'center'; c.direction = 'ltr'; let s = 56; do c.font = `600 ${s -= 2}px "IBM Plex Sans Arabic"`; while (c.measureText(url).width > inner - 230); c.fillText(url, W / 2 + 20, top + 210); }
  c.save(); c.translate(pad - 12, H - 220); c.fill(new Path2D(SHEET)); c.fillStyle = '#fff'; c.fill(new Path2D(FOLD)); c.restore();
  c.save(); c.fillStyle = ink; c.translate(pad + 92, H - 206); c.scale(.76, .76); c.fill(new Path2D(WORD)); c.restore();
  // toBlob waits for the browser to be idle, which can outlast the tap that lets us open the share sheet.
  return new Blob([Uint8Array.from(atob(el.toDataURL('image/png').split(',')[1]), ch => ch.charCodeAt(0))], { type: 'image/png' });
}

export async function shareCard(blob, text) {
  const file = new File([blob], 'tellmetoo.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], text }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tellmetoo.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return 'saved';
}
