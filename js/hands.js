/* Finds whatever is in front of the board (fingers, hair, a sleeve), so the writing goes behind it.

   Model the bare board's colour, letting it vary smoothly with the light, then mark areas that clearly differ from it
   and reach in from the board's edge. Marks in the middle, such as something already written, are left alone. */

import { clamp, homography } from './geometry.js';
import { smooth, toLab } from './detect.js';

export const HANDS_SIZE = 900; // longest side of the image to pass in
const THIN = 0.013; // half the width of the thinnest finger, as a share of the board's size

// image: {data (RGBA), width, height}, quad in its pixels. Returns one byte per pixel (255 = in front of the board), or null.
export function findHands(image, quad) {
  const { width: w, height: h } = image, n = w * h;
  const lab = toLab(image, w, h), L = smooth(lab.L, w, h), A = smooth(lab.A, w, h), B = smooth(lab.B, w, h);
  const H = homography(quad, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  const U = new Float32Array(n).fill(-1), V = new Float32Array(n), idx = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = H[6] * x + H[7] * y + 1, u = (H[0] * x + H[1] * y + H[2]) / d, v = (H[3] * x + H[4] * y + H[5]) / d;
    if (d > 0 && u >= 0 && u <= 1 && v >= 0 && v <= 1) { const i = y * w + x; U[i] = u; V[i] = v; idx.push(i); }
  }
  if (idx.length < 400) return null;

  // the board's colour: start from the median, then fit a smooth surface to the pixels that agree with it
  const pick = idx.filter((_, k) => k % Math.max(1, Math.floor(idx.length / 4000)) === 0);
  const planes = [L, A, B], weight = [0.35, 1, 1]; // shadows change lightness, not colour, so lightness counts less
  let coef = planes.map((p) => { const s = pick.map((i) => p[i]).sort((a, b) => a - b); return [s[s.length >> 1], 0, 0, 0, 0, 0]; });
  const at = (c, u, v) => c[0] + c[1] * u + c[2] * v + c[3] * u * u + c[4] * u * v + c[5] * v * v;
  const off = (i) => { let s = 0; for (let k = 0; k < 3; k++) { const d = (planes[k][i] - at(coef[k], U[i], V[i])) * weight[k]; s += d * d; } return Math.sqrt(s); };
  for (const limit of [16, 10, 7]) {
    const good = pick.filter((i) => off(i) < limit);
    if (good.length < pick.length * 0.3) return null; // no clear board colour: better to hide nothing
    coef = planes.map((p, k) => fit(good, U, V, p) || coef[k]);
  }

  // Strong differences, extended through weaker ones next to them. Skin is redder than nearly any board, and shadows are
  // not, so a shift toward red counts sooner than any other.
  const mark = new Uint8Array(n), weak = new Uint8Array(n), stack = [];
  for (const i of idx) {
    const d = off(i), red = A[i] - at(coef[1], U[i], V[i]);
    if (d > (red > 2.5 ? 4 : 5.5)) weak[i] = 1;
    if (d > (red > 4 ? 6 : 10)) { mark[i] = 1; stack.push(i); }
  }
  while (stack.length) {
    const i = stack.pop(), x = i % w;
    for (const j of [x ? i - 1 : i, x < w - 1 ? i + 1 : i, i - w, i + w]) if (j >= 0 && j < n && weak[j] && !mark[j]) { mark[j] = 1; stack.push(j); }
  }
  dropThin(mark, w, h, THIN * Math.sqrt(idx.length));

  // keep the areas that reach well in from the edge; drop specks and inner marks
  const seen = new Uint8Array(n), out = new Uint8Array(n);
  let total = 0;
  for (const s of idx) {
    if (!mark[s] || seen[s]) continue;
    const part = [s]; seen[s] = 1;
    let edge = false, depth = 0;
    for (let k = 0; k < part.length; k++) {
      const i = part[k], x = i % w, m = Math.min(U[i], 1 - U[i], V[i], 1 - V[i]);
      if (m < 0.02 || x === 0 || x === w - 1 || i < w || i >= n - w) edge = true;
      depth = Math.max(depth, m);
      for (const j of [x ? i - 1 : i, x < w - 1 ? i + 1 : i, i - w, i + w]) if (j >= 0 && j < n && mark[j] && !seen[j]) { seen[j] = 1; part.push(j); }
    }
    if (!edge || depth < 0.035 || part.length < idx.length * 0.0008) continue;
    total += part.length;
    for (const i of part) out[i] = 1;
  }
  if (!total || total > idx.length * 0.4) return null;

  fillHoles(out, U, w, h);
  // one pixel wider, then soft edges
  const wide = new Float32Array(n);
  for (const i of idx) { const x = i % w; if (out[i] || (x && out[i - 1]) || (x < w - 1 && out[i + 1]) || out[i - w] || out[i + w]) wide[i] = 255; }
  return Uint8ClampedArray.from(smooth(wide, w, h));
}

// Distance (in pixels, roughly) from every pixel to the nearest one where `from` is `value`.
function distanceTo(from, value, w, h) {
  const d = new Float32Array(w * h), far = w + h, S = Math.SQRT2;
  for (let i = 0; i < d.length; i++) d[i] = from[i] === value ? 0 : far;
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
    if (x) d[i] = Math.min(d[i], d[i - 1] + 1);
    if (y) d[i] = Math.min(d[i], d[i - w] + 1, x ? d[i - w - 1] + S : far, x < w - 1 ? d[i - w + 1] + S : far);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1, i = y * w + x; x >= 0; x--, i--) {
    if (x < w - 1) d[i] = Math.min(d[i], d[i + 1] + 1);
    if (y < h - 1) d[i] = Math.min(d[i], d[i + w] + 1, x < w - 1 ? d[i + w + 1] + S : far, x ? d[i + w - 1] + S : far);
  }
  return d;
}

// Remove what is thinner than a finger: ruled lines, print, slivers along the outline.
function dropThin(mark, w, h, r) {
  const inner = distanceTo(mark, 0, w, h), core = new Uint8Array(w * h);
  for (let i = 0; i < core.length; i++) core[i] = inner[i] > r ? 1 : 0;
  const near = distanceTo(core, 1, w, h);
  for (let i = 0; i < mark.length; i++) if (near[i] > r + 1) mark[i] = 0;
}

// Pale nails and highlights look like paper: fill gaps that the marked area closes off completely.
function fillHoles(out, U, w, h) {
  const n = w * h, open = new Uint8Array(n), st = [];
  const visit = (j) => { if (!open[j] && !out[j] && U[j] >= 0) { open[j] = 1; st.push(j); } };
  // the bare board is the largest unmarked area; anything it cannot reach is a hole
  let best = [];
  const seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (seen[s] || out[s] || U[s] < 0) continue;
    const part = [s]; seen[s] = 1;
    for (let k = 0; k < part.length; k++) {
      const i = part[k], x = i % w;
      for (const j of [x ? i - 1 : i, x < w - 1 ? i + 1 : i, i - w, i + w]) if (j >= 0 && j < n && !seen[j] && !out[j] && U[j] >= 0) { seen[j] = 1; part.push(j); }
    }
    if (part.length > best.length) best = part;
  }
  if (!best.length) return;
  visit(best[0]);
  while (st.length) { const i = st.pop(), x = i % w; if (x) visit(i - 1); if (x < w - 1) visit(i + 1); if (i >= w) visit(i - w); if (i < n - w) visit(i + w); }
  // only small gaps: a corner of the board cut off by an arm is still board
  const gaps = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (gaps[s] || open[s] || out[s] || U[s] < 0) continue;
    const part = [s]; gaps[s] = 1;
    for (let k = 0; k < part.length; k++) {
      const i = part[k], x = i % w;
      for (const j of [x ? i - 1 : i, x < w - 1 ? i + 1 : i, i - w, i + w]) if (j >= 0 && j < n && !gaps[j] && !open[j] && !out[j] && U[j] >= 0) { gaps[j] = 1; part.push(j); }
    }
    if (part.length < best.length * 0.01) for (const i of part) out[i] = 1;
  }
}

// Least squares for c0 + c1 u + c2 v + c3 u² + c4 uv + c5 v².
function fit(points, U, V, plane) {
  const M = Array.from({ length: 6 }, () => new Float64Array(7));
  for (const i of points) {
    const u = U[i], v = V[i], t = [1, u, v, u * u, u * v, v * v];
    for (let r = 0; r < 6; r++) { for (let c = 0; c < 6; c++) M[r][c] += t[r] * t[c]; M[r][6] += t[r] * plane[i]; }
  }
  for (let r = 0; r < 6; r++) M[r][r] += points.length * 1e-5; // keeps it stable when the points cover little of the board
  for (let c = 0; c < 6; c++) {
    let p = c;
    for (let r = c + 1; r < 6; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-9) return null;
    for (let r = 0; r < 6; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 7; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => clamp(r[6] / r[i], -400, 400));
}
