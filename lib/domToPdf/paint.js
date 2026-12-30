// Writes slices of a flow into PDF pages.
import { PDFName, PDFString, PDFHexString } from 'pdf-lib';
import { Embedder, ResourceScope } from '../pdf-engine/embed';
import { ImageStore } from './images';
import { OutlineFonts } from './outlines';
import { parseColour } from './collect';
import { paints } from './paginate';

export const PT = 0.75;
const SAFE_LINK = /^(https?:|mailto:|tel:)/i;

const n = (v) => {
  const s = v.toFixed(3);
  return s.includes('.') ? s.replace(/\.?0+$/, '') || '0' : s;
};
/** Widths as the PDF states them: in thousandths. */
const em = (v) => Math.round(v * 1000) / 1000;
const hex4 = (v) => v.toString(16).padStart(4, '0').toUpperCase();
const hex2 = (v) => v.toString(16).padStart(2, '0').toUpperCase();

/** Bezier curves for path data: absolute M, L, C and Z commands. */
const parsePath = (d) => {
  const out = [];
  const tokens = d.match(/[a-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
  let i = 0;
  let command = '';
  let [x, y, sx, sy, cx, cy] = [0, 0, 0, 0, 0, 0];
  let last = '';
  const num = () => +tokens[i++];
  while (i < tokens.length) {
    if (/[a-z]/i.test(tokens[i])) command = tokens[i++];
    const rel = command === command.toLowerCase();
    const type = command.toUpperCase();
    const dx = rel ? x : 0;
    const dy = rel ? y : 0;
    const curve = (a, b, c, e, f, g) => {
      out.push(['C', a, b, c, e, f, g]);
      [cx, cy, x, y] = [c, e, f, g];
    };
    if (type === 'Z') {
      out.push(['Z']);
      [x, y] = [sx, sy];
      if (i < tokens.length && !/[a-z]/i.test(tokens[i])) break;
    } else if (type === 'M' || type === 'L') {
      [x, y] = [num() + dx, num() + dy];
      out.push([type, x, y]);
      if (type === 'M') {
        [sx, sy] = [x, y];
        command = rel ? 'l' : 'L';
      }
    } else if (type === 'H') out.push(['L', (x = num() + dx), y]);
    else if (type === 'V') out.push(['L', x, (y = num() + dy)]);
    else if (type === 'C') curve(num() + dx, num() + dy, num() + dx, num() + dy, num() + dx, num() + dy);
    else if (type === 'S') {
      const [a, b] = /[CS]/.test(last) ? [2 * x - cx, 2 * y - cy] : [x, y];
      curve(a, b, num() + dx, num() + dy, num() + dx, num() + dy);
    } else if (type === 'Q' || type === 'T') {
      const [a, b] = type === 'Q' ? [num() + dx, num() + dy] : /[QT]/.test(last) ? [2 * x - cx, 2 * y - cy] : [x, y];
      const [ex, ey] = [num() + dx, num() + dy];
      curve(x + (2 / 3) * (a - x), y + (2 / 3) * (b - y), ex + (2 / 3) * (a - ex), ey + (2 / 3) * (b - ey), ex, ey);
      [cx, cy] = [a, b];
    } else if (type === 'A') {
      const [rx, ry, turn, large, sweep] = [num(), num(), num(), num(), num()];
      const [ex, ey] = [num() + dx, num() + dy];
      for (const c of arc(x, y, rx, ry, (turn * Math.PI) / 180, large, sweep, ex, ey)) curve(...c);
      [x, y] = [ex, ey];
    } else break;
    last = type;
  }
  return out;
};

const arc = (x1, y1, rx, ry, phi, large, sweep, x2, y2) => {
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x1, y1, x2, y2, x2, y2]];
  [rx, ry] = [Math.abs(rx), Math.abs(ry)];
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const a = (cos * (x1 - x2) + sin * (y1 - y2)) / 2;
  const b = (-sin * (x1 - x2) + cos * (y1 - y2)) / 2;
  const grow = Math.sqrt((a / rx) ** 2 + (b / ry) ** 2);
  if (grow > 1) [rx, ry] = [rx * grow, ry * grow];
  const k = Math.sqrt(Math.max(0, (rx * rx * ry * ry) / (rx * rx * b * b + ry * ry * a * a) - 1)) * (large === sweep ? -1 : 1);
  const [ca, cb] = [(k * rx * b) / ry, (-k * ry * a) / rx];
  const [cx, cy] = [cos * ca - sin * cb + (x1 + x2) / 2, sin * ca + cos * cb + (y1 + y2) / 2];
  const from = Math.atan2((b - cb) / ry, (a - ca) / rx);
  let turn = Math.atan2((-b - cb) / ry, (-a - ca) / rx) - from;
  if (sweep && turn < 0) turn += 2 * Math.PI;
  if (!sweep && turn > 0) turn -= 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-6));
  const step = turn / parts;
  const t = (4 / 3) * Math.tan(step / 4);
  const at = (u, v) => [cx + rx * u * cos - ry * v * sin, cy + rx * u * sin + ry * v * cos];
  return Array.from({ length: parts }, (_, i) => {
    const [p, q] = [from + i * step, from + (i + 1) * step];
    return [
      ...at(Math.cos(p) - t * Math.sin(p), Math.sin(p) + t * Math.cos(p)),
      ...at(Math.cos(q) + t * Math.sin(q), Math.sin(q) - t * Math.cos(q)),
      ...at(Math.cos(q), Math.sin(q)),
    ];
  });
};

/** Everything the pages of one PDF share. */
export class Painter {
  constructor(doc, book) {
    this.doc = doc;
    this.embedder = new Embedder(doc, { faces: book.faces, assets: new Map() });
    this.images = new ImageStore(this.embedder);
    this.outlines = new OutlineFonts(this.embedder);
    this.targets = new Map();
    this.pages = [];
    this.outline = [];
  }

  /** Read the pictures of a flow. Must be called before the flow is painted. */
  async prepare(flow) {
    for (const item of flow.images) item.ref = await this.images.embed(item.source);
  }

  addPage(width, height) {
    const page = { node: this.doc.addPage([width, height]), height, out: [], scope: new ResourceScope(this.doc.context, undefined), links: [], index: this.pages.length };
    this.pages.push(page);
    return page;
  }

  /**
   * Paint one slice.
   * @param {{ x: number, y: number }} at where the slice starts, in points from the top left of the page
   */
  paintSlice(page, flow, slice, at) {
    let { y } = at;
    if (slice.header) {
      const { top, bottom } = slice.header;
      this.paintItems(page, flow, { from: top, to: bottom, done: top, limit: bottom }, at.x, y);
      y += (bottom - top) * PT;
    }
    this.paintItems(page, flow, slice, at.x, y);
    const down = (v) => page.height - y - (v - slice.from) * PT;
    const last = slice.next === null ? Infinity : slice.next;
    for (const [id, top] of flow.targets) {
      if (top >= slice.from - 1 && top < last - 1 && !this.targets.has(id)) this.targets.set(id, { page, y: down(top) });
    }
    for (const h of flow.headings) if (h.top >= slice.from - 1 && h.top < last - 1) this.outline.push({ ...h, page, y: down(h.top) });
  }

  /** A straight line in points from the top left of the page. */
  rule(page, x1, y1, x2, y2, width = 0.5, hex = null) {
    const colour = [0, 2, 4].map((i) => (hex ? parseInt(hex.slice(i, i + 2), 16) / 255 : 0));
    page.out.push(`q ${colour.map(n).join(' ')} RG ${n(width)} w 2 J ${n(x1)} ${n(page.height - y1)} m ${n(x2)} ${n(page.height - y2)} l S Q`);
  }

  paintItems(page, flow, slice, x, y) {
    const { out } = page;
    const X = (v) => x + v * PT;
    const Y = (v) => page.height - y - (v - slice.from) * PT;
    const view = { page, out, X, Y, slice };
    let state = null;
    const open = (next) => {
      if (state) out.push('Q');
      state = next;
      if (state) {
        out.push('q');
        this.applyState(view, state);
      }
    };
    for (const item of flow.items) {
      if (!paints(slice, item)) continue;
      if (item.state !== state) open(item.state);
      this[item.kind](item, view);
    }
    open(null);
    // Cells that continue on another page are closed where the page ends and opened again on the next.
    for (const c of flow.cells) {
      if (c.under && c.top < slice.to - 1 && c.bottom > slice.to + 1) this.line(view, c.under, c.x1, slice.to, c.x2, slice.to);
      if (c.over && c.top < slice.from - 1 && c.bottom > slice.from + 1) this.line(view, c.over, c.x1, slice.from, c.x2, slice.from);
    }
    for (const link of flow.links) {
      if (link.bottom > slice.done && link.bottom <= slice.limit + 0.6) page.links.push({ rect: [X(link.x), Y(link.y + link.h), X(link.x + link.w), Y(link.y)], el: link.el });
    }
  }

  applyState(view, state) {
    const { out, X, Y } = view;
    if (state.parent) this.applyState(view, state.parent);
    if (state.opacity) this.alpha(view, state.opacity);
    if (state.matrix) {
      const [a, b, c, d, e, f] = state.matrix;
      const [ox, oy] = [X(state.origin[0]), Y(state.origin[1])];
      const m = [a, -b, -c, d];
      out.push(`${m.map(n).join(' ')} ${n(ox + e * PT - m[0] * ox - m[2] * oy)} ${n(oy - f * PT - m[1] * ox - m[3] * oy)} cm`);
    }
    if (state.clip) {
      this.shape(view, state.clip, state.clip.radius);
      out.push('W n');
    }
  }

  alpha({ page, out }, value) {
    const ref = this.embedder.state(value);
    if (ref) out.push(`/${page.scope.name('ExtGState', ref)} gs`);
  }

  /** Run `draw` with a transparency when the colour asks for it. */
  tinted(view, colour, draw) {
    if (colour.a >= 0.995) {
      draw();
      return;
    }
    view.out.push('q');
    this.alpha(view, Math.round(colour.a * 100) / 100);
    draw();
    view.out.push('Q');
  }

  shape({ out, X, Y }, { x, y, w, h }, radius) {
    if (!radius) {
      out.push(`${n(X(x))} ${n(Y(y + h))} ${n(w * PT)} ${n(h * PT)} re`);
      return;
    }
    const r = radius;
    const k = r * 0.4477;
    const p = (a, b) => `${n(X(a))} ${n(Y(b))}`;
    const [x2, y2] = [x + w, y + h];
    out.push(
      `${p(x + r, y)} m ${p(x2 - r, y)} l ${p(x2 - k, y)} ${p(x2, y + k)} ${p(x2, y + r)} c ${p(x2, y2 - r)} l ${p(x2, y2 - k)} ${p(x2 - k, y2)} ${p(x2 - r, y2)} c ` +
        `${p(x + r, y2)} l ${p(x + k, y2)} ${p(x, y2 - k)} ${p(x, y2 - r)} c ${p(x, y + r)} l ${p(x, y + k)} ${p(x + k, y)} ${p(x + r, y)} c h`,
    );
  }

  fillColour(out, { r, g, b }) {
    out.push(`${n(r)} ${n(g)} ${n(b)} rg`);
  }

  strokeColour(out, { r, g, b }) {
    out.push(`${n(r)} ${n(g)} ${n(b)} RG`);
  }

  box(item, view) {
    const { out, slice } = view;
    const { fill, border, radius } = item;
    let { x, y, w, h } = item;
    const whole = item.atom && !item.torn;
    const cutTop = !whole && y < slice.from - 0.6;
    const cutBottom = !whole && y + h > slice.to + 0.6;
    if (cutTop) [y, h] = [slice.from, h - (slice.from - y)];
    if (cutBottom) h = slice.to - y;
    const round = cutTop || cutBottom ? 0 : radius;
    if (fill) {
      this.tinted(view, fill, () => {
        this.fillColour(out, fill);
        this.shape(view, { x, y, w, h }, round);
        out.push('f');
      });
    }
    if (!border || !border.some(Boolean)) return;
    const [top, right, bottom, left] = border;
    if (round && border.every((b) => b && b.width === top.width && b.style === top.style)) {
      const half = top.width / 2;
      this.tinted(view, top.colour, () => {
        this.strokeColour(out, top.colour);
        out.push(`${n(top.width * PT)} w ${this.dash(top)} d`);
        this.shape(view, { x: x + half, y: y + half, w: w - top.width, h: h - top.width }, Math.max(0, round - half));
        out.push('S');
      });
      return;
    }
    const line = (b, x1, y1, x2, y2) => b && this.line(view, b, x1, y1, x2, y2);
    if (!cutTop) line(top, x, y + (top?.width || 0) / 2, x + w, y + (top?.width || 0) / 2);
    if (!cutBottom) line(bottom, x, y + h - (bottom?.width || 0) / 2, x + w, y + h - (bottom?.width || 0) / 2);
    line(left, x + (left?.width || 0) / 2, y, x + (left?.width || 0) / 2, y + h);
    line(right, x + w - (right?.width || 0) / 2, y, x + w - (right?.width || 0) / 2, y + h);
  }

  dash({ style, width }) {
    const w = width * PT;
    if (style === 'dashed') return `[${n(Math.max(w * 3, 2))} ${n(Math.max(w * 2, 1.5))}] 0`;
    if (style === 'dotted') return `[${n(w)} ${n(Math.max(w, 0.75))}] 0`;
    return '[] 0';
  }

  /** One straight border or grid line. */
  line(view, { style, width, colour }, x1, y1, x2, y2) {
    const { out, X, Y } = view;
    this.tinted(view, colour, () => {
      const flat = y1 === y2;
      const stroke = (shift, w) => {
        const [dx, dy] = flat ? [0, shift] : [shift, 0];
        out.push(`${n(w * PT)} w ${n(X(x1 + dx))} ${n(Y(y1 + dy))} m ${n(X(x2 + dx))} ${n(Y(y2 + dy))} l S`);
      };
      this.strokeColour(out, colour);
      out.push(`0 J ${this.dash({ style, width })} d`);
      if (style === 'double' && width >= 1.5) {
        stroke(-width / 3, width / 3);
        stroke(width / 3, width / 3);
      } else stroke(0, width);
    });
  }

  edge(item, view) {
    const { slice } = view;
    // Lines meet in the corners: each reaches half its width further.
    const more = item.style === 'solid' ? item.width / 2 : 0;
    if (item.flat) this.line(view, item, item.x1 - more, item.y1, item.x2 + more, item.y2);
    else this.line(view, item, item.x1, Math.max(item.y1, slice.from), item.x2, Math.min(item.y2, slice.to));
  }

  image(item, view) {
    if (!item.ref) return;
    const { page, out, X, Y, slice } = view;
    out.push('q');
    if (item.torn) {
      const y = Math.max(item.y, slice.from);
      this.shape(view, { x: item.x, y, w: item.w, h: Math.min(item.y + item.h, slice.to) - y }, 0);
      out.push('W n');
    } else if (item.radius) {
      this.shape(view, item, item.radius);
      out.push('W n');
    }
    out.push(`${n(item.w * PT)} 0 0 ${n(item.h * PT)} ${n(X(item.x))} ${n(Y(item.y + item.h))} cm /${page.scope.name('XObject', item.ref)} Do Q`);
  }

  path(item, view) {
    const { out, X, Y } = view;
    const [a, b, c, d, e, f] = item.matrix;
    const p = (u, v) => `${n(X(a * u + c * v + e))} ${n(Y(b * u + d * v + f))}`;
    const trace = () => {
      for (const [type, ...v] of parsePath(item.d)) {
        if (type === 'Z') out.push('h');
        else if (type === 'C') out.push(`${p(v[0], v[1])} ${p(v[2], v[3])} ${p(v[4], v[5])} c`);
        else out.push(`${p(v[0], v[1])} ${type === 'M' ? 'm' : 'l'}`);
      }
    };
    if (item.fill) {
      this.tinted(view, item.fill, () => {
        this.fillColour(out, item.fill);
        trace();
        out.push(item.evenOdd ? 'f*' : 'f');
      });
    }
    if (item.stroke) {
      const scale = Math.sqrt(Math.abs(a * d - b * c)) * PT;
      this.tinted(view, item.stroke, () => {
        this.strokeColour(out, item.stroke);
        out.push(`${n(item.width * scale)} w ${item.cap} J ${item.join} j [${item.dash.map((v) => n(v * scale)).join(' ')}] 0 d`);
        trace();
        out.push('S');
      });
    }
  }

  text(item, view) {
    const { page, out, X, Y } = view;
    const { font, size, colour, baseline } = item;
    if (colour.a && item.pieces.length) {
      this.tinted(view, colour, () => {
        this.fillColour(out, colour);
        out.push('BT', `1 0 0 1 0 ${n(Y(baseline))} Tm`);
        const pt = size * PT;
        let pen = 0;
        let current = null;
        let shown = null;
        const flush = () => {
          if (shown) out.push(`[${shown.join('')}] TJ`);
          shown = null;
        };
        const use = (ref) => {
          if (current === ref) return;
          flush();
          out.push(`/${page.scope.name('Font', ref)} ${n(pt)} Tf`);
          current = ref;
        };
        let at = 0;
        /** Continue at `x`: a small jump inside the running text, or a new position. */
        const go = (x) => {
          if (shown) {
            const gap = ((pen - x) / pt) * 1000;
            if (Math.abs(gap) >= 1) shown.push(n(gap));
          } else {
            out.push(`${n(x - at)} 0 Td`);
            at = x;
            shown = [];
          }
          pen = x;
        };
        item.pieces.forEach((piece, i) => {
          const start = X(piece.x);
          const before = item.pieces[i - 1];
          // A real space between words, so that copied text and searches work.
          const isApart = i && before.x + before.w < piece.x - size * 0.05;
          if (piece.native) {
            const entry = this.embedder.font(font.face);
            const { ttf, used } = entry;
            const space = ttf.glyphFor(32);
            use(entry.ref);
            if (isApart && space) {
              used.set(space, 32);
              if (!shown) go(X(before.x + before.w));
              shown.push(`<${hex4(space)}>`);
              pen += em(ttf.advance(space)) * pt;
            }
            go(start);
            let run = '';
            for (const c of piece.text) {
              const code = c.codePointAt(0);
              const gid = ttf.glyphFor(code);
              if (!gid) continue;
              if (!used.has(gid)) used.set(gid, code);
              run += hex4(gid);
              pen += em(ttf.advance(gid)) * pt;
              if (item.spacing) {
                shown.push(`<${run}>`, n((-item.spacing / size) * 1000));
                run = '';
                pen += item.spacing * PT;
              }
            }
            if (run) shown.push(`<${run}>`);
            return;
          }
          const glyphs = (piece.clusters || [piece.text]).map((c) => this.outlines.glyph(font, c, piece.rtl));
          const natural = glyphs.reduce((sum, g) => sum + g.advance, 0) * pt;
          const extra = piece.clusters ? (piece.w * PT - natural) / glyphs.length : 0;
          let x = start;
          if (isApart) {
            const blank = this.outlines.glyph(font, ' ', false);
            use(blank.font.ref);
            go(X(before.x + before.w));
            shown.push(`<${hex2(blank.code)}>`);
            pen += em(blank.advance) * pt;
          }
          for (const g of glyphs) {
            use(g.font.ref);
            go(x);
            shown.push(`<${hex2(g.code)}>`);
            pen += em(g.advance) * pt;
            x += g.advance * pt + extra;
          }
        });
        flush();
        out.push('ET');
      });
    }
    for (const d of item.lines) this.decoration(item, d, view);
  }

  decoration(item, { line, style, colour, thickness }, view) {
    const { size, baseline, x, right } = item;
    const c = parseColour(colour);
    const width = thickness || Math.max(0.6, size * 0.06);
    const draw = (y) => {
      if (style === 'wavy') this.wave(view, c, x, right, y, width);
      else this.line(view, { style: style === 'double' ? 'solid' : style, width, colour: c }, x, y, right, y);
      if (style === 'double') this.line(view, { style: 'solid', width, colour: c }, x, y + width * 2, right, y + width * 2);
    };
    if (line.includes('underline')) draw(baseline + size * 0.11);
    if (line.includes('line-through')) draw(baseline - size * 0.27);
    if (line.includes('overline')) draw(baseline - size * 0.9);
  }

  wave(view, colour, x1, x2, y, width) {
    const { out, X, Y } = view;
    const step = width * 2.5;
    this.strokeColour(out, colour);
    out.push(`${n(width * PT * 0.8)} w [] 0 d ${n(X(x1))} ${n(Y(y))} m`);
    for (let x = x1, up = 1; x < x2; x += step, up = -up) out.push(`${n(X(Math.min(x2, x + step)))} ${n(Y(y + up * width))} l`);
    out.push('S');
  }

  /** Write pages, links, bookmarks and fonts. */
  finish() {
    const { context } = this.doc;
    this.outlines.finish();
    this.embedder.finish();
    for (const page of this.pages) {
      const node = page.node.node;
      node.set(PDFName.of('Contents'), context.register(context.flateStream(page.out.join('\n'))));
      node.set(PDFName.of('Resources'), page.scope.build() || context.obj({}));
      const annotations = page.links.map((link) => this.annotation(link)).filter(Boolean);
      if (annotations.length) node.set(PDFName.of('Annots'), context.obj(annotations));
    }
    this.writeOutline();
  }

  destination({ page, y }) {
    return this.doc.context.obj([page.node.ref, 'XYZ', null, Math.min(page.height, y + 4), null]);
  }

  annotation({ rect, el }) {
    const { context } = this.doc;
    const dict = { Type: 'Annot', Subtype: 'Link', Rect: rect.map((v) => Math.round(v * 100) / 100), Border: [0, 0, 0] };
    const href = el.getAttribute('href');
    if (href.startsWith('#')) {
      const target = this.targets.get(decodeURIComponent(href.slice(1)));
      if (!target) return null;
      dict.Dest = this.destination(target);
    } else if (SAFE_LINK.test(href)) dict.A = { Type: 'Action', S: 'URI', URI: PDFString.of(encodeURI(decodeSafely(href)).replace(/[()\\]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)) };
    else return null;
    return context.register(context.obj(dict));
  }

  /** Headings become the bookmarks of the PDF. */
  writeOutline() {
    if (!this.outline.length) return;
    const { context } = this.doc;
    const root = { ref: context.nextRef(), level: 0, children: [] };
    const path = [root];
    for (const heading of this.outline) {
      while (path[path.length - 1].level >= heading.level) path.pop();
      const entry = { ...heading, ref: context.nextRef(), children: [], parent: path[path.length - 1] };
      entry.parent.children.push(entry);
      path.push(entry);
    }
    const write = (entry) => {
      const { children, parent } = entry;
      const dict = {};
      if (parent) {
        const i = parent.children.indexOf(entry);
        Object.assign(dict, { Title: PDFHexString.fromText(entry.text.slice(0, 300)), Parent: parent.ref, Dest: this.destination(entry) });
        if (i) dict.Prev = parent.children[i - 1].ref;
        if (i < parent.children.length - 1) dict.Next = parent.children[i + 1].ref;
      } else dict.Type = 'Outlines';
      if (children.length) Object.assign(dict, { First: children[0].ref, Last: children[children.length - 1].ref, Count: parent ? -children.length : children.length });
      context.assign(entry.ref, context.obj(dict));
      children.forEach(write);
    };
    write(root);
    this.doc.catalog.set(PDFName.of('Outlines'), root.ref);
  }
}

const decodeSafely = (href) => {
  try {
    return decodeURI(href);
  } catch {
    return href;
  }
};
