// Pure functions over the document state. Coordinates are PDF user space unless a name says css.
import { IDENTITY, boxToQuad, invert, isIdentity, mul, quadToBox, viewMatrix } from '@/lib/pdf-engine/matrix';

let counter = 0;
export const uid = (prefix) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

export const emptyEdits = () => ({ items: {}, added: [] });

export const pageSizeOf = (entry, sizes) => {
  const [w, h] = entry.src === null ? [entry.width, entry.height] : sizes[entry.src];
  return entry.rotate % 180 ? [h, w] : [w, h];
};

/** PDF space to css pixels from the top left of the displayed page. */
export const cssMatrix = (entry, info, scale) => {
  const box = entry.src === null ? [0, 0, entry.width, entry.height] : info?.box;
  if (!box) return null;
  return mul(viewMatrix(box, (entry.src === null ? 0 : info.rotate) + entry.rotate), [scale, 0, 0, scale, 0, 0]);
};

export const moveQuad = (quad, m) => (m ? quad.map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]) : quad);

const CACHE = new WeakMap();

/** Everything on a page that can be selected, bottom to top. */
export const objectsOf = (entry, info, boxes, blocks) => {
  const cached = CACHE.get(entry);
  if (cached && cached.info === info && cached.boxes === boxes && cached.blocks === blocks) return cached.list;
  const { items, added } = entry.edits;
  const list = [];
  const offer = (el, edit, extra) => {
    if (edit.del) return;
    list.push({ id: el.id, type: el.type, el, edit, background: el.background, quad: moveQuad((edit.text && boxes?.[el.id]) || el.quad, edit.m), ...extra });
  };
  if (info) {
    const byId = info.byId;
    const covered = new Set();
    const shared = new Map();
    for (const el of info.elements) {
      if (!el.para) continue;
      const own = items[el.id];
      if (own?.text || own?.del) shared.set(el.id, own);
      else if (blocks) {
        const keys = el.lines.map((id) => JSON.stringify(items[id] || {}));
        if (!items[el.lines[0]]?.text && keys.every((k) => k === keys[0])) shared.set(el.id, items[el.lines[0]] || {});
      }
      if (shared.has(el.id)) el.lines.forEach((id) => covered.add(id));
    }
    for (const el of info.elements) {
      if (el.para ? shared.has(el.id) : !covered.has(el.id)) offer(el, el.para ? shared.get(el.id) : items[el.id] || {});
    }
    for (const [id, edit] of Object.entries(items)) {
      const el = edit.copy && byId.get(edit.copy);
      if (el) offer({ ...el, id }, edit, { copy: true, quad: moveQuad((edit.text && boxes?.[id]) || el.quad, edit.m) });
    }
  }
  for (const o of added) list.push({ id: o.id, type: o.kind, added: o, quad: boxToQuad([0, 0, o.w, o.h], o.m) });
  CACHE.set(entry, { info, boxes, blocks, list });
  return list;
};

const clean = (edit) => {
  const out = {};
  for (const [k, v] of Object.entries(edit)) if (v !== undefined && v !== null && !(k === 'm' && isIdentity(v))) out[k] = v;
  return Object.keys(out).length ? out : null;
};

/** Change the edits of one original element. Paragraph edits that keep the text go to its lines. */
export const editOriginal = (items, object, change) => {
  const next = { ...items };
  const put = (id, edit) => {
    const value = clean(edit);
    if (value) next[id] = value;
    else delete next[id];
  };
  const { el, edit, copy } = object;
  const value = change(edit);
  if (!el.para || copy) put(object.id, value);
  else if (value.text) {
    el.lines.forEach((id) => delete next[id]);
    put(el.id, value);
  } else {
    delete next[el.id];
    el.lines.forEach((id) => put(id, value));
  }
  return next;
};

export const moved = (m, by) => mul(m || IDENTITY, by);

/** Slide some objects of a page. `by` works in PDF space. */
export const moveObjects = (edits, objects, by) => {
  let { items } = edits;
  const mine = new Set(objects.filter((o) => o.added).map((o) => o.id));
  for (const o of objects) if (o.el) items = editOriginal(items, o, (e) => ({ ...e, m: moved(e.m, by) }));
  return { ...edits, items, added: mine.size ? edits.added.map((o) => (mine.has(o.id) ? { ...o, m: mul(o.m, by) } : o)) : edits.added };
};

/** Convert a transform of css points into one of PDF points. */
export const toPdf = (cssTransform, css) => mul(mul(css, cssTransform), invert(css));

export const toCss = (pdfTransform, css) => mul(mul(invert(css), pdfTransform), css);

/** Unit square to css, with the origin at the object's own top left. */
export const frameOf = (object, css) => {
  const q = moveQuad(object.quad, css);
  const [tl, tr, bl] = object.added ? [q[0], q[1], q[3]] : [q[3], q[2], q[0]];
  return [tr[0] - tl[0], tr[1] - tl[1], bl[0] - tl[0], bl[1] - tl[1], tl[0], tl[1]];
};

export const cssQuad = (object, css) => moveQuad(object.quad, css);

export const cssBox = (object, css) => quadToBox(cssQuad(object, css));

/** Where an original element was before any edits. */
const sourceBox = (object, css) => quadToBox(moveQuad(object.el.quad, css));

/**
 * What to slide down when edited text has grown over the content below it: the rest of its column,
 * up to the first gap that can take the extra lines. `css` must be at one pixel per point.
 */
export const roomBelow = (object, objects, css) => {
  if (!object.el || !object.edit.text) return null;
  const [right, slope, , down] = frameOf(object, css);
  if (right <= 0 || down <= 0 || Math.abs(slope) > right * 0.01) return null;
  const grown = cssBox(object, css);
  const before = quadToBox(moveQuad(moveQuad(object.el.quad, object.edit.m), css));
  const lead = (before[3] - before[1]) / (object.el.lines?.length || 1);
  if (grown[3] < before[3] + lead * 0.4) return null;
  const below = objects
    .filter((o) => o.id !== object.id && !o.background)
    .map((o) => ({ o, box: cssBox(o, css) }))
    .filter(({ box }) => box[1] > before[3] - lead * 0.4)
    .sort((a, b) => a.box[1] - b.box[1]);
  let [x0, x1] = [grown[0], grown[2]];
  const shares = (box) => Math.min(x1, box[2]) - Math.max(x0, box[0]) > 1;
  const first = below.find(({ box }) => shares(box));
  if (!first || first.box[1] > grown[3] - lead * 0.25) return null;
  const gap = first.o.el ? sourceBox(first.o, css)[1] - sourceBox(object, css)[3] : 0;
  const by = grown[3] + Math.max(0, Math.min(gap, lead * 2)) - first.box[1];
  const list = [];
  let bottom = first.box[1];
  for (const { o, box } of below) {
    if (box[1] < first.box[1] || !shares(box)) continue;
    if (box[1] - bottom > by + lead) break;
    list.push(o);
    bottom = Math.max(bottom, box[3]);
    [x0, x1] = [Math.min(x0, box[0]), Math.max(x1, box[2])];
  }
  return { objects: list, by, bottom: bottom + by };
};

/** Place an upright box, given in css pixels, on a page. */
export const placeBox = (css, zoom, x, y) => mul([zoom, 0, 0, zoom, x, y], invert(css));

const inside = (quad, x, y, pad) => {
  // Distance to each edge, with the sign of the winding.
  let sign = 0;
  const area = quad.reduce((sum, [ax, ay], i) => {
    const [bx, by] = quad[(i + 1) % 4];
    return sum + ax * by - bx * ay;
  }, 0);
  sign = area < 0 ? -1 : 1;
  if (Math.abs(area) < 1e-6) {
    const b = quadToBox(quad);
    return x >= b[0] - pad && x <= b[2] + pad && y >= b[1] - pad && y <= b[3] + pad;
  }
  return quad.every(([ax, ay], i) => {
    const [bx, by] = quad[(i + 1) % 4];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-6) return true;
    return (sign * ((bx - ax) * (y - ay) - (by - ay) * (x - ax))) / len >= -pad;
  });
};

const areaOf = (quad) => {
  const b = quadToBox(quad);
  return (b[2] - b[0]) * (b[3] - b[1]);
};

/** Distance from a point to a line object, so thin diagonal lines are not picked by their box. */
const nearLine = (o, css, x, y, pad) => {
  const m = mul(o.m, css);
  const [x1, y1, x2, y2] = [o.p[0] * o.w, o.p[1] * o.h, o.p[2] * o.w, o.p[3] * o.h];
  const a = [m[0] * x1 + m[2] * y1 + m[4], m[1] * x1 + m[3] * y1 + m[5]];
  const b = [m[0] * x2 + m[2] * y2 + m[4], m[1] * x2 + m[3] * y2 + m[5]];
  const len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / len2));
  return Math.hypot(a[0] + t * (b[0] - a[0]) - x, a[1] + t * (b[1] - a[1]) - y) <= pad + 3;
};

/** The object a person means when pointing at a spot: things they added, then text, then the smallest drawing. */
export const pick = (objects, css, x, y, pad = 3) => {
  // What is right under the pointer wins over a neighbour that is merely close.
  if (pad > 1) {
    const exact = pick(objects, css, x, y, 0.5);
    if (exact && !exact.background) return exact;
  }
  const hits = objects.filter((o) => inside(cssQuad(o, css), x, y, pad) && (o.type !== 'line' || nearLine(o.added, css, x, y, pad)));
  const added = hits.filter((o) => o.added);
  if (added.length) return added[added.length - 1];
  const front = hits.filter((o) => !o.background);
  const texts = front.filter((o) => o.type === 'text');
  const pool = texts.length ? texts : front.length ? front : hits;
  return pool.reduce((best, o) => (!best || areaOf(o.quad) <= areaOf(best.quad) ? o : best), null);
};

// ---------------------------------------------------------------------------------------------
// Runs of styled text

const sameStyle = (a, b) => a.s === b.s && JSON.stringify(a.o || {}) === JSON.stringify(b.o || {});

export const joinRuns = (runs) => {
  const out = [];
  for (const run of runs) {
    if (!run.t) continue;
    const last = out[out.length - 1];
    if (last && sameStyle(last, run)) last.t += run.t;
    else {
      const o = clean(run.o || {});
      out.push(o ? { t: run.t, s: run.s, o } : { t: run.t, s: run.s });
    }
  }
  return out;
};

export const runsText = (runs) => runs.map((r) => r.t).join('');

/** Apply style overrides to characters a..b. */
export const styleRuns = (runs, a, b, patch) => {
  const out = [];
  let at = 0;
  for (const run of runs) {
    const from = Math.max(0, Math.min(run.t.length, a - at));
    const to = Math.max(from, Math.min(run.t.length, b - at));
    out.push({ ...run, t: run.t.slice(0, from) }, { ...run, t: run.t.slice(from, to), o: { ...run.o, ...patch } }, { ...run, t: run.t.slice(to) });
    at += run.t.length;
  }
  return joinRuns(out);
};

/** Replace characters a..b with text in the style found at a. */
export const spliceRuns = (runs, a, b, text) => {
  const out = [];
  let at = 0;
  let placed = false;
  for (const run of runs) {
    const from = Math.max(0, Math.min(run.t.length, a - at));
    const to = Math.max(from, Math.min(run.t.length, b - at));
    const here = !placed && a < at + run.t.length;
    out.push({ ...run, t: run.t.slice(0, from) + (here ? text : '') + run.t.slice(to) });
    placed ||= here;
    at += run.t.length;
  }
  if (!placed && out.length) out[out.length - 1].t += text;
  return joinRuns(out);
};
