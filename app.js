/* fansign: write handwritten names onto a whiteboard in a photo, warped to the board's perspective.
   This file is the interface. The work happens in js/: detect (find the board), hands (fingers in front of it), text (layout), render (warp), fonts. */

import { clamp, paperAspect } from './js/geometry.js';
import { DETECT_SIZE, detectBoard } from './js/detect.js';
import { HANDS_SIZE, findHands } from './js/hands.js';
import * as Fonts from './js/fonts.js';
import { fillMessage } from './js/text.js';
import { clearTextCache, drawStroke, exportScale, maskCanvas, writeText } from './js/render.js';
import { carryChoices, fileName, nameAt, parseNames } from './js/names.js';
import { makeZip } from './js/zip.js';

const $ = (id) => document.getElementById(id);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };

// Built-in photos, shown until the user adds their own. Corners are fractions of the image:
// top-left, top-right, bottom-right, bottom-left of the text.
const SAMPLES = [
  { file: 'sample-1.jpg', quad: [[0.037, 0.0885], [0.852, 0.0151], [0.8963, 0.3323], [0.0611, 0.3813]] },
  { file: 'sample-2.jpg', quad: [[0.4521, 0.3287], [0.6245, 0.7509], [0.2635, 1.1917], [0.1125, 0.7648]] },
];

/* ---------- state ---------- */

// Photo: {name, fileName, url, img, w, h, thumb, sample, quad, aspect, autoAspect, strokes, hands, detected}
// quad and strokes are replaced, never changed in place, so undo can keep old versions.
let photos = [];
let assign = []; // name index -> photo, for names whose photo was picked by hand
let names = parseNames($('names').value);
let selName = 0;
let cur = null; // the photo in the preview
let unsaved = false;

const view = $('view'), vctx = view.getContext('2d');
const currentName = () => names[selName] || '';
const textFor = (name) => fillMessage($('message').value, name);
const photoFor = (k) => (photos.includes(assign[k]) ? assign[k] : photos[k % photos.length] || null);
const clampSel = () => { selName = clamp(selName, 0, Math.max(0, names.length - 1)); };

let raf = 0;
function schedule() {
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); });
}

let toastT = 0;
function toast(msg, action, run) {
  const t = $('toast'), b = $('toastAction');
  $('toastText').textContent = msg;
  b.hidden = !action; b.textContent = action || '';
  b.onclick = () => { t.classList.remove('show'); run(); };
  t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), action ? 8000 : 3200);
}

/* ---------- names ---------- */

function renderNameList() {
  const box = $('nameList');
  box.textContent = '';
  $('nameCount').textContent = names.length || '';
  if (!names.length) box.append(el('p', { className: 'emptyNames', textContent: 'No names yet. Type some below.' }));
  const family = Fonts.stack($('font').value);
  names.forEach((n, k) => {
    const label = el('span', { className: 'n', textContent: n, title: n });
    label.style.fontFamily = family;
    if (/[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(n)) label.lang = 'ja';
    const pick = el('button', { type: 'button', className: 'pickName' }, el('span', { className: 'idx', textContent: k + 1 }), label);
    pick.addEventListener('click', () => selectName(k));
    const row = el('div', { className: 'nameRow' }, pick);
    row.setAttribute('role', 'listitem');
    if (photos.length) {
      // thumbnail of the photo this name goes on; the invisible select on top changes it
      const p = photoFor(k), sel = el('select');
      sel.setAttribute('aria-label', `Photo for ${n}`);
      photos.forEach((_, j) => sel.add(new Option('Photo ' + (j + 1), j)));
      sel.value = photos.indexOf(p);
      sel.addEventListener('change', () => { assign[k] = photos[+sel.value]; renderNameList(); selectName(k); commit(); });
      row.append(el('span', { className: 'ph', title: 'Change the photo for this name' }, el('img', { src: p.thumb, alt: '', width: 30, height: 30 }), el('span', { textContent: photos.indexOf(p) + 1 }), sel));
    }
    const del = el('button', { type: 'button', className: 'del', textContent: '×', title: 'Remove this name' });
    del.setAttribute('aria-label', `Remove ${n}`);
    del.addEventListener('click', () => {
      const next = names.slice(), choice = assign.slice();
      next.splice(k, 1); choice.splice(k, 1);
      if (selName > k) selName--;
      setNames(next, choice);
      toast(`Removed ${n}`, 'Undo', undo);
    });
    row.append(del);
    box.append(row);
  });
  markName();
}
function markName() {
  $$('#nameList .nameRow').forEach((r, k) => {
    r.classList.toggle('active', k === selName);
    r.querySelector('.pickName').setAttribute('aria-current', k === selName);
  });
}
// Replace the whole list. `choices` are the photos picked for the new names.
function setNames(list, choices) {
  names = list; assign = choices;
  $('names').value = list.join('\n');
  clampSel(); refreshNames(); commit();
}
// The text box changed: keep photo choices with their names and preview the line being edited.
function namesEdited() {
  const next = parseNames($('names').value);
  assign = carryChoices(names, next, assign);
  names = next;
  selName = nameAt($('names').value, $('names').selectionStart);
  clampSel(); refreshNames();
}
function refreshNames() {
  renderNameList(); showPhotoForName(); updateHeader(); updateFontPreviews(); loadListFonts(); schedule();
}
// Names in the list and header use the chosen handwriting too.
function loadListFonts() { Fonts.ensure($('font').value, names.join('')).catch(() => {}); }

function selectName(k) {
  selName = k; clampSel();
  markName();
  document.querySelector('#nameList .active')?.scrollIntoView({ block: 'nearest' });
  showPhotoForName(); updateHeader(); updateFontPreviews(); schedule();
}
$('names').addEventListener('click', () => { const k = nameAt($('names').value, $('names').selectionStart); if (k !== selName) selectName(k); });
$('sortNames').addEventListener('click', () => {
  const now = names[selName], order = names.map((_, i) => i).sort((a, b) => names[a].localeCompare(names[b]));
  const list = order.map((i) => names[i]), choices = [];
  order.forEach((i, j) => { if (assign[i]) choices[j] = assign[i]; });
  selName = Math.max(0, list.indexOf(now));
  setNames(list, choices);
});
$('dedupeNames').addEventListener('click', () => {
  const now = names[selName], keep = names.map((_, i) => i).filter((i) => names.indexOf(names[i]) === i), gone = names.length - keep.length;
  if (!gone) { toast('No duplicate names.'); return; }
  const list = keep.map((i) => names[i]), choices = [];
  keep.forEach((i, j) => { if (assign[i]) choices[j] = assign[i]; });
  selName = Math.max(0, list.indexOf(now));
  setNames(list, choices);
  toast(`Removed ${gone} duplicate${gone > 1 ? 's' : ''}`, 'Undo', undo);
});
$('clearNames').addEventListener('click', () => {
  const n = names.length;
  if (!n) return;
  selName = 0; setNames([], []);
  toast(`Removed ${n} name${n > 1 ? 's' : ''}`, 'Undo', undo);
});
$('prevName').addEventListener('click', () => selectName(selName - 1));
$('nextName').addEventListener('click', () => selectName(selName + 1));

// Stage header: the current name in the chosen handwriting, its position, and what can be exported.
// Also shows the sample-photo notice and the sidebar upload button.
function updateHeader() {
  const isSample = photos.some((p) => p.sample), n = currentName(), ready = !!(n && photos.length);
  $('sampleBar').hidden = !isSample;
  $('uploadCta').hidden = photos.length > 0 && !isSample;
  $('nowName').textContent = n || 'No names yet';
  $('nowName').style.fontFamily = n ? Fonts.stack($('font').value) : '';
  $('nowPos').textContent = names.length ? `${selName + 1} of ${names.length}` : '';
  $('prevName').disabled = selName <= 0;
  $('nextName').disabled = selName >= names.length - 1;
  for (const id of ['download', 'downloadAll', 'openSave', 'saveOne', 'saveAll', 'shareOne', 'shareAll', 'copyOne']) $(id).disabled = !ready || busy;
  const many = names.length > 1 ? ` ${names.length}` : '';
  $('downloadAll').textContent = 'Download all' + many;
  $('saveAll').textContent = `Download all${many} (ZIP)`;
  $('shareAll').textContent = 'Share all' + many;
}

/* ---------- message ---------- */

for (const b of $$('.chips button')) {
  b.addEventListener('click', () => {
    const m = $('message');
    if (b.dataset.message) m.value = b.dataset.message;
    else m.setRangeText(b.dataset.insert, m.selectionStart, m.selectionEnd, 'end');
    onSetting(m);
  });
}

/* ---------- handwriting ---------- */

const fontList = $('fontList'), fontItems = [];
// Fonts load only when their row scrolls into view, so opening the page does not download all of them.
const onScreen = new IntersectionObserver((entries) => {
  for (const e of entries) { e.target._seen = e.isIntersecting; if (e.isIntersecting) previewFont(e.target); }
}, { root: fontList, rootMargin: '80px' });

function addFontItem(label) {
  const b = el('button', { type: 'button', className: 'fontItem' }, el('span', { className: 'prev' }), el('span', { className: 'fn', textContent: label }));
  b.dataset.font = label;
  b.addEventListener('click', () => { $('font').value = label; markFont(); onSetting($('font')); });
  fontList.append(b); fontItems.push(b); onScreen.observe(b);
  return b;
}
function previewFont(b) {
  const text = currentName() || 'Your Name', label = b.dataset.font, prev = b.querySelector('.prev');
  const other = Fonts.standIn(label, text);
  b.querySelector('.fn').textContent = label + (other ? ` · with ${other}` : '');
  if (b._text === text) return;
  b._text = text;
  const show = () => { if (b._text === text) { prev.textContent = text; prev.style.fontFamily = Fonts.stack(label); prev.classList.remove('wait'); } };
  if (Fonts.isReady(label, text)) { show(); return; }
  prev.classList.add('wait');
  Fonts.ensure(label, text).then(show, () => { if (b._text === text) b._text = null; });
}
function updateFontPreviews() { for (const b of fontItems) if (b._seen) previewFont(b); }
function markFont() {
  for (const b of fontItems) { const on = b.dataset.font === $('font').value; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); }
}
const GROUPS = { '': 'Latin', ja: 'Japanese 日本語', ko: 'Korean 한국어', zh: 'Chinese 中文' };
let group = null;
for (const f of Fonts.FONTS) {
  if ((f.script || '') !== group) { group = f.script || ''; fontList.append(el('p', { className: 'fontGroup', textContent: GROUPS[group] })); }
  addFontItem(f.label);
}
$('uploadFont').addEventListener('click', () => $('fontFile').click());
$('fontFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const label = await Fonts.addCustom(file.name, await file.arrayBuffer());
    if (!fontItems.some((b) => b.dataset.font === label)) { const b = addFontItem(label); fontList.prepend(b); }
    $('font').value = label; markFont(); onSetting($('font'));
    fontList.scrollTop = 0;
  } catch { toast('That file could not be read as a font. Use a TTF, OTF, WOFF or WOFF2 file.'); }
});

/* ---------- settings ---------- */

const radio = (name) => document.querySelector(`input[name="${name}"]:checked`)?.value;
function readStyle() {
  const num = (id) => +$(id).value, on = (id) => $(id).checked;
  return {
    font: $('font').value, color: $('color').value, align: radio('align'), stroke: radio('stroke'),
    size: num('size'), leading: num('leading'), bold: num('bold'), tilt: num('tilt'), wobble: num('wobble'), opacity: num('opacity'),
    ox: num('ox'), oy: num('oy'), margin: num('margin'), curve: num('curve'), shadow: num('shadow'), bleed: num('bleed'),
    shrink: on('shrink'), underline: on('underline'), highlight: on('highlight'), hlColor: $('hlColor').value,
  };
}
// Slider readouts with units, the blue fill on each track, and the selected ink swatch.
function syncOutputs() {
  for (const r of $$('.panel input[type=range]')) {
    const sc = +r.dataset.scale || 1, st = +r.step * sc;
    const dec = st >= 1 ? 0 : st >= 0.1 ? 1 : 2;
    const text = (+r.value * sc).toFixed(dec) + (r.dataset.unit || '');
    r.parentElement.querySelector('output').textContent = text;
    r.setAttribute('aria-valuetext', text);
    r.style.setProperty('--fill', ((r.value - r.min) / (r.max - r.min)) * 100 + '%');
  }
  const col = $('color').value.toLowerCase();
  let preset = false;
  for (const b of $$('.sw[data-color]')) {
    const on = b.dataset.color === col; preset ||= on;
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on);
  }
  document.querySelector('.sw.custom').setAttribute('aria-checked', !preset);
}
// Paper controls show the current photo's shape.
function syncPaper() {
  if (!cur) return;
  $('aspect').value = +cur.aspect.toFixed(3);
  const m = [...$('aspectPreset').options].find((o) => Math.abs(+o.value - cur.aspect) < 0.006);
  $('aspectPreset').value = cur.autoAspect ? 'auto' : m ? m.value : 'custom';
}
function onSetting(e) {
  if (e.id === 'aspect' && cur) { cur.aspect = clamp(+e.value || 1.414, 0.2, 5); cur.autoAspect = false; const v = e.value; syncPaper(); e.value = v; }
  if (e.id === 'aspectPreset' && cur) {
    if (e.value === 'custom') { cur.autoAspect = false; $('aspect').focus(); return; }
    cur.autoAspect = e.value === 'auto';
    cur.aspect = cur.autoAspect ? paperAspect(cur.quad, cur.w, cur.h) : +e.value;
    syncPaper();
  }
  if (e.id === 'names') namesEdited();
  if (e.id === 'font') { renderNameList(); loadListFonts(); }
  $('messageHint').classList.toggle('warn', !$('message').value.includes('{name}') && !!$('message').value.trim());
  syncOutputs(); updateHeader(); saveSettings(); schedule(); commit();
}
for (const e of $$('.panel input, .panel select, .panel textarea, #guides, #behind, #save input')) {
  if (e.type === 'file' || e.closest('#nameList')) continue;
  e.addEventListener('input', () => onSetting(e));
  // double-click a slider to put it back to its default
  if (e.type === 'range') e.addEventListener('dblclick', () => { e.value = e.defaultValue; onSetting(e); });
}
for (const b of $$('.sw[data-color]')) b.addEventListener('click', () => { $('color').value = b.dataset.color; onSetting($('color')); });

// Settings persist between visits (photos don't). Per-photo paper shape is not saved.
const STORE = 'fansign-settings';
const persisted = $$('.panel input, .panel textarea, #guides, #behind, #maskBrush, #save input').filter((e) => e.type !== 'file' && e.id !== 'aspect');
function readSettings() {
  const o = {};
  for (const e of persisted) {
    if (e.type === 'radio') { if (e.checked) o['radio:' + e.name] = e.value; }
    else o[e.id] = e.type === 'checkbox' ? e.checked : e.value;
  }
  return o;
}
function writeSettings(o) {
  for (const e of persisted) {
    const v = o[e.type === 'radio' ? 'radio:' + e.name : e.id];
    if (v === undefined) continue;
    if (e.type === 'radio') e.checked = e.value === v;
    else if (e.type === 'checkbox') e.checked = !!v;
    else if (e.id !== 'font' || Fonts.has(v)) e.value = v;
  }
}
let saveT = 0;
function saveSettings() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(readSettings())); } catch {} }, 250);
}
$('resetStyle').addEventListener('click', () => {
  for (const e of persisted) {
    if (['names', 'message', 'font', 'guides', 'behind', 'maskBrush'].includes(e.id) || e.name === 'format') continue;
    if (e.type === 'radio' || e.type === 'checkbox') e.checked = e.defaultChecked;
    else e.value = e.defaultValue;
  }
  onSetting($('color'));
  toast('Style reset', 'Undo', undo);
});

/* ---------- undo ---------- */

// Every change to names, style, corners, masks or photos ends in commit(), which records a snapshot once things settle.
const history = { list: [], at: -1 };
let commitT = 0;
const VIEW_ONLY = { guides: undefined, maskBrush: undefined, 'radio:format': undefined }; // not worth an undo step
const snapshot = () => ({
  settings: { ...readSettings(), ...VIEW_ONLY }, assign: assign.slice(), selName,
  photos: photos.map((p) => ({ p, quad: p.quad, aspect: p.aspect, autoAspect: p.autoAspect, strokes: p.strokes })),
});
function sameSnapshot(a, b) {
  return JSON.stringify(a.settings) === JSON.stringify(b.settings)
    && a.assign.length === b.assign.length && a.assign.every((p, i) => p === b.assign[i])
    && a.photos.length === b.photos.length
    && a.photos.every((x, i) => { const y = b.photos[i]; return x.p === y.p && x.quad === y.quad && x.strokes === y.strokes && x.aspect === y.aspect && x.autoAspect === y.autoAspect; });
}
function commit(now) {
  clearTimeout(commitT);
  if (now !== true) { commitT = setTimeout(commit, 350, true); return; }
  commitT = 0;
  const s = snapshot(), last = history.list[history.at];
  if (last && sameSnapshot(s, last)) return;
  if (last && photos.some((p) => !p.sample)) unsaved = true;
  history.list.length = history.at + 1;
  history.list.push(s);
  if (history.list.length > 80) history.list.shift();
  history.at = history.list.length - 1;
  updateUndo();
}
function updateUndo() {
  $('undo').disabled = history.at <= 0;
  $('redo').disabled = history.at >= history.list.length - 1;
}
function travel(step) {
  if (commitT) commit(true);
  const s = history.list[history.at + step];
  if (!s) return;
  history.at += step;
  writeSettings(s.settings);
  names = parseNames($('names').value);
  assign = s.assign.slice(); selName = s.selName; clampSel();
  photos = s.photos.map(({ p, ...rest }) => Object.assign(p, rest));
  for (const p of photos) { p.frame = null; p.mask = null; }
  markFont(); syncOutputs(); saveSettings();
  if (!photos.includes(cur)) cur = null;
  renderThumbs(); refreshNames(); syncPaper(); updateUndo();
}
const undo = () => travel(-1), redo = () => travel(1);
$('undo').addEventListener('click', undo);
$('redo').addEventListener('click', redo);

/* ---------- preview ---------- */

const INK_BLUE = '#1d4ed8', INK_RED = '#d62f3a';
let hoverCorner = -1, dragging = -1, kbCorner = 0;

// Board outline, text-direction edge and corner handles. ctx is in image coords; k = image px per CSS px.
function drawOverlay(ctx, p, k) {
  const q = p.quad;
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath(); q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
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
  const f = frameOf(p);
  const cx = c[0] < f.x + f.w / 2 ? f.x + f.w - R - gap : f.x + R + gap;
  const cy = f.y + R + gap;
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

// The editor works on a downscaled copy of the photo; exports use full resolution.
const PREVIEW_MAX = 1800;
const previewScale = (p) => Math.min(1, PREVIEW_MAX / Math.max(p.w, p.h));
// image px per CSS px on screen
const imgPerCss = (p) => view.width / (view.getBoundingClientRect().width || view.width) / previewScale(p);

// The current photo at preview size and its pixels. Only one is kept, so a long photo list stays light on memory.
let base = null;
function previewBase(p) {
  if (base?.p !== p) {
    const sc = previewScale(p), w = Math.round(p.w * sc), h = Math.round(p.h * sc);
    const canvas = el('canvas', { width: w, height: h }), ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(p.img, 0, 0, w, h);
    base = { p, canvas, ctx, w, h, data: ctx.getImageData(0, 0, w, h) };
  }
  return base;
}

// What hides the writing: the fingers found in front of the board, plus and minus what was painted by hand.
const buildMask = (p) => maskCanvas(p.w, p.h, p.strokes, $('behind').checked ? p.hands?.canvas : null);
const maskOf = (p) => (p.strokes.length || ($('behind').checked && p.hands?.canvas) ? (p.mask ||= buildMask(p)) : null);
// Look for fingers again when the corners have changed. p.hands = {quad, canvas}; canvas is null if there are none.
function updateHands(p) {
  if (!$('behind').checked || p.hands?.quad === p.quad) return;
  const k = Math.min(1, HANDS_SIZE / Math.max(p.w, p.h)), w = Math.round(p.w * k), h = Math.round(p.h * k);
  const canvas = el('canvas', { width: w, height: h }), ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(p.img, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h), found = findHands(px, p.quad.map(([x, y]) => [x * k, y * k]));
  if (found) {
    for (let i = 0; i < found.length; i++) px.data[i * 4 + 3] = found[i];
    ctx.putImageData(px, 0, 0);
  }
  p.hands = { quad: p.quad, canvas: found ? canvas : null };
  p.mask = null;
}
let handsT = 0;

let shown = null; // {name, text, style} last drawn, kept on screen while a new handwriting downloads
function draw() {
  const p = cur;
  if (!p) return;
  const sc = previewScale(p), b = previewBase(p);
  const f = frameOf(p), W = Math.round(f.w * sc), H = Math.round(f.h * sc);
  if (view.width !== W || view.height !== H) { view.width = W; view.height = H; fitView(); }
  vctx.clearRect(0, 0, W, H);

  clearTimeout(handsT);
  if (!p.hands) updateHands(p);
  else if (dragging < 0 && p.hands.quad !== p.quad) handsT = setTimeout(() => { updateHands(p); schedule(); }, 200); // once the corners settle

  const name = currentName(), style = readStyle(), text = textFor(name);
  if (Fonts.isReady(style.font, text)) shown = { name, text, style };
  else {
    Fonts.ensure(style.font, text).then(schedule, () => toast('That handwriting could not be loaded. Check your connection.', 'Try again', schedule));
    if (shown && shown.name !== name) shown = null;
  }
  b.ctx.putImageData(b.data, 0, 0);
  if (shown) {
    const quad = p.quad.map(([x, y]) => [x * sc, y * sc]);
    writeText(b.ctx, b.w, b.h, { quad, aspect: p.aspect, style: { ...style, font: shown.style.font }, text: shown.text, mask: maskOf(p), base: b.data, cacheable: true });
  }
  const ox = Math.round(-f.x * sc), oy = Math.round(-f.y * sc);
  vctx.drawImage(b.canvas, ox, oy);

  const masking = $('maskMode').checked;
  if (maskOf(p) && (masking || (p.strokes.length && $('guides').checked))) {
    // tint the masked area so it is visible while editing
    const t = el('canvas', { width: b.w, height: b.h }), tc = t.getContext('2d');
    tc.drawImage(maskOf(p), 0, 0, b.w, b.h);
    tc.globalCompositeOperation = 'source-in';
    tc.fillStyle = 'rgba(255,60,90,0.4)'; tc.fillRect(0, 0, b.w, b.h);
    vctx.drawImage(t, ox, oy);
  }
  const k = imgPerCss(p);
  vctx.save();
  vctx.translate(ox, oy); vctx.scale(sc, sc); // image coordinates from here on
  if (!masking && ($('guides').checked || dragging >= 0 || document.activeElement === view)) drawOverlay(vctx, p, k);
  if (dragging >= 0) drawLoupe(vctx, p, k);
  if (masking && hoverPt) {
    vctx.beginPath(); vctx.arc(hoverPt[0], hoverPt[1], brushRadius(p), 0, Math.PI * 2);
    vctx.lineWidth = 1.5 * k; vctx.strokeStyle = '#fff'; vctx.stroke();
    vctx.setLineDash([4 * k, 4 * k]); vctx.strokeStyle = '#000'; vctx.stroke();
  }
  vctx.restore();
}
// A late font slice (for example a symbol the font turned out to lack) means the text has to be laid out again.
document.fonts.addEventListener('loadingdone', () => { clearTextCache(); schedule(); });

// The part of the photo the preview shows: all of it, or just the board when zoomed. It includes some room around
// the photo so corners outside it stay visible and grabbable. Kept still during a drag, recomputed when it ends.
const PAD_MAX = 0.25;
function frameOf(p) {
  if (!p.frame) {
    const xs = p.quad.map((q) => q[0]), ys = p.quad.map((q) => q[1]);
    const m = 0.04 * Math.max(p.w, p.h), padX = (v) => Math.min(PAD_MAX * p.w, Math.max(0, v) + m), padY = (v) => Math.min(PAD_MAX * p.h, Math.max(0, v) + m);
    let x0 = -padX(-Math.min(...xs)), x1 = p.w + padX(Math.max(...xs) - p.w), y0 = -padY(-Math.min(...ys)), y1 = p.h + padY(Math.max(...ys) - p.h);
    if ($('zoom').checked) {
      const g = 0.12 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      x0 = Math.max(x0, Math.min(...xs) - g); x1 = Math.min(x1, Math.max(...xs) + g);
      y0 = Math.max(y0, Math.min(...ys) - g); y1 = Math.min(y1, Math.max(...ys) + g);
    }
    p.frame = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  return p.frame;
}
function setZoom(on) {
  $('zoom').checked = on;
  for (const p of photos) p.frame = null;
  schedule();
}
$('zoom').addEventListener('change', () => setZoom($('zoom').checked));
const clampCorner = (p, x, y) => [clamp(x, -p.w * PAD_MAX, p.w * (1 + PAD_MAX)), clamp(y, -p.h * PAD_MAX, p.h * (1 + PAD_MAX))];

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

/* ---------- photos ---------- */

function defaultQuad(p) {
  const w = Math.min(p.w * 0.6, p.h * 0.6 * 1.414), h = w / 1.414, x = (p.w - w) / 2, y = (p.h - h) / 2;
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}
function setQuad(p, quad) {
  p.quad = quad; p.frame = null;
  if (p.autoAspect) p.aspect = paperAspect(quad, p.w, p.h);
}
function detect(p) {
  const k = Math.min(1, DETECT_SIZE / Math.max(p.w, p.h)), w = Math.round(p.w * k), h = Math.round(p.h * k);
  const ctx = el('canvas', { width: w, height: h }).getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(p.img, 0, 0, w, h);
  const q = detectBoard(ctx.getImageData(0, 0, w, h));
  p.autoAspect = true;
  setQuad(p, q ? q.map(([x, y]) => clampCorner(p, x / k, y / k)) : defaultQuad(p));
  return !!q;
}

// Show the photo that belongs to the current name.
function showPhotoForName() {
  const p = photoFor(selName);
  if (p !== cur) { cur = p; hoverCorner = -1; }
  $$('#thumbs .thumb').forEach((t, i) => { t.classList.toggle('active', photos[i] === cur); t.querySelector('.pick').setAttribute('aria-pressed', photos[i] === cur); });
  $('empty').hidden = !!cur; view.hidden = !cur; $('toolbar').hidden = !cur;
  if (!cur) { base = null; return; }
  syncPaper(); fitView(); schedule();
}
function renderThumbs() {
  const box = $('thumbs');
  box.textContent = '';
  photos.forEach((p, i) => {
    const pick = el('button', { type: 'button', className: 'pick', title: `Use ${p.fileName} for the current name` }, el('img', { src: p.thumb, alt: `Photo ${i + 1}: ${p.fileName}`, width: 96, height: 96 }));
    pick.addEventListener('click', () => { if (names.length) assign[selName] = p; renderNameList(); showPhotoForName(); commit(); });
    const del = el('button', { type: 'button', className: 'del', textContent: '×', title: 'Remove photo' });
    del.setAttribute('aria-label', 'Remove photo ' + (i + 1));
    del.addEventListener('click', () => { removePhotos([p]); toast(`Removed ${p.name}`, 'Undo', undo); });
    box.append(el('div', { className: 'thumb' }, pick, p.sample ? el('span', { className: 'sample-tag', textContent: 'Sample' }) : el('span', { className: 'num', textContent: i + 1 }), del));
  });
}
// Removed photos stay in memory so undo can bring them back.
function removePhotos(gone) {
  photos = photos.filter((p) => !gone.includes(p));
  assign = assign.map((p) => (gone.includes(p) ? undefined : p));
  renderThumbs(); refreshNames(); commit();
}

async function loadPhoto(url, name) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight;
  // small square copy for the lists, so they don't hold every photo at full size
  const t = el('canvas', { width: 192, height: 192 }), side = Math.min(w, h), tc = t.getContext('2d');
  tc.imageSmoothingQuality = 'high';
  tc.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, 192, 192);
  return { name: name.replace(/\.[^.]+$/, ''), fileName: name, url, img, w, h, thumb: t.toDataURL('image/jpeg', 0.8), quad: null, aspect: 1.414, autoAspect: true, strokes: [], hands: null, mask: null, frame: null, sample: false };
}
async function loadSamples() {
  const loaded = await Promise.all(SAMPLES.map(async (s) => {
    try {
      const p = await loadPhoto('samples/' + s.file, s.file);
      p.sample = true;
      setQuad(p, s.quad.map(([x, y]) => [x * p.w, y * p.h]));
      return p;
    } catch { return null; }
  }));
  if (photos.length) return; // the user was quicker
  photos = loaded.filter(Boolean);
  renderThumbs(); refreshNames();
  history.list = []; history.at = -1; commit(true);
}
$('removeSample').addEventListener('click', () => removePhotos(photos.filter((p) => p.sample)));

// Add photos from the file picker, a drop or a paste. The sample photos make way for the first real ones.
const IMAGE = /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i;
let adding = false;
async function addFiles(list) {
  const files = [...list].filter((f) => f.type.startsWith('image/') || IMAGE.test(f.name));
  if (!files.length) { if (list.length) toast('Those files are not photos.'); return; }
  if (adding) { toast('Still adding the last photos. Try again in a moment.'); return; }
  adding = true;
  const hint = $('photosHint'), idle = hint.textContent, added = [], failed = [];
  for (const [i, file] of files.entries()) {
    hint.textContent = files.length > 1 ? `Finding the board in photo ${i + 1} of ${files.length}…` : 'Finding the board…';
    if (!i) toast(hint.textContent);
    await new Promise((r) => setTimeout(r, 20)); // let the message show before the heavy work
    const url = URL.createObjectURL(file);
    try {
      const p = await loadPhoto(url, file.name || 'pasted image.png');
      p.detected = detect(p);
      updateHands(p);
      added.push(p);
    } catch { URL.revokeObjectURL(url); failed.push(file); }
  }
  hint.textContent = idle; adding = false;
  if (added.length) {
    const first = !photos.some((p) => !p.sample);
    photos = photos.filter((p) => !p.sample).concat(added);
    if (first) { assign = []; selName = 0; showTab('names'); }
    renderThumbs(); refreshNames(); commit(true);
  }
  const missed = added.filter((p) => !p.detected).length, n = added.length, s = (k) => (k === 1 ? '' : 's');
  const heic = failed.some((f) => /hei[cf]/i.test(f.type + f.name));
  if (failed.length) toast(`${n ? `Added ${n} photo${s(n)}. ` : ''}Couldn’t open ${failed.length === 1 ? failed[0].name : failed.length + ' files'}.${heic ? ' This browser can’t read HEIC photos: save them as JPG first.' : ''}`);
  else if (!missed) toast(n === 1 ? 'Board found. Drag a corner if it is off.' : `Added ${n} photos and found the board in each one.`);
  else toast(`Added ${n} photo${s(n)}. Drag the corners to fit the board in ${n === 1 ? 'it' : missed === n ? 'each one' : missed + ' of them'}.`);
}
$('file').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; addFiles(f); });
// Every upload control is a real button that opens the hidden file input (a label cannot take keyboard focus).
for (const id of ['uploadCta', 'sampleUpload', 'emptyChoose', 'addPhotos']) $(id).addEventListener('click', () => $('file').click());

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

/* ---------- board toolbar ---------- */

$('detect').addEventListener('click', () => {
  if (!cur) return;
  toast(detect(cur) ? 'Board found.' : 'Couldn’t find a board in this photo. Drag the corners to fit it.');
  syncPaper(); schedule(); commit();
});
$('resetQuad').addEventListener('click', () => {
  if (!cur) return;
  cur.autoAspect = true; setQuad(cur, defaultQuad(cur)); syncPaper(); schedule(); commit();
});
$('rotate').addEventListener('click', () => {
  if (!cur) return;
  const [a, b, c, d] = cur.quad;
  cur.quad = [b, c, d, a]; cur.aspect = 1 / cur.aspect;
  syncPaper(); schedule(); commit();
});

/* ---------- corners and mask on the preview ---------- */

// Pointer position in full-resolution image coordinates.
function toImage(ev) {
  const p = cur, r = view.getBoundingClientRect(), sc = previewScale(p);
  const f = frameOf(p);
  return [((ev.clientX - r.left) / r.width) * view.width / sc + f.x, ((ev.clientY - r.top) / r.height) * view.height / sc + f.y];
}
function cornerAt(p, x, y, touch) {
  let best = -1, bd = (touch ? 34 : 22) * imgPerCss(p);
  p.quad.forEach((q, i) => { const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = i; } });
  return best;
}
const moved = (quad, i, pt) => quad.map((q, j) => (j === i ? pt : q));
let stroke = null; // the mask stroke being painted
let hoverPt = null;
let grab = [0, 0]; // from the pointer to the corner, so the corner does not jump under a finger
const brushRadius = (p) => (+$('maskBrush').value / 100) * Math.max(p.w, p.h);
function setMaskMode(on) {
  $('maskMode').checked = on;
  view.classList.toggle('masking', on);
  hoverPt = null;
  schedule();
}
$('maskMode').addEventListener('change', () => setMaskMode($('maskMode').checked));
$('behind').addEventListener('change', () => { for (const p of photos) p.mask = null; schedule(); });
$('maskErase').addEventListener('change', () => { if ($('maskErase').checked) setMaskMode(true); });
$('maskBrush').addEventListener('input', () => { setMaskMode(true); saveSettings(); });
$('maskClear').addEventListener('click', () => { if (cur) { cur.strokes = []; cur.mask = null; schedule(); commit(); } });
view.addEventListener('pointerleave', () => { if (hoverPt) { hoverPt = null; schedule(); } });

function paint(p, pt) {
  const m = p.mask ||= buildMask(p);
  stroke.pts.push(pt);
  drawStroke(m.getContext('2d'), m.width / p.w, stroke, Math.max(0, stroke.pts.length - 2));
}
view.addEventListener('pointerdown', (ev) => {
  const p = cur;
  if (!p || (ev.pointerType === 'mouse' && ev.button)) return;
  const [x, y] = toImage(ev);
  if ($('maskMode').checked) {
    stroke = { erase: $('maskErase').checked || ev.altKey, r: brushRadius(p), pts: [] };
    p.mask = buildMask(p);
    p.strokes = [...p.strokes, stroke];
    view.setPointerCapture(ev.pointerId);
    paint(p, [x, y]); schedule();
    return;
  }
  dragging = cornerAt(p, x, y, ev.pointerType !== 'mouse');
  if (dragging < 0) return;
  kbCorner = dragging;
  grab = [p.quad[dragging][0] - x, p.quad[dragging][1] - y];
  view.setPointerCapture(ev.pointerId); view.classList.add('grabbing'); schedule();
});
view.addEventListener('pointermove', (ev) => {
  const p = cur;
  if (!p) return;
  const [x, y] = toImage(ev);
  if ($('maskMode').checked) { hoverPt = [x, y]; if (stroke) paint(p, hoverPt); schedule(); return; }
  if (dragging < 0) {
    const hc = cornerAt(p, x, y);
    if (hc !== hoverCorner) { hoverCorner = hc; view.classList.toggle('grab', hc >= 0); schedule(); }
    return;
  }
  p.quad = moved(p.quad, dragging, clampCorner(p, x + grab[0], y + grab[1]));
  schedule();
});
const endDrag = () => {
  if (dragging >= 0 && cur) { setQuad(cur, cur.quad); syncPaper(); commit(); } // padding and paper shape follow the new corners
  if (stroke) commit();
  dragging = -1; stroke = null;
  view.classList.remove('grabbing');
  schedule();
};
view.addEventListener('pointerup', endDrag);
view.addEventListener('pointercancel', endDrag);

// Keyboard corner editing: focus the preview, press 1 to 4 to pick a corner, arrows to move it (Shift for bigger steps).
view.addEventListener('focus', schedule);
view.addEventListener('blur', schedule);
view.addEventListener('keydown', (ev) => {
  const p = cur;
  if (!p || ev.metaKey || ev.ctrlKey) return;
  if (/^[1-4]$/.test(ev.key)) { kbCorner = +ev.key - 1; ev.preventDefault(); schedule(); return; }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
  if (!dir) return;
  ev.preventDefault();
  const step = (ev.shiftKey ? 10 : 2) * imgPerCss(p), [x, y] = p.quad[kbCorner];
  setQuad(p, moved(p.quad, kbCorner, clampCorner(p, x + dir[0] * step, y + dir[1] * step)));
  syncPaper(); schedule(); commit();
});

/* ---------- save and share ---------- */

let busy = false;
const format = () => radio('format');
const mime = () => (format() === 'jpg' ? 'image/jpeg' : 'image/png');

// The finished photo for name k at full size.
async function exportCanvas(k) {
  const p = photoFor(k), text = textFor(names[k]), style = readStyle();
  await Fonts.ensure(style.font, text);
  updateHands(p);
  const sc = exportScale(p.w, p.h), w = Math.round(p.w * sc), h = Math.round(p.h * sc);
  const c = el('canvas', { width: w, height: h }), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(p.img, 0, 0, w, h);
  writeText(ctx, w, h, { quad: p.quad.map(([x, y]) => [x * sc, y * sc]), aspect: p.aspect, style, text, mask: maskOf(p) });
  return c;
}
async function exportFile(k, type = mime()) {
  const c = await exportCanvas(k);
  const blob = await new Promise((res) => c.toBlob(res, type, 0.93));
  c.width = c.height = 0; // free the memory now, not at the next clean-up
  if (!blob) throw new Error('The browser ran out of memory.');
  return new File([blob], fileName(k, names[k], type === 'image/png' ? 'png' : 'jpg'), { type });
}
function download(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
// Run an export with the buttons disabled and progress in the toast; report problems instead of failing silently.
async function withBusy(work, problem = 'That didn’t work. Try JPG, or save fewer photos at once.') {
  if (busy || !names.length || !photos.length) return;
  busy = true; updateHeader(); document.body.classList.add('busy');
  try { await work(); } catch (e) {
    if (e.name !== 'AbortError') { console.error(e); toast(problem); }
  } finally { busy = false; document.body.classList.remove('busy'); updateHeader(); }
}
const breathe = () => new Promise((r) => setTimeout(r, 0));
async function exportAll() {
  const files = [];
  for (let k = 0; k < names.length; k++) {
    toast(`Writing ${k + 1} of ${names.length}…`);
    await breathe();
    files.push(await exportFile(k));
  }
  return files;
}
const saveOne = () => withBusy(async () => {
  toast('Saving…'); await breathe();
  const f = await exportFile(selName);
  download(f, f.name);
  if (names.length === 1) unsaved = false;
  toast(`Saved ${f.name}`);
});
const saveAll = () => withBusy(async () => {
  const files = await exportAll();
  if (files.length === 1) download(files[0], files[0].name);
  else download(makeZip(await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })))), 'fansign.zip');
  unsaved = false;
  toast(files.length === 1 ? `Saved ${files[0].name}` : `Saved fansign.zip with ${files.length} photos`);
});
async function share(files) {
  const n = files.length;
  try {
    if (!navigator.canShare({ files })) throw new DOMException('Too many files', 'DataError');
    await navigator.share({ files });
    if (n === names.length) unsaved = false;
  } catch (e) {
    if (e.name === 'AbortError') return;
    // browsers only open the share sheet right after a tap; if writing the photos took too long, ask for one more
    if (e.name === 'NotAllowedError') toast(n === 1 ? 'Your photo is ready.' : `Your ${n} photos are ready.`, 'Share now', () => share(files));
    else toast('These photos can’t be shared from here. Download them instead.');
  }
}
const canShare = (() => { try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }); } catch { return false; } })();
const act = (id, run) => $(id).addEventListener('click', () => { $('save').close(); run(); });
$('download').addEventListener('click', saveOne);
$('downloadAll').addEventListener('click', saveAll);
$('openSave').addEventListener('click', () => { $('shareAll').hidden = !canShare || names.length < 2; $('saveAll').hidden = names.length < 2; $('save').showModal(); });
act('saveOne', saveOne);
act('saveAll', saveAll);
act('shareOne', () => withBusy(async () => { toast('Getting your photo ready…'); await breathe(); await share([await exportFile(selName)]); }));
act('shareAll', () => withBusy(async () => share(await exportAll())));
act('copyOne', () => withBusy(async () => {
  // Safari needs the clipboard call right in the tap, with the picture as a promise
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': exportFile(selName, 'image/png') })]);
  toast('Copied. Paste it into a chat or a document.');
}, 'This browser won’t copy photos. Download it instead.'));
$('shareOne').hidden = $('shareHint').hidden = !canShare;
$('saveOne').classList.toggle('primary', !canShare);
$('copyOne').hidden = !(window.ClipboardItem && navigator.clipboard?.write);
window.addEventListener('beforeunload', (e) => { if (unsaved) e.preventDefault(); });

/* ---------- keyboard ---------- */

document.addEventListener('keydown', (ev) => {
  if (document.querySelector('dialog[open]')) return;
  const typing = ev.target.closest('textarea, input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=color])');
  const key = ev.key.toLowerCase();
  if ((ev.metaKey || ev.ctrlKey) && !ev.altKey) {
    if (key === 's') { ev.preventDefault(); saveOne(); }
    // text boxes keep the browser's own undo
    else if (key === 'z' && !typing) { ev.preventDefault(); (ev.shiftKey ? redo : undo)(); }
    else if (key === 'y' && !typing) { ev.preventDefault(); redo(); }
    return;
  }
  if (ev.target.closest('input, textarea, select') || ev.altKey) return;
  if (key === 'm') setMaskMode(!$('maskMode').checked);
  else if (key === 'z') setZoom(!$('zoom').checked);
  else if (key === 'escape' && $('maskMode').checked) setMaskMode(false);
  if (ev.target === view) return;
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];
  if (step) { ev.preventDefault(); selectName(selName + step); }
});

/* ---------- page ---------- */

// On phones the panels are split into tabs under the preview.
function showTab(tab) {
  document.body.dataset.tab = tab;
  for (const b of $$('#tabs button')) b.setAttribute('aria-current', b.dataset.go === tab);
  for (const p of $$('.panel')) p.scrollTop = 0;
}
for (const b of $$('#tabs button')) b.addEventListener('click', () => showTab(b.dataset.go));

$('openHelp').addEventListener('click', () => $('help').showModal());
// a click on the backdrop closes a dialog
for (const d of $$('dialog')) d.addEventListener('click', (e) => { if (e.target === d) d.close(); });

const SITE = 'https://fansign.bysnstudio.com/';
if (navigator.share) $('shareSite').textContent = 'Share fansign';
$('shareSite').addEventListener('click', async () => {
  try {
    if (navigator.share) await navigator.share({ title: 'fansign', text: 'Write names in handwriting on your photos', url: SITE });
    else { await navigator.clipboard.writeText(SITE); toast('Link copied. Thank you for sharing!'); }
  } catch (e) { if (e.name !== 'AbortError') toast(SITE); }
});
$('themeToggle').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('fansign-theme', next); } catch {}
});

try { writeSettings(JSON.parse(localStorage.getItem(STORE)) || {}); } catch {}
names = parseNames($('names').value);
markFont(); syncOutputs(); refreshNames();
loadSamples();

// for tests
window.__fansign = { get photos() { return photos; }, get cur() { return cur; }, get names() { return names; }, exportCanvas, detect };
