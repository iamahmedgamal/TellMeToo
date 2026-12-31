// Draws the app icons from the mark in web/src/brand.mjs. Run: node scripts/icons.cjs (uses the preinstalled Playwright).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../web/src/brand.mjs'), 'utf8');
const get = k => src.match(new RegExp(`${k} = '([^']+)'`))[1];
const BUBBLE = get('BUBBLE'), CORNER = get('CORNER'), QMARK = get('QMARK'), WORD = get('WORD');
const mark = (ink = '#000', q = '#FFC815') => `<path fill="${ink}" d="${BUBBLE}"/><path fill="#fff" d="${CORNER}"/><path d="${QMARK}" fill="none" stroke="${q}" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="58.5" r="4.6" fill="${q}"/>`;
const icon = (scale, bg = '#FFC815') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="${bg}" d="M0 0h100v100H0z"/><g transform="translate(${50 - 50 * scale} ${50 - 50 * scale + 1}) scale(${scale})">${mark()}</g></svg>`;
const pub = path.join(__dirname, '../web/public');
fs.writeFileSync(path.join(pub, 'icon.svg'), icon(0.8));
(async () => {
  const b = await chromium.launch();
  const shot = async (svg, size, file, transparent = false) => { const p = await b.newPage({ viewport: { width: size, height: size } }); await p.setContent(`<body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`); await p.screenshot({ path: file, omitBackground: transparent }); await p.close(); };
  await shot(icon(0.8), 192, path.join(pub, 'icon-192.png'));
  await shot(icon(0.8), 512, path.join(pub, 'icon-512.png'));
  await shot(icon(0.62), 512, path.join(pub, 'icon-maskable.png'));
  // The small monochrome badge Android shows in the status bar: white bubble, the question cut out.
  await shot(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><mask id="m"><rect width="100" height="100" fill="#fff"/><path d="${QMARK}" fill="none" stroke="#000" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="58.5" r="4.6" fill="#000"/></mask><path fill="#fff" mask="url(#m)" d="${BUBBLE}"/></svg>`, 96, path.join(pub, 'badge.png'), true);
  // Link preview.
  const og = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await og.setContent(`<body style="margin:0;background:#FFC815;display:grid;place-items:center;height:630px"><svg width="900" height="${900 * 100 / 546}" viewBox="0 0 546 100">${mark('#000', '#FFC815')}<path d="${WORD}" transform="translate(104 4)"/></svg></body>`);
  await og.screenshot({ path: path.join(pub, 'og.png') }); await b.close();
})();
