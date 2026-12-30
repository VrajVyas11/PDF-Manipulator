// Text the embedded fonts cannot draw (Chinese, Arabic, Hindi, emoji, fonts of this device).
// The browser draws each glyph or shaped word once on a canvas; its outline is traced and becomes a
// glyph of a Type 3 font, so it stays sharp, takes the text colour and can be selected and searched.
import { rgbaImage } from './images';

const EM = 128;
const UNIT = 1000;
const TOLERANCE = 0.1;

/** Contours of the shape in an alpha channel, interpolated at half coverage. Points are in pixels. */
const traceAlpha = (alpha, w, h) => {
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : alpha[y * w + x]);
  const HALF = 127.5;
  const next = new Map();
  const W = w + 2;
  const horizontal = (x, y) => ((y + 1) * W + x + 1) * 2;
  const vertical = (x, y) => horizontal(x, y) + 1;
  const points = new Map();
  const cross = (key, x, y, a, b, down) => {
    if (points.has(key)) return key;
    const t = (HALF - a) / (b - a);
    points.set(key, down ? [x + 0.5, y + 0.5 + t] : [x + 0.5 + t, y + 0.5]);
    return key;
  };
  for (let y = -1; y < h; y++) {
    for (let x = -1; x < w; x++) {
      const a = at(x, y);
      const b = at(x + 1, y);
      const c = at(x + 1, y + 1);
      const d = at(x, y + 1);
      const code = (a > HALF ? 8 : 0) | (b > HALF ? 4 : 0) | (c > HALF ? 2 : 0) | (d > HALF ? 1 : 0);
      if (!code || code === 15) continue;
      const top = () => cross(horizontal(x, y), x, y, a, b, false);
      const bottom = () => cross(horizontal(x, y + 1), x, y + 1, d, c, false);
      const left = () => cross(vertical(x, y), x, y, a, d, true);
      const right = () => cross(vertical(x + 1, y), x + 1, y, b, c, true);
      const joined = a + b + c + d > HALF * 4;
      // The inside of the shape is always on the same side of a segment.
      if (code === 1) next.set(left(), bottom());
      else if (code === 2) next.set(bottom(), right());
      else if (code === 3) next.set(left(), right());
      else if (code === 4) next.set(right(), top());
      else if (code === 5) {
        next.set(left(), joined ? top() : bottom());
        next.set(right(), joined ? bottom() : top());
      } else if (code === 6) next.set(bottom(), top());
      else if (code === 7) next.set(left(), top());
      else if (code === 8) next.set(top(), left());
      else if (code === 9) next.set(top(), bottom());
      else if (code === 10) {
        next.set(top(), joined ? right() : left());
        next.set(bottom(), joined ? left() : right());
      } else if (code === 11) next.set(top(), right());
      else if (code === 12) next.set(right(), left());
      else if (code === 13) next.set(right(), bottom());
      else next.set(bottom(), left());
    }
  }
  const loops = [];
  while (next.size) {
    const loop = [];
    let key = next.keys().next().value;
    while (next.has(key)) {
      loop.push(points.get(key));
      const to = next.get(key);
      next.delete(key);
      key = to;
    }
    if (loop.length > 2) loops.push(simplify(loop));
  }
  return loops.filter((l) => l.length > 2);
};

/** Douglas-Peucker on a closed loop. */
const simplify = (loop) => {
  let far = 0;
  let best = 0;
  loop.forEach(([x, y], i) => {
    const d = Math.hypot(x - loop[0][0], y - loop[0][1]);
    if (d > best) [best, far] = [d, i];
  });
  const closed = [...loop, loop[0]];
  const keep = new Uint8Array(closed.length);
  keep[0] = keep[far] = 1;
  const stack = [[0, far], [far, closed.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop();
    const [ax, ay] = closed[from];
    const dx = closed[to][0] - ax;
    const dy = closed[to][1] - ay;
    const length = Math.hypot(dx, dy) || 1;
    let worst = TOLERANCE;
    let index = 0;
    for (let i = from + 1; i < to; i++) {
      const distance = Math.abs((closed[i][0] - ax) * dy - (closed[i][1] - ay) * dx) / length;
      if (distance > worst) [worst, index] = [distance, i];
    }
    if (!index) continue;
    keep[index] = 1;
    stack.push([from, index], [index, to]);
  }
  return loop.filter((_, i) => keep[i]);
};

const isColoured = (data) => {
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 40 && Math.max(data[i], data[i + 1], data[i + 2]) > 60) return true;
  return false;
};

const hex2 = (n) => n.toString(16).padStart(2, '0').toUpperCase();
const utf16 = (text) => Array.from({ length: text.length }, (_, i) => text.charCodeAt(i).toString(16).padStart(4, '0')).join('');

export class OutlineFonts {
  constructor(embedder) {
    this.embedder = embedder;
    this.glyphs = new Map();
    this.fonts = [];
    const canvas = document.createElement('canvas');
    this.canvas = canvas;
    this.g = canvas.getContext('2d', { willReadFrequently: true });
  }

  /** @returns {{ font: object, code: number, advance: number }} `advance` in em */
  glyph(font, text, rtl) {
    const key = `${font.key}|${rtl ? 'r' : ''}|${text}`;
    let glyph = this.glyphs.get(key);
    if (!glyph) {
      let last = this.fonts[this.fonts.length - 1];
      if (!last || last.glyphs.length === 256) {
        last = { ref: this.embedder.context.nextRef(), glyphs: [] };
        this.fonts.push(last);
      }
      glyph = { font: last, code: last.glyphs.length, text, ...this.draw(font, text, rtl) };
      last.glyphs.push(glyph);
      this.glyphs.set(key, glyph);
    }
    return glyph;
  }

  draw(font, text, rtl) {
    const { canvas, g } = this;
    // A very long shaped word is drawn smaller so that the canvas stays within limits.
    const px = text.length > 40 ? EM / 2 : EM;
    const setup = () => {
      g.font = font.css(px);
      g.fontKerning = 'none';
      g.direction = rtl ? 'rtl' : 'ltr';
      g.textAlign = 'left';
      g.fillStyle = '#000';
    };
    setup();
    const metrics = g.measureText(text);
    const pad = 4;
    const x0 = Math.ceil(Math.max(0, metrics.actualBoundingBoxLeft)) + pad;
    const up = Math.ceil(Math.max(0, metrics.actualBoundingBoxAscent)) + pad;
    const w = Math.max(1, x0 + Math.ceil(Math.max(0, metrics.actualBoundingBoxRight)) + pad);
    const h = Math.max(1, up + Math.ceil(Math.max(0, metrics.actualBoundingBoxDescent)) + pad);
    canvas.width = w;
    canvas.height = h;
    setup();
    g.fillText(text, x0, up);
    const { data } = g.getImageData(0, 0, w, h);
    const s = UNIT / px;
    const advance = metrics.width / px;
    const n = (v) => Math.round(v * s);
    const box = [n(-x0), n(up - h), n(w - x0), n(up)];
    if (isColoured(data)) {
      const image = rgbaImage(this.embedder, data, w, h);
      return { advance, box, image, proc: `${n(metrics.width)} 0 d0 q ${n(w)} 0 0 ${n(h)} ${box[0]} ${box[1]} cm /I Do Q` };
    }
    const alpha = new Uint8Array(w * h);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
    const path = traceAlpha(alpha, w, h)
      .map((loop) => `${loop.map(([x, y], i) => `${n(x - x0)} ${n(up - y)} ${i ? 'l' : 'm'}`).join('\n')} h`)
      .join('\n');
    return { advance, box, proc: `${n(metrics.width)} 0 ${box.join(' ')} d1\n${path}${path ? ' f' : ''}` };
  }

  finish() {
    const { embedder } = this;
    const { context } = embedder;
    for (const { ref, glyphs } of this.fonts) {
      const procs = {};
      const images = {};
      glyphs.forEach((glyph, i) => {
        let proc = glyph.proc;
        if (glyph.image) {
          images[`I${i}`] = glyph.image;
          proc = proc.replace('/I Do', `/I${i} Do`);
        }
        procs[`g${i}`] = embedder.register(context.flateStream(proc));
      });
      const box = glyphs.reduce((b, { box: g }) => [Math.min(b[0], g[0]), Math.min(b[1], g[1]), Math.max(b[2], g[2]), Math.max(b[3], g[3])], [0, 0, 0, 0]);
      const map = [];
      for (let i = 0; i < glyphs.length; i += 100) {
        const part = glyphs.slice(i, i + 100);
        map.push(`${part.length} beginbfchar\n${part.map((g) => `<${hex2(g.code)}> <${utf16(g.text)}>`).join('\n')}\nendbfchar`);
      }
      const toUnicode = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def
1 begincodespacerange <00> <FF> endcodespacerange
${map.join('\n')}
endcmap CMapName currentdict /CMap defineresource pop end end`;
      context.assign(
        ref,
        context.obj({
          Type: 'Font',
          Subtype: 'Type3',
          FontBBox: box,
          FontMatrix: [1 / UNIT, 0, 0, 1 / UNIT, 0, 0],
          CharProcs: procs,
          Encoding: { Type: 'Encoding', Differences: [0, ...glyphs.map((_, i) => `g${i}`)] },
          FirstChar: 0,
          LastChar: glyphs.length - 1,
          Widths: glyphs.map((g) => Math.round(g.advance * UNIT)),
          Resources: { XObject: images },
          ToUnicode: embedder.register(context.flateStream(toUnicode)),
        }),
      );
    }
  }
}
