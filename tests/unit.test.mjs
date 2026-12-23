// Run with: node --test tests/unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { homography, inscribedQuad, orderQuad, paperAspect, toQuad } from '../js/geometry.js';
import { detectBoard } from '../js/detect.js';
import { findHands } from '../js/hands.js';
import { carryChoices, fileName, nameAt, parseNames } from '../js/names.js';
import { fillMessage, wrapText } from '../js/text.js';
import { isReady, stack, standIn } from '../js/fonts.js';
import { makeZip } from '../js/zip.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} is not within ${tol} of ${b}`);

test('homography maps the four corners', () => {
  const src = [[0, 0], [100, 0], [100, 50], [0, 50]], dst = [[10, 12], [90, 5], [95, 70], [4, 60]];
  const h = homography(src, dst);
  src.forEach(([x, y], i) => {
    const d = h[6] * x + h[7] * y + 1;
    near((h[0] * x + h[1] * y + h[2]) / d, dst[i][0], 1e-6); near((h[3] * x + h[4] * y + h[5]) / d, dst[i][1], 1e-6);
  });
});

test('polygon to quad', () => {
  const cut = [[0, 0], [90, 0], [100, 10], [100, 60], [0, 60]]; // one corner clipped
  assert.ok(toQuad(cut).some(([x, y]) => Math.hypot(x - 100, y) < 1e-6), 'extends the edges to the missing corner');
  assert.ok(inscribedQuad(cut).every((p) => cut.includes(p)), 'keeps to existing corners');
  assert.deepEqual(orderQuad([[0, 60], [100, 60], [0, 0], [100, 0]]), [[0, 0], [100, 0], [100, 60], [0, 60]]);
});

test('paper ratio survives a strong tilt', () => {
  // an A4 landscape sheet, tilted back 45 degrees and turned, seen by a phone camera
  const W = 1600, H = 1200, f = 0.8 * W, a = Math.PI / 4;
  const quad = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const x = sx * 0.707, y = sy * 0.5, Y = y * Math.cos(a), Z = 2.4 + y * Math.sin(a);
    return [W / 2 + (f * x) / Z, H / 2 + (f * Y) / Z];
  });
  near(paperAspect(quad, W, H), 1.414, 0.01);
  near(paperAspect([quad[1], quad[2], quad[3], quad[0]], W, H), 1 / 1.414, 0.01, 'rotated text');
});

// A simple scene: wall, dark jumper, and a sheet with noise and a "hand" over one edge.
function scene(w, h, quad, wall, sheet) {
  const data = new Uint8ClampedArray(w * h * 4);
  let seed = 9; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 9;
  const inside = (x, y) => quad.every(([ax, ay], i) => { const [bx, by] = quad[(i + 1) % 4]; return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0; });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c = Math.hypot(x - w / 2, (y - h) * 0.8) < w * 0.42 ? [32, 34, 48] : wall;
    if (inside(x, y)) c = sheet;
    const hx = x - (quad[2][0] + quad[3][0]) / 2, hy = y - (quad[2][1] + quad[3][1]) / 2;
    if (Math.abs(hx) < w * 0.06 && Math.abs(hy) < h * 0.05) c = [224, 178, 156];
    const n = rnd(), o = (y * w + x) * 4;
    data[o] = c[0] + n; data[o + 1] = c[1] + n; data[o + 2] = c[2] + n; data[o + 3] = 255;
  }
  return { data, width: w, height: h };
}
const quad = [[160, 215], [430, 180], [455, 385], [172, 410]];
for (const [label, wall, sheet] of [['white sheet, coloured wall', [120, 150, 170], [240, 238, 232]], ['white sheet, white wall', [214, 214, 224], [238, 232, 224]], ['black board', [190, 170, 150], [30, 31, 34]]]) {
  test('finds the board: ' + label, () => {
    const q = detectBoard(scene(600, 600, quad, wall, sheet));
    assert.ok(q, 'found');
    q.forEach((p, i) => near(Math.hypot(p[0] - quad[i][0], p[1] - quad[i][1]), 0, 5, `corner ${i + 1}`));
  });
}
test('finds fingers in front of the board, and nothing else', () => {
  const s = scene(600, 600, quad, [120, 150, 170], [240, 238, 232]);
  const dot = (x, y, c) => s.data.set(c, (y * 600 + x) * 4);
  for (let x = 165; x < 440; x++) dot(x, 300 + ((x / 60) | 0), [220, 90, 90]); // a ruled line from edge to edge
  for (let y = 250; y < 280; y++) for (let x = 280; x < 340; x++) dot(x, y, [30, 30, 90]); // something already written
  const m = findHands(s, quad), at = (x, y) => m[y * 600 + x];
  assert.ok(at(313, 385) > 200, 'finger over the bottom edge');
  assert.equal(at(220, 300 + 3), 0, 'ruled line'); assert.equal(at(310, 265), 0, 'writing in the middle'); assert.equal(at(200, 350), 0, 'bare board');
  const bare = scene(600, 600, [[140, 190], [480, 150], [480, 700], [140, 700]], [120, 150, 170], [240, 238, 232]); // the hand is out of view
  assert.ok(findHands(bare, quad) === null, 'no fingers');
});
test('reports nothing for an empty wall', () => {
  assert.equal(detectBoard(scene(400, 400, [[0, 0], [0, 0], [0, 0], [0, 0]], [200, 200, 205], [200, 200, 205])), null);
});

test('photo choices follow their names', () => {
  const run = (before, after, chosen) => { const r = carryChoices(before, after, chosen); return after.map((_, i) => r[i]); };
  const c = [undefined, 'P2', undefined];
  assert.deepEqual(run(['a', 'b', 'c'], ['x', 'a', 'b', 'c'], c), [undefined, undefined, 'P2', undefined], 'insert above');
  assert.deepEqual(run(['a', 'b', 'c'], ['b', 'c'], c), ['P2', undefined], 'delete above');
  assert.deepEqual(run(['a', 'b', 'c'], ['a', 'bo', 'c'], c), [undefined, 'P2', undefined], 'rename');
  assert.deepEqual(run(['a', 'b', 'c'], ['c', 'b', 'a'], c), [undefined, 'P2', undefined], 'reorder');
  assert.deepEqual(run(['a', 'b', 'c'], ['a', 'c'], c), [undefined, undefined], 'removed');
});
test('names', () => {
  assert.deepEqual(parseNames(' a \r\n\n b\n'), ['a', 'b']);
  const text = 'a\n\nbb\ncc';
  assert.deepEqual([0, 2, 4, 8].map((p) => nameAt(text, p)), [0, 1, 1, 2]);
  assert.equal(fileName(0, 'しいな ♥/..', 'png'), '01-しいな.png');
  assert.equal(fileName(11, '♥', 'jpg'), '12-name.jpg');
});

test('message and line breaks', () => {
  assert.equal(fillMessage('To {name},\nhi {name}', '$& A'), 'To $& A,\nhi $& A');
  assert.equal(fillMessage('  ', 'A'), 'A');
  assert.equal(fillMessage('To {name}', ''), '');
  const w = (t) => [...t].length;
  assert.deepEqual(wrapText('one two three', w, 7), ['one two', 'three']);
  assert.deepEqual(wrapText('a\n\nb', w, 7), ['a', '', 'b']);
  assert.deepEqual(wrapText('椎名', w, 1), ['椎名'], 'short names are not split');
  assert.deepEqual(wrapText('いつも応援ありがとう、椎名さん', w, 12), ['いつも応援ありがとう、', '椎名さん'], 'long text wraps between words, no comma at a line start');
});

test('handwriting stand-ins', () => {
  assert.match(stack('Architect'), /^"Architect", "Yomogi 手書き", "Nanum Pen 손글씨", "Long Cang 龙藏", cursive$/);
  assert.equal(standIn('Architect', 'Shiina'), '');
  assert.equal(standIn('Permanent Marker', '椎名'), 'Yusei Magic');
  assert.equal(standIn('Klee One 教科書', '지민'), 'Nanum Pen');
  assert.match(stack('Permanent Marker'), /^"Permanent Marker", "Yusei Magic マジック", "Yomogi 手書き"/);
  assert.equal(isReady('Architect', 'A'), false);
});

test('zip has the right structure', async () => {
  const b = new Uint8Array(await makeZip([{ name: '01-椎名.png', data: new TextEncoder().encode('hello') }], new Date(2026, 0, 2, 3, 4, 6)).arrayBuffer());
  const v = new DataView(b.buffer);
  assert.equal(v.getUint32(0, true), 0x04034b50);
  assert.equal(v.getUint32(14, true), 0x3610a686, 'crc32 of "hello"');
  assert.equal(v.getUint16(12, true), (46 << 9) | (1 << 5) | 2, 'date');
  assert.equal(v.getUint32(b.length - 22, true), 0x06054b50);
});
