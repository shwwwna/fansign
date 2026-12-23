/* Warps the flat text onto the board and blends it into the photo. */

import { clamp, dist, homography } from './geometry.js';
import { drawFlat } from './text.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// Blend `flat` (a canvas) into `px`, the pixels of the w x h area whose top-left corner is (x0, y0) in the photo.
// Ink darkens the board (multiply), so paper texture and shadows show through. `cover` paints over it instead,
// for white or metallic pens on a dark board.
function warpOnto(px, x0, y0, w, h, quad, flat, opacity, mask, cover) {
  const Wf = flat.width, Hf = flat.height;
  const tex = flat._tex || (flat._tex = flat.getContext('2d').getImageData(0, 0, Wf, Hf).data);
  const [a, b, c, d, e, f, g, hq] = homography(quad, [[0, 0], [Wf, 0], [Wf, Hf], [0, Hf]]); // photo -> flat
  for (let y = 0; y < h; y++) {
    const Y = y + y0;
    for (let x = 0; x < w; x++) {
      const X = x + x0;
      const den = g * X + hq * Y + 1;
      const u = (a * X + b * Y + c) / den;
      const v = (d * X + e * Y + f) / den;
      if (!(u >= 0 && v >= 0 && u < Wf - 1 && v < Hf - 1)) continue;
      const iu = u | 0, iv = v | 0, i00 = (iv * Wf + iu) * 4, i10 = i00 + 4, i01 = i00 + Wf * 4, i11 = i01 + 4;
      const a00 = tex[i00 + 3], a10 = tex[i10 + 3], a01 = tex[i01 + 3], a11 = tex[i11 + 3];
      if (!(a00 | a10 | a01 | a11)) continue;
      const fu = u - iu, fv = v - iv;
      const w00 = (1 - fu) * (1 - fv) * a00, w10 = fu * (1 - fv) * a10, w01 = (1 - fu) * fv * a01, w11 = fu * fv * a11;
      const o = (y * w + x) * 4;
      const k = mask ? opacity * (1 - mask[o + 3] / 255) : opacity;
      if (k <= 0) continue;
      const al = (w00 + w10 + w01 + w11) / 255;
      for (let ch = 0; ch < 3; ch++) {
        // premultiplied colour sample
        const pc = (tex[i00 + ch] * w00 + tex[i10 + ch] * w10 + tex[i01 + ch] * w01 + tex[i11 + ch] * w11) / 65025;
        px[o + ch] = cover ? px[o + ch] * (1 - k * al) + 255 * k * pc : px[o + ch] * (1 - k * (al - pc));
      }
    }
  }
}

const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

// True when the pen is lighter than a dark board, so ink has to cover the board instead of darkening it.
function needsCover(px, x0, y0, w, h, quad, color) {
  const v = [];
  for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) {
    const s = i / 8, t = j / 8;
    const x = Math.round((quad[0][0] * (1 - s) + quad[1][0] * s) * (1 - t) + (quad[3][0] * (1 - s) + quad[2][0] * s) * t) - x0;
    const y = Math.round((quad[0][1] * (1 - s) + quad[1][1] * s) * (1 - t) + (quad[3][1] * (1 - s) + quad[2][1] * s) * t) - y0;
    if (x >= 0 && y >= 0 && x < w && y < h) { const o = (y * w + x) * 4; v.push(luma(px[o], px[o + 1], px[o + 2])); }
  }
  if (!v.length) return false;
  const board = v.sort((p, q) => p - q)[v.length >> 1], n = parseInt(color.slice(1), 16);
  return board < 120 && luma(n >> 16, (n >> 8) & 255, n & 255) > board + 25;
}

// Text layer for a quad, cached while only the corners move (preview) so dragging stays smooth.
let flatCache = { key: '', canvas: null };
export const clearTextCache = () => { flatCache = { key: '', canvas: null }; };
function flatFor(quad, aspect, s, text, cacheable) {
  const longest = Math.max(dist(quad[0], quad[1]), dist(quad[3], quad[2]), dist(quad[1], quad[2]) * aspect, dist(quad[0], quad[3]) * aspect);
  let W = clamp(longest * 1.4, 600, 3000);
  if (W / aspect > 3000) W = 3000 * aspect;
  if (cacheable) W = Math.max(40, Math.round(W / 40) * 40);
  const key = cacheable ? JSON.stringify([s, text, W, aspect]) : '';
  if (key && flatCache.key === key) return flatCache.canvas;
  const cv = drawFlat(W, W / aspect, s, text);
  if (key) flatCache = { key, canvas: cv };
  return cv;
}

// Write the text onto the photo already drawn in `ctx` (w x h). `quad` is in the same pixels.
// `base` (optional) holds the photo's pixels, so the preview does not have to read them back on every frame.
export function writeText(ctx, w, h, { quad, aspect, style, text, mask, base, cacheable }) {
  const xs = quad.map((p) => p[0]), ys = quad.map((p) => p[1]);
  const x0 = clamp(Math.floor(Math.min(...xs)), 0, w), x1 = clamp(Math.ceil(Math.max(...xs)) + 1, 0, w);
  const y0 = clamp(Math.floor(Math.min(...ys)), 0, h), y1 = clamp(Math.ceil(Math.max(...ys)) + 1, 0, h);
  const bw = x1 - x0, bh = y1 - y0;
  if (!text || bw < 1 || bh < 1) return;
  let area;
  if (base) {
    area = new ImageData(bw, bh);
    for (let y = 0; y < bh; y++) area.data.set(base.data.subarray(((y + y0) * w + x0) * 4, ((y + y0) * w + x1) * 4), y * bw * 4);
  } else area = ctx.getImageData(x0, y0, bw, bh);
  let m = null;
  if (mask) {
    const mc = canvas(bw, bh).getContext('2d', { willReadFrequently: true });
    mc.drawImage(mask, -x0, -y0, w, h);
    m = mc.getImageData(0, 0, bw, bh).data;
  }
  const cover = needsCover(area.data, x0, y0, bw, bh, quad, style.color);
  warpOnto(area.data, x0, y0, bw, bh, quad, flatFor(quad, aspect, style, text, cacheable), style.opacity, m, cover);
  ctx.putImageData(area, x0, y0);
}

/* ---------- masks ---------- */

// A mask is a list of brush strokes, so it can be undone and drawn at any size. It starts from the fingers found
// in the photo, if any, so strokes can add to them or erase them.
export function drawStroke(ctx, k, { erase, r, pts }, from = 0) {
  ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = r * 2 * k;
  ctx.beginPath();
  ctx.moveTo(pts[from][0] * k, pts[from][1] * k);
  for (let i = from; i < pts.length; i++) ctx.lineTo(pts[i][0] * k, pts[i][1] * k);
  ctx.stroke();
}
export function maskCanvas(w, h, strokes, found) {
  const k = Math.min(1, 1600 / Math.max(w, h));
  const c = canvas(Math.round(w * k), Math.round(h * k)), ctx = c.getContext('2d');
  if (found) ctx.drawImage(found, 0, 0, c.width, c.height);
  for (const s of strokes) drawStroke(ctx, k, s);
  return c;
}

/* ---------- export size ---------- */

// Some phones cannot make a canvas as large as their own photos. Returns the scale that works (1 = full size).
const limits = new Map();
export function exportScale(w, h) {
  const key = w + 'x' + h;
  if (!limits.has(key)) {
    let ok = false;
    try {
      const c = canvas(w, h), g = c.getContext('2d');
      g.fillRect(w - 1, h - 1, 1, 1);
      ok = g.getImageData(w - 1, h - 1, 1, 1).data[3] > 0;
      c.width = c.height = 0;
    } catch {}
    limits.set(key, ok ? 1 : Math.min(1, Math.sqrt(16.5e6 / (w * h))));
  }
  return limits.get(key);
}
