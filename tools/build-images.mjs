/* Redraws og.png (the picture shown when the site is shared) and the app icons: node tools/build-images.mjs
   Needs Playwright, and the site served at the address given as the first argument, e.g. http://localhost:8000/ */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('..', import.meta.url).pathname, site = process.argv[2] || 'http://localhost:8000/';
const browser = await chromium.launch();

const og = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await og.goto(site + 'robots.txt');
await og.setContent(`<!DOCTYPE html><style>
  *{box-sizing:border-box;margin:0} body{width:1200px;height:630px;background:#46494e;color:#f1f2f0;font-family:"Patrick",sans-serif;position:relative;overflow:hidden}
  .left{position:absolute;left:72px;top:150px;width:440px}
  h1{font:400 104px/1 "Permanent Marker";color:#fff;transform:rotate(-3deg);transform-origin:left}
  p{font:600 33px/1.35 Inter,system-ui,sans-serif;margin-top:44px;color:#e4e6e8} .url{font-size:25px;color:#b7bbc0;margin-top:30px;font-weight:500}
  .board{position:absolute;left:566px;top:92px;width:566px;height:430px;background:linear-gradient(160deg,#fff,#eef0ee);border:12px solid #c7cbd0;border-radius:10px;transform:perspective(1500px) rotateY(-14deg) rotateX(5deg) rotate(4deg);box-shadow:-20px 34px 60px rgba(0,0,0,.45),0 0 0 2px #9fa5ab}
  .board span{position:absolute;white-space:nowrap;line-height:1}
</style><div class="left"><h1>fansign</h1><p>Write every fan’s name on the board in your photo.</p><p class="url">Free. No upload.</p></div>
<div class="board">
 <span style="left:38px;top:26px;font:400 104px 'Permanent Marker';color:#1f3fbf;transform:rotate(-3deg)">Mika ♥</span>
 <span style="left:60px;top:172px;font:400 88px Yusei;color:#1b1b2a;transform:rotate(2deg)">しいな</span>
 <span style="left:336px;top:182px;font:400 104px Nanum;color:#c4232f;transform:rotate(-4deg)">지민</span>
 <span style="left:44px;top:296px;font:700 78px Amatic;color:#18774a;transform:rotate(-2deg)">To Ana, thank you!</span>
</div>`);
await og.evaluate(async () => {
  const table = async (s) => (await fetch(`/fonts/ranges-${s}.json`)).json();
  const add = (n, u, r) => document.fonts.add(new FontFace(n, `url(${u})`, r ? { unicodeRange: r.split(',').map((x) => 'U+' + x).join(',') } : {}));
  add('Permanent Marker', '/fonts/permanent-marker/latin.woff2'); add('Amatic', '/fonts/amatic-sc/latin-700.woff2');
  for (const [k, r] of Object.entries(await table('ja'))) if (/^\d+$/.test(k)) add('Yusei', `/fonts/yusei-magic/${k}.woff2`, r);
  for (const [k, r] of Object.entries(await table('ko'))) if (/^\d+$/.test(k)) add('Nanum', `/fonts/nanum-pen-script/${k}.woff2`, r);
  for (const [k, r] of Object.entries(await table('ja'))) if (/^\d+$/.test(k)) add('Permanent Marker', `/fonts/yomogi/${k}.woff2`, r.split(',').filter((x) => parseInt(x, 16) > 0x2000).join(',') || '2665');
  document.body.offsetWidth; await new Promise((r) => setTimeout(r, 300)); await document.fonts.ready;
});
await og.waitForTimeout(400);
await og.screenshot({ path: root + 'og.png' });

const svg = readFileSync(root + 'favicon.svg', 'utf8');
for (const [file, size, art] of [['icon-192.png', 192, svg], ['icon-512.png', 512, svg], ['icon-maskable.png', 512, svg.replaceAll('rx="15"', '')]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>*{margin:0}body{overflow:hidden;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${art}`);
  await page.screenshot({ path: root + file, omitBackground: true });
  await page.close();
}
await browser.close();
