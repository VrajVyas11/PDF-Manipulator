// Cuts a flow into page-high slices. A slice paints every line and picture that ends inside it and was
// not painted before, so a cut never goes through a line of text, also when the cells of a row differ.

const EPS = 0.6;

/** Prepare a flow for cutting. `splitRows` lets table rows continue on the next page, as Word does. */
export const prepareFlow = (flow, { splitRows = false } = {}) => {
  const byTop = (a, b) => a.top - b.top;
  flow.atoms = flow.items.filter((i) => i.atom).sort(byTop);
  flow.boxes = flow.items.filter((i) => !i.atom && i.kind === 'box').sort(byTop);
  flow.starts.sort((a, b) => a - b);
  flow.forced = [...new Set(flow.forced)].sort((a, b) => a - b);
  // Only blocks that hold text themselves, or nothing at all, matter for keeping things together.
  flow.leaves = flow.blocks.filter((b) => b.flows && (b.lines.length || b.keepNext)).sort((a, b) => a.top - b.top || a.depth - b.depth);
  for (const block of flow.leaves) {
    const lines = [];
    for (const line of block.lines.sort(byTop)) {
      const last = lines[lines.length - 1];
      if (last && line.top < last.bottom - Math.min(line.bottom - line.top, last.bottom - last.top) / 2) {
        last.top = Math.min(last.top, line.top);
        last.bottom = Math.max(last.bottom, line.bottom);
      } else lines.push({ ...line });
    }
    block.lines = lines;
  }
  if (!splitRows) for (const table of flow.tables) flow.avoid.push(...table.rows);
  flow.avoid.sort((a, b) => a.top - b.top || b.bottom - a.bottom);
  flow.tallest = flow.atoms.reduce((h, a) => Math.max(h, a.bottom - a.top), 0);
  flow.end = Math.max(0, ...flow.atoms.map((a) => a.bottom), ...flow.boxes.map((b) => b.bottom));
  return flow;
};

const firstIndex = (list, test) => {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (test(list[mid])) hi = mid;
    else lo = mid + 1;
  }
  return lo;
};

/** The repeated heading of the table that `y` falls in. */
const headerAt = (flow, y) => flow.tables.find((t) => t.head && !t.outer && y >= t.head.bottom - EPS && y < t.bottom - EPS && t.rows.some((r) => r.top >= t.head.bottom - EPS)) || null;

/** Move a cut upwards until nothing is torn apart that belongs together. */
const settle = (flow, start, from, height) => {
  let y = start;
  for (let round = 0; round < 60; round++) {
    const before = y;
    const group = flow.avoid.find((g) => g.top < y - EPS && g.bottom > y + EPS && g.top > from + EPS && g.bottom - g.top <= height + EPS);
    if (group) y = group.top;
    const index = firstIndex(flow.leaves, (b) => b.top > y + EPS);
    for (let i = index - 1; i >= 0 && i > index - 40; i--) {
      const block = flow.leaves[i];
      if (block.inTable || block.bottom < y + EPS || block.lines.length < 2) continue;
      const cut = block.lines.findIndex((l) => l.top >= y - EPS);
      if (cut <= 0) continue;
      const here = block.lines.filter((l) => l.top >= from - EPS && l.top < y - EPS).length;
      let keep = here;
      if (block.lines.length - cut < block.widows) keep = here - (block.widows - (block.lines.length - cut));
      const isStart = here === cut;
      if (isStart && keep < block.orphans) y = block.top;
      else if (keep > 0 && keep < here) y = block.lines[cut - (here - keep)].top;
      if (y < before) break;
    }
    // The block that ends right above the cut may want to stay with what follows.
    let previous = null;
    for (let i = firstIndex(flow.leaves, (b) => b.top >= y - EPS) - 1, seen = 0; i >= 0 && seen < 60; i--, seen++) {
      const block = flow.leaves[i];
      if (block.bottom <= y + EPS && (!previous || block.bottom > previous.bottom + EPS)) previous = block;
    }
    // A cut inside a paragraph already leaves its first lines with the heading above it.
    const isInside = flow.leaves.some((b) => b.lines.length && b.top < y - EPS && b.bottom > y + EPS && b.lines[0].top < y - EPS);
    if (!isInside && previous?.keepNext && previous.top > from + EPS) y = previous.top;
    if (y >= before - EPS) break;
  }
  return y > from + EPS ? y : start;
};

/**
 * The next slice.
 * @param {number} from where it starts
 * @param {number} height room on the page
 * @param {number} done everything that ends above this is already painted
 * @returns {{ from, to, done, limit, next, header } | null} `next` is where the following slice starts, or null
 */
export const cut = (flow, from, height, done = -Infinity) => {
  const header = from > 0 ? headerAt(flow, from) : null;
  const banner = header ? header.head.bottom - header.head.top : 0;
  const repeat = banner && banner < height * 0.6 ? header.head : null;
  const room = height - (repeat ? banner : 0);
  let limit = from + room;
  const forced = flow.forced.find((y) => y > from + EPS && y <= limit + EPS);
  const isForced = forced !== undefined && forced < flow.end - EPS;
  if (isForced) limit = forced;

  const open = (l) => {
    let first = Infinity;
    let painted = from;
    for (let i = firstIndex(flow.atoms, (a) => a.top >= from - flow.tallest - EPS); i < flow.atoms.length; i++) {
      const atom = flow.atoms[i];
      if (atom.bottom <= done + EPS) continue;
      if (atom.bottom - atom.top > height) atom.torn = true;
      if (atom.bottom <= l + EPS) painted = Math.max(painted, atom.bottom);
      else if (!atom.torn || atom.top >= l - EPS) first = Math.min(first, atom.top);
      else first = Math.min(first, l);
      if (atom.top > l + EPS && atom.top > first) break;
    }
    return { first, painted };
  };
  let { first, painted } = open(limit);
  const box = flow.boxes.find((b) => b.bottom > limit + EPS && b.bottom - b.top < height && b.top >= limit - EPS);
  if (first === Infinity && box) first = box.top;
  if (first === Infinity && !isForced) return { from, to: Math.max(flow.end, painted), done, limit: Infinity, next: null, header: repeat };

  let next = isForced ? limit : first;
  if (!isForced) {
    const settled = settle(flow, next, from, height);
    if (settled < next - EPS) {
      next = limit = settled;
      ({ first, painted } = open(limit));
    }
    // Start the next page with the frame around the first line, not with the line.
    for (let i = firstIndex(flow.starts, (y) => y > next + EPS) - 1; i >= 0 && flow.starts[i] >= painted - EPS; i--) next = Math.min(next, flow.starts[i]);
    if (next <= from + EPS) {
      next = limit = from + room;
      for (const atom of flow.atoms) if (atom.top < limit && atom.bottom > limit) atom.torn = true;
    }
  }
  return { from, to: Math.max(next, Math.min(painted, limit)), done, limit, next, header: repeat };
};

/** Whether a slice paints an item. Lines and pictures belong to one slice, frames to every slice they touch. */
export const paints = (slice, item) => {
  if (item.atom && !item.torn) return item.bottom > slice.done + EPS && item.bottom <= slice.limit + EPS;
  if (item.flat) return item.top >= slice.from - EPS && item.top <= slice.to + EPS;
  return item.bottom > slice.from + EPS && item.top < slice.to - EPS;
};

/** All slices for pages of one height. */
export const cutAll = (flow, height) => {
  const slices = [];
  let from = 0;
  let done = -Infinity;
  for (;;) {
    const slice = cut(flow, from, height, done);
    slices.push(slice);
    if (slice.next === null || slices.length > 5000) return slices;
    from = slice.next;
    done = slice.limit;
  }
};
