/* The name list is plain text, one name per line. Photo choices are kept by position, so they have to follow
   the names when the text is edited, sorted or cleaned up. */

export const parseNames = (text) => text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

// Which name the text cursor is on.
export function nameAt(text, pos) {
  return Math.max(0, parseNames(text.slice(0, pos).replace(/[^\n]*$/, '')).length);
}

// Move photo choices from the old list to the new one. `chosen[i]` is the photo picked for old name i, if any.
export function carryChoices(before, after, chosen) {
  const out = [];
  if (!chosen.some((c) => c !== undefined)) return out;
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < before.length - head && tail < after.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const put = (from, to) => { if (chosen[from] !== undefined) out[to] = chosen[from]; };
  for (let i = 0; i < head; i++) put(i, i);
  for (let i = 1; i <= tail; i++) put(before.length - i, after.length - i);
  // the edited middle: same name first, then same position when the number of names did not change (a rename)
  const free = new Set();
  for (let i = head; i < before.length - tail; i++) free.add(i);
  const left = [];
  for (let j = head; j < after.length - tail; j++) {
    const i = [...free].find((k) => before[k] === after[j]);
    if (i === undefined) left.push(j); else { free.delete(i); put(i, j); }
  }
  if (before.length === after.length) for (const j of left) if (free.has(j)) put(j, j);
  return out;
}

export const fileName = (index, name, ext) => {
  const safe = [...name.replace(/[^\p{L}\p{M}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '')].slice(0, 60).join('');
  return `${String(index + 1).padStart(2, '0')}-${safe || 'name'}.${ext}`;
};
