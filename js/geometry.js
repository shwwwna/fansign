/* Points are [x, y]. Quads are 4 corners in order: top-left, top-right, bottom-right, bottom-left of the text. */

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Solve for H (3x3, h33 = 1) mapping src[i] -> dst[i] for 4 point pairs. Returns [h11 h12 h13 h21 h22 h23 h31 h32].
export function homography(src, dst) {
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
  return h;
}

export function convexHull(pts) {
  pts = pts.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}

export function signedArea(P) {
  let a = 0;
  for (let i = 0; i < P.length; i++) { const j = (i + 1) % P.length; a += P[i][0] * P[j][1] - P[j][0] * P[i][1]; }
  return a / 2;
}
export const polyArea = (P) => Math.abs(signedArea(P));

export function isConvex(q) {
  let sign = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], c = q[(i + 2) % q.length];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) < 1e-9 || (sign && Math.sign(cr) !== sign)) return false;
    sign = Math.sign(cr);
  }
  return true;
}

export function lineIntersect(p1, p2, p3, p4) {
  const d = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
  if (Math.abs(d) < 1e-9) return null;
  const a = p1[0] * p2[1] - p1[1] * p2[0], b = p3[0] * p4[1] - p3[1] * p4[0];
  return [(a * (p3[0] - p4[0]) - (p1[0] - p2[0]) * b) / d, (a * (p3[1] - p4[1]) - (p1[1] - p2[1]) * b) / d];
}

// Reduce a convex polygon to 4 vertices by repeatedly collapsing the edge that adds the least area.
export function toQuad(hull) {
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

// The 4 vertices of a convex polygon that enclose the most area. Unlike toQuad this keeps to real corners,
// which suits a sheet whose edges bend a little.
export function inscribedQuad(hull) {
  const n = hull.length;
  const tri = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  let top = -1, quad = null;
  for (let i = 0; i < n - 2; i++) for (let j = i + 2; j < n; j++) {
    // best vertex on each side of the diagonal i-j
    let s1 = 0, s2 = 0, a = -1, b = -1;
    for (let k = i + 1; k < j; k++) { const t = tri(hull[i], hull[j], hull[k]); if (t > s1) { s1 = t; a = k; } }
    for (let k = j + 1; k < n + i; k++) { const t = tri(hull[i], hull[j], hull[k % n]); if (t > s2) { s2 = t; b = k % n; } }
    if (a >= 0 && b >= 0 && s1 + s2 > top) { top = s1 + s2; quad = [hull[i], hull[a], hull[j], hull[b]]; }
  }
  return quad;
}

// Order the 4 corners clockwise so that edge 0->1 is the long, most horizontal edge (text runs along it).
export function orderQuad(q) {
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

// Width / height of the real, flat rectangle that shows up as this quad in a w x h photo.
// Comparing side lengths is up to 20% off when the board is tilted, so undo the perspective,
// assuming a typical phone camera (focal length about 0.8x the photo's long side).
export function paperAspect(quad, w, h) {
  const f = 0.8 * Math.max(w, h);
  const H = homography([[0, 0], [1, 0], [1, 1], [0, 1]], quad.map(([x, y]) => [(x - w / 2) / f, (y - h / 2) / f]));
  const a = Math.hypot(H[0], H[3], H[6]) / Math.hypot(H[1], H[4], H[7]);
  if (!Number.isFinite(a)) return 1.414;
  // use the nearest common paper shape when it is close
  for (const t of [1.414, 1.294, 1.333, 1.5, 1.778, 1]) for (const r of [t, 1 / t]) if (Math.abs(a - r) / r < 0.03) return r;
  for (const t of [1.414, 1.294, 1.5, 1.778]) for (const r of [t, 1 / t]) if (Math.abs(a - r) / r < 0.08) return r;
  return clamp(a, 0.3, 3.5);
}
