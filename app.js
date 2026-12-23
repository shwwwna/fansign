'use strict';
/* fansign: write handwritten names onto a whiteboard in a photo, warped to the board's perspective. */

const $ = (id) => document.getElementById(id);

const FONTS = [
  // [label, file]
  ['Architect', 'amatic-sc-latin-400-normal.woff2'],
  ['Architect Bold', 'amatic-sc-latin-700-normal.woff2'],
  ['Architect Caps', 'patrick-hand-sc-latin-400-normal.woff2'],
  ['Draftsman', 'annie-use-your-telescope-latin-400-normal.woff2'],
  ['Neat Print', 'patrick-hand-latin-400-normal.woff2'],
  ['Kalam', 'kalam-latin-400-normal.woff2'],
  ['Mynerve', 'mynerve-latin-400-normal.woff2'],
  ['Marker Print', 'covered-by-your-grace-latin-400-normal.woff2'],
  ['Caveat', 'caveat-latin-400-normal.woff2'],
  ['Reenie Beanie', 'reenie-beanie-latin-400-normal.woff2'],
  ['Nothing You Could Do', 'nothing-you-could-do-latin-400-normal.woff2'],
  ['Zeyada', 'zeyada-latin-400-normal.woff2'],
  ['Cedarville Cursive', 'cedarville-cursive-latin-400-normal.woff2'],
  ['La Belle Aurore', 'la-belle-aurore-latin-400-normal.woff2'],
  ['Oooh Baby', 'oooh-baby-latin-400-normal.woff2'],
  ['Sue Ellen Francisco', 'sue-ellen-francisco-latin-400-normal.woff2'],
  ['Sedgwick Ave', 'sedgwick-ave-latin-400-normal.woff2'],
  ['Permanent Marker', 'permanent-marker-latin-400-normal.woff2'],
  // Japanese (kana + kanji)
  ['Yomogi 手書き', 'yomogi-japanese-400-normal.woff2'],
  ['Klee One 教科書', 'klee-one-japanese-400-normal.woff2'],
  ['Zen Kurenaido 呉竹', 'zen-kurenaido-japanese-400-normal.woff2'],
  ['Yusei Magic マジック', 'yusei-magic-japanese-400-normal.woff2'],
  ['Kiwi Maru 丸ゴ', 'kiwi-maru-japanese-400-normal.woff2'],
  ['Hachi Maru Pop ポップ', 'hachi-maru-pop-japanese-400-normal.woff2'],
  ['Darumadrop だるま', 'darumadrop-one-japanese-400-normal.woff2'],
];

const view = $('view');
const vctx = view.getContext('2d');
const photos = []; // {name, img, w, h, quad, aspect}
let selName = 0;
const assign = []; // name index -> photo index (default: cycle through photos)
const getNames = () => $('names').value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const currentName = () => getNames()[selName] || '';
const photoFor = (k) => (photos.length ? (assign[k] ?? k % photos.length) : -1);
function clampSel() { selName = Math.max(0, Math.min(selName, getNames().length - 1)); }
function syncPreviewPhoto() {
  const i = photoFor(selName);
  if (i >= 0 && i !== cur) select(i);
}
function renderNameList() {
  const box = $('nameList');
  const names = getNames();
  box.textContent = '';
  $('nameCount').textContent = names.length || '';
  if (!names.length) {
    const e = document.createElement('p');
    e.className = 'emptyNames'; e.textContent = 'No names yet. Type some below.';
    box.appendChild(e);
  }
  names.forEach((n, k) => {
    const row = document.createElement('div');
    row.className = 'nameRow' + (k === selName ? ' active' : '');
    row.setAttribute('role', 'option'); row.setAttribute('aria-selected', k === selName);
    const idx = document.createElement('span'); idx.className = 'idx'; idx.textContent = k + 1;
    const label = document.createElement('span'); label.className = 'n'; label.textContent = n;
    label.style.fontFamily = `"${$('font').value}", "Caveat", cursive`;
    label.title = n;
    if (/[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(n)) label.lang = 'ja';
    row.append(idx, label);
    const del = document.createElement('button');
    del.type = 'button'; del.className = 'del'; del.textContent = '×';
    del.setAttribute('aria-label', `Remove ${n}`); del.title = 'Remove this name';
    del.addEventListener('click', (e) => { e.stopPropagation(); removeName(k); });
    if (photos.length) {
      // thumbnail of the photo this name goes on; the invisible select on top changes it
      const i = photoFor(k);
      const ph = document.createElement('span'); ph.className = 'ph'; ph.title = 'Change the photo for this name';
      const im = document.createElement('img'); im.src = photos[i].url; im.alt = ''; im.width = 30; im.height = 30;
      const num = document.createElement('span'); num.textContent = i + 1;
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', `Photo for ${n}`);
      photos.forEach((_, j) => sel.add(new Option('Photo ' + (j + 1), j)));
      sel.value = i;
      sel.addEventListener('click', (e) => e.stopPropagation());
      sel.addEventListener('change', () => { assign[k] = +sel.value; selectName(k); });
      ph.append(im, num, sel);
      row.appendChild(ph);
    }
    row.appendChild(del);
    row.tabIndex = 0;
    row.addEventListener('click', () => selectName(k));
    row.addEventListener('keydown', (e) => {
      if (e.target !== row || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault(); selectName(k);
    });
    box.appendChild(row);
  });
  box.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
}
function setNames(list) {
  $('names').value = list.join('\n');
  $('names').dispatchEvent(new Event('input', { bubbles: true }));
}
function removeName(k) {
  const list = getNames();
  list.splice(k, 1);
  assign.splice(k, 1);
  if (selName > k || selName >= list.length) selName = Math.max(0, selName - 1);
  setNames(list);
}
$('sortNames').addEventListener('click', () => {
  const list = getNames();
  const cur = list[selName];
  list.sort((a, b) => a.localeCompare(b));
  assign.length = 0;
  selName = Math.max(0, list.indexOf(cur));
  setNames(list);
});
$('dedupeNames').addEventListener('click', () => {
  const list = [...new Set(getNames())];
  assign.length = 0; selName = 0;
  setNames(list);
});
$('clearNames').addEventListener('click', () => {
  if (getNames().length > 1 && !confirm('Remove all names?')) return;
  assign.length = 0; selName = 0;
  setNames([]);
});
function selectName(k) {
  const hadFocus = $('nameList').contains(document.activeElement);
  selName = k; clampSel();
  renderNameList(); updateFontPreviews(); syncPreviewPhoto(); updateHeader(); schedule();
  // keep keyboard focus on the row after the list is rebuilt
  if (hadFocus) document.querySelector('#nameList .nameRow.active')?.focus({ preventScroll: true });
}
let samples = []; // the built-in sample photos, while they are still in the list

// Stage header: the current name in the chosen handwriting, its position, and export state.
// Also shows the sample-photo notice and the sidebar upload button.
function updateHeader() {
  const isSample = samples.some((s) => photos.includes(s));
  $('sampleBar').hidden = !isSample;
  $('uploadCta').hidden = photos.length > 0 && !isSample;
  const names = getNames(), n = names[selName] || '';
  const el = $('nowName');
  el.textContent = n || 'No names yet';
  el.style.fontFamily = n ? `"${$('font').value}", "Caveat", cursive` : '';
  $('nowPos').textContent = names.length ? `${selName + 1} of ${names.length}` : '';
  $('prevName').disabled = selName <= 0;
  $('nextName').disabled = selName >= names.length - 1;
  $('download').disabled = !(n && photos.length);
  $('downloadAll').disabled = !(names.length && photos.length);
  $('downloadAll').textContent = names.length > 1 ? `Download all ${names.length}` : 'Download all';
}
$('prevName').addEventListener('click', () => selectName(selName - 1));
$('nextName').addEventListener('click', () => selectName(selName + 1));
let cur = -1;
let dragging = -1;
let raf = 0;
let baseCache = null; // {photo, data:ImageData} full-res pixels of current photo

/* ---------- fonts ---------- */

const fontList = $('fontList');
const fontLabels = [];
function addFontItem(name) {
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'fontItem'; btn.dataset.font = name;
  btn.innerHTML = '<span class="prev"></span><span class="fn"></span>';
  btn.querySelector('.prev').style.fontFamily = `"${name}", "Caveat", cursive`;
  btn.querySelector('.fn').textContent = name;
  btn.addEventListener('click', () => { $('font').value = name; markFont(); schedule(); });
  fontList.appendChild(btn);
  fontLabels.push(btn);
}
function markFont() {
  for (const b of fontLabels) b.classList.toggle('active', b.dataset.font === $('font').value);
  if (typeof renderNameList === 'function') renderNameList();
}
function updateFontPreviews() {
  const txt = currentName() || 'Your Name';
  for (const b of fontLabels) b.querySelector('.prev').textContent = txt;
}
for (const [name, file] of FONTS) {
  addFontItem(name);
  const f = new FontFace(name, `url(fonts/${file})`);
  f.load().then((ff) => { document.fonts.add(ff); schedule(); }).catch(() => {});
}
markFont();
$('fontFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const name = 'Custom: ' + file.name.replace(/\.[^.]+$/, '');
  const ff = new FontFace(name, await file.arrayBuffer());
  await ff.load();
  document.fonts.add(ff);
  addFontItem(name);
  $('font').value = name; markFont(); updateFontPreviews();
  schedule();
});

/* ---------- settings ---------- */

const ranges = ['size', 'leading', 'bold', 'tilt', 'wobble', 'opacity', 'ox', 'oy', 'margin', 'curve', 'shadow', 'bleed'];
function S() {
  const g = (id) => $(id).value;
  const on = (id) => !!$(id)?.checked;
  const num = (id) => +($(id)?.value || 0);
  return {
    font: g('font'), color: g('color'),
    size: +g('size'), leading: +g('leading'), bold: +g('bold'), align: document.querySelector('input[name="align"]:checked')?.value || 'center',
    tilt: +g('tilt'), wobble: +g('wobble'), opacity: +g('opacity'),
    ox: +g('ox'), oy: +g('oy'), margin: +g('margin'),
    shrink: $('shrink').checked,
    // effects
    stroke: document.querySelector('input[name="stroke"]:checked')?.value || 'solid',
    curve: num('curve'), shadow: num('shadow'), bleed: num('bleed'),
    underline: on('underline'), highlight: on('highlight'), hlColor: $('hlColor')?.value || '#ffe14d',
  };
}
// Slider readouts with units, the blue fill on each track, and the selected ink swatch.
function syncOutputs() {
  for (const el of document.querySelectorAll('.panel input[type=range]')) {
    const sc = +el.dataset.scale || 1, st = +el.step * sc;
    const dec = st >= 1 ? 0 : st >= 0.1 ? 1 : 2;
    const out = el.parentElement.querySelector('output');
    if (out) out.textContent = (+el.value * sc).toFixed(dec) + (el.dataset.unit || '');
    el.style.setProperty('--fill', ((el.value - el.min) / (el.max - el.min)) * 100 + '%');
  }
  const col = $('color').value.toLowerCase();
  let preset = false;
  for (const b of document.querySelectorAll('.sw[data-color]')) {
    const on = b.dataset.color === col; preset ||= on;
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on);
  }
  document.querySelector('.sw.custom')?.setAttribute('aria-checked', !preset);
}
// Paper preset follows the number box: a matching preset, otherwise Custom.
function syncPreset() {
  const v = +$('aspect').value, sel = $('aspectPreset');
  const m = [...sel.options].find((o) => o.value !== 'custom' && Math.abs(+o.value - v) < 0.006);
  sel.value = m ? m.value : 'custom';
}
function onSetting(el) {
  if (el.id === 'aspect' && photos[cur]) { photos[cur].aspect = Math.max(0.2, +el.value || 1.414); syncPreset(); }
  if (el.id === 'aspectPreset') {
    if (el.value === 'custom') { $('aspect').focus(); return; }
    $('aspect').value = el.value;
    if (photos[cur]) photos[cur].aspect = +el.value;
  }
  syncOutputs();
  if (el.id === 'names') { clampSel(); renderNameList(); updateFontPreviews(); }
  if (el.id === 'font') renderNameList();
  syncPreviewPhoto(); updateHeader(); saveSettings(); schedule();
}
for (const el of document.querySelectorAll('.panel input, .panel select, .panel textarea, #guides')) {
  if (el.type === 'file') continue;
  el.addEventListener('input', () => onSetting(el));
  // double-click a slider to put it back to its default
  if (el.type === 'range') el.addEventListener('dblclick', () => { el.value = el.defaultValue; onSetting(el); });
}
for (const b of document.querySelectorAll('.sw[data-color]')) {
  b.addEventListener('click', () => { $('color').value = b.dataset.color; onSetting($('color')); });
}
fontList.addEventListener('click', () => { updateHeader(); saveSettings(); });

// Settings persist between visits (photos don't). Per-photo paper shape is not saved.
const STORE = 'fansign-settings';
const persisted = () => [...document.querySelectorAll('.panel input, .panel textarea, #guides, #maskBrush')]
  .filter((el) => el.type !== 'file' && !['aspect', 'aspectPreset'].includes(el.id));
const keyOf = (el) => (el.type === 'radio' ? 'radio:' + el.name : el.id);
let saveT = 0;
function saveSettings() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    const o = {};
    for (const el of persisted()) {
      if (el.type === 'radio') { if (el.checked) o[keyOf(el)] = el.value; }
      else if (el.id) o[el.id] = el.type === 'checkbox' ? el.checked : el.value;
    }
    try { localStorage.setItem(STORE, JSON.stringify(o)); } catch {}
  }, 250);
}
function loadSettings() {
  let o;
  try { o = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch {}
  if (!o) return;
  for (const el of persisted()) {
    const v = o[keyOf(el)];
    if (v === undefined) continue;
    if (el.type === 'radio') el.checked = el.value === v;
    else if (el.type === 'checkbox') el.checked = !!v;
    else if (el.id === 'font') { if (fontLabels.some((b) => b.dataset.font === v)) el.value = v; }
    else el.value = v;
  }
}
$('resetStyle').addEventListener('click', () => {
  for (const el of persisted()) {
    if (['names', 'font', 'guides', 'maskBrush'].includes(el.id)) continue;
    if (el.type === 'radio' || el.type === 'checkbox') el.checked = el.defaultChecked;
    else el.value = el.defaultValue;
  }
  onSetting($('color'));
  toast('Style reset');
});

let toastT = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ---------- homography ---------- */

// Solve for H (3x3, h33=1) mapping src[i] -> dst[i] for 4 point pairs.
function homography(src, dst) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  // Gaussian elimination with partial pivoting
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < 8; r++) {
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const h = new Array(8);
  for (let r = 7; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < 8; k++) s -= A[r][k] * h[k];
    h[r] = s / A[r][r];
  }
  return h; // [h11 h12 h13 h21 h22 h23 h31 h32]
}

/* ---------- text layout (flat board space) ---------- */

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let s = seed || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// Draw one name on a flat canvas of size W x H (H is the board height).
function drawFlat(W, H, s, name) {
  const c = document.createElement('canvas');
  c.width = Math.round(W); c.height = Math.round(H);
  const ctx = c.getContext('2d');
  if (!name) return c;

  const m = (s.margin / 100) * H;
  const availW = W - 2 * m;
  const availH = H - 2 * m;
  let size = (s.size / 100) * H;
  const fontStr = (px) => `${px}px "${s.font}", "Caveat", cursive`;

  // wrap on spaces when a line is wider than the board
  const wrap = (px) => {
    ctx.font = fontStr(px);
    const words = name.split(/\s+/);
    const lines = [];
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (line && ctx.measureText(t).width > availW) { lines.push(line); line = w; } else line = t;
    }
    lines.push(line);
    return lines;
  };
  let lines = wrap(size);
  if (s.shrink) {
    for (let i = 0; i < 12; i++) {
      ctx.font = fontStr(size);
      const wMax = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const hNeed = lines.length * size * s.leading;
      const k = Math.min(1, availW / wMax, availH / hNeed);
      if (k >= 0.999) break;
      size *= k;
      lines = wrap(size);
    }
  }

  // Lay out every line once so all effect layers line up exactly.
  const blockH = lines.length * size * s.leading;
  const top = m + (availH - blockH) / 2;
  const r = rng(hash(name));
  const w = s.wobble;
  const L = lines.map((ln, row) => {
    const jr = (r() - 0.5) * 2, jx = (r() - 0.5) * 2, jy = (r() - 0.5) * 2, js = (r() - 0.5) * 2;
    const px = size * (1 + js * 0.04 * w);
    ctx.font = fontStr(px);
    const tw = ctx.measureText(ln).width;
    let x = m;
    if (s.align === 'center') x = m + (availW - tw) / 2;
    else if (s.align === 'right') x = m + availW - tw;
    // Curve bends the line along a circular arc: +1 arches up 90° end to end, -1 smiles.
    const R = s.curve ? tw / (s.curve * Math.PI / 2) : 0;
    const sag = R ? R * (1 - Math.cos(tw / 2 / R)) : 0;
    const y = top + row * size * s.leading + size * 0.8 - sag / 2;
    return { ln, px, tw, R, cx: x + tw / 2 + jx * size * 0.1 * w, cy: y + jy * size * 0.06 * w, rot: (jr * 1.6 * w * Math.PI) / 180 };
  });

  // Point in line-local space: s along the baseline, yo below it, following the arc when curved.
  const arcPt = (l, sx, yo) => {
    if (!l.R) return [sx, yo];
    const a = sx / l.R, rr = l.R - yo;
    return [rr * Math.sin(a), l.R - rr * Math.cos(a)];
  };
  // Call draw(text, x) for the line, or for each character placed on the arc.
  const glyphs = (g, l, draw) => {
    if (!l.R) { draw(l.ln, -l.tw / 2); return; }
    const chars = [...l.ln];
    let pre = '';
    for (const ch of chars) {
      const x0 = g.measureText(pre).width;
      const cw = g.measureText(pre + ch).width - x0;
      const sx = x0 + cw / 2 - l.tw / 2;
      const [px, py] = arcPt(l, sx, 0);
      g.save(); g.translate(px, py); g.rotate(sx / l.R); draw(ch, -cw / 2); g.restore();
      pre += ch;
    }
  };
  // New transparent layer with the board transform (offset + tilt) applied; paint(g, l) runs per line.
  const layer = (paint) => {
    const cv = document.createElement('canvas');
    cv.width = c.width; cv.height = c.height;
    const g = cv.getContext('2d');
    g.translate(W / 2 + (s.ox / 100) * W, H / 2 + (s.oy / 100) * H);
    g.rotate((s.tilt * Math.PI) / 180);
    g.translate(-W / 2, -H / 2);
    g.lineJoin = 'round'; g.lineCap = 'round'; g.textBaseline = 'alphabetic';
    for (const l of L) {
      g.save(); g.translate(l.cx, l.cy); g.rotate(l.rot); g.font = fontStr(l.px);
      paint(g, l);
      g.restore();
    }
    return cv;
  };

  // Highlighter band behind each line.
  if (s.highlight) {
    const hl = layer((g, l) => {
      g.strokeStyle = s.hlColor;
      g.lineCap = 'butt';
      g.lineWidth = l.px * 0.55;
      g.beginPath();
      const pad = l.px * 0.15, steps = 24;
      for (let i = 0; i <= steps; i++) {
        const sx = -l.tw / 2 - pad + ((l.tw + 2 * pad) * i) / steps;
        const [x, y] = arcPt(l, sx, -l.px * 0.22 + Math.sin(i * 0.7) * l.px * 0.015 * (1 + w));
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    });
    ctx.globalAlpha = 0.5; ctx.drawImage(hl, 0, 0); ctx.globalAlpha = 1;
  }

  // The ink itself, in the chosen stroke style.
  const ink = layer((g, l) => {
    g.fillStyle = g.strokeStyle = s.color;
    const lw = l.px * 0.025 * s.bold;
    if (s.stroke === 'outline') {
      g.lineWidth = l.px * (0.018 + 0.012 * s.bold);
      glyphs(g, l, (t, x) => g.strokeText(t, x, 0));
    } else if (s.stroke === 'retraced') {
      // a few slightly offset passes, like going over the letters twice
      const rr = rng(hash(l.ln) ^ 0x9e3779b9);
      g.globalAlpha = 0.55; g.lineWidth = lw;
      for (let k = 0; k < 3; k++) {
        const dx = (rr() - 0.5) * l.px * 0.035, dy = (rr() - 0.5) * l.px * 0.035;
        glyphs(g, l, (t, x) => { g.fillText(t, x + dx, dy); if (lw > 0.01) g.strokeText(t, x + dx, dy); });
      }
    } else {
      g.lineWidth = lw;
      glyphs(g, l, (t, x) => { g.fillText(t, x, 0); if (lw > 0.01) g.strokeText(t, x, 0); });
    }
    if (s.underline) {
      g.lineWidth = l.px * (0.035 + 0.01 * s.bold);
      const rr = rng(hash(l.ln) ^ 0x51ed270b);
      const pad = l.px * 0.08, steps = 24, lift = (rr() - 0.3) * l.px * 0.12;
      g.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const sx = -l.tw / 2 - pad + (l.tw + 2 * pad) * t;
        // gentle swoosh that rises at the end, plus a little hand wobble
        const yo = l.px * 0.2 - lift * t * t + Math.sin(t * 9 + rr() * 0.5) * l.px * 0.01 * (1 + w);
        const [x, y] = arcPt(l, sx, yo);
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    }
  });

  if (s.stroke === 'dry') {
    // A drying marker leaves horizontal streaks where the felt skips.
    const g = ink.getContext('2d');
    const rr = rng(hash(name) ^ 0x2545f491);
    g.globalCompositeOperation = 'destination-out';
    const step = Math.max(1, size * 0.018);
    for (let y = 0; y < ink.height; y += step) {
      let x = -rr() * size;
      while (x < ink.width) {
        const len = size * (0.2 + rr() * 1.5);
        g.globalAlpha = rr() < 0.55 ? rr() * 0.25 : 0.35 + rr() * 0.6;
        g.fillRect(x, y, len, step * (0.4 + rr() * 0.7));
        x += len + rr() * size * 0.3;
      }
    }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  }

  // Drop shadow: the ink shape in black, offset down-right.
  if (s.shadow > 0) {
    const sh = document.createElement('canvas');
    sh.width = c.width; sh.height = c.height;
    const g = sh.getContext('2d');
    g.drawImage(ink, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#000'; g.fillRect(0, 0, sh.width, sh.height);
    const d = size * 0.06 * s.shadow;
    ctx.globalAlpha = 0.25 + 0.2 * s.shadow;
    ctx.drawImage(sh, d, d);
    ctx.globalAlpha = 1;
  }

  // Ink bleed: soft halo from faint copies around each stroke (works without canvas filters).
  if (s.bleed > 0) {
    const rad = size * 0.03 * s.bleed;
    ctx.globalAlpha = 0.12 + 0.08 * s.bleed;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.drawImage(ink, Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.globalAlpha = 1;
  }

  ctx.drawImage(ink, 0, 0);
  return c;
}

/* ---------- warp + composite ---------- */

function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

// Composite the flat text canvas onto `out` (ImageData of the whole photo) using multiply blending.
function warpOnto(out, w, h, quad, flat, opacity, mask) {
  const Wf = flat.width, Hf = flat.height;
  const tex = flat._tex || (flat._tex = flat.getContext('2d').getImageData(0, 0, Wf, Hf).data);
  // image -> flat homography
  const hh = homography(quad, [[0, 0], [Wf, 0], [Wf, Hf], [0, Hf]]);
  const [a, b, c, d, e, f, g, hq] = hh;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of quad) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const x0 = Math.max(0, Math.floor(minX)), x1 = Math.min(w - 1, Math.ceil(maxX));
  const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(h - 1, Math.ceil(maxY));
  const px = out.data;

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const den = g * x + hq * y + 1;
      const u = (a * x + b * y + c) / den;
      const v = (d * x + e * y + f) / den;
      if (u < 0 || v < 0 || u >= Wf - 1 || v >= Hf - 1) continue;
      const iu = u | 0, iv = v | 0, fu = u - iu, fv = v - iv;
      const i00 = (iv * Wf + iu) * 4, i10 = i00 + 4, i01 = i00 + Wf * 4, i11 = i01 + 4;
      const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
      const a00 = tex[i00 + 3], a10 = tex[i10 + 3], a01 = tex[i01 + 3], a11 = tex[i11 + 3];
      const al = (a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11) / 255;
      if (al < 0.002) continue;
      const o = (y * w + x) * 4;
      const keep = mask ? 1 - mask[o + 3] / 255 : 1;
      if (keep <= 0) continue;
      for (let k = 0; k < 3; k++) {
        // premultiplied colour sample
        const pc = (tex[i00 + k] * a00 * w00 + tex[i10 + k] * a10 * w10 + tex[i01 + k] * a01 * w01 + tex[i11 + k] * a11 * w11) / (255 * 255);
        const factor = 1 - opacity * keep * (al - pc);
        px[o + k] = px[o + k] * factor;
      }
    }
  }
}

// Text layer for a quad, cached while only the corners move (preview) so dragging stays smooth.
let flatCache = { key: '', canvas: null };
function flatFor(quad, aspect, s, name, cacheable) {
  const longest = Math.max(dist(quad[0], quad[1]), dist(quad[3], quad[2]));
  let Wf = Math.min(3000, Math.max(600, longest * 1.4));
  if (cacheable) Wf = Math.round(Wf / 40) * 40;
  const key = cacheable ? JSON.stringify([s, name, Wf, aspect]) : '';
  if (key && flatCache.key === key) return flatCache.canvas;
  const cv = drawFlat(Wf, Wf / aspect, s, name);
  if (key) flatCache = { key, canvas: cv };
  return cv;
}
function buildFlat(p, s, name) { return flatFor(p.quad, p.aspect, s, name, false); }

// Render the photo with the name written on it, at `scale` of full resolution (1 for export).
function renderPhoto(p, overlay, name, scale = 1) {
  const w = Math.round(p.w * scale), h = Math.round(p.h * scale);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!name) { ctx.drawImage(p.img, 0, 0, w, h); return c; }
  let data;
  if (scale < 1) {
    // cache the downscaled photo pixels; copying them is much cheaper than re-reading the canvas
    if (!p.base || p.base.width !== w) { ctx.drawImage(p.img, 0, 0, w, h); p.base = ctx.getImageData(0, 0, w, h); }
    data = new ImageData(new Uint8ClampedArray(p.base.data), w, h);
  } else {
    ctx.drawImage(p.img, 0, 0, w, h);
    data = ctx.getImageData(0, 0, w, h);
  }
  const s = S();
  let mask = null;
  if (p.mask && p.maskUsed) {
    const m = document.createElement('canvas'); m.width = w; m.height = h;
    const mc = m.getContext('2d', { willReadFrequently: true });
    mc.drawImage(p.mask, 0, 0, w, h);
    mask = mc.getImageData(0, 0, w, h).data;
  }
  const quad = p.quad.map(([x, y]) => [x * scale, y * scale]);
  warpOnto(data, w, h, quad, flatFor(quad, p.aspect, s, name, scale < 1), s.opacity, mask);
  ctx.putImageData(data, 0, 0);
  return c;
}

const INK_BLUE = '#1d4ed8', INK_RED = '#d62f3a';
let hoverCorner = -1;

// Board outline, text-direction edge and corner handles. ctx is in image coords; k = image px per CSS px.
function drawOverlay(ctx, p, k) {
  const q = p.quad;
  const path = () => { ctx.beginPath(); q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  path();
  ctx.fillStyle = 'rgba(29,78,216,.07)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 4 * k; ctx.stroke();
  ctx.strokeStyle = INK_BLUE; ctx.lineWidth = 1.75 * k; ctx.stroke();
  // the top edge of the text, in red, with an arrow showing which way the text reads
  ctx.beginPath(); ctx.moveTo(...q[0]); ctx.lineTo(...q[1]);
  ctx.strokeStyle = INK_RED; ctx.lineWidth = 3 * k; ctx.stroke();
  const mx = (q[0][0] + q[1][0]) / 2, my = (q[0][1] + q[1][1]) / 2;
  ctx.translate(mx, my); ctx.rotate(Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]));
  ctx.beginPath(); ctx.moveTo(-7 * k, -6 * k); ctx.lineTo(7 * k, 0); ctx.lineTo(-7 * k, 6 * k); ctx.closePath();
  ctx.fillStyle = INK_RED; ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * k; ctx.stroke();
  ctx.restore();
  ctx.save();
  q.forEach(([x, y], i) => {
    const r = (i === hoverCorner || i === dragging || (i === kbCorner && document.activeElement === view) ? 10 : 8) * k;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 2.5 * k; ctx.strokeStyle = i === 0 ? INK_RED : INK_BLUE; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 2 * k, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? INK_RED : INK_BLUE; ctx.fill();
  });
  ctx.restore();
}

// Magnifier shown while dragging a corner: the untouched photo at 4x around the corner.
function drawLoupe(ctx, p, k) {
  const c = p.quad[dragging];
  if (!c) return;
  const R = 62 * k, Z = 4, gap = 14 * k;
  const [px, py] = viewPad(p);
  const cx = c[0] < p.w / 2 ? p.w + px - R - gap : -px + R + gap;
  const cy = -py + R + gap;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#2b2d31'; ctx.fill();
  ctx.translate(cx, cy); ctx.scale(Z, Z); ctx.translate(-c[0], -c[1]);
  ctx.drawImage(p.img, 0, 0);
  ctx.beginPath(); p.quad.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
  ctx.strokeStyle = INK_BLUE; ctx.lineWidth = (1.5 * k) / Z; ctx.stroke();
  ctx.restore();
  // crosshair
  ctx.lineCap = 'round';
  for (const [w, col] of [[3 * k, 'rgba(0,0,0,.45)'], [1.25 * k, '#fff']]) {
    ctx.beginPath();
    ctx.moveTo(cx - 12 * k, cy); ctx.lineTo(cx - 4 * k, cy); ctx.moveTo(cx + 4 * k, cy); ctx.lineTo(cx + 12 * k, cy);
    ctx.moveTo(cx, cy - 12 * k); ctx.lineTo(cx, cy - 4 * k); ctx.moveTo(cx, cy + 4 * k); ctx.lineTo(cx, cy + 12 * k);
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 5 * k; ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 * k; ctx.stroke();
  ctx.restore();
}

function schedule() {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; draw(); });
}

// The editor works on a downscaled copy of the photo; exports use full resolution.
const PREVIEW_MAX = 1800;
const previewScale = (p) => Math.min(1, PREVIEW_MAX / Math.max(p.w, p.h));
// image px per CSS px on screen
const imgPerCss = (p) => view.width / (view.getBoundingClientRect().width || view.width) / previewScale(p);

function draw() {
  const p = photos[cur];
  if (!p) return;
  const sc = previewScale(p);
  // Pad the editor canvas so corner handles outside the photo stay visible and grabbable.
  const [px, py] = viewPad(p);
  const W = Math.round((p.w + 2 * px) * sc), H = Math.round((p.h + 2 * py) * sc);
  if (view.width !== W || view.height !== H) { view.width = W; view.height = H; fitView(); }
  vctx.clearRect(0, 0, W, H);
  const ox = Math.round(px * sc), oy = Math.round(py * sc);
  vctx.drawImage(renderPhoto(p, false, currentName(), sc), ox, oy);
  if (p.maskUsed && ($('maskMode').checked || $('guides').checked)) {
    // tint masked area so it is visible while editing
    const t = document.createElement('canvas'); t.width = Math.round(p.w * sc); t.height = Math.round(p.h * sc);
    const tc = t.getContext('2d');
    tc.drawImage(p.mask, 0, 0, t.width, t.height);
    tc.globalCompositeOperation = 'source-in';
    tc.fillStyle = 'rgba(255,60,90,0.4)'; tc.fillRect(0, 0, t.width, t.height);
    vctx.drawImage(t, ox, oy);
  }
  const k = imgPerCss(p);
  vctx.save();
  vctx.translate(ox, oy); vctx.scale(sc, sc); // image coordinates from here on
  if (!$('maskMode').checked && ($('guides').checked || dragging >= 0)) drawOverlay(vctx, p, k);
  if (dragging >= 0) drawLoupe(vctx, p, k);
  if ($('maskMode').checked && hoverPt) {
    const r = brushRadius(p);
    vctx.beginPath(); vctx.arc(hoverPt[0], hoverPt[1], r, 0, Math.PI * 2);
    vctx.lineWidth = 1.5 * k; vctx.strokeStyle = '#fff'; vctx.stroke();
    vctx.setLineDash([4 * k, 4 * k]); vctx.strokeStyle = '#000'; vctx.stroke();
  }
  vctx.restore();
}

// Padding grows to fit corners dragged outside the photo; recomputed when a drag ends.
const PAD_MAX = 0.25;
function viewPad(p) { if (!p.pad) updatePad(p); return p.pad; }
function updatePad(p) {
  let ex = 0, ey = 0;
  for (const [x, y] of p.quad) { ex = Math.max(ex, -x, x - p.w); ey = Math.max(ey, -y, y - p.h); }
  const m = 0.04 * Math.max(p.w, p.h);
  p.pad = [Math.round(Math.min(PAD_MAX * p.w, ex + m)), Math.round(Math.min(PAD_MAX * p.h, ey + m))];
}
const clampCorner = (p, x, y) => [Math.max(-p.w * PAD_MAX, Math.min(p.w * (1 + PAD_MAX), x)), Math.max(-p.h * PAD_MAX, Math.min(p.h * (1 + PAD_MAX), y))];

// Size the canvas element to fit the stage (it can scale small photos up).
function fitView() {
  if (view.hidden || !view.width) return;
  const wrap = $('canvasWrap'), cs = getComputedStyle(wrap);
  const aw = wrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const ah = wrap.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  if (aw <= 0 || ah <= 0) return;
  const f = Math.min(aw / view.width, ah / view.height);
  view.style.width = Math.floor(view.width * f) + 'px';
  view.style.height = Math.floor(view.height * f) + 'px';
}
new ResizeObserver(() => { fitView(); schedule(); }).observe($('canvasWrap'));

/* ---------- auto-detect ---------- */

function otsu(values, lo, hi) {
  const bins = new Float64Array(256);
  let n = 0;
  for (const v of values) if (v >= lo && v <= hi) { bins[Math.max(0, Math.min(255, v | 0))]++; n++; }
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * bins[i];
  let wB = 0, sB = 0, best = -1, thr = lo;
  for (let t = 0; t < 256; t++) {
    wB += bins[t]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sB += t * bins[t];
    const mB = sB / wB, mF = (sum - sB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; thr = t; }
  }
  return thr;
}

function convexHull(pts) {
  pts = pts.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}

function polyArea(P) {
  let a = 0;
  for (let i = 0; i < P.length; i++) { const j = (i + 1) % P.length; a += P[i][0] * P[j][1] - P[j][0] * P[i][1]; }
  return Math.abs(a) / 2;
}

function lineIntersect(p1, p2, p3, p4) {
  const d = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
  if (Math.abs(d) < 1e-9) return null;
  const a = p1[0] * p2[1] - p1[1] * p2[0], b = p3[0] * p4[1] - p3[1] * p4[0];
  return [(a * (p3[0] - p4[0]) - (p1[0] - p2[0]) * b) / d, (a * (p3[1] - p4[1]) - (p1[1] - p2[1]) * b) / d];
}

// Reduce a convex polygon to 4 vertices by repeatedly collapsing the edge that adds the least area.
function toQuad(hull) {
  let P = hull.slice();
  while (P.length > 4) {
    let best = -1, bestQ = null, bestAdd = Infinity;
    const n = P.length;
    for (let i = 0; i < n; i++) {
      const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
      const q = lineIntersect(p0, p1, p2, p3);
      if (!q) continue;
      // q must lie beyond edge p1-p2 (outside the polygon)
      const side = (p2[0] - p1[0]) * (q[1] - p1[1]) - (p2[1] - p1[1]) * (q[0] - p1[0]);
      const inner = (p2[0] - p1[0]) * (p0[1] - p1[1]) - (p2[1] - p1[1]) * (p0[0] - p1[0]);
      if (side * inner > 0) continue;
      const add = polyArea([p1, q, p2]);
      if (add < bestAdd) { bestAdd = add; best = i; bestQ = q; }
    }
    if (best < 0) { // fallback: drop the vertex with the smallest triangle
      let mi = 0, ma = Infinity;
      for (let i = 0; i < n; i++) { const a = polyArea([P[(i - 1 + n) % n], P[i], P[(i + 1) % n]]); if (a < ma) { ma = a; mi = i; } }
      P.splice(mi, 1);
      continue;
    }
    const i2 = (best + 1) % n;
    const next = [];
    for (let k = 0; k < n; k++) { if (k === best) next.push(bestQ); else if (k !== i2) next.push(P[k]); }
    P = next;
  }
  return P;
}

// Order the 4 corners clockwise so that edge 0->1 is the long, most horizontal edge (text runs along it).
function orderQuad(q) {
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
  q = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx)); // clockwise in image coords
  let best = 0, bestScore = -Infinity;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4];
    const len = dist(a, b);
    const ang = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]));
    // prefer: edge points rightwards (|angle| small), and is a long edge
    const score = Math.cos(ang) * 2 + len / (dist(q[(i + 1) % 4], q[(i + 2) % 4]) + 1e-6);
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return [0, 1, 2, 3].map((k) => q[(best + k) % 4]);
}

function quadAspect(q) {
  const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
  const h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
  return w / h;
}

function detectBoard(p) {
  const maxSide = 360;
  const sc = Math.min(1, maxSide / Math.max(p.w, p.h));
  const w = Math.round(p.w * sc), h = Math.round(p.h * sc);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.filter = 'blur(1.5px)';
  ctx.drawImage(p.img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const F = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) F[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3 + (d[i * 4] - d[i * 4 + 2]) * 3;
  const sorted = Float32Array.from(F).sort();
  const thr = sorted[Math.floor(sorted.length * 0.7)];
  let mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = d[i * 4], g = d[i * 4 + 1];
    mask[i] = F[i] > thr && r - g < 16 ? 1 : 0; // r-g excludes skin
  }

  // open (erode then dilate) to cut thin bridges to the wall
  const morph = (src, grow) => {
    const out = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      let hit = grow ? 0 : 1;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const v = src[(y + dy) * w + x + dx];
        if (grow) hit |= v; else hit &= v;
      }
      out[y * w + x] = hit;
    }
    return out;
  };
  for (let i = 0; i < 4; i++) mask = morph(mask, false);
  for (let i = 0; i < 4; i++) mask = morph(mask, true);

  // connected components
  const lab = new Int32Array(w * h);
  let best = null, bestScore = 0, id = 0;
  const stack = [];
  for (let s0 = 0; s0 < w * h; s0++) {
    if (!mask[s0] || lab[s0]) continue;
    id++;
    const pts = [];
    stack.push(s0); lab[s0] = id;
    while (stack.length) {
      const i = stack.pop();
      const x = i % w, y = (i / w) | 0;
      pts.push([x, y]);
      if (x > 0 && mask[i - 1] && !lab[i - 1]) { lab[i - 1] = id; stack.push(i - 1); }
      if (x < w - 1 && mask[i + 1] && !lab[i + 1]) { lab[i + 1] = id; stack.push(i + 1); }
      if (y > 0 && mask[i - w] && !lab[i - w]) { lab[i - w] = id; stack.push(i - w); }
      if (y < h - 1 && mask[i + w] && !lab[i + w]) { lab[i + w] = id; stack.push(i + w); }
    }
    if (pts.length < w * h * 0.03) continue;
    const hull = convexHull(pts);
    const solidity = pts.length / Math.max(1, polyArea(hull));
    const score = pts.length * solidity * solidity * solidity;
    if (score > bestScore) { bestScore = score; best = hull; }
  }
  if (!best) return null;
  const quad = orderQuad(toQuad(best)).map(([x, y]) => [x / sc, y / sc]);
  return quad;
}

function defaultQuad(p) {
  const w = p.w * 0.4, h = w / 1.414;
  const x = (p.w - w) / 2, y = (p.h - h) / 2;
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}

function runDetect(p) {
  const q = detectBoard(p);
  if (q) { p.quad = q.map(([x, y]) => [Math.max(-p.w * 0.2, Math.min(p.w * 1.2, x)), Math.max(-p.h * 0.2, Math.min(p.h * 1.2, y))]); p.aspect = clampAspect(quadAspect(q)); }
  else { p.quad = defaultQuad(p); p.aspect = 1.414; }
  return !!q;
}
// Snap noisy detected aspect to the nearest common paper ratio when it is close.
function clampAspect(a) {
  for (const t of [1.414, 1.294, 1.333, 1.5, 1.778]) if (Math.abs(a - t) / t < 0.12) return t;
  return Math.max(0.4, Math.min(2.5, a));
}

/* ---------- photo list / selection ---------- */

function select(i) {
  cur = i;
  const p = photos[i];
  document.querySelectorAll('#thumbs .thumb').forEach((el, k) => el.classList.toggle('active', k === i));
  $('aspect').value = +p.aspect.toFixed(3); syncPreset();
  $('empty').hidden = true; view.hidden = false; $('toolbar').hidden = false;
  fitView(); updateHeader(); draw();
}

function renderThumbs() {
  const box = $('thumbs');
  box.textContent = '';
  photos.forEach((p, i) => {
    const t = document.createElement('div');
    t.className = 'thumb' + (i === cur ? ' active' : '');
    const pick = document.createElement('button');
    pick.type = 'button'; pick.className = 'pick'; pick.title = p.fileName;
    const im = document.createElement('img');
    im.src = p.url; im.alt = p.fileName; im.width = 96; im.height = 96;
    pick.appendChild(im);
    pick.addEventListener('click', () => { assign[selName] = i; select(i); renderNameList(); schedule(); });
    const num = document.createElement('span');
    num.className = 'num'; num.textContent = i + 1;
    const del = document.createElement('button');
    del.type = 'button'; del.className = 'del'; del.textContent = '\u00d7';
    del.title = 'Remove photo'; del.setAttribute('aria-label', 'Remove photo ' + (i + 1));
    del.addEventListener('click', () => removePhoto(i));
    t.append(pick, num, del);
    if (samples.includes(p)) {
      const tag = document.createElement('span');
      tag.className = 'sample-tag'; tag.textContent = 'Sample';
      t.appendChild(tag);
    }
    box.appendChild(t);
  });
}

function removePhoto(i) {
  const [p] = photos.splice(i, 1);
  if (!p.url.startsWith('data:')) URL.revokeObjectURL(p.url);
  for (let k = 0; k < assign.length; k++) {
    if (assign[k] === i) delete assign[k];
    else if (assign[k] > i) assign[k]--;
  }
  samples = samples.filter((s) => s !== p);
  baseCache = null;
  if (!photos.length) {
    cur = -1; view.hidden = true; $('toolbar').hidden = true; $('empty').hidden = false;
  } else {
    select(Math.min(i, photos.length - 1));
  }
  renderThumbs(); renderNameList(); updateHeader(); schedule();
  toast(`Removed ${p.name}`);
}


async function addPhoto(url, fileName) {
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { return null; }
  const p = { name: fileName.replace(/\.[^.]+$/, ''), fileName, url, img, w: img.naturalWidth, h: img.naturalHeight, quad: null, aspect: 1.414 };
  p.detected = runDetect(p);
  photos.push(p);
  if (cur < 0) select(photoFor(selName) >= 0 ? photoFor(selName) : photos.length - 1);
  return p;
}

// Sample photos shown until the user uploads their own. Corners are set by hand because detection
// can't separate the sheet from the white wall in these photos (quads are fractions of each image).
async function loadDefaultPhotos() {
  if (!window.DEFAULT_PHOTOS) return;
  for (const s of window.DEFAULT_PHOTOS) {
    const p = await addPhoto(s.url, s.fileName);
    if (!p) continue;
    p.quad = s.quad.map(([x, y]) => [x * p.w, y * p.h]);
    p.aspect = clampAspect(quadAspect(p.quad));
    p.detected = true;
    samples.push(p);
  }
  if (samples.length) { select(cur); renderThumbs(); renderNameList(); syncPreviewPhoto(); updateHeader(); schedule(); }
}
$('removeSample').addEventListener('click', () => {
  const gone = samples.filter((s) => photos.includes(s));
  samples = [];
  gone.forEach((p) => removePhoto(photos.indexOf(p)));
});

function clearDefaultPhotos() {
  photos.length = 0;
  assign.length = 0;
  cur = -1; baseCache = null; samples = [];
}

// Add photos from the file picker, a drop or a paste. The sample photos make way for the first real ones.
async function addFiles(list) {
  const files = [...list].filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;
  const hint = $('photosHint'), idleHint = hint.textContent;
  hint.textContent = 'Reading photos and finding the board…';
  await new Promise((r) => requestAnimationFrame(() => r()));
  if (samples.length) clearDefaultPhotos();
  let added = 0, found = 0;
  for (const file of files) {
    const p = await addPhoto(URL.createObjectURL(file), file.name || 'pasted image.png');
    if (!p) continue;
    added++;
    if (p.detected) found++;
  }
  renderThumbs(); renderNameList(); syncPreviewPhoto(); updateHeader(); schedule();
  hint.textContent = idleHint;
  if (!added) toast('Those files could not be opened as images.');
  else if (found === added) toast(added === 1 ? 'Board found. Drag the corners to adjust it.' : `Added ${added} photos. Found the board in each one.`);
  else toast(`Added ${added} photo${added > 1 ? 's' : ''}. Drag the corners to fit the board in ${added - found === 1 ? 'one of them' : (added - found) + ' of them'}.`);
}
$('file').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
// Every upload control is a real button that opens the hidden file input (a label cannot take keyboard focus).
for (const id of ['uploadCta', 'sampleUpload', 'emptyChoose', 'addPhotos']) $(id).addEventListener('click', () => $('file').click());
$('uploadFont').addEventListener('click', () => $('fontFile').click());

let dragDepth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
window.addEventListener('dragenter', (e) => { if (hasFiles(e)) { dragDepth++; $('dropHint').hidden = false; } });
window.addEventListener('dragleave', (e) => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; $('dropHint').hidden = true; } });
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); dragDepth = 0; $('dropHint').hidden = true;
  addFiles(e.dataTransfer.files);
});
window.addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files || [])];
  if (files.some((f) => f.type.startsWith('image/'))) { e.preventDefault(); addFiles(files); }
});

$('detect').addEventListener('click', () => {
  const p = photos[cur]; if (!p) return;
  toast(runDetect(p) ? 'Board found.' : 'Couldn\'t find a board in this photo. Drag the corners to fit it.');
  p.pad = null; $('aspect').value = +p.aspect.toFixed(3); syncPreset();
  draw();
});
$('resetQuad').addEventListener('click', () => {
  const p = photos[cur]; if (!p) return;
  p.quad = defaultQuad(p); p.aspect = 1.414; p.pad = null; $('aspect').value = '1.414'; syncPreset(); draw();
});
$('rotate').addEventListener('click', () => {
  const p = photos[cur]; if (!p) return;
  p.quad = [p.quad[1], p.quad[2], p.quad[3], p.quad[0]];
  p.aspect = 1 / p.aspect;
  $('aspect').value = +p.aspect.toFixed(3); syncPreset();
  draw();
});

/* ---------- corner dragging ---------- */

// Pointer position in full-resolution image coordinates.
function toImage(ev) {
  const p = photos[cur], r = view.getBoundingClientRect(), sc = previewScale(p);
  const [px, py] = viewPad(p);
  return [((ev.clientX - r.left) / r.width) * view.width / sc - px, ((ev.clientY - r.top) / r.height) * view.height / sc - py];
}
function cornerAt(p, x, y) {
  let best = -1, bd = 22 * imgPerCss(p);
  p.quad.forEach((q, i) => { const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = i; } });
  return best;
}
/* ---------- mask painting ---------- */

let painting = null; // {erase, last:[x,y]}
let hoverPt = null;
const brushRadius = (p) => (+$('maskBrush').value / 100) * Math.max(p.w, p.h);
function ensureMask(p) {
  if (!p.mask) { p.mask = document.createElement('canvas'); p.mask.width = p.w; p.mask.height = p.h; }
  return p.mask.getContext('2d');
}
function paintTo(p, pt) {
  const ctx = ensureMask(p);
  ctx.save();
  ctx.globalCompositeOperation = painting.erase ? 'destination-out' : 'source-over';
  ctx.strokeStyle = ctx.fillStyle = '#000';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = brushRadius(p) * 2;
  const [ax, ay] = painting.last;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(pt[0], pt[1]); ctx.stroke();
  ctx.restore();
  painting.last = pt;
  if (!painting.erase) p.maskUsed = true;
}
function setMaskMode(on) {
  $('maskMode').checked = on;
  view.classList.toggle('masking', on);
  hoverPt = null;
  schedule();
}
$('maskMode').addEventListener('change', () => setMaskMode($('maskMode').checked));
$('maskErase').addEventListener('change', () => { if ($('maskErase').checked) setMaskMode(true); });
$('maskBrush').addEventListener('input', () => { setMaskMode(true); schedule(); });
$('maskClear').addEventListener('click', () => {
  const p = photos[cur]; if (!p || !p.mask) return;
  p.mask.getContext('2d').clearRect(0, 0, p.w, p.h); p.maskUsed = false; schedule();
});
document.addEventListener('keydown', (ev) => {
  if (ev.target.closest('input, textarea, select') || ev.metaKey || ev.ctrlKey) return;
  if (ev.key === 'm' || ev.key === 'M') setMaskMode(!$('maskMode').checked);
  else if (ev.key === 'Escape' && $('maskMode').checked) setMaskMode(false);
});
view.addEventListener('pointerleave', () => { if (hoverPt) { hoverPt = null; schedule(); } });

view.addEventListener('pointerdown', (ev) => {
  const p = photos[cur]; if (!p) return;
  const [x, y] = toImage(ev);
  if ($('maskMode').checked) {
    painting = { erase: $('maskErase').checked || ev.altKey, last: [x, y] };
    view.setPointerCapture(ev.pointerId);
    paintTo(p, [x, y]); schedule();
    return;
  }
  const best = cornerAt(p, x, y);
  if (best >= 0) { dragging = best; view.setPointerCapture(ev.pointerId); view.classList.add('grabbing'); schedule(); }
});
view.addEventListener('pointermove', (ev) => {
  if ($('maskMode').checked && photos[cur]) {
    hoverPt = toImage(ev);
    if (painting) paintTo(photos[cur], hoverPt);
    schedule();
    return;
  }
  const p = photos[cur]; if (!p) return;
  const [x, y] = toImage(ev);
  if (dragging < 0) {
    const hc = cornerAt(p, x, y);
    if (hc !== hoverCorner) { hoverCorner = hc; view.classList.toggle('grab', hc >= 0); schedule(); }
    return;
  }
  p.quad[dragging] = clampCorner(p, x, y);
  schedule();
});
// Keyboard corner editing: focus the preview, press 1 to 4 to pick a corner, arrows to move it (Shift for bigger steps).
let kbCorner = 0;
view.addEventListener('focus', () => schedule());
view.addEventListener('blur', () => schedule());
view.addEventListener('keydown', (ev) => {
  const p = photos[cur]; if (!p) return;
  if (/^[1-4]$/.test(ev.key)) { kbCorner = +ev.key - 1; ev.preventDefault(); schedule(); return; }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
  if (!dir) return;
  ev.preventDefault();
  const step = (ev.shiftKey ? 10 : 2) * imgPerCss(p);
  const [x, y] = p.quad[kbCorner];
  p.quad[kbCorner] = clampCorner(p, x + dir[0] * step, y + dir[1] * step);
  p.pad = null; schedule();
});
const endDrag = () => {
  if (dragging >= 0 && photos[cur]) photos[cur].pad = null; // let the padding fit the new corners
  dragging = -1; painting = null;
  view.classList.remove('grabbing');
  schedule();
};
view.addEventListener('pointerup', endDrag);
view.addEventListener('pointercancel', endDrag);

/* ---------- export ---------- */

const safe = (t) => t.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || 'name';
const fileFor = (k, n) => `${String(k + 1).padStart(2, '0')}-${safe(n)}.png`;
const toBlob = (c) => new Promise((res) => c.toBlob(res, 'image/png'));
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// minimal store-only ZIP writer
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function makeZip(files) { // [{name, data:Uint8Array}]
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, f.data.length, true); lh.setUint32(22, f.data.length, true); lh.setUint16(26, nm.length, true);
    parts.push(lh.buffer, nm, f.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, f.data.length, true); ch.setUint32(24, f.data.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, offset, true);
    central.push(ch.buffer, nm);
    offset += 30 + nm.length + f.data.length;
  }
  const csize = central.reduce((a, b) => a + b.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

// Make sure the chosen handwriting has loaded before rendering at full size.
const fontReady = () => document.fonts.load(`40px "${$('font').value}"`).catch(() => {});
$('download').addEventListener('click', async () => {
  const k = selName, n = getNames()[k], p = photos[photoFor(k)];
  if (!n || !p) return;
  const btn = $('download'), label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Saving…';
  await fontReady();
  await new Promise((r) => setTimeout(r, 0));
  download(await toBlob(renderPhoto(p, false, n)), fileFor(k, n));
  btn.textContent = label; btn.disabled = false;
  toast(`Saved ${fileFor(k, n)}`);
});
$('downloadAll').addEventListener('click', async () => {
  const names = getNames();
  if (!names.length || !photos.length) return;
  const btn = $('downloadAll'), label = btn.textContent;
  btn.disabled = true;
  await fontReady();
  const files = [];
  for (let k = 0; k < names.length; k++) {
    btn.textContent = `Rendering ${k + 1} of ${names.length}…`;
    await new Promise((r) => setTimeout(r, 0));
    const blob = await toBlob(renderPhoto(photos[photoFor(k)], false, names[k]));
    files.push({ name: fileFor(k, names[k]), data: new Uint8Array(await blob.arrayBuffer()) });
  }
  download(makeZip(files), 'fansign.zip');
  btn.textContent = label; btn.disabled = false;
  toast(`Saved fansign.zip with ${files.length} photo${files.length > 1 ? 's' : ''}`);
});

// ↑/↓ (or ←/→) step through names, ⌘S / Ctrl+S downloads the current one.
document.addEventListener('keydown', (ev) => {
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); if (!$('download').disabled) $('download').click(); return; }
  if (ev.target.closest('input, textarea, select') || ev.target === view || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];
  if (step) { ev.preventDefault(); selectName(selName + step); }
});

// exposed for testing
window.__fansign = { photos, S, renderPhoto, detectBoard, select, get cur() { return cur; } };
$('themeToggle').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('fansign-theme', next); } catch (e) {}
});
loadSettings();
markFont();
syncOutputs();
renderNameList();
updateFontPreviews();
updateHeader();
loadDefaultPhotos();
