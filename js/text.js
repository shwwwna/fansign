/* Lays out the text in flat board space, before it is warped onto the photo. */

import { stack } from './fonts.js';

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let s = seed || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// Pieces a line may break between: the spaces, and word boundaries inside long Japanese or Chinese runs.
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const PUNCTUATION = /^[\p{P}\p{S}ー]+$/u; // stays with the word before it
const words = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
function pieces(line) {
  const out = [];
  for (const run of line.split(/\s+/).filter(Boolean)) {
    // short runs are usually a name: keep them whole
    if ([...run].filter((c) => CJK.test(c)).length <= 8) { out.push({ t: run, space: true }); continue; }
    const start = out.length;
    for (const w of words ? [...words.segment(run)].map((s) => s.segment) : [...run]) {
      if (out.length > start && PUNCTUATION.test(w)) out[out.length - 1].t += w;
      else out.push({ t: w, space: out.length === start });
    }
  }
  return out;
}

// Break text into lines no wider than `max` where it can. Line breaks in the text are kept.
export function wrapText(text, width, max) {
  const lines = [];
  for (const raw of text.split('\n')) {
    let line = '';
    for (const p of pieces(raw)) {
      const next = line ? line + (p.space ? ' ' : '') + p.t : p.t;
      if (line && width(next) > max) { lines.push(line); line = p.t; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

// Put a name into the message, e.g. "To {name}, thank you!".
export const fillMessage = (message, name) => (name ? (message.trim() ? message.trim() : '{name}').replaceAll('{name}', () => name) : '');

// Draw the text on a flat canvas of size W x H (H is the board height). `s` holds the style settings.
export function drawFlat(W, H, s, name) {
  const c = document.createElement('canvas');
  c.width = Math.round(W); c.height = Math.round(H);
  const ctx = c.getContext('2d');
  if (!name) return c;

  const m = (s.margin / 100) * H;
  const availW = W - 2 * m;
  const availH = H - 2 * m;
  let size = (s.size / 100) * H;
  const family = stack(s.font);
  const fontStr = (px) => `${px}px ${family}`;
  const wrap = (px) => {
    ctx.font = fontStr(px);
    return wrapText(name, (t) => ctx.measureText(t).width, availW);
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
