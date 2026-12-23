/* Handwriting fonts, loaded on demand.

   A font is stored as slices of characters (see tools/build-fonts.mjs). ensure() registers the slices, downloads
   the ones the text needs, and does the same for a stand-in handwriting when the font has no glyph for a character
   (Japanese, Korean, Chinese, symbols such as ♥). Nothing is drawn until isReady() says every character is there,
   so text never appears in a system font first. */

import { FONTS, NAMED } from './font-data.js';

export { FONTS };
const KOREAN = 'Nanum Pen 손글씨', CHINESE = 'Long Cang 龙藏', JAPANESE = 'Yomogi 手書き';
const fonts = new Map(FONTS.map((f) => [f.label, f]));
const tables = {}; // script -> promise of its slice table

const parse = (range) => range.split(',').map((p) => { const [a, b] = p.split('-'); return [parseInt(a, 16), parseInt(b || a, 16)]; });
const covers = (f, ch) => { const c = ch.codePointAt(0); return f.ranges.some(([a, b]) => c >= a && c <= b); };
const chars = (text) => [...new Set(text)].filter((c) => c.trim());

export const has = (label) => fonts.has(label);

// The families to try, in order, for text in this handwriting.
function chain(label) {
  const f = fonts.get(label);
  return [...new Set([label, f?.japanese || (f?.script === 'ja' ? label : JAPANESE), JAPANESE, KOREAN, CHINESE])];
}
export const stack = (label) => chain(label).map((l) => `"${l}"`).join(', ') + ', cursive';

// Create the FontFace objects for a font. The browser downloads a slice only when its characters are used.
function register(f) {
  return (f.registered ||= (async () => {
    if (f.buffer) return;
    const table = f.script ? await (tables[f.script] ||= fetch(`fonts/ranges-${f.script}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })) : {};
    f.ranges = []; f.faces = [];
    for (const key of f.slices.split(' ')) {
      const range = table[key] || NAMED[key], id = key.split('/').pop();
      f.ranges.push(...parse(range));
      const face = new FontFace(f.label, `url(fonts/${f.dir}/${id}${f.weight ? '-' + f.weight : ''}.woff2)`, { unicodeRange: range.split(',').map((r) => 'U+' + r).join(',') });
      f.faces.push(face); document.fonts.add(face);
    }
  })().catch((e) => { f.registered = null; if (f.script) tables[f.script] = null; throw e; }));
}

async function load(f, text) {
  await document.fonts.load(`40px "${f.label}"`, text).catch(() => {});
  if (!f.faces?.some((face) => face.status === 'error')) return;
  // a face that failed never loads again: start over with new ones, so the next try can work
  for (const face of f.faces) document.fonts.delete(face);
  f.registered = null;
  throw new Error('Could not download ' + f.label);
}

const done = new Map(); // label -> characters that can be drawn
export function isReady(label, text) {
  const ok = done.get(label);
  return chars(text).every((c) => ok?.has(c));
}

export async function ensure(label, text) {
  if (isReady(label, text)) return;
  let left = chars(text);
  const all = left;
  for (const name of chain(label)) {
    const f = fonts.get(name);
    if (!f || !left.length) continue;
    // skip the big tables when the script cannot help
    if (name !== label && ((name === KOREAN && !left.some(isHangul)) || (name === CHINESE && !left.some(isHan)))) continue;
    await register(f);
    const mine = left.filter((c) => covers(f, c));
    if (mine.length) await load(f, mine.join(''));
    // a font may claim ♥ or ☆ and still lack it, so keep looking for symbols until Yomogi, which has them
    left = left.filter((c) => !mine.includes(c) || (name !== JAPANESE && /\p{S}/u.test(c)));
  }
  if (!done.has(label)) done.set(label, new Set());
  for (const c of all) done.get(label).add(c);
}

const isHangul = (c) => /\p{Script=Hangul}/u.test(c), isHan = (c) => /\p{Script=Han}/u.test(c), isKana = (c) => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(c);

// Which other handwriting steps in for this text, for the label under the preview ('' when none).
export function standIn(label, text) {
  const f = fonts.get(label);
  if (!f || f.buffer) return '';
  const names = chain(label), plain = (l) => l.replace(/ [^ -~]+$/, '');
  if (f.script !== 'ko' && isHangul(text)) return plain(KOREAN);
  if (f.script !== 'ja' && f.script !== 'zh' && (isKana(text) || isHan(text))) return plain(names[1]);
  if (f.script === 'zh' && isKana(text)) return plain(names[1]);
  return '';
}

export async function addCustom(fileName, buffer) {
  const label = 'Custom: ' + fileName.replace(/\.[^.]+$/, '').replace(/["\\]/g, '');
  const face = new FontFace(label, buffer);
  await face.load();
  document.fonts.add(face);
  fonts.set(label, { label, buffer: true, ranges: [[0, 0x24f]], script: '' });
  return label;
}
