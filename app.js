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
  box.textContent = '';
  getNames().forEach((n, k) => {
    const row = document.createElement('div');
    row.className = 'nameRow' + (k === selName ? ' active' : '');
    const label = document.createElement('span');
    label.className = 'n'; label.textContent = `${k + 1}. ${n}`;
    row.appendChild(label);
    if (photos.length) {
      const sel = document.createElement('select');
      sel.title = 'Photo for this name';
      photos.forEach((_, i) => sel.add(new Option('photo ' + (i + 1), i)));
      sel.value = photoFor(k);
      sel.addEventListener('click', (e) => e.stopPropagation());
      sel.addEventListener('change', () => { assign[k] = +sel.value; selName = k; syncPreviewPhoto(); renderNameList(); schedule(); });
      row.appendChild(sel);
    }
    row.addEventListener('click', () => { selName = k; renderNameList(); updateFontPreviews(); syncPreviewPhoto(); schedule(); });
    box.appendChild(row);
  });
}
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
  btn.querySelector('.prev').style.fontFamily = `"${name}", cursive`;
  btn.querySelector('.fn').textContent = name;
  btn.addEventListener('click', () => { $('font').value = name; markFont(); schedule(); });
  fontList.appendChild(btn);
  fontLabels.push(btn);
}
function markFont() {
  for (const b of fontLabels) b.classList.toggle('active', b.dataset.font === $('font').value);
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

const ranges = ['size', 'leading', 'bold', 'tilt', 'wobble', 'opacity', 'ox', 'oy', 'margin'];
function S() {
  const g = (id) => $(id).value;
  return {
    font: g('font'), color: g('color'),
    size: +g('size'), leading: +g('leading'), bold: +g('bold'), align: g('align'),
    tilt: +g('tilt'), wobble: +g('wobble'), opacity: +g('opacity'),
    ox: +g('ox'), oy: +g('oy'), margin: +g('margin'),
    shrink: $('shrink').checked,
  };
}
function syncOutputs() {
  for (const id of ranges) $(id).parentElement.querySelector('output').textContent = $(id).value;
}
for (const el of document.querySelectorAll('#panel input, #panel select, #panel textarea')) {
  el.addEventListener('input', () => {
    if (el.id === 'aspect' && photos[cur]) photos[cur].aspect = Math.max(0.2, +el.value || 1.414);
    syncOutputs();
    if (el.id === 'names') { clampSel(); renderNameList(); updateFontPreviews(); }
    syncPreviewPhoto();
    schedule();
  });
}
syncOutputs();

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
  const fontStr = (px) => `${px}px "${s.font}"`;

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

  ctx.save();
  ctx.translate(W / 2 + (s.ox / 100) * W, H / 2 + (s.oy / 100) * H);
  ctx.rotate((s.tilt * Math.PI) / 180);
  ctx.translate(-W / 2, -H / 2);
  ctx.fillStyle = s.color;
  ctx.strokeStyle = s.color;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.textBaseline = 'alphabetic';

  const blockH = lines.length * size * s.leading;
  const top = m + (availH - blockH) / 2;
  const r = rng(hash(name));
  lines.forEach((ln, row) => {
    const jr = (r() - 0.5) * 2, jx = (r() - 0.5) * 2, jy = (r() - 0.5) * 2, js = (r() - 0.5) * 2;
    const w = s.wobble;
    const px = size * (1 + js * 0.04 * w);
    ctx.font = fontStr(px);
    ctx.lineWidth = px * 0.025 * s.bold;
    const tw = ctx.measureText(ln).width;
    let x = m;
    if (s.align === 'center') x = m + (availW - tw) / 2;
    else if (s.align === 'right') x = m + availW - tw;
    const y = top + row * size * s.leading + size * 0.8;
    ctx.save();
    ctx.translate(x + tw / 2 + jx * size * 0.1 * w, y + jy * size * 0.06 * w);
    ctx.rotate((jr * 1.6 * w * Math.PI) / 180);
    ctx.fillText(ln, -tw / 2, 0);
    if (ctx.lineWidth > 0.01) ctx.strokeText(ln, -tw / 2, 0);
    ctx.restore();
  });
  ctx.restore();
  return c;
}

/* ---------- warp + composite ---------- */

function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

// Composite the flat text canvas onto `out` (ImageData of the whole photo) using multiply blending.
function warpOnto(out, w, h, quad, flat, opacity) {
  const Wf = flat.width, Hf = flat.height;
  const tex = flat.getContext('2d').getImageData(0, 0, Wf, Hf).data;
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
      for (let k = 0; k < 3; k++) {
        // premultiplied colour sample
        const pc = (tex[i00 + k] * a00 * w00 + tex[i10 + k] * a10 * w10 + tex[i01 + k] * a01 * w01 + tex[i11 + k] * a11 * w11) / (255 * 255);
        const factor = 1 - opacity * (al - pc);
        px[o + k] = px[o + k] * factor;
      }
    }
  }
}

function buildFlat(p, s, name) {
  const longest = Math.max(dist(p.quad[0], p.quad[1]), dist(p.quad[3], p.quad[2]));
  const Wf = Math.min(3000, Math.max(600, longest * 1.4));
  const Hf = Wf / p.aspect;
  return drawFlat(Wf, Hf, s, name);
}

// Render onto a fresh canvas of the photo size. Returns the canvas.
function renderPhoto(p, overlay, name) {
  const c = document.createElement('canvas');
  c.width = p.w; c.height = p.h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(p.img, 0, 0);
  const s = S();
  if (name) {
    const data = ctx.getImageData(0, 0, p.w, p.h);
    warpOnto(data, p.w, p.h, p.quad, buildFlat(p, s, name), s.opacity);
    ctx.putImageData(data, 0, 0);
  }
  if (overlay && $('guides').checked) drawOverlay(ctx, p);
  return c;
}

function drawOverlay(ctx, p) {
  const k = Math.max(p.w, p.h) / 900;
  const q = p.quad;
  ctx.save();
  ctx.lineWidth = 2 * k;
  ctx.strokeStyle = '#7b7bff';
  ctx.fillStyle = 'rgba(123,123,255,.10)';
  ctx.beginPath();
  q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // text direction arrow along the top edge
  const mx = (q[0][0] + q[1][0]) / 2, my = (q[0][1] + q[1][1]) / 2;
  const ang = Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]);
  ctx.translate(mx, my); ctx.rotate(ang);
  ctx.beginPath(); ctx.moveTo(-12 * k, -8 * k); ctx.lineTo(12 * k, 0); ctx.lineTo(-12 * k, 8 * k); ctx.closePath();
  ctx.fillStyle = '#ffd24a'; ctx.fill();
  ctx.restore();
  q.forEach(([x, y], i) => {
    ctx.beginPath(); ctx.arc(x, y, 9 * k, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? '#ffd24a' : '#7b7bff'; ctx.fill();
    ctx.lineWidth = 2 * k; ctx.strokeStyle = '#fff'; ctx.stroke();
  });
}

function schedule() {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; draw(); });
}

function draw() {
  const p = photos[cur];
  if (!p) return;
  // Pad the editor canvas so corner handles dragged outside the photo stay visible and grabbable.
  const [px, py] = viewPad(p);
  const W = p.w + 2 * px, H = p.h + 2 * py;
  if (view.width !== W || view.height !== H) { view.width = W; view.height = H; }
  vctx.fillStyle = '#0c0c10';
  vctx.fillRect(0, 0, W, H);
  vctx.drawImage(renderPhoto(p, false, currentName()), px, py);
  if ($('guides').checked) {
    vctx.save(); vctx.translate(px, py); drawOverlay(vctx, p); vctx.restore();
  }
}
function viewPad(p) { return [Math.round(p.w * 0.25), Math.round(p.h * 0.25)]; }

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
  document.querySelectorAll('#thumbs img').forEach((el, k) => el.classList.toggle('active', k === i));
  $('aspect').value = p.aspect.toFixed(3);
  $('empty').hidden = true; view.hidden = false;
  draw();
}

$('file').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  for (const file of files) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { continue; }
    const p = { name: file.name.replace(/\.[^.]+$/, ''), img, w: img.naturalWidth, h: img.naturalHeight, quad: null, aspect: 1.414 };
    runDetect(p);
    photos.push(p);
    const th = document.createElement('img');
    th.src = url; th.title = file.name;
    const idx = photos.length - 1;
    th.addEventListener('click', () => { assign[selName] = idx; select(idx); renderNameList(); });
    $('thumbs').appendChild(th);
    if (cur < 0) select(photoFor(selName) >= 0 ? photoFor(selName) : idx);
  }
  e.target.value = '';
  renderNameList();
  syncPreviewPhoto();
});

$('detect').addEventListener('click', () => {
  const p = photos[cur]; if (!p) return;
  if (!runDetect(p)) alert('Could not find the board. Drag the corners manually.');
  $('aspect').value = p.aspect.toFixed(3);
  draw();
});
$('resetQuad').addEventListener('click', () => {
  const p = photos[cur]; if (!p) return;
  p.quad = defaultQuad(p); p.aspect = 1.414; $('aspect').value = '1.414'; draw();
});
$('rotate').addEventListener('click', () => {
  const p = photos[cur]; if (!p) return;
  p.quad = [p.quad[1], p.quad[2], p.quad[3], p.quad[0]];
  p.aspect = 1 / p.aspect;
  $('aspect').value = p.aspect.toFixed(3);
  draw();
});

/* ---------- corner dragging ---------- */

function toImage(ev) {
  const r = view.getBoundingClientRect();
  const [px, py] = viewPad(photos[cur]);
  return [((ev.clientX - r.left) / r.width) * view.width - px, ((ev.clientY - r.top) / r.height) * view.height - py];
}
view.addEventListener('pointerdown', (ev) => {
  const p = photos[cur]; if (!p) return;
  const [x, y] = toImage(ev);
  const k = view.width / view.getBoundingClientRect().width;
  let best = -1, bd = 28 * k;
  p.quad.forEach((q, i) => { const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = i; } });
  if (best >= 0) { dragging = best; view.setPointerCapture(ev.pointerId); }
});
view.addEventListener('pointermove', (ev) => {
  if (dragging < 0) return;
  const p = photos[cur];
  const [x, y] = toImage(ev);
  p.quad[dragging] = [Math.max(-p.w * 0.2, Math.min(p.w * 1.2, x)), Math.max(-p.h * 0.2, Math.min(p.h * 1.2, y))];
  schedule();
});
const endDrag = () => { dragging = -1; };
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

$('download').addEventListener('click', async () => {
  const k = selName, n = getNames()[k], p = photos[photoFor(k)];
  if (n && p) download(await toBlob(renderPhoto(p, false, n)), fileFor(k, n));
});
$('downloadAll').addEventListener('click', async () => {
  const names = getNames();
  if (!names.length || !photos.length) return;
  const btn = $('downloadAll'), label = btn.textContent;
  btn.disabled = true;
  const files = [];
  for (let k = 0; k < names.length; k++) {
    btn.textContent = `Rendering ${k + 1}/${names.length}...`;
    await new Promise((r) => setTimeout(r, 0));
    const blob = await toBlob(renderPhoto(photos[photoFor(k)], false, names[k]));
    files.push({ name: fileFor(k, names[k]), data: new Uint8Array(await blob.arrayBuffer()) });
  }
  download(makeZip(files), 'fansign.zip');
  btn.textContent = label; btn.disabled = false;
});

// exposed for testing
window.__fansign = { photos, S, renderPhoto, detectBoard, select, get cur() { return cur; } };
renderNameList();
updateFontPreviews();
