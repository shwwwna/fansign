// Uses the app like a person would. Needs Playwright: node tests/browser.mjs [filter]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try { const b = await readFile(join(root, path === '/' ? 'index.html' : path)); res.writeHead(200, { 'content-type': TYPES[extname(path) || '.html'] || 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const URL_ = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
const out = mkdtempSync(join(tmpdir(), 'fansign-'));
const photo = (n) => join(root, `samples/sample-${n}.jpg`);

const tests = [];
const test = (name, run, options) => tests.push({ name, run, options });
const names = (p) => p.evaluate(() => __fansign.names);
const settled = (p) => p.evaluate(() => new Promise((r) => setTimeout(() => requestAnimationFrame(r), 450)));
const pixels = (p) => p.evaluate(() => { const v = document.getElementById('view'); return v.toDataURL().length + ':' + v.toDataURL().slice(-4000); });
// share of dark pixels in the middle of the board of the exported photo
const ink = (p, k = 0) => p.evaluate(async (k) => {
  const c = await __fansign.exportCanvas(k), q = __fansign.cur.quad, x = q.map((a) => a[0]), y = q.map((a) => a[1]);
  const x0 = Math.min(...x), y0 = Math.min(...y), w = Math.max(...x) - x0, h = Math.max(...y) - y0;
  const d = c.getContext('2d').getImageData(x0 + w * 0.3, y0 + h * 0.3, w * 0.4, h * 0.4).data;
  let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 300) dark++;
  return dark / (d.length / 4);
}, k);
const upload = async (p, files) => { const had = await p.evaluate(() => __fansign.photos.filter((x) => !x.sample).length); await p.setInputFiles('#file', files); await p.waitForFunction((n) => __fansign.photos.filter((x) => !x.sample).length >= n, had + [].concat(files).length); };
// a photo drawn in the page: a board of one colour on a wall
const drawn = (p, board, w = 900, h = 700) => p.evaluate(async ([board, w, h]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = '#9a8f7c'; g.fillRect(0, 0, w, h); g.fillStyle = board; g.fillRect(w * 0.2, h * 0.25, w * 0.6, h * 0.5);
  return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer())];
}, [board, w, h]);

test('first draw uses the chosen handwriting', async (p) => {
  const a = await pixels(p);
  await p.click('#nextName'); await settled(p); assert.notEqual(await pixels(p), a);
  await p.click('#prevName'); await settled(p); assert.equal(await pixels(p), a, 'same picture as after coming back to the name');
});
test('first visit stays small', async (p, { bytes }) => {
  assert.ok(bytes.total < 1.2e6, `${(bytes.total / 1e6).toFixed(2)} MB`);
});
test('uploads replace the samples and the board is found', async (p) => {
  await upload(p, [photo(1), photo(2)]);
  const r = await p.evaluate(() => __fansign.photos.map((x) => ({ s: x.sample, d: x.detected, q: x.quad.map(([a, b]) => [a / x.w, b / x.h]) })));
  assert.deepEqual(r.map((x) => [x.s, x.d]), [[false, true], [false, true]]);
  assert.ok(r[1].q.some(([x, y]) => Math.hypot(x - 0.452, y - 0.328) < 0.01), 'corner of sample 2');
  assert.equal(await p.isVisible('#sampleBar'), false);
});
test('photo choices survive typing, sorting and undo', async (p) => {
  await p.fill('#names', 'Mika\nAoi\nZed'); await settled(p);
  await p.selectOption('.nameRow:nth-child(1) select', '1'); await settled(p);
  const of = () => p.evaluate(() => Object.fromEntries(__fansign.names.map((n, i) => [n, document.querySelectorAll('.nameRow select')[i].value])));
  assert.equal((await of()).Mika, '1');
  await p.fill('#names', 'New\nMika\nAoi\nZed'); assert.equal((await of()).Mika, '1', 'after inserting a name above');
  await settled(p); await p.click('#sortNames'); assert.deepEqual(await names(p), ['Aoi', 'Mika', 'New', 'Zed']); assert.equal((await of()).Mika, '1', 'after sorting');
  await settled(p); await p.click('#clearNames'); assert.deepEqual(await names(p), []);
  await p.click('#toastAction'); assert.deepEqual(await names(p), ['Aoi', 'Mika', 'New', 'Zed']); assert.equal((await of()).Mika, '1', 'after undo');
  await p.click('#undo'); assert.deepEqual(await names(p), ['New', 'Mika', 'Aoi', 'Zed']);
  await p.click('#redo'); assert.deepEqual(await names(p), ['Aoi', 'Mika', 'New', 'Zed']);
});
test('dragging a corner can be undone', async (p) => {
  const q = () => p.evaluate(() => JSON.stringify(__fansign.cur.quad)), before = await q();
  const at = await p.evaluate(() => { const v = document.getElementById('view').getBoundingClientRect(), c = __fansign.cur, f = c.frame, k = v.width / f.w; return [v.x + (c.quad[2][0] - f.x) * k, v.y + (c.quad[2][1] - f.y) * k]; });
  await p.mouse.move(...at); await p.mouse.down(); await p.mouse.move(at[0] - 40, at[1] - 30, { steps: 4 }); await p.mouse.up(); await settled(p);
  const after = await q(); assert.notEqual(after, before);
  await p.keyboard.press('Control+z'); assert.equal(await q(), before);
  await p.keyboard.press('Control+Shift+z'); assert.equal(await q(), after);
});
test('mask hides the text and can be undone', async (p) => {
  await p.fill('#size', '60'); await settled(p);
  const full = await ink(p); assert.ok(full > 0.02, `ink ${full}`);
  await p.keyboard.press('Escape'); await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('m');
  await p.fill('#maskBrush', '20');
  const b = await p.evaluate(() => { const v = document.getElementById('view').getBoundingClientRect(), c = __fansign.cur, f = c.frame, k = v.width / f.w; return c.quad.map(([x, y]) => [v.x + (x - f.x) * k, v.y + (y - f.y) * k]); });
  const mid = (i, j) => [(b[i][0] + b[j][0]) / 2, (b[i][1] + b[j][1]) / 2];
  await p.mouse.move(...mid(0, 3)); await p.mouse.down(); await p.mouse.move(...mid(1, 2), { steps: 8 }); await p.mouse.up(); await settled(p);
  const masked = await ink(p); assert.ok(masked < full / 10, `ink ${full} -> ${masked}`);
  await p.click('#undo'); assert.ok((await ink(p)) > full * 0.95);
});
test('writing goes behind fingers', async (p) => {
  await p.fill('#message', '{name}{name}\n{name}{name}\n{name}{name}'); await p.fill('#names', 'MMMM'); await p.fill('#size', '60'); await settled(p);
  // how much of the finger area the writing changed, and whether the corners still decide where fingers are looked for
  const changed = () => p.evaluate(async () => {
    const c = __fansign.cur, got = await __fansign.exportCanvas(0), h = c.hands.canvas, was = document.createElement('canvas'), m = document.createElement('canvas');
    was.width = m.width = got.width; was.height = m.height = got.height;
    was.getContext('2d').drawImage(c.img, 0, 0); m.getContext('2d').drawImage(h, 0, 0, m.width, m.height);
    const [a, b, k] = [got, was, m].map((x) => x.getContext('2d').getImageData(0, 0, x.width, x.height).data);
    let n = 0, diff = 0; for (let i = 0; i < a.length; i += 4) if (k[i + 3] > 250) { n++; if (Math.abs(a[i] - b[i]) > 8) diff++; }
    return { n, share: diff / n };
  });
  const on = await changed(); assert.ok(on.n > 2000, `finger area ${on.n}`); assert.ok(on.share < 0.001, `writing on ${on.share} of the fingers`);
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('m'); await settled(p);
  await p.click('label:has(#behind)'); const off = await changed(); assert.ok(off.share > 0.05, `without it, on ${off.share}`);
  await settled(p); await p.click('#undo'); assert.equal(await p.isChecked('#behind'), true); assert.ok((await changed()).share < 0.001);
  await p.keyboard.press('m'); await p.click('#resetQuad'); await settled(p); assert.ok(await p.evaluate(() => __fansign.cur.hands.quad === __fansign.cur.quad), 'looked again after the corners moved');
});
test('white ink shows on a black board', async (p) => {
  await upload(p, { name: 'black.png', mimeType: 'image/png', buffer: Buffer.from(await drawn(p, '#1c1c20')) });
  assert.ok(await p.evaluate(() => __fansign.cur.detected), 'black board found');
  await p.click('.sw[data-color="#ffffff"]'); await p.fill('#size', '60'); await settled(p);
  assert.ok((await ink(p)) < 0.97, 'some of the board is light now');
  const light = await p.evaluate(async () => { const c = await __fansign.exportCanvas(0), d = c.getContext('2d').getImageData(300, 250, 300, 200).data; let m = 0; for (let i = 0; i < d.length; i += 4) m = Math.max(m, d[i]); return m; });
  assert.ok(light > 220, `brightest ink ${light}`);
});
test('message goes on every board', async (p) => {
  const a = await pixels(p);
  await p.click('.chips [data-message^="To"]'); await settled(p);
  assert.notEqual(await pixels(p), a);
  await p.fill('#message', 'no name here'); assert.ok(await p.isVisible('#messageHint.warn'));
});
test('downloads: PNG at full size, JPG, and a ZIP that opens', async (p) => {
  const get = async (click) => { const [d] = await Promise.all([p.waitForEvent('download'), click()]); const f = join(out, d.suggestedFilename()); await d.saveAs(f); return f; };
  const png = await get(() => p.keyboard.press('Control+s')); assert.match(png, /01-Shiina\.png$/);
  const b = await readFile(png); assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1080, 1920]);
  await p.click('#openSave'); await p.click('label:has([value=jpg])');
  const zip = await get(() => p.click('#saveAll'));
  const list = execFileSync('unzip', ['-t', zip]).toString();
  assert.match(list, /No errors detected/); assert.equal((list.match(/\.jpg\s+OK/g) || []).length, 5); assert.match(list, /椎名|#U|\?/);
});
test('sharing, including when the browser wants a second tap', async (p) => {
  await p.addInitScript(() => {
    window.shared = [];
    navigator.canShare = () => true;
    navigator.share = async ({ files }) => { shared.push(files.map((f) => f.name + ' ' + f.type)); if (shared.length === 1) throw new DOMException('no', 'NotAllowedError'); };
  });
  await p.reload(); await p.waitForFunction(() => window.__fansign?.cur); await settled(p);
  await p.click('#openSave'); await p.click('label:has([value=jpg])'); await p.click('#shareAll');
  await p.click('#toastAction:has-text("Share now")');
  await p.waitForFunction(() => shared.length === 2);
  const got = await p.evaluate(() => shared[1]);
  assert.equal(got.length, 5); assert.equal(got[1], '02-しいな.jpg image/jpeg');
});
test('outline and file type are not undo steps', async (p) => {
  await p.click('label:has(#guides)'); await settled(p); assert.ok(await p.isDisabled('#undo'));
  await p.fill('#tilt', '5'); await settled(p); await p.click('#undo'); assert.equal(await p.inputValue('#tilt'), '0'); assert.equal(await p.isChecked('#guides'), false);
});
test('files that are not photos get an explanation', async (p) => {
  await p.setInputFiles('#file', { name: 'IMG_1.HEIC', mimeType: 'image/heic', buffer: Buffer.from('nope') });
  await p.waitForFunction(() => /HEIC/.test(document.getElementById('toastText').textContent));
  await p.setInputFiles('#fontFile', { name: 'bad.ttf', mimeType: 'font/ttf', buffer: Buffer.from('nope') });
  await p.waitForFunction(() => /font/.test(document.getElementById('toastText').textContent));
  assert.equal(await p.evaluate(() => __fansign.photos.length), 2, 'samples stay');
}, { allowErrors: true });
test('a font that fails to download is reported, then retried', async (p) => {
  await p.route('**/fonts/zeyada/**', (r) => r.abort());
  await p.click('.fontItem[data-font="Zeyada"]');
  await p.waitForFunction(() => /could not be loaded/.test(document.getElementById('toastText').textContent));
  await p.unroute('**/fonts/zeyada/**');
  const before = await pixels(p);
  await p.click('#toastAction'); await settled(p); assert.notEqual(await pixels(p), before, 'the retry draws in Zeyada');
}, { allowErrors: true });
test('settings and names come back after a reload', async (p) => {
  await p.fill('#names', 'Rei'); await p.click('.sw[data-color="#c4232f"]'); await p.click('.fontItem[data-font="Neat Print"]'); await settled(p);
  await p.reload(); await p.waitForFunction(() => window.__fansign?.cur);
  assert.deepEqual(await names(p), ['Rei']);
  assert.equal(await p.inputValue('#color'), '#c4232f'); assert.equal(await p.inputValue('#font'), 'Neat Print');
});
test('every handwriting can write in every script', async (p) => {
  const r = await p.evaluate(async () => {
    const F = await import('./js/fonts.js'), bad = [];
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = 260; c.height = 80;
    const shape = (f, t) => { g.clearRect(0, 0, 260, 80); g.font = `40px ${f}`; g.fillText(t, 5, 55); return g.getImageData(0, 0, 260, 80).data.reduce((a, v, i) => (i % 4 === 3 && v > 100 ? (a * 31 + i) >>> 0 : a), 7); };
    await Promise.all(F.FONTS.map(async ({ label }) => {
      for (const t of ['Ana', 'Peña', 'しいな', '椎名', '지민', '陈晓', '♥']) {
        await F.ensure(label, t); await document.fonts.ready;
        if (shape(F.stack(label), t) === shape('cursive', t)) bad.push(label + ' ' + t);
      }
    }));
    return bad;
  });
  assert.deepEqual(r, []);
});
test('phone: tabs, preview always visible, nothing wider than the screen', async (p) => {
  for (const tab of ['photos', 'names', 'style', 'layout']) {
    await p.tap(`#tabs [data-go=${tab}]`);
    assert.ok(await p.isVisible('#view'));
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth, document.documentElement.scrollHeight, innerHeight]);
    assert.ok(w[0] <= w[1] && w[2] <= w[3], `${tab} ${w}`);
  }
  await p.tap('#openSave'); assert.ok(await p.isVisible('#saveOne'));
}, devices['iPhone 13']);
test('works by keyboard, and rows, buttons and dialogs have names', async (p) => {
  await p.focus('#view'); await p.keyboard.press('3');
  const q = () => p.evaluate(() => __fansign.cur.quad[2][0]), x = await q();
  await p.keyboard.press('ArrowLeft'); assert.ok((await q()) < x);
  const unnamed = await p.evaluate(() => [...document.querySelectorAll('button, input:not([type=hidden]):not([type=file]), select, textarea, dialog')].filter((e) => !e.hidden && !(e.getAttribute('aria-label') || e.querySelector('img[alt]')?.alt || e.getAttribute('aria-labelledby') || e.textContent.trim() || e.closest('label')?.textContent.trim())).map((e) => e.id || e.className));
  assert.deepEqual(unnamed, []);
});

const only = process.argv[2];
let failed = 0;
const queue = tests.filter((t) => !only || t.name.includes(only));
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let t; (t = queue.shift());) {
    const { allowErrors, ...device } = t.options || {};
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...device });
    const p = await c.newPage(), errors = [], bytes = { total: 0 };
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    p.on('dialog', (d) => d.accept());
    p.on('requestfinished', async (r) => { try { bytes.total += (await r.sizes()).responseBodySize; } catch {} });
    try {
      await p.goto(URL_); await p.waitForFunction(() => window.__fansign?.cur); await p.waitForLoadState('networkidle'); await settled(p);
      await t.run(p, { bytes });
      if (!allowErrors) assert.deepEqual(errors, [], 'no errors in the console');
      console.log('ok      ', t.name);
    } catch (e) { failed++; console.log('FAILED  ', t.name, '\n   ', e.message.split('\n').slice(0, 12).join('\n    ')); }
    await c.close();
  }
}));
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
