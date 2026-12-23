/* Finds the sheet or board in a photo.

   1. On a small copy, collect every large area enclosed by edges, at several sensitivities, and every large
      area of one colour. A blank board is a big, even patch, so one of these areas is usually the board.
   2. Turn each area into a four-sided shape and score it: how well the area fills it, how much of its
      outline sits on a real edge in the photo, and how board-like the shape is.
   3. Slide each side of the best candidates onto the nearest strong edge, first small, then at higher resolution. */

import { clamp, convexHull, dist, inscribedQuad, isConvex, lineIntersect, orderQuad, polyArea, signedArea, toQuad } from './geometry.js';

export const DETECT_SIZE = 1200; // longest side of the image to pass in
const SMALL = 300;

const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
const CBRT = new Float32Array(4097); // the Lab curve as a table: this runs three times per pixel
for (let i = 0; i <= 4096; i++) { const t = i / 4096; CBRT[i] = t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
const labF = (t) => { const f = Math.min(t, 0.99999) * 4096, i = f | 0; return CBRT[i] + (CBRT[i + 1] - CBRT[i]) * (f - i); };

// CIELAB planes, downscaled by area averaging. Distances in Lab match how different two colours look.
export function toLab({ data, width, height }, W, H) {
  const L = new Float32Array(W * H), A = new Float32Array(W * H), B = new Float32Array(W * H);
  const sx = width / W, sy = height / H;
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
      let r = 0, g = 0, b = 0;
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const i = (v * width + u) * 4; r += LIN[data[i]]; g += LIN[data[i + 1]]; b += LIN[data[i + 2]]; }
      const n = (x1 - x0) * (y1 - y0); r /= n; g /= n; b /= n;
      const X = labF((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), Y = labF(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = labF((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
      const i = y * W + x;
      L[i] = 116 * Y - 16; A[i] = 500 * (X - Y); B[i] = 200 * (Y - Z);
    }
  }
  return { L, A, B, w: W, h: H };
}

// 3x3 box blur
export function smooth(src, w, h) {
  const t = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) t[i] = (src[x ? i - 1 : i] + src[i] + src[x < w - 1 ? i + 1 : i]) / 3;
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) out[i] = (t[y ? i - w : i] + t[i] + t[y < h - 1 ? i + w : i]) / 3;
  return out;
}
const blurLab = (lab) => ({ ...lab, L: smooth(lab.L, lab.w, lab.h), A: smooth(lab.A, lab.w, lab.h), B: smooth(lab.B, lab.w, lab.h) });

// Colour difference between two points, sampled at the nearest pixel.
function labDiff(lab, x0, y0, x1, y1) {
  const { L, A, B, w, h } = lab;
  const i = clamp(Math.round(y0), 0, h - 1) * w + clamp(Math.round(x0), 0, w - 1);
  const j = clamp(Math.round(y1), 0, h - 1) * w + clamp(Math.round(x1), 0, w - 1);
  return Math.hypot(L[i] - L[j], A[i] - A[j], B[i] - B[j]);
}

/* ---------- 1. candidate regions ---------- */

function erode(src, w, h, n) {
  let a = src;
  for (let k = 0; k < n; k++) {
    const o = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      // the photo's border does not erode, so boards cut off by the frame keep their shape
      o[i] = a[i] & (x ? a[i - 1] : 1) & (x < w - 1 ? a[i + 1] : 1) & (y ? a[i - w] : 1) & (y < h - 1 ? a[i + w] : 1);
    }
    a = o;
  }
  return a;
}

// Connected areas of `mask` with at least `min` pixels, each as a list of pixel indexes.
function components(mask, w, h, min) {
  const n = w * h, seen = new Uint8Array(n), st = new Int32Array(n), out = [];
  for (let s = 0; s < n; s++) {
    if (!mask[s] || seen[s]) continue;
    // st doubles as the queue and the list of visited pixels
    let end = 1; st[0] = s; seen[s] = 1;
    for (let k = 0; k < end; k++) {
      const i = st[k], x = i % w;
      if (x && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; st[end++] = i - 1; }
      if (x < w - 1 && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; st[end++] = i + 1; }
      if (i >= w && mask[i - w] && !seen[i - w]) { seen[i - w] = 1; st[end++] = i - w; }
      if (i < n - w && mask[i + w] && !seen[i + w]) { seen[i + w] = 1; st[end++] = i + w; }
    }
    if (end >= min) out.push(st.slice(0, end));
  }
  return out;
}

function candidates(lab, edge) {
  const { L, A, B, w, h } = lab, out = [], n = w * h, min = n * 0.015;
  // Each large area of the mask becomes a candidate; eroding it first cuts leaks into the wall or clothing.
  const propose = (mask, sizes) => {
    let m = mask, done = 0;
    for (const r of sizes) {
      m = erode(m, w, h, r - done); done = r;
      const parts = components(m, w, h, min);
      if (!parts.length) break;
      for (const part of parts) {
        const hull = convexHull(outline(part, w, h));
        if (hull.length < 4) continue;
        const size = polyArea(hull), fill = Math.min(1, part.length / size);
        for (const tight of [toQuad(hull), inscribedQuad(hull)]) {
          const q = tight && grow(tight, r + 1);
          if (q && isConvex(q)) { const a = polyArea(tight); out.push({ q, fill, fit: Math.min(size, a) / Math.max(size, a) }); }
        }
      }
    }
  };

  // Areas enclosed by edges, from faint edges (white paper on a white wall) to strong ones (a printed sheet).
  for (const limit of [1.6, 2.4, 3.6, 5.5, 9]) {
    const mask = new Uint8Array(n);
    for (let i = 0; i < n; i++) mask[i] = edge[i] < limit ? 1 : 0;
    propose(mask, [1, 2, 4, 7]);
  }

  // Areas of one colour, for boards whose outline has gaps.
  const step = Math.max(8, Math.round(Math.max(w, h) / 9)), st = new Int32Array(n);
  for (const tol of [7, 14]) {
    const taken = new Uint8Array(n), barrier = tol * 0.75;
    for (let sy = step >> 1; sy < h; sy += step) for (let sx = step >> 1; sx < w; sx += step) {
      const s = sy * w + sx;
      if (taken[s] || edge[s] > barrier) continue;
      const mask = new Uint8Array(n), l0 = L[s], a0 = A[s], b0 = B[s];
      let end = 1; st[0] = s; mask[s] = 1;
      const visit = (j) => {
        if (mask[j] || edge[j] > barrier) return;
        const dl = (L[j] - l0) * 0.55, da = A[j] - a0, db = B[j] - b0; // boards are unevenly lit, so lightness counts less
        if (dl * dl + da * da + db * db < tol * tol) { mask[j] = 1; st[end++] = j; }
      };
      for (let k = 0; k < end; k++) {
        const i = st[k], x = i % w;
        if (x) visit(i - 1);
        if (x < w - 1) visit(i + 1);
        if (i >= w) visit(i - w);
        if (i < n - w) visit(i + w);
      }
      if (end < n * 0.02) continue;
      for (let i = 0; i < n; i++) taken[i] |= mask[i];
      propose(mask, [1, 4]);
    }
  }
  return out;
}

// Leftmost and rightmost pixel of each row: enough for the hull, far fewer points.
function outline(idx, w, h) {
  const lo = new Int32Array(h).fill(w), hi = new Int32Array(h).fill(-1);
  for (const i of idx) { const x = i % w, y = (i / w) | 0; if (x < lo[y]) lo[y] = x; if (x > hi[y]) hi[y] = x; }
  const pts = [];
  for (let y = 0; y < h; y++) if (hi[y] >= 0) { pts.push([lo[y], y]); if (hi[y] !== lo[y]) pts.push([hi[y], y]); }
  return pts;
}

// Move every side outwards by d (undoes the erosion).
function grow(q, d) {
  const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
  const sides = q.map((a, i) => {
    const b = q[(i + 1) % 4], l = dist(a, b) || 1;
    let nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
    if ((a[0] - cx) * nx + (a[1] - cy) * ny < 0) { nx = -nx; ny = -ny; }
    return [[a[0] + nx * d, a[1] + ny * d], [b[0] + nx * d, b[1] + ny * d]];
  });
  return corners(sides);
}
function corners(sides) {
  const q = sides.map((s, i) => { const p = sides[(i + 3) % 4]; return lineIntersect(p[0], p[1], s[0], s[1]); });
  return q.every(Boolean) ? q : null;
}

/* ---------- 2. scoring ---------- */

// How much of the outline lies on a real edge (0 to 1), and how much of it is inside the photo.
// A sample only counts in full when the colour just inside it is the board's own colour, `med`.
function edgeSupport(lab, q, noise, med) {
  const { L, A, B, w, h } = lab;
  const out = signedArea(q) > 0 ? 1 : -1;
  let sum = 0, seen = 0, total = 0, worst = 1;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], len = dist(a, b), n = Math.max(8, Math.round(len / 4));
    const nx = (out * (b[1] - a[1])) / len, ny = (-out * (b[0] - a[0])) / len;
    let hit = 0, cnt = 0;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
      total += len / n;
      if (x < 3 || y < 3 || x > w - 4 || y > h - 4) continue;
      cnt++;
      let g = 0;
      for (const o of [-1.5, 0, 1.5]) g = Math.max(g, labDiff(lab, x + nx * (o - 2), y + ny * (o - 2), x + nx * (o + 2), y + ny * (o + 2)));
      const j = clamp(Math.round(y - ny * 4), 0, h - 1) * w + clamp(Math.round(x - nx * 4), 0, w - 1);
      const own = Math.hypot((L[j] - med[0]) * 0.5, A[j] - med[1], B[j] - med[2]);
      hit += clamp((g - noise) / (noise + 2.5), 0, 1) * clamp(1.5 - own / 14, 0.15, 1);
    }
    if (cnt) { const s = hit / cnt; sum += s * cnt * (len / n); seen += cnt * (len / n); if (cnt > n * 0.3) worst = Math.min(worst, s); }
  }
  return { support: seen ? sum / seen : 0, worst, visible: seen / total };
}

function shapeScore(q) {
  let s = 1;
  for (let i = 0; i < 4; i++) {
    const p = q[(i + 3) % 4], c = q[i], n = q[(i + 1) % 4];
    const cos = ((p[0] - c[0]) * (n[0] - c[0]) + (p[1] - c[1]) * (n[1] - c[1])) / (dist(p, c) * dist(n, c) || 1);
    s *= clamp(1.25 - Math.abs(cos) * 1.1, 0.05, 1); // corners near 90°
  }
  const a = [0, 1, 2, 3].map((i) => dist(q[i], q[(i + 1) % 4]));
  const r1 = Math.min(a[0], a[2]) / Math.max(a[0], a[2]), r2 = Math.min(a[1], a[3]) / Math.max(a[1], a[3]);
  s *= clamp(r1 * 1.6, 0.05, 1) * clamp(r2 * 1.6, 0.05, 1); // opposite sides similar
  const asp = (a[0] + a[2]) / (a[1] + a[3]), e = Math.max(asp, 1 / asp);
  return s * (e > 2.2 ? clamp(1 - (e - 2.2) * 0.5, 0.1, 1) : 1);
}

// How even and how board-like the colour inside is: flat, light areas score high; skin tones, patterns and dark
// clothing score low. `white` is the lightness of the brightest parts of the photo.
function surface(lab, q, white) {
  const v = [];
  for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) {
    const s = i / 10, t = j / 10;
    const x = (q[0][0] * (1 - s) + q[1][0] * s) * (1 - t) + (q[3][0] * (1 - s) + q[2][0] * s) * t;
    const y = (q[0][1] * (1 - s) + q[1][1] * s) * (1 - t) + (q[3][1] * (1 - s) + q[2][1] * s) * t;
    if (x < 0 || y < 0 || x >= lab.w || y >= lab.h) continue;
    const k = (y | 0) * lab.w + (x | 0); v.push([lab.L[k], lab.A[k], lab.B[k]]);
  }
  if (v.length < 12) return null;
  const med = [0, 1, 2].map((c) => v.map((p) => p[c]).sort((a, b) => a - b)[v.length >> 1]);
  const even = v.filter((p) => Math.hypot((p[0] - med[0]) * 0.6, p[1] - med[1], p[2] - med[2]) < 11).length / v.length;
  const light = clamp(med[0] / white, 0, 1), skin = med[1] > 6 && med[2] > 5 && med[0] < 92;
  return { med, s: even * even * (0.42 + 0.58 * light ** 1.5) * (Math.hypot(med[1], med[2]) > 24 ? 0.8 : 1) * (skin ? 0.65 : 1) };
}

function score(lab, c, noise, white) {
  const { w, h } = lab, area = polyArea(c.q) / (w * h);
  if (area < 0.02 || area > 1.3 || !isConvex(c.q)) return 0;
  const surf = surface(lab, c.q, white);
  if (!surf) return 0;
  const e = edgeSupport(lab, c.q, noise, surf.med);
  if (e.visible < 0.35) return 0;
  // people hold the board near the middle of the photo
  const cx = c.q.reduce((s, p) => s + p[0], 0) / 4 / w - 0.5, cy = c.q.reduce((s, p) => s + p[1], 0) / 4 / h - 0.5;
  const centre = clamp(1.15 - Math.hypot(cx, cy * 0.7) * 1.1, 0.5, 1);
  return Math.min(area, 0.4) ** 0.6 * clamp(area / 0.06, 0.4, 1) * (e.support * e.support) * (0.35 + 0.65 * e.worst) * (0.3 + 0.7 * e.visible)
    * shapeScore(c.q) * surf.s * (0.4 + 0.6 * c.fill) * c.fit * c.fit * centre;
}

/* ---------- 3. refinement ---------- */

// Pull each side onto the strongest nearby edge: search along the normal at many points, then fit a line that
// ignores outliers (fingers, text). `reach` is the search distance in pixels.
function refine(lab, q, reach, gap) {
  const { w, h } = lab;
  const sides = q.map((a, i) => {
    const b = q[(i + 1) % 4], len = dist(a, b), ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, nx = uy, ny = -ux;
    const n = clamp(Math.round(len / 5), 16, 90), pts = [];
    for (let k = 0; k < n; k++) {
      const t = 0.04 + (0.92 * (k + 0.5)) / n, x = a[0] + ux * len * t, y = a[1] + uy * len * t;
      let best = 0, bo = 0;
      for (let o = -reach; o <= reach; o += 0.5) {
        const X = x + nx * o, Y = y + ny * o;
        if (X < gap || Y < gap || X > w - 1 - gap || Y > h - 1 - gap) continue;
        const g = labDiff(lab, X - nx * gap, Y - ny * gap, X + nx * gap, Y + ny * gap) * (1 - 0.35 * Math.abs(o) / reach);
        if (g > best) { best = g; bo = o; }
      }
      if (best > 2.5) pts.push([len * t, bo, Math.min(best, 4)]);
    }
    if (pts.length < Math.max(6, n * 0.25)) return [a, b];
    // best line through any two samples, by weight of the samples close to it
    let top = 0, line = null; const tol = Math.max(0.8, reach * 0.2);
    for (let s = 0; s < pts.length; s++) for (let u = s + Math.max(2, pts.length >> 2); u < pts.length; u++) {
      const m = (pts[u][1] - pts[s][1]) / (pts[u][0] - pts[s][0]), c = pts[s][1] - m * pts[s][0];
      let v = 0;
      for (const p of pts) { const d = Math.abs(p[1] - m * p[0] - c); if (d < tol) v += p[2] * (1 - d / tol / 2); }
      if (v > top) { top = v; line = [m, c]; }
    }
    if (!line) return [a, b];
    // least squares on the inliers
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const [px, py, g] of pts) if (Math.abs(py - line[0] * px - line[1]) < tol) { sw += g; sx += g * px; sy += g * py; sxx += g * px * px; sxy += g * px * py; }
    const den = sw * sxx - sx * sx;
    if (Math.abs(den) > 1e-6) { const m = (sw * sxy - sx * sy) / den; line = [m, (sy - m * sx) / sw]; }
    const at = (d) => { const o = line[0] * d + line[1]; return [a[0] + ux * d + nx * o, a[1] + uy * d + ny * o]; };
    return [at(0), at(len)];
  });
  const r = corners(sides);
  return r && isConvex(r) && r.every((p, i) => dist(p, q[i]) < reach * 6) ? r : q;
}

/* ---------- entry point ---------- */

// image: {data (RGBA), width, height}. Returns the 4 corners in image pixels, or null when nothing looks like a board.
export function detectBoard(image, debug) {
  const { width, height } = image, k = Math.min(1, SMALL / Math.max(width, height));
  const w = Math.max(16, Math.round(width * k)), h = Math.max(16, Math.round(height * k));
  const lab = blurLab(toLab(image, w, h));
  const edge = new Float32Array(w * h), some = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const g = Math.max(labDiff(lab, x - 1, y, x + 1, y), labDiff(lab, x, y - 1, x, y + 1));
    edge[y * w + x] = g;
    if ((x + y * 7) % 11 === 0) some.push(g);
  }
  const noise = clamp(some.sort((a, b) => a - b)[some.length >> 1], 0.6, 2.5) * 1.2;

  const white = Math.max(20, Float32Array.from(lab.L).sort()[Math.floor(w * h * 0.95)]);

  let list = candidates(lab, edge);
  for (const c of list) c.s = score(lab, c, noise, white);
  list = list.filter((c) => c.s > 0).sort((a, b) => b.s - a.s).slice(0, 14);
  for (const c of list) {
    c.q = refine(lab, refine(lab, c.q, 7, 2), 3, 1.5);
    c.s = score(lab, c, noise, white);
  }
  list.sort((a, b) => b.s - a.s);
  if (debug) debug.list = list;
  const best = list[0];
  if (!best || best.s < 0.045) return null;

  // finish at higher resolution
  const full = blurLab(toLab(image, width, height));
  let q = best.q.map(([x, y]) => [((x + 0.5) * width) / w - 0.5, ((y + 0.5) * height) / h - 0.5]);
  const r = Math.max(3, 2.2 / k);
  q = refine(full, refine(full, q, r, 3), Math.max(2, r / 2.5), 2);
  return orderQuad(q);
}
