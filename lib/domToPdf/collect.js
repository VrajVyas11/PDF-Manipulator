// Reads a laid-out element into a flat list of things to paint. Coordinates are CSS pixels from the
// top left corner of the element.

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'HEAD', 'META', 'LINK', 'TITLE', 'IFRAME', 'OBJECT', 'EMBED', 'VIDEO', 'AUDIO']);
const INVISIBLE = /[\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
/** Scripts whose letters join or reorder, so a word has to be drawn in one piece. */
const SHAPED = /[\u0300-\u036f\u0590-\u109f\u1780-\u17ff\u1a00-\u1aff\ua800-\ua8df\ua900-\uabff\ufb1d-\ufdff\ufe70-\ufefc]/;
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
const MARK = /\p{M}/u;
const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«' };

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter() : null;
const clustersOf = (text) => (segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text));

let colours;
/** `{ r, g, b, a }` of a computed colour, each 0 to 1. */
export const parseColour = (value) => {
  colours ||= new Map();
  if (!colours.has(value)) {
    const m = /^rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+)(%?))?\)$/.exec(value);
    let rgba = m && [m[1], m[2], m[3], m[4] === undefined ? 255 : m[4] * (m[5] ? 2.55 : 255)].map(Number);
    if (!rgba) {
      // Newer colour spaces: let the browser convert them.
      const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      g.fillStyle = value;
      g.fillRect(0, 0, 1, 1);
      rgba = [...g.getImageData(0, 0, 1, 1).data];
    }
    colours.set(value, { r: rgba[0] / 255, g: rgba[1] / 255, b: rgba[2] / 255, a: rgba[3] / 255 });
  }
  return colours.get(value);
};

const px = (v) => parseFloat(v) || 0;

const transformText = (text, how) => {
  if (how === 'uppercase') return text.toUpperCase();
  if (how === 'lowercase') return text.toLowerCase();
  if (how === 'capitalize') return text.replace(/(^|[\s\u00a0([{"'“‘-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  return text;
};

const roman = (n) =>
  [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce(
    (out, [value, sign]) => {
      while (n >= value) {
        out += sign;
        n -= value;
      }
      return out;
    },
    '',
  );
const letters = (n) => (n > 0 ? letters(Math.floor((n - 1) / 26)) + String.fromCharCode(97 + ((n - 1) % 26)) : '');

const markerText = (type, n) => {
  if (type === 'decimal') return `${n}.`;
  if (type === 'decimal-leading-zero') return `${String(n).padStart(2, '0')}.`;
  if (type === 'lower-alpha' || type === 'lower-latin') return `${letters(n)}.`;
  if (type === 'upper-alpha' || type === 'upper-latin') return `${letters(n).toUpperCase()}.`;
  if (type === 'lower-roman') return `${roman(n)}.`;
  if (type === 'upper-roman') return `${roman(n).toUpperCase()}.`;
  return /^["'].*["']$/.test(type) ? type.slice(1, -1) : null;
};

/**
 * Give every element the font that will be embedded, and settings that make the browser place glyphs
 * by their plain widths. Returns a function that puts everything back.
 */
export const applyFonts = async (root, book) => {
  const elements = [root, ...root.querySelectorAll('*')].filter((el) => !SKIP.has(el.tagName) && el.style);
  const saved = [];
  const bare = elements.filter((el) => !el.hasAttribute('style'));
  const set = (el, name, value) => {
    saved.push([el, name, el.style.getPropertyValue(name), el.style.getPropertyPriority(name)]);
    el.style.setProperty(name, value, 'important');
  };
  const seen = new Map();
  const wanted = elements.map((el) => {
    const cs = getComputedStyle(el);
    const { family, css } = book.resolve(cs.fontFamily);
    const font = { family, bold: +cs.fontWeight > 500, italic: cs.fontStyle !== 'normal' };
    seen.set(`${family}|${font.bold}|${font.italic}`, font);
    return cs.fontFamily === css ? null : [el, css];
  });
  await book.load(seen.values());
  for (const entry of wanted) if (entry) set(entry[0], 'font-family', entry[1]);
  for (const [name, value] of [
    ['font-kerning', 'none'],
    ['font-variant-ligatures', 'none'],
    ['text-rendering', 'geometricPrecision'],
    ['hyphens', 'manual'],
    ['-webkit-text-size-adjust', '100%'],
    ['text-size-adjust', '100%'],
  ]) set(root, name, value);
  return () => {
    for (const [el, name, value, priority] of saved.reverse()) {
      if (value) el.style.setProperty(name, value, priority);
      else el.style.removeProperty(name);
    }
    bare.forEach((el) => el.removeAttribute('style'));
  };
};

/** Reads elements one after the other with shared caches. */
export class Collector {
  constructor(book) {
    this.book = book;
    this.baselines = new Map();
    this.range = document.createRange();
  }

  /** Distance from the top of the text area to the baseline, asked from the browser. */
  ascent(font, size) {
    const key = `${font.key}|${size}`;
    if (!this.baselines.has(key)) {
      if (!this.bench) {
        this.bench = document.createElement('div');
        this.bench.style.cssText = 'position:fixed;left:-9999px;top:0;contain:strict;width:9999px;height:999px;white-space:pre;line-height:normal';
        document.body.append(this.bench);
      }
      const span = document.createElement('span');
      Object.assign(span.style, { ...font.style, fontSize: `${size}px` });
      const mark = document.createElement('span');
      mark.style.cssText = 'display:inline-block;width:0;height:0';
      span.append('x', mark);
      this.bench.append(span);
      this.range.selectNodeContents(span.firstChild);
      this.baselines.set(key, mark.getBoundingClientRect().bottom - this.range.getBoundingClientRect().top);
      span.remove();
    }
    return this.baselines.get(key);
  }

  dispose() {
    this.bench?.remove();
  }

  /** @returns the flow: everything to paint, and what the page breaks need to know. */
  collect(root) {
    const flow = { items: [], blocks: [], tables: [], avoid: [], starts: [], forced: [], columnBreaks: [], cells: [], links: [], targets: new Map(), headings: [], images: [] };
    const turned = [];
    for (const el of root.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if (cs.transform !== 'none' && el instanceof HTMLElement) turned.push([el, cs.transform, cs.transformOrigin]);
    }
    const transforms = new Map(turned.map(([el, matrix, origin]) => [el, { matrix, origin }]));
    const inline = turned.map(([el]) => [el, el.style.getPropertyValue('transform'), el.style.getPropertyPriority('transform')]);
    turned.forEach(([el]) => el.style.setProperty('transform', 'none', 'important'));
    const box = root.getBoundingClientRect();
    this.flow = flow;
    this.transforms = transforms;
    this.left = box.left;
    this.top = box.top;
    this.walk(root, { state: null, lines: [], link: null, block: null, table: null });
    for (const [el, value, priority] of inline) {
      if (value) el.style.setProperty('transform', value, priority);
      else el.style.removeProperty('transform');
    }
    flow.width = box.width;
    flow.height = box.height;
    return flow;
  }

  rect(r) {
    return { x: r.left - this.left, y: r.top - this.top, w: r.width, h: r.height };
  }

  walk(el, ctx) {
    const { flow } = this;
    if (SKIP.has(el.tagName)) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return;
    if (el.id && !flow.targets.has(el.id)) flow.targets.set(el.id, el.getBoundingClientRect().top - this.top);
    if (cs.display === 'contents') {
      this.children(el, cs, ctx);
      return;
    }
    const isInline = cs.display === 'inline';
    const bounds = this.rect(el.getBoundingClientRect());
    const next = { ...ctx };
    const own = {};
    const transform = this.transforms.get(el);
    if (transform) {
      const m = new DOMMatrix(transform.matrix);
      const [ox, oy] = transform.origin.split(' ').map(px);
      own.matrix = [m.a, m.b, m.c, m.d, m.e, m.f];
      own.origin = [bounds.x + ox, bounds.y + oy];
      // A turned element cannot be split over pages.
      const corners = [[0, 0], [bounds.w, 0], [0, bounds.h], [bounds.w, bounds.h]].map(([x, y]) => m.b * (x - ox) + m.d * (y - oy) + m.f + oy + bounds.y);
      next.whole = { top: Math.min(...corners), bottom: Math.max(...corners) };
    }
    if (+cs.opacity < 1) own.opacity = +cs.opacity;
    const clips = !isInline && cs.overflowX !== 'visible' && (/^(hidden|clip)$/.test(cs.overflowX) || el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 || cs.borderTopLeftRadius !== '0px');
    if (clips) own.clip = { ...bounds, radius: this.radius(cs, bounds) };
    if (transform || own.opacity || own.clip) next.state = { ...own, parent: ctx.state };
    // The frame of a clipping box itself is not clipped.
    const frame = own.clip ? { ...next, state: transform || own.opacity ? { ...own, clip: null, parent: ctx.state } : ctx.state } : next;

    const decoration = cs.textDecorationLine;
    if (decoration !== 'none') {
      next.lines = [...ctx.lines, { line: decoration, style: cs.textDecorationStyle, colour: cs.textDecorationColor, thickness: px(cs.textDecorationThickness) }];
    }
    if (el.tagName === 'A' && el.getAttribute('href')) next.link = el;
    if (cs.float !== 'none' || cs.position === 'absolute' || cs.display === 'inline-block') next.lines = decoration === 'none' ? [] : next.lines.slice(-1);

    const { whole } = next;
    if (!isInline) {
      const top = whole ? whole.top : bounds.y;
      const bottom = whole ? whole.bottom : bounds.y + bounds.h;
      if (/^(page|left|right|recto|verso|always)$/.test(cs.breakBefore)) flow.forced.push(top);
      if (/^(page|left|right|recto|verso|always)$/.test(cs.breakAfter)) flow.forced.push(bottom);
      if (cs.breakBefore === 'column') flow.columnBreaks.push(top);
      if (cs.breakInside.startsWith('avoid') && bounds.h) flow.avoid.push({ top, bottom });
      if (cs.display === 'table-row') {
        flow.starts.push(top);
        if (ctx.table) ctx.table.rows.push({ top, bottom });
      } else if (cs.display === 'table' && bounds.h) {
        const head = el.tHead;
        next.table = { top, bottom, rows: [], outer: ctx.table, head: null, collapse: cs.borderCollapse === 'collapse', edges: [] };
        if (head?.rows.length && !ctx.table) {
          const r = this.rect(head.getBoundingClientRect());
          next.table.head = { top: r.y, bottom: r.y + r.h };
        }
        flow.tables.push(next.table);
      }
      if (!/^table-(row|row-group|header-group|column|column-group)$/.test(cs.display) || cs.display === 'table-cell') {
        const heading = /^H[1-6]$/.test(el.tagName) || el.dataset?.level;
        const visible = cs.position !== 'absolute' && cs.position !== 'fixed' && cs.float === 'none';
        next.block = {
          top,
          bottom,
          lines: [],
          parent: ctx.block,
          depth: (ctx.block?.depth ?? -1) + 1,
          keepNext: visible && (/^H[1-6]$/.test(el.tagName) || cs.breakAfter.startsWith('avoid')),
          orphans: +cs.orphans || 2,
          widows: +cs.widows || 2,
          flows: visible,
          inTable: !!ctx.table,
        };
        flow.blocks.push(next.block);
        if (heading && el.textContent.trim()) flow.headings.push({ level: +(el.dataset.level || el.tagName[1]), text: el.textContent.trim().replace(/\s+/g, ' '), top });
      }
    }
    if (cs.visibility === 'hidden') return;

    this.box(el, cs, isInline, bounds, frame, ctx);
    if (el.tagName === 'IMG' || el.tagName === 'CANVAS') {
      this.picture(el, cs, bounds, next);
      return;
    }
    if (el.namespaceURI === 'http://www.w3.org/2000/svg') {
      this.svg(el, bounds, next);
      return;
    }
    if (cs.display === 'list-item' && cs.listStyleType !== 'none') this.marker(el, cs, next);
    this.children(el, cs, next);
    if (next.table !== ctx.table) this.edges(next.table, next.state);
  }

  children(el, cs, ctx) {
    let text = null;
    for (const node of el.childNodes) {
      if (node.nodeType === 1) this.walk(node, ctx);
      else if (node.nodeType === 3 && node.data) {
        text ||= this.textStyle(cs);
        this.text(node, text, ctx);
      }
    }
  }

  radius(cs, { w, h }) {
    const r = cs.borderTopLeftRadius;
    if (r === '0px') return 0;
    return Math.min(r.endsWith('%') ? (parseFloat(r) / 100) * Math.min(w, h) : px(r), w / 2, h / 2);
  }

  /** Background and borders. */
  box(el, cs, isInline, bounds, ctx, outer) {
    const fill = parseColour(cs.backgroundColor);
    const isCell = cs.display === 'table-cell' && outer.table?.collapse;
    const isGrid = cs.display === 'table' && ctx.table?.collapse;
    const border = ['Top', 'Right', 'Bottom', 'Left'].map((side) => {
      const style = cs[`border${side}Style`];
      // Browsers round borders to whole pixels. An element can carry the width it was meant to have.
      const width = px(cs[`border${side}Width`]) && (el.borderWidths?.[side] || px(cs[`border${side}Width`]));
      if (style === 'none' || style === 'hidden' || !width) return null;
      const colour = parseColour(cs[`border${side}Color`]);
      return colour.a ? { style, width, colour } : null;
    });
    const hasBorder = border.some(Boolean);
    if (!fill.a && !hasBorder) return;
    if ((isCell || isGrid) && hasBorder) {
      const { x, y, w, h } = bounds;
      const lines = [
        [x, y, x + w, y],
        [x + w, y, x + w, y + h],
        [x, y + h, x + w, y + h],
        [x, y, x, y + h],
      ];
      border.forEach((b, i) => b && ctx.table.edges.push({ ...b, line: lines[i] }));
      if (isCell && !ctx.whole) this.flow.cells.push({ top: y, bottom: y + h, x1: x, x2: x + w, over: border[0], under: border[2] });
      if (!fill.a) return;
    }
    const rects = isInline ? [...el.getClientRects()].map((r) => this.rect(r)) : [bounds];
    rects.forEach((r, i) => {
      if (!r.w && !r.h) return;
      const item = { kind: 'box', ...r, fill: fill.a ? fill : null, border: isCell || isGrid ? null : [...border], radius: this.radius(cs, r), state: ctx.state };
      if (isInline) {
        if (i && item.border) item.border[3] = null;
        if (i < rects.length - 1 && item.border) item.border[1] = null;
        item.top = r.y + px(cs.paddingTop) + px(cs.borderTopWidth);
        item.bottom = r.y + r.h - px(cs.paddingBottom) - px(cs.borderBottomWidth);
        item.atom = true;
      } else {
        item.top = r.y;
        item.bottom = r.y + r.h;
      }
      this.add(item, ctx);
      if (!isInline && !ctx.whole) this.flow.starts.push(r.y);
    });
  }

  add(item, ctx) {
    if (ctx.whole) Object.assign(item, ctx.whole, { atom: true });
    this.flow.items.push(item);
  }

  /** The grid of a table with shared borders. Where two cells disagree, the heavier line wins. */
  edges(table, state) {
    const SOLIDITY = { double: 4, solid: 3, dashed: 2, dotted: 1 };
    const weight = (e) => e.width * 10 + (SOLIDITY[e.style] || 0);
    for (const { line, ...edge } of table.edges.sort((a, b) => weight(a) - weight(b))) {
      const [x1, y1, x2, y2] = line;
      this.flow.items.push({ kind: 'edge', x1, y1, x2, y2, ...edge, top: y1, bottom: y2, state, flat: y1 === y2 });
    }
  }

  picture(el, cs, bounds, ctx) {
    const inset = (side) => px(cs[`padding${side}`]) + px(cs[`border${side}Width`]);
    const item = {
      kind: 'image',
      x: bounds.x + inset('Left'),
      y: bounds.y + inset('Top'),
      w: bounds.w - inset('Left') - inset('Right'),
      h: bounds.h - inset('Top') - inset('Bottom'),
      top: bounds.y,
      bottom: bounds.y + bounds.h,
      radius: this.radius(cs, bounds),
      source: el,
      atom: true,
      state: ctx.state,
    };
    if (item.w <= 0 || item.h <= 0) return;
    this.flow.images.push(item);
    this.add(item, ctx);
    if (ctx.link) this.flow.links.push({ ...bounds, el: ctx.link, top: item.top, bottom: item.bottom });
  }

  /** Vector drawings: shapes and text with plain colours. */
  svg(el, bounds, ctx) {
    const base = { top: bounds.y, bottom: bounds.y + bounds.h };
    const inner = { ...ctx, whole: ctx.whole || base };
    const visit = (node, state) => {
      const cs = getComputedStyle(node);
      if (cs.display === 'none' || node.tagName === 'defs' || node.tagName === 'title') return;
      if (+cs.opacity < 1) state = { opacity: +cs.opacity, parent: state };
      if (node instanceof SVGGeometryElement) {
        const m = node.getScreenCTM();
        if (!m) return;
        const paint = (value, opacity) => {
          if (value === 'none' || !/^(rgb|color|#)/.test(value)) return null;
          const c = parseColour(value);
          return c.a * opacity > 0 ? { ...c, a: c.a * opacity } : null;
        };
        const fill = paint(cs.fill, +cs.fillOpacity);
        const stroke = px(cs.strokeWidth) ? paint(cs.stroke, +cs.strokeOpacity) : null;
        if (!fill && !stroke) return;
        this.add(
          {
            kind: 'path',
            d: pathOf(node),
            matrix: [m.a, m.b, m.c, m.d, m.e - this.left, m.f - this.top],
            fill,
            stroke,
            evenOdd: cs.fillRule === 'evenodd',
            width: px(cs.strokeWidth),
            dash: cs.strokeDasharray === 'none' ? [] : cs.strokeDasharray.split(/[ ,]+/).map(px),
            cap: { round: 1, square: 2 }[cs.strokeLinecap] || 0,
            join: { round: 1, bevel: 2 }[cs.strokeLinejoin] || 0,
            state,
          },
          inner,
        );
        return;
      }
      if (node instanceof SVGTextContentElement) {
        const style = { ...this.textStyle(cs), colour: parseColour(cs.fill.startsWith('rgb') ? cs.fill : 'rgb(0, 0, 0)') };
        for (const child of node.childNodes) {
          if (child.nodeType === 3 && child.data.trim()) this.text(child, style, { ...inner, state, lines: [] });
          else if (child.nodeType === 1) visit(child, state);
        }
        return;
      }
      for (const child of node.children) visit(child, state);
    };
    visit(el, ctx.state);
  }

  marker(el, cs, ctx) {
    const list = el.parentElement;
    const style = this.textStyle(cs);
    const { size, font } = style;
    // The first line of text decides the height of the marker.
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let first = null;
    while (!first && walker.nextNode()) {
      if (!walker.currentNode.data.trim()) continue;
      this.range.selectNodeContents(walker.currentNode);
      first = [...this.range.getClientRects()].find((r) => r.width);
    }
    const bounds = this.rect(el.getBoundingClientRect());
    const top = first ? this.rect(first).y : bounds.y;
    const height = first ? first.height : size * 1.15;
    const rtl = cs.direction === 'rtl';
    const edge = rtl ? bounds.x + bounds.w - px(cs.paddingRight) : bounds.x + px(cs.paddingLeft);
    const common = { top, bottom: top + height, atom: true, state: ctx.state };
    const type = cs.listStyleType;
    if (/^(disc|circle|square)$/.test(type)) {
      const d = size * 0.35;
      const x = rtl ? edge + size * 0.45 : edge - size * 0.45 - d;
      const y = top + height / 2 - d / 2 + size * 0.06;
      const round = type !== 'square';
      const line = { style: 'solid', width: Math.max(0.75, size / 16), colour: style.colour };
      this.flow.items.push({
        ...common,
        kind: 'box',
        x,
        y,
        w: d,
        h: d,
        fill: type === 'circle' ? null : style.colour,
        border: type === 'circle' ? [line, line, line, line] : null,
        radius: round ? d / 2 : 0,
      });
      return;
    }
    let n = list?.tagName === 'OL' ? list.start : 1;
    for (const item of list?.children || []) {
      if (item.tagName === 'LI' && item.hasAttribute('value')) n = item.value;
      if (item === el) break;
      if (item.tagName === 'LI') n += 1;
    }
    const text = markerText(type, n);
    if (!text || !font.ttf) return;
    const width = Array.from(text).reduce((sum, c) => sum + font.ttf.advance(font.ttf.glyphFor(c.codePointAt(0))), 0) * size;
    const x = rtl ? edge + size * 0.4 : edge - size * 0.4 - width;
    const baseline = top + (first ? this.ascent(style.font, size) : size * 0.9);
    this.flow.items.push({ ...common, kind: 'text', baseline, ...style, spacing: 0, pieces: [{ x, w: width, text, native: true }], lines: [], x, right: x + width });
  }

  textStyle(cs) {
    return {
      font: this.book.fontOf(cs),
      size: px(cs.fontSize),
      colour: parseColour(cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color ? cs.webkitTextFillColor : cs.color),
      spacing: px(cs.letterSpacing),
      transform: cs.textTransform,
      rtl: cs.direction === 'rtl',
    };
  }

  rects(node, from, to) {
    this.range.setStart(node, from);
    this.range.setEnd(node, to);
    return [...this.range.getClientRects()].filter((r) => r.width > 0 || r.height > 0);
  }

  text(node, style, ctx) {
    const { data } = node;
    if (!style.size) return;
    const whole = this.rects(node, 0, data.length);
    if (!whole.length) return;
    const lines = [];
    const lineAt = (r) => {
      const { x, y, w, h } = this.rect(r);
      let line = lines.find((l) => Math.abs(l.top - y) < 1 && Math.abs(l.height - h) < 1);
      if (!line) lines.push((line = { top: y, height: h, x, right: x + w, pieces: [] }));
      line.x = Math.min(line.x, x);
      line.right = Math.max(line.right, x + w);
      return line;
    };
    whole.forEach(lineAt);
    const single = whole.length === 1;
    const words = /[^\s\u00a0]+/g;
    for (let m = words.exec(data); m; m = words.exec(data)) {
      if (single && m[0].length === data.length) this.pieces(node, m[0], 0, whole[0], style, lineAt);
      else {
        const found = this.rects(node, m.index, m.index + m[0].length).filter((r) => r.width);
        if (found.length === 1) this.pieces(node, m[0], m.index, found[0], style, lineAt);
        else if (found.length) this.broken(node, m[0], m.index, style, lineAt);
      }
    }
    const ascent = this.ascent(style.font, style.size);
    for (const line of lines) {
      if (!line.pieces.length && !ctx.lines.length) continue;
      const bottom = line.top + line.height;
      this.add({ kind: 'text', top: line.top, bottom, baseline: line.top + ascent, x: line.x, right: line.right, ...style, pieces: line.pieces, lines: ctx.lines, atom: true, state: ctx.state }, ctx);
      if (ctx.block && !ctx.whole) ctx.block.lines.push({ top: line.top, bottom });
      if (ctx.link) this.flow.links.push({ x: line.x, y: line.top, w: line.right - line.x, h: line.height, el: ctx.link, top: line.top, bottom });
    }
  }

  /** A word that continues on the next line, or that mixes writing directions. */
  broken(node, word, start, style, lineAt) {
    const parts = [];
    let at = 0;
    for (const cluster of clustersOf(word)) {
      const r = this.rects(node, start + at, start + at + cluster.length).find((q) => q.width);
      const last = parts[parts.length - 1];
      const rtl = RTL.test(cluster);
      // Next to right-to-left text every sign has its own place.
      const sticks = rtl || !RTL.test(word) || /[\p{L}\p{N}]/u.test(cluster);
      if (last && (!r || (Math.abs(r.top - last.y) < 1 && last.rtl === rtl && sticks))) last.to = at + cluster.length;
      else if (r) parts.push({ from: at, to: at + cluster.length, rtl, x: r.left, y: r.top });
      at += cluster.length;
    }
    parts.forEach(({ from, to, rtl, x }, i) => {
      const r = this.rects(node, start + from, start + to).find((q) => q.width);
      // Brackets that belong to right-to-left text stand on the other side and are mirrored.
      const mirrored = !rtl && ((parts[i + 1]?.rtl && parts[i + 1].x < x) || (parts[i - 1]?.rtl && parts[i - 1].x > x));
      if (r) this.pieces(node, word.slice(from, to), start + from, r, style, lineAt, to < word.length, mirrored);
    });
  }

  /** Cut a word where the font stops covering it. */
  pieces(node, word, start, rect, style, lineAt, continues, mirrored) {
    const { ttf } = style.font;
    const line = lineAt(rect);
    const covers = (c) => !!ttf && (ttf.glyphFor(c.codePointAt(0)) > 0 || c.replace(INVISIBLE, '') === '');
    const joined = SHAPED.test(word);
    const chars = Array.from(word);
    const hyphen = continues && word.endsWith('\u00ad') ? '-' : '';
    const push = (text, r, native) => {
      const shown = (native ? text.replace(INVISIBLE, '') : text) + hyphen;
      if (!shown) return;
      const x = r.left - this.left;
      let out = transformText(shown, style.transform);
      if (native && (mirrored || RTL.test(out))) out = Array.from(out).reverse().map((c) => MIRROR[c] || c).join('');
      line.pieces.push({ x, w: r.width, text: out, native, rtl: RTL.test(text), clusters: native || (joined && SHAPED.test(text)) ? null : clustersOf(out) });
    };
    const allCovered = chars.every(covers) && !(joined && chars.some((c) => MARK.test(c)));
    if (allCovered || (joined && RTL.test(word))) {
      push(word, rect, allCovered);
      return;
    }
    const groups = [];
    for (const cluster of clustersOf(word)) {
      const native = Array.from(cluster).every(covers) && !SHAPED.test(cluster);
      const last = groups[groups.length - 1];
      if (last?.native === native) last.text += cluster;
      else groups.push({ native, text: cluster });
    }
    let at = start;
    for (const group of groups) {
      const r = groups.length === 1 ? rect : this.rects(node, at, at + group.text.length).find((q) => q.width);
      at += group.text.length;
      if (r) push(group.text, r, group.native);
    }
  }
}

/** The outline of an SVG shape as path data. */
const pathOf = (node) => {
  const v = (name) => node[name].baseVal.value;
  switch (node.tagName) {
    case 'path':
      return node.getAttribute('d') || '';
    case 'rect': {
      const [x, y, w, h] = [v('x'), v('y'), v('width'), v('height')];
      const r = Math.min(v('rx') || v('ry'), w / 2, h / 2);
      if (!r) return `M${x} ${y}h${w}v${h}h${-w}z`;
      return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;
    }
    case 'circle':
    case 'ellipse': {
      const [rx, ry] = node.tagName === 'circle' ? [v('r'), v('r')] : [v('rx'), v('ry')];
      return `M${v('cx') - rx} ${v('cy')}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`;
    }
    case 'line':
      return `M${v('x1')} ${v('y1')}L${v('x2')} ${v('y2')}`;
    default: {
      const points = [...node.points].map((p) => `${p.x} ${p.y}`);
      return points.length ? `M${points.join('L')}${node.tagName === 'polygon' ? 'z' : ''}` : '';
    }
  }
};
