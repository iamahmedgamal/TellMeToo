// Draws the Google Play pictures: icon, feature graphic and the phone screenshots.
// Run from app/ after `npm run build`: node play/make.cjs <folder of CI screenshots> <output folder>
// One idea runs through them: the folded note. Real screens sit in a phone, and real lines from the app lie on top as paper slips.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [shots, out] = process.argv.slice(2);
const root = path.join(__dirname, '..');
const brand = fs.readFileSync(path.join(root, 'web/src/brand.mjs'), 'utf8');
const get = k => brand.match(new RegExp(`${k} = '([^']+)'`))[1];
const mark = (ink = '#000', q = '#FFC815') => `<path fill="${ink}" d="${get('BUBBLE')}"/><path fill="#fff" d="${get('CORNER')}"/><path d="${get('QMARK')}" fill="none" stroke="${q}" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="58.5" r="4.6" fill="${q}"/>`;
const logo = (h, ink = '#000', q) => `<svg height="${h}" viewBox="0 0 546 100">${mark(ink, q)}<path fill="${ink}" d="${get('WORD')}" transform="translate(104 4)"/></svg>`;
const assets = path.join(root, 'dist/assets');
const font = (family, part, weight) => { const f = fs.readdirSync(assets).find(n => n.startsWith(part) && n.endsWith('.woff2')); return `@font-face{font-family:${family};font-weight:${weight};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(assets, f)).toString('base64')})}`; };
const css = [font('L', 'lalezar-arabic-400', 400), font('L', 'lalezar-latin-400', 400), font('P', 'ibm-plex-sans-arabic-arabic-600', 600), font('P', 'ibm-plex-sans-arabic-latin-600', 600)].join('') + `
body{margin:0;font-family:P,sans-serif;overflow:hidden;position:relative}
h1{position:absolute;right:76px;left:76px;top:84px;margin:0;font:400 124px/1.22 L,sans-serif;text-align:right}
.sub{position:absolute;right:80px;left:80px;font-size:42px;line-height:1.5;text-align:right}
.phone{position:absolute;background:#000;border-radius:92px;padding:18px;box-shadow:-26px 30px 0 rgba(0,0,0,.2)}
.screen{border-radius:76px;overflow:hidden;background:#fff;position:relative;height:100%}
.bar{height:66px;display:flex;justify-content:space-between;align-items:center;padding:0 48px;font:600 27px P;direction:ltr}
.cam{position:absolute;top:20px;left:50%;width:30px;height:30px;margin-left:-15px;border-radius:50%;background:#000}
.screen img{display:block;width:100%}
.note{position:absolute;padding:34px 42px 40px 42px;font-size:40px;line-height:1.55;color:#000;text-align:right;filter:drop-shadow(-14px 18px 0 rgba(0,0,0,.22))}
.note>i{position:absolute;inset:0;z-index:-1;clip-path:polygon(0 0,100% 0,100% 100%,58px 100%,0 calc(100% - 58px))}
.note>b{position:absolute;left:0;bottom:0;width:58px;height:58px;clip-path:polygon(0 0,100% 0,100% 100%)}
.note small{display:block;font-size:27px;opacity:.62}`;
const img = n => { const d = fs.readFileSync(path.join(shots, n + '.png')); return { src: 'data:image/png;base64,' + d.toString('base64'), w: d.readUInt32BE(16), h: d.readUInt32BE(20) }; };
// A phone holding one screen. `cut` drops pixels from the top of the picture, so the part that matters shows.
const phone = (name, { x, y, w = 800, h = 1600, cut = 0, tilt = 0, dark = false }) => { const s = img(name), k = (w - 36) / s.w;
  return `<div class="phone" style="left:${x}px;top:${y}px;width:${w - 36}px;height:${h}px;transform:rotate(${tilt}deg)"><div class="screen" data-dark="${dark ? 1 : ''}">
    <div class="bar"><span>9:41</span><span><svg width="92" height="24" viewBox="0 0 92 24" fill="currentColor"><path d="M0 18h5v6H0zM8 13h5v11H8zM16 8h5v16h-5zM24 3h5v21h-5z"/><path d="M38 9q11-10 22 0l-11 13z"/><rect x="68" y="6" width="22" height="13" rx="3"/></svg></span></div><span class="cam"></span>
    <div style="height:${h - 66}px;overflow:hidden"><img src="${s.src}" style="margin-top:-${cut * k}px"></div></div></div>`; };
const note = (text, { x, y, w, tilt = 0, paper = '#fff', fold = '#000', who = '' }) => `<div class="note" style="left:${x}px;top:${y}px;width:${w - 84}px;transform:rotate(${tilt}deg);isolation:isolate">
  <i style="background:${paper}"></i><b style="background:${fold}"></b>${who ? `<small>${who}</small>` : ''}${text}</div>`;
const head = (title, sub, { ink = '#000', subTop = 400 } = {}) => `<h1 style="color:${ink}">${title}</h1><p class="sub" style="color:${ink};top:${subTop}px;margin:0">${sub}</p>`;
const Y = '#FFC815', P = '#FF9EC4', B = '#7DB1FF', G = '#2DC07F', R = '#FF6B4A', K = '#000', W = '#fff';

const panels = [
  [Y, head('اعرف اللي في<br>بال الناس', 'رسايل بتوصلك من غير اسم، وإنت تقرر ترد ولا لأ') +
    phone('2-inbox', { x: 190, y: 560, cut: 1010 }) +
    note('ضحكتك هي اللي بتفرق في يومي', { x: 46, y: 1480, w: 640, tilt: -4, who: 'رسالة من مجهول' }) +
    note('إنت أحن واحد لما حد يقع', { x: 450, y: 1700, w: 580, tilt: 3, paper: K, fold: W, who: '<span style="color:#fff">رسالة من مجهول</span>' }).replace('text-align:right', '').replace('class="note" style="', 'class="note" style="color:#fff;')],
  [K, head('ابعت من<br>غير اسمك', 'ومن غير ما تعمل حساب', { ink: Y }) +
    phone('2e-ask', { x: 140, y: 560, cut: 760 }) +
    note('اسمك مش هيظهر', { x: 60, y: 1745, w: 470, tilt: -5, paper: Y, fold: W })],
  [P, head('رد بالطريقة<br>اللي تعجبك', 'رد خاص، أو انشره على صفحتك، ومعاه صورة') +
    phone('3-message', { x: 140, y: 645 })],
  [B, head('لينكك في<br>الستوري', 'صورة جاهزة بلينك صفحتك في ضغطة') +
    ['8b-story-blue', '8-story'].map((n, i) => `<img src="${img(n).src}" style="position:absolute;width:590px;top:${i ? 640 : 590}px;left:${i ? 90 : 420}px;transform:rotate(${i ? -6 : 7}deg);border:14px solid #000;border-radius:40px;box-shadow:-26px 30px 0 rgba(0,0,0,.2)">`).join('')],
  [G, head('مش عارف<br>تسأل إيه؟', 'أسئلة وكروت جاهزة تخلّي الناس تكتب') +
    phone('2i-games', { x: 140, y: 560 })],
  [R, head('تابع أصحابك', 'شوف ردودهم، واعمل لايك، وشارك', { subTop: 260 }) +
    phone('2a-home', { x: 140, y: 430, h: 1700, cut: 1180 })],
  [W, head('صفحة شبهك<br>بلينك واحد', 'صورتك ولونك ونبذة عنك') +
    `<div style="position:absolute;left:0;right:0;top:1100px;bottom:0;background:${Y}"></div>` + phone('2c-profile', { x: 140, y: 560 })],
  [Y, head('فاتح<br>أو غامق', 'زي ما عينك ترتاح') +
    phone('2a-home', { x: 400, y: 640, w: 640, h: 1400, cut: 1180, tilt: 4 }) + phone('6b-profile-dark', { x: 40, y: 760, w: 640, h: 1400, tilt: -4, dark: true })],
];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const draw = async (w, h, bg, body, file, alpha = false) => { const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.setContent(`<!doctype html><html dir="rtl"><style>${css}</style><body style="width:${w}px;height:${h}px;background:${bg}">${body}</body></html>`, { waitUntil: 'load' });
    // The status bar takes the colour of the screen under it.
    await p.evaluate(async () => { await document.fonts.ready; for (const s of document.querySelectorAll('.screen')) { const i = s.querySelector('img'); await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d');
      const top = Math.max(0, -parseFloat(i.style.marginTop || 0)) * i.naturalWidth / i.width; g.drawImage(i, 4, top + 2, 1, 1, 0, 0, 1, 1); const [r, gr, bl] = g.getImageData(0, 0, 1, 1).data;
      const bar = s.querySelector('.bar'); bar.style.background = `rgb(${r},${gr},${bl})`; bar.style.color = r * .3 + gr * .6 + bl * .1 < 110 ? '#fff' : '#000'; } });
    await p.screenshot({ path: path.join(out, file), omitBackground: alpha }); await p.close(); };
  for (const [i, [bg, body]] of panels.entries()) await draw(1080, 1920, bg, body, `screenshot-${i + 1}.png`);
  const slip = (t, x, y, tilt, paper, fold, ink = K) => `<div class="note" style="left:${x}px;top:${y}px;width:300px;font-size:27px;padding:22px 26px 28px;color:${ink};transform:rotate(${tilt}deg);isolation:isolate"><i style="background:${paper}"></i><b style="background:${fold};width:42px;height:42px"></b>${t}</div>`;
  await draw(1024, 500, Y, slip('إنت لسه بتكتب شعر؟', 34, 66, -7, W, K) + slip('ضحكتك بتفرق في اليوم', 74, 208, 4, K, W, W) + slip('بصراحة إنت أحن واحد', 40, 350, -3, W, K) +
    `<div style="position:absolute;right:66px;top:118px;text-align:right">${logo(84)}<div style="font:400 66px/1.3 L;margin-top:38px">قولّي اللي في بالك</div><div style="font:600 30px P;margin-top:6px">رسائل بدون اسم</div></div>`, 'feature-graphic.png');
  await draw(512, 512, 'transparent', `<svg width="512" height="512" viewBox="0 0 100 100"><path fill="#FFC815" d="M0 0h100v100H0z"/><g transform="translate(10 11) scale(.8)">${mark()}</g></svg>`, 'icon-512.png', true);
  await b.close();
})();
