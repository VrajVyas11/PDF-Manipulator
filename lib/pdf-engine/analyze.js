// Turns the painting operators of a page into the things a person wants to grab: lines of text,
// paragraphs, images and drawings.
import { apply, boxToQuad, invert, meanScale, mul, quadToBox, transformBox, unionBox } from './matrix';
import { getDict, streamBytes } from './objects';
import { ContentWalker } from './walker';

const MAX_DEPTH = 8;
const RECENT_LINES = 12;
export const SOFT_HYPHEN = '\u00ad';

const len = (x, y) => Math.hypot(x, y);
const area = (b) => (b ? Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]) : 0);

/** Text op as a segment on its baseline, measured in stream units. */
const textSegment = (item, id, toPage) => {
  const { state: s } = item;
  const font = s.font;
  // A negative font size draws upside down and backwards; flip both and carry on.
  const sign = s.size < 0 ? -1 : 1;
  const trm = item.trm.map((v, i) => (i < 4 ? v * sign : v));
  const glyphs = sign < 0 ? item.glyphs.map((g) => ({ ...g, x: -g.x, w: -g.w })) : item.glyphs;
  const scale = len(trm[0], trm[1]) || 1e-6;
  const dir = [trm[0] / scale, trm[1] / scale];
  const size = Math.abs(s.size) * (Math.abs(trm[0] * trm[3] - trm[1] * trm[2]) / scale);
  const chars = [];
  let prevEnd = null;
  for (const g of glyphs) {
    const x = g.x * scale;
    const w = g.w * scale;
    if (prevEnd !== null && x - prevEnd > size * 0.17 && g.uni !== ' ' && chars[chars.length - 1]?.t !== ' ') {
      chars.push({ t: ' ', x: prevEnd, w: x - prevEnd, gap: true });
    }
    if (g.uni) chars.push({ t: g.uni, x, w });
    prevEnd = x + w;
  }
  return {
    id,
    chars,
    known: glyphs.every((g) => g.uni || (g.code < 32 && g.w === 0) || g.code === 13),
    blank: glyphs.every((g) => g.uni) && !chars.some((c) => c.t.trim()),
    text: chars.map((c) => c.t).join(''),
    trm,
    dir,
    size,
    x0: Math.min(0, ...glyphs.map((g) => g.x * scale)),
    x1: Math.max(0, ...glyphs.map((g) => (g.x + g.w) * scale)),
    origin: [trm[4], trm[5]],
    ascent: (font?.ascent ?? 0.85) * size,
    descent: (font?.descent ?? -0.22) * size,
    rise: s.rise,
    vertical: item.vertical,
    toPage,
    style: {
      font,
      fontName: s.fontName,
      size: Math.abs(s.size),
      th: s.th,
      tc: s.tc,
      rise: s.rise,
      render: s.render,
      lin: trm.slice(0, 4),
      color: s.render === 1 ? s.stroke : s.fill,
      colorSource: [...s.fillSource, ...(s.render ? s.strokeSource : [])].filter(Boolean).join(' '),
      alpha: s.alpha,
      pageSize: size * meanScale(toPage),
    },
  };
};

const styleKey = (st) =>
  [st.font?.name, st.fontName, st.size.toFixed(3), st.th, st.rise, st.render, st.color, st.lin.map((v) => v.toFixed(3)).join()].join('|');

class Line {
  constructor(seg, stream) {
    this.stream = stream;
    this.segs = [seg];
    this.dups = [];
    this.dir = seg.dir;
    this.origin = seg.origin;
    this.start = seg.x0;
    this.end = seg.x1;
    this.size = seg.size;
  }

  /** Where a segment sits relative to this line: along the baseline, and off it. */
  locate(seg) {
    const dx = seg.origin[0] - this.origin[0];
    const dy = seg.origin[1] - this.origin[1];
    return [dx * this.dir[0] + dy * this.dir[1], dy * this.dir[0] - dx * this.dir[1]];
  }

  tryAdd(seg) {
    if (seg.vertical || this.segs[0].vertical) return false;
    if (seg.dir[0] * this.dir[0] + seg.dir[1] * this.dir[1] < 0.9995) return false;
    const [along, off] = this.locate(seg);
    const em = Math.max(this.size, seg.size);
    if (Math.abs(off) > em * 0.12) return false;
    const ratio = seg.size / this.size;
    if (ratio < 0.55 || ratio > 1.8) return false;
    const x0 = along + seg.x0;
    const x1 = along + seg.x1;
    const last = this.segs[this.segs.length - 1];
    // Fake bold and shadows draw the same string again at almost the same place.
    if (last.text === seg.text && last.text.trim() && Math.abs(x0 - (last.at + last.x0)) < em * 0.12) {
      this.dups.push(seg.id);
      return true;
    }
    if (x0 - this.end > em * 1.05 || x0 - this.end < -em * 0.35) return false;
    seg.at = along;
    this.segs.push(seg);
    this.end = Math.max(this.end, x1);
    this.size = em;
    return true;
  }
}

const buildLine = (line, styles) => {
  const runs = [];
  let text = '';
  let natural = 0;
  const gaps = [];
  let glyphs = 0;
  let prevEnd = null;
  const push = (t, s) => {
    const last = runs[runs.length - 1];
    if (last && last.s === s) last.t += t;
    else runs.push({ t, s });
    text += t;
  };
  for (const seg of line.segs) {
    const key = styleKey(seg.style);
    let s = styles.keys.get(key);
    if (s === undefined) {
      s = styles.list.length;
      styles.keys.set(key, s);
      styles.list.push(seg.style);
    }
    const at = seg.at ?? 0;
    const spacing = seg.style.tc * seg.style.th * len(seg.trm[0], seg.trm[1]);
    const space = (seg.style.font?.spaceWidth ?? 0.26) * seg.size * seg.style.th + spacing;
    if (prevEnd !== null && at + seg.x0 - prevEnd > seg.size * 0.15 && !text.endsWith(' ') && !seg.text.startsWith(' ')) {
      push(' ', s);
      gaps.push({ w: at + seg.x0 - prevEnd, x: at + seg.x0, own: space });
      natural += space;
    }
    for (const c of seg.chars) {
      push(c.t, s);
      if (c.t === ' ') {
        gaps.push({ w: null, x: null, own: space, from: at + c.x });
        natural += space;
      } else {
        const open = gaps[gaps.length - 1];
        if (open && open.w === null) {
          open.x = at + c.x;
          open.w = open.x - open.from;
        }
        glyphs++;
        natural += c.w + spacing;
      }
    }
    prevEnd = at + seg.x1;
  }
  const first = line.segs[0];
  const actual = line.end - line.start;
  const diff = actual - natural;
  let wordGap = 0;
  let track = 0;
  const spaces = gaps.length;
  if (spaces) wordGap = diff / spaces;
  else if (!spaces && glyphs > 3 && Math.abs(diff / (glyphs - 1)) < line.size * 0.4) track = diff / (glyphs - 1);
  // A minus gap per word larger than the space itself means tight tracking, not tight words.
  if (wordGap < -line.size * 0.15) {
    track = diff / Math.max(1, glyphs + spaces);
    wordGap = 0;
  }
  const { trm, toPage } = first;
  const ascent = Math.max(...line.segs.map((g) => g.ascent));
  const descent = Math.min(...line.segs.map((g) => g.descent));
  const flip = trm[0] * trm[3] - trm[1] * trm[2] < 0 ? -1 : 1;
  const frame = [line.dir[0], line.dir[1], -line.dir[1] * flip, line.dir[0] * flip, line.origin[0], line.origin[1]];
  const local = [line.start, descent, line.end, ascent];
  const page = mul(frame, toPage);
  const ids = [...line.segs.map((g) => g.id), ...line.dups];
  return {
    id: `t${first.id}`,
    type: 'text',
    stream: line.stream,
    ops: ids,
    text,
    runs,
    frame,
    local,
    quad: boxToQuad(local, page),
    size: line.size,
    wordGap,
    track,
    gaps: gaps.map((g) => ({ extra: (g.w ?? g.own) - g.own, x: g.x, tab: g.w > g.own + line.size * 0.8 })),
    editable: !first.vertical && line.segs.every((g) => g.known),
  };
};

const BULLET = /^\s*(?:[•◦▪■□●○‣⁃∙·*–—-]|\(?[0-9]{1,3}[.)]|\(?[a-zA-Z][.)])\s/;

/** Join lines that read as one paragraph. Returns groups of two or more lines. */
const findParagraphs = (lines) => {
  const groups = [];
  let cur = null;
  const flush = () => {
    if (cur && cur.lines.length > 1 && cur.lines.some((l) => l.text.trim().split(/\s+/).length > 2)) groups.push(cur);
    cur = null;
  };
  for (const line of lines) {
    if (!line.editable) {
      flush();
      continue;
    }
    if (cur && joins(cur, line)) {
      const rel = relate(cur.lines[0], line);
      cur.lines.push(line);
      cur.left = Math.min(cur.left, rel.x0);
      cur.right = Math.max(cur.right, rel.x1);
      cur.y = rel.y;
      continue;
    }
    flush();
    cur = { lines: [line], left: line.local[0], right: line.local[2], y: 0, lead: 0 };
  }
  flush();
  return groups;
};

const relate = (first, line) => {
  const back = invert(first.frame);
  const at = apply(back, line.frame[4], line.frame[5]);
  return { x0: at[0] + line.local[0], x1: at[0] + line.local[2], y: at[1] };
};

const joins = (para, line) => {
  const first = para.lines[0];
  const prev = para.lines[para.lines.length - 1];
  if (line.stream !== first.stream || BULLET.test(line.text)) return false;
  if (Math.abs(line.frame[0] - first.frame[0]) > 0.01 || Math.abs(line.frame[1] - first.frame[1]) > 0.01) return false;
  if (Math.abs(line.size / first.size - 1) > 0.08) return false;
  const rel = relate(first, line);
  const step = para.y - rel.y;
  const em = first.size;
  if (step < em * 0.85 || step > em * 1.75) return false;
  if (para.lead && Math.abs(step - para.lead) > em * 0.14) return false;
  const last = relate(first, prev);
  const width = Math.max(para.right, rel.x1) - Math.min(para.left, rel.x0);
  const leftEdge = para.lines.length > 1 ? para.left : last.x0;
  const indent = para.lines.length === 1 ? last.x0 - rel.x0 : 0;
  const leftOk = Math.abs(rel.x0 - leftEdge) < em * 0.35 || (indent > 0 && indent < em * 4) || (BULLET.test(first.text) && rel.x0 > last.x0 && rel.x0 - last.x0 < em * 3);
  const centreOk = Math.abs((rel.x0 + rel.x1) / 2 - (last.x0 + last.x1) / 2) < em * 0.4;
  const rightOk = Math.abs(rel.x1 - last.x1) < em * 0.25;
  if (!leftOk && !centreOk && !rightOk) return false;
  if (leftOk && !centreOk) {
    // The first word of this line would have fitted on the previous one, so the break was deliberate.
    const word = line.text.trimStart().split(/\s/)[0] || '';
    const wordWidth = ((line.local[2] - line.local[0]) * word.length) / Math.max(1, line.text.length);
    if (Math.max(para.right, rel.x1) - last.x1 > wordWidth + em * 0.8 && width > em * 6) return false;
  }
  para.lead ||= step;
  return true;
};

/** End a line inside a paragraph. A hyphen that only splits a word becomes a soft one. */
const joinTo = (t, next) => {
  if (/\p{Ll}[-\u2010]$/u.test(t) && /^\p{Ll}/u.test(next)) return `${t.slice(0, -1)}${SOFT_HYPHEN}`;
  return /\S[-\u2010]$/.test(t) ? t : `${t} `;
};

const buildParagraph = (group) => {
  const { lines, lead } = group;
  const first = lines[0];
  const rel = lines.map((l) => relate(first, l));
  const em = first.size;
  const left = Math.min(...rel.map((r) => r.x0));
  const right = Math.max(...rel.map((r) => r.x1));
  const body = rel.slice(1);
  const near = (pick) => {
    const v = rel.map(pick);
    return Math.max(...v) - Math.min(...v) < em * 0.35;
  };
  const lefts = body.every((r) => Math.abs(r.x0 - body[0].x0) < em * 0.35);
  const rights = rel.slice(0, -1).every((r) => right - r.x1 < em * 0.3);
  let align = 'left';
  if (lefts && rights && lines.length > 2) align = 'justify';
  else if (!lefts || !near((r) => r.x0)) {
    if (near((r) => (r.x0 + r.x1) / 2)) align = 'center';
    else if (near((r) => r.x1)) align = 'right';
  }
  const runs = [];
  const rows = lines.map(() => '');
  lines.forEach((line, i) => {
    line.runs.forEach((run, k) => {
      let t = run.t;
      if (k === 0) t = t.trimStart();
      if (k === line.runs.length - 1 && i < lines.length - 1) t = joinTo(t.trimEnd(), lines[i + 1].text.trimStart());
      if (!t) return;
      rows[i] += t;
      const last = runs[runs.length - 1];
      if (last && last.s === run.s) last.t += t;
      else runs.push({ t, s: run.s });
    });
  });
  const lastLine = lines[lines.length - 1];
  const local = [left, rel[rel.length - 1].y + lastLine.local[1], right, first.local[3]];
  const page = mul(first.frame, first.toPage);
  return {
    id: `p${first.id}`,
    type: 'text',
    para: true,
    lines: lines.map((l) => l.id),
    stream: first.stream,
    ops: lines.flatMap((l) => l.ops),
    text: runs.map((r) => r.t).join(''),
    runs,
    rows,
    rowSpots: lines.map((l, i) => ({ x0: rel[i].x0, shift: rel[i].x0 - l.local[0], gaps: l.track ? null : l.gaps.slice(l.text.length - l.text.trimStart().length) })),
    frame: first.frame,
    local,
    quad: boxToQuad(local, page),
    size: em,
    lead,
    align,
    indent: Math.max(-em * 4, Math.min(em * 4, rel[0].x0 - (body[0]?.x0 ?? rel[0].x0))),
    wordGap: 0,
    track: 0,
    editable: true,
  };
};

const touches = (a, b, by) => a[0] - by <= b[2] && b[0] - by <= a[2] && a[1] - by <= b[3] && b[1] - by <= a[3];

/** Merge neighbouring strokes and fills into drawings, so an icon is one thing and not forty. */
const clusterPaths = (paths, pageArea) => {
  const out = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const parent = run.map((_, i) => i);
    const find = (i) => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    };
    if (run.length > 4000) run.forEach((_, i) => (parent[i] = 0));
    else {
      const order = run.map((p, i) => [p.box, i]).sort((a, b) => a[0][0] - b[0][0]);
      const active = [];
      for (const [box, i] of order) {
        for (let k = active.length - 1; k >= 0; k--) {
          const [other, j] = active[k];
          if (other[2] < box[0] - 1.5) active.splice(k, 1);
          else if (touches(box, other, 1.5)) parent[find(i)] = find(j);
        }
        active.push([box, i]);
      }
    }
    const groups = new Map();
    run.forEach((p, i) => {
      const root = find(i);
      if (!groups.has(root)) groups.set(root, []);
      groups.get(root).push(p);
    });
    out.push(...groups.values());
    run = [];
  };
  let last = null;
  for (const p of paths) {
    const [w, h] = [p.box[2] - p.box[0], p.box[3] - p.box[1]];
    const solo = (p.isRect && p.fills && w > 8 && h > 8) || area(p.box) > pageArea * 0.5;
    if (last && (p.order - last.order > 1 || p.stream !== last.stream)) flush();
    if (solo) out.push([p]);
    else run.push(p);
    last = p;
  }
  flush();
  return out;
};

/**
 * Join overlapping drawings that were painted one after the other, such as the parts of a logo.
 * A shape with text on it is a panel or a table cell and stays separate.
 */
const joinDrawings = (graphics, lines, pageArea) => {
  const texts = lines.map((l) => ({ box: quadToBox(l.quad), order: l.order }));
  const out = [];
  let cur = null;
  for (const g of graphics.sort((a, b) => a.order - b.order)) {
    const joined = cur && cur.stream === g.stream && unionBox(cur.box, g.box);
    const overlap =
      joined && area([Math.max(cur.box[0], g.box[0]), Math.max(cur.box[1], g.box[1]), Math.min(cur.box[2], g.box[2]), Math.min(cur.box[3], g.box[3])]);
    if (
      joined &&
      area(joined) < pageArea * 0.5 &&
      overlap > 0 &&
      overlap >= Math.min(area(cur.box), area(g.box)) * 0.6 &&
      !texts.some((t) => (t.order > cur.order && t.order < g.order) || touches(t.box, joined, -1))
    ) {
      cur.ops.push(...g.ops);
      cur.box = joined;
      cur.quad = boxToQuad(joined);
      cur.fill = cur.fills && g.fills && cur.fill !== g.fill ? null : cur.fill || g.fill;
      cur.stroke = cur.strokes && g.strokes && cur.stroke !== g.stroke ? null : cur.stroke || g.stroke;
      cur.fills ||= g.fills;
      cur.strokes ||= g.strokes;
    } else {
      cur = g;
      out.push(g);
    }
  }
  return out;
};

const collect = (bytes, resources, toPage, stream, env, depth, out) => {
  const walker = new ContentWalker(bytes, resources, { ...env, box: depth ? null : env.box });
  const recent = [];
  let under = 0;
  walker.run({
    drop: () => under++,
    item: (item) => {
      const id = `${stream}${item.id}`;
      if (item.hidden) return;
      const order = out.order++;
      if (item.kind === 'text') {
        // Mode 3 is invisible (OCR layers), 4 and up feed the clip.
        if (!item.glyphs.length || item.state.render === 3 || item.state.render >= 4) return;
        const seg = textSegment(item, id, toPage);
        if (seg.blank) {
          const host = recent.find((l) => l.tryAdd(seg));
          if (!host) out.blank.push(id);
          return;
        }
        if (!item.visible) return;
        const host = recent.find((l) => l.tryAdd(seg));
        if (host) return;
        const line = new Line(seg, stream);
        line.order = order;
        recent.unshift(line);
        if (recent.length > RECENT_LINES) recent.pop();
        out.lines.push(line);
        return;
      }
      if (!item.visible) return;
      const box = transformBox(item.visible, toPage);
      if (item.kind === 'image') {
        const m = mul(item.ctm, toPage);
        const clipped = area(item.visible) < area(item.box) * 0.98;
        out.elements.push({
          id: `i${id}`,
          type: 'image',
          stream,
          ops: [id],
          quad: clipped ? boxToQuad(box) : boxToQuad([0, 0, 1, 1], m),
          box,
          order,
          inline: !!item.inline,
        });
      } else if (item.kind === 'path') {
        out.paths.push({ ...pick(item), id, stream, box, order });
      } else if (item.kind === 'shading') {
        out.elements.push({ id: `s${id}`, type: 'graphic', stream, ops: [id], quad: boxToQuad(box), box, order });
      } else if (item.kind === 'form') {
        const inner = depth < MAX_DEPTH && !env.visiting.has(item.xobject) ? nested(item, resources, toPage, id, env, depth) : null;
        if (inner && (inner.lines.length || inner.elements.length)) {
          for (const key of ['lines', 'elements', 'paths', 'blank']) out[key].push(...inner[key]);
          for (const list of [inner.lines, inner.elements, inner.paths]) for (const e of list) e.order += order;
          out.order += inner.order;
          return;
        }
        if (inner && !inner.paths.length) return;
        out.elements.push({ id: `f${id}`, type: 'graphic', stream, ops: [id], quad: boxToQuad(box), box, order });
      }
    },
  });
  if (!depth) Object.assign(out, { under, open: walker.saved.length, inText: walker.inText });
  return out;
};

const pick = ({ isRect, segments, fill, stroke, fills, strokes, lineWidth }) => ({ isRect, segments, fill, stroke, fills, strokes, lineWidth });

const bucket = () => ({ lines: [], elements: [], paths: [], blank: [], order: 0 });

const nested = (item, resources, toPage, id, env, depth) => {
  env.visiting.add(item.xobject);
  try {
    const inner = getDict(item.xobject, 'Resources') || resources;
    const matrix = mul(mul(item.formMatrix, item.ctm), toPage);
    return collect(streamBytes(item.xobject), inner, matrix, `${id}/`, env, depth + 1, bucket());
  } catch {
    return null;
  } finally {
    env.visiting.delete(item.xobject);
  }
};

/**
 * @returns {{ elements: any[], styles: any[] }} Elements in paint order. Quads are in PDF user space.
 */
export const analyzeContent = (bytes, resources, { box, fontFor, hiddenLayers }) => {
  const pageArea = area(box) || 1;
  const env = { fontFor, hiddenLayers, box, visiting: new Set() };
  const out = collect(bytes, resources, [1, 0, 0, 1, 0, 0], '', env, 0, bucket());

  const styles = { keys: new Map(), list: [] };
  const lines = out.lines.map((line) => {
    const built = buildLine(line, styles);
    built.order = line.order;
    built.toPage = line.segs[0].toPage;
    return built;
  });
  const paragraphs = findParagraphs(lines).map((g) => ({ ...buildParagraph(g), order: g.lines[0].order, toPage: g.lines[0].toPage }));

  const graphics = clusterPaths(out.paths, pageArea).map((group) => {
    const first = group[0];
    const box = group.reduce((b, p) => unionBox(b, p.box), null);
    return {
      id: `g${first.id}`,
      type: 'graphic',
      stream: first.stream,
      ops: group.map((p) => p.id),
      quad: boxToQuad(box),
      box,
      order: first.order,
      fill: same(group.filter((p) => p.fills).map((p) => p.fill)),
      stroke: same(group.filter((p) => p.strokes).map((p) => p.stroke)),
      fills: group.some((p) => p.fills),
      strokes: group.some((p) => p.strokes),
    };
  });

  const drawings = joinDrawings([...graphics, ...out.elements.filter((e) => e.type === 'graphic')], lines, pageArea);
  const elements = [...lines, ...paragraphs, ...out.elements.filter((e) => e.type !== 'graphic'), ...drawings].filter((e) => {
    const b = (e.box ||= quadToBox(e.quad));
    return b.every(Number.isFinite) && (e.type === 'text' || b[2] - b[0] > 0.2 || b[3] - b[1] > 0.2);
  });
  for (const e of elements) if (e.type !== 'text' && area(e.box) > pageArea * 0.8) e.background = true;
  elements.sort((a, b) => a.order - b.order);
  return { elements, styles: styles.list, under: out.under, open: out.open, inText: out.inText };
};

const same = (list) => (list.length && list.every((c) => c === list[0]) ? list[0] : null);

