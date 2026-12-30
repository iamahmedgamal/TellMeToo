// Draws the Google Play pictures: icon, feature graphic and framed phone screenshots.
// Run from app/ after `npm run build`: node play/make.cjs <folder of CI screenshots> <output folder>
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [shots, out] = process.argv.slice(2);
const root = path.join(__dirname, '..');
const brand = fs.readFileSync(path.join(root, 'web/src/brand.mjs'), 'utf8');
const get = k => brand.match(new RegExp(`${k} = '([^']+)'`))[1];
const mark = `<path d="${get('BUBBLE')}"/><path fill="#fff" d="${get('CORNER')}"/><path d="${get('QMARK')}" fill="none" stroke="#FFC815" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="58.5" r="4.6" fill="#FFC815"/>`;
const logo = h => `<svg height="${h}" viewBox="0 0 546 100">${mark}<path d="${get('WORD')}" transform="translate(104 4)"/></svg>`;
const assets = path.join(root, 'dist/assets');
const font = (family, part, weight) => { const f = fs.readdirSync(assets).find(n => n.startsWith(part) && n.endsWith('.woff2')); return `@font-face{font-family:${family};font-weight:${weight};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(assets, f)).toString('base64')})}`; };
const css = [font('L', 'lalezar-arabic-400', 400), font('L', 'lalezar-latin-400', 400), font('P', 'ibm-plex-sans-arabic-arabic-600', 600), font('P', 'ibm-plex-sans-arabic-latin-600', 600)].join('') +
  'body{margin:0;color:#000;font-family:P,sans-serif;overflow:hidden}h1{font-family:L,sans-serif;font-weight:400;margin:0;line-height:1.3}p{margin:0}';
// [screenshot, background, headline, line under it, pixels to cut from the top]
const screens = [
  ['2e-ask', '#FFC815', 'ابعت من غير اسم', 'ومن غير ما تعمل حساب', 0],
  ['2-inbox', '#FFC815', 'كل رسايلك في مكان واحد', 'فلترها وحط نجمة على اللي يهمك', 230],
  ['3-message', '#FF9EC4', 'رد زي ما تحب', 'بالكلام أو بالصورة، خاص أو قدام الكل', 0],
  ['8-story', '#7DB1FF', 'حط لينكك في الستوري', 'بصورة جاهزة في ضغطة', 0],
  ['2i-games', '#2DC07F', 'اختار سؤالك', 'كروت جاهزة أو اكتب سؤالك إنت', 0],
  ['2a-home', '#FFC815', 'تابع أصحابك', 'وشوف ردودهم أول بأول', 0],
  ['2b-explore', '#FF6B4A', 'استكشف', 'أشهر الردود وناس جديدة', 0],
  ['2c-profile', '#FF9EC4', 'صفحة شبهك', 'صورة ولون ونبذة عنك', 0],
];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const draw = async (w, h, body, file, alpha = false) => { const p = await b.newPage({ viewport: { width: w, height: h } }); await p.setContent(`<!doctype html><html dir="rtl"><style>${css}</style><body style="width:${w}px;height:${h}px">${body}</body></html>`, { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: path.join(out, file), omitBackground: alpha }); await p.close(); };
  for (const [i, [name, bg, head, sub, cut]] of screens.entries()) {
    const data = fs.readFileSync(path.join(shots, name + '.png')), W = data.readUInt32BE(16), H = data.readUInt32BE(20), width = 760, k = width / W;
    await draw(1080, 1920, `<div style="height:1920px;background:${bg};display:flex;flex-direction:column;align-items:center">
      <h1 style="font-size:88px;margin-top:80px">${head}</h1><p style="font-size:38px;margin-top:6px">${sub}</p>
      <div style="margin-top:64px;width:${width}px;height:${Math.min((H - cut) * k, 1520)}px;overflow:hidden;border:12px solid #000;border-radius:52px;background:#fff">
        <img src="data:image/png;base64,${data.toString('base64')}" style="display:block;width:${width}px;margin-top:-${cut * k}px"></div></div>`, `screenshot-${i + 1}.png`);
  }
  await draw(1024, 500, `<div dir="ltr" style="height:500px;background:#FFC815;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:36px">${logo(104)}<h1 dir="rtl" style="font-size:58px">قولّي اللي في بالك بصراحة</h1><i style="position:absolute;left:0;bottom:0;border-bottom:90px solid #000;border-right:90px solid transparent"></i></div>`, 'feature-graphic.png');
  await draw(512, 512, `<svg width="512" height="512" viewBox="0 0 100 100"><path fill="#FFC815" d="M0 0h100v100H0z"/><g transform="translate(10 11) scale(.8)">${mark}</g></svg>`, 'icon-512.png', true);
  await b.close();
})();
