// Runs a content stream and reports every painting operator together with the graphics state it
// was painted under. The analyser uses it to find editable elements; the composer runs it again
// over the same bytes to splice edits in at the exact operator.
import { ContentLexer, Name, matrixOp, serialize } from './lexer';
import { IDENTITY, apply, boxIsEmpty, intersectBox, invert, meanScale, mul, transformBox } from './matrix';
import { get, getDict, getName, getRaw, isArray, isDict, isStream, listOf, matrixOf, nameOf, numbersOf } from './objects';

const latin1 = new TextDecoder('latin1');
const clamp01 = (v) => Math.max(0, Math.min(1, v || 0));
const rgbHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')).join('');
const cmykHex = (c, m, y, k) => rgbHex((1 - clamp01(c)) * (1 - clamp01(k)), (1 - clamp01(m)) * (1 - clamp01(k)), (1 - clamp01(y)) * (1 - clamp01(k)));

const byCount = (n) => (n.length === 1 ? rgbHex(n[0], n[0], n[0]) : n.length === 3 ? rgbHex(...n) : n.length === 4 ? cmykHex(...n) : null);

/** Best-effort colour for display. null means "keep the original, it is not a flat RGB colour". */
const colorIn = (space, values, resources) => {
  const nums = values.filter((v) => typeof v === 'number');
  if (!space) return null;
  if (/^Device(Gray|RGB|CMYK)$/.test(space)) return byCount(nums);
  const def = get(getDict(resources, 'ColorSpace'), space);
  if (!isArray(def)) return nameOf(def) ? byCount(nums) : null;
  const kind = nameOf(listOf(def)[0]);
  if (kind === 'ICCBased' || kind === 'CalRGB' || kind === 'CalGray') return byCount(nums);
  return null;
};

const initialColor = (space, resources) => {
  if (space === 'DeviceCMYK') return '#000000';
  if (space === 'Pattern') return null;
  return colorIn(space, /RGB/.test(space) ? [0, 0, 0] : [0], resources) ?? '#000000';
};

const GS_STYLE = { LW: 'w', LC: 'J', LJ: 'j', ML: 'M', D: 'd', Font: 'Tf' };

class Level {
  constructor() {
    this.geometry = []; // { kind: 'cm' | 'clip' | 'gs', ... } in execution order
    this.style = new Map();
  }
}

class State {
  constructor() {
    this.ctm = IDENTITY;
    this.clip = null;
    this.font = null;
    this.fontName = '';
    this.size = 0;
    this.tc = 0;
    this.tw = 0;
    this.th = 1;
    this.tl = 0;
    this.rise = 0;
    this.render = 0;
    this.fillSpace = 'DeviceGray';
    this.strokeSpace = 'DeviceGray';
    this.fill = '#000000';
    this.stroke = '#000000';
    this.fillSource = ['', ''];
    this.strokeSource = ['', ''];
    this.lineWidth = 1;
    this.alpha = 1;
  }

  clone() {
    return Object.assign(new State(), this);
  }
}

const STATE_KEYS = new Map(Object.entries({ w: 'w', J: 'J', j: 'j', M: 'M', d: 'd', ri: 'ri', i: 'i', Tc: 'Tc', Tw: 'Tw', Tz: 'Tz', TL: 'TL', Tr: 'Tr', Ts: 'Ts', Tf: 'Tf' }));

export class ContentWalker {
  /**
   * @param {Uint8Array} bytes decoded content
   * @param {PDFDict} resources
   * @param {{ fontFor: (dict: any) => any, box?: number[], hiddenLayers?: Set<string> }} env
   */
  constructor(bytes, resources, env) {
    this.bytes = bytes;
    this.resources = resources;
    this.env = env;
    this.state = new State();
    this.state.clip = env.box || null;
    this.levels = [new Level()];
    this.saved = [];
    this.inText = false;
    this.tm = IDENTITY;
    this.tlm = IDENTITY;
    this.count = 0;
    this.hidden = 0;
    this.marks = [];
  }

  raw(start, end) {
    return this.bytes.subarray(start, end);
  }

  get level() {
    return this.levels[this.levels.length - 1];
  }

  setStyle(key, start, end) {
    const { style } = this.level;
    style.delete(key);
    style.set(key, this.raw(start, end));
  }

  /**
   * @param {{ item: (item: any) => void, drop?: (start: number, end: number) => void }} visitor
   * `drop` receives operators that must not be copied, i.e. an unmatched Q.
   */
  run(visitor) {
    const lexer = new ContentLexer(this.bytes);
    let path = null;
    let clipRule = null;

    for (let op = lexer.next(); op !== null; op = lexer.next()) {
      const a = lexer.operands;
      const { start, end } = lexer;
      const s = this.state;

      switch (op) {
        case 'q':
          this.saved.push(s.clone());
          this.levels.push(new Level());
          break;
        case 'Q':
          if (this.saved.length) {
            this.state = this.saved.pop();
            this.levels.pop();
          } else visitor.drop?.(start, end);
          break;
        case 'cm':
          if (a.length >= 6 && a.every((v) => typeof v === 'number')) {
            const m = a.slice(-6);
            s.ctm = mul(m, s.ctm);
            const list = this.level.geometry;
            const last = list[list.length - 1];
            if (last?.kind === 'cm') last.m = mul(m, last.m);
            else list.push({ kind: 'cm', m });
          }
          break;
        case 'gs':
          this.setGraphicsState(a[a.length - 1]?.value, start, end);
          break;

        case 'm':
        case 'l':
        case 'c':
        case 'v':
        case 'y':
        case 're':
        case 'h':
          path ||= { start, end: start, pieces: [], box: null, ops: 0, rects: 0, points: 0 };
          // Text or state operators in the middle of a path are illegal but do occur.
          if (path.pieces.length && this.gap(path.end, start)) path.mixed = true;
          path.pieces.push([start, end]);
          path.end = end;
          this.addPath(path, op, a);
          break;
        case 'W':
        case 'W*':
          clipRule = op;
          break;
        case 'S':
        case 's':
        case 'f':
        case 'F':
        case 'f*':
        case 'B':
        case 'B*':
        case 'b':
        case 'b*':
        case 'n': {
          const mixed = !!path && (path.mixed || this.gap(path.end, start));
          const pathStart = path && !mixed ? path.start : start;
          const clipBytes = clipRule && path ? [...this.pathSource(path), `${clipRule} n`] : null;
          if (op !== 'n' && path) {
            const fills = /^[fFbB]/.test(op);
            const strokes = /^[sSbB]/.test(op);
            this.paint(visitor, {
              kind: 'path',
              start: pathStart,
              end,
              op,
              local: path.box,
              source: clipRule || mixed ? [...this.pathSource(path), op] : null,
              mixed,
              clip: clipBytes,
              isRect: path.rects === 1 && path.ops === 1,
              segments: path.points,
              fill: fills ? s.fill : null,
              stroke: strokes ? s.stroke : null,
              fills,
              strokes,
              lineWidth: s.lineWidth,
            });
          }
          if (clipBytes) {
            this.level.geometry.push({ kind: 'clip', bytes: clipBytes });
            if (path.box) s.clip = intersectBox(s.clip, transformBox(path.box, s.ctm));
          }
          path = null;
          clipRule = null;
          break;
        }

        case 'sh':
          this.paint(visitor, { kind: 'shading', start, end, box: s.clip });
          break;
        case 'BI':
          this.paint(visitor, { kind: 'image', start, end, local: [0, 0, 1, 1], inline: true });
          break;
        case 'Do':
          this.doXObject(visitor, a[a.length - 1]?.value, start, end);
          break;

        case 'BT':
          this.inText = true;
          this.tm = this.tlm = IDENTITY;
          break;
        case 'ET':
          this.inText = false;
          break;
        case 'Td':
          this.moveLine(a[0], a[1]);
          break;
        case 'TD':
          s.tl = -a[1] || 0;
          this.setStyleText('TL', `${serialize(s.tl)} TL`);
          this.moveLine(a[0], a[1]);
          break;
        case 'Tm':
          if (a.length >= 6) this.tm = this.tlm = a.slice(-6).map((v) => +v || 0);
          break;
        case 'T*':
          this.moveLine(0, -s.tl);
          break;
        case 'Tj':
        case 'TJ':
          this.showText(visitor, a[a.length - 1], start, end, op);
          break;
        case "'":
          this.moveLine(0, -s.tl);
          this.showText(visitor, a[a.length - 1], start, end, op);
          break;
        case '"':
          s.tw = +a[0] || 0;
          s.tc = +a[1] || 0;
          this.setStyleText('Tw', `${serialize(s.tw)} Tw`);
          this.setStyleText('Tc', `${serialize(s.tc)} Tc`);
          this.moveLine(0, -s.tl);
          this.showText(visitor, a[a.length - 1], start, end, op);
          break;

        case 'BMC':
          this.marks.push(false);
          break;
        case 'BDC': {
          const hidden = a[0]?.value === 'OC' && a[1] instanceof Name && !!this.env.hiddenLayers?.has(this.layerRef(a[1].value));
          this.marks.push(hidden);
          if (hidden) this.hidden++;
          break;
        }
        case 'EMC':
          if (this.marks.pop()) this.hidden--;
          break;

        default:
          if (STATE_KEYS.has(op)) this.setTextOrLine(op, a, start, end);
          else this.setColor(op, a, start, end);
      }
    }
  }

  layerRef(name) {
    const raw = getRaw(getDict(this.resources, 'Properties'), name);
    return raw ? String(raw) : '';
  }

  setStyleText(key, text) {
    const { style } = this.level;
    style.delete(key);
    style.set(key, text);
  }

  setTextOrLine(op, a, start, end) {
    const s = this.state;
    const v = +a[a.length - 1] || 0;
    if (op === 'Tf') {
      s.size = v;
      s.fontName = a[a.length - 2]?.value ?? '';
      const dict = get(getDict(this.resources, 'Font'), s.fontName);
      s.font = isDict(dict) ? this.env.fontFor(dict) : null;
    } else if (op === 'Tc') s.tc = v;
    else if (op === 'Tw') s.tw = v;
    else if (op === 'Tz') s.th = v / 100;
    else if (op === 'TL') s.tl = v;
    else if (op === 'Ts') s.rise = v;
    else if (op === 'Tr') s.render = v;
    else if (op === 'w') s.lineWidth = v;
    this.setStyle(STATE_KEYS.get(op), start, end);
  }

  setColor(op, a, start, end) {
    const s = this.state;
    const stroke = op === 'RG' || op === 'G' || op === 'K' || op === 'CS' || op === 'SC' || op === 'SCN';
    const key = stroke ? 'stroke' : 'fill';
    const { style } = this.level;
    const source = key + 'Source';
    const text = () => latin1.decode(this.raw(start, end));
    const direct = { g: 'DeviceGray', G: 'DeviceGray', rg: 'DeviceRGB', RG: 'DeviceRGB', k: 'DeviceCMYK', K: 'DeviceCMYK' }[op];
    if (direct) {
      s[key + 'Space'] = direct;
      s[key] = byCount(a.map((v) => +v || 0));
      s[source] = ['', text()];
      style.delete(key + 'Space');
      this.setStyle(key, start, end);
    } else if (op === 'cs' || op === 'CS') {
      s[key + 'Space'] = a[0]?.value;
      s[key] = initialColor(a[0]?.value, this.resources);
      s[source] = [text(), ''];
      style.delete(key);
      this.setStyle(key + 'Space', start, end);
    } else if (/^(sc|scn|SC|SCN)$/.test(op)) {
      s[key] = colorIn(s[key + 'Space'], a, this.resources);
      s[source] = [s[source][0], text()];
      this.setStyle(key, start, end);
    }
  }

  setGraphicsState(name, start, end) {
    const dict = getDict(getDict(this.resources, 'ExtGState'), name);
    if (!dict) return;
    const s = this.state;
    const { geometry, style } = this.level;
    for (const key of Object.keys(GS_STYLE)) if (get(dict, key) !== undefined) style.delete(GS_STYLE[key]);
    s.alpha = get(dict, 'ca')?.asNumber?.() ?? s.alpha;
    s.lineWidth = get(dict, 'LW')?.asNumber?.() ?? s.lineWidth;
    const font = get(dict, 'Font');
    if (isArray(font)) {
      const [fd, size] = listOf(font);
      if (isDict(fd)) s.font = this.env.fontFor(fd);
      s.size = size?.asNumber?.() ?? s.size;
      s.fontName = null;
    }
    // Only a soft mask remembers the CTM it was set under. Any other repeat replaces the earlier one.
    if (!isDict(get(dict, 'SMask'))) {
      const at = geometry.findIndex((g) => g.kind === 'gs' && g.name === name);
      if (at >= 0) {
        geometry.splice(at, 1);
        const before = geometry[at - 1];
        if (before?.kind === 'cm' && geometry[at]?.kind === 'cm') {
          geometry[at] = { kind: 'cm', m: mul(geometry[at].m, before.m) };
          geometry.splice(at - 1, 1);
        }
      }
    }
    geometry.push({ kind: 'gs', name, bytes: this.raw(start, end) });
  }

  addPath(path, op, a) {
    const pts = [];
    if (op === 're') {
      const [x, y, w, h] = a;
      pts.push([x, y], [x + w, y + h]);
      path.rects++;
      path.points += 4;
    } else if (op !== 'h') {
      for (let i = 0; i + 1 < a.length; i += 2) pts.push([a[i], a[i + 1]]);
      path.points++;
    }
    if (op !== 'h') path.ops++;
    for (const [x, y] of pts) {
      if (typeof x !== 'number' || typeof y !== 'number') continue;
      const b = path.box;
      if (!b) path.box = [x, y, x, y];
      else {
        if (x < b[0]) b[0] = x;
        if (y < b[1]) b[1] = y;
        if (x > b[2]) b[2] = x;
        if (y > b[3]) b[3] = y;
      }
    }
  }

  /** True when something other than white space, comments or a clip operator sits between two offsets. */
  gap(from, to) {
    for (let i = from; i < to; i++) {
      const c = this.bytes[i];
      if (c > 32 && c !== 87 && c !== 42) return true;
    }
    return false;
  }

  pathSource(path) {
    return path.pieces.flatMap(([from, to]) => [this.raw(from, to), ' ']);
  }

  moveLine(x, y) {
    this.tlm = mul([1, 0, 0, 1, +x || 0, +y || 0], this.tlm);
    this.tm = this.tlm;
  }

  doXObject(visitor, name, start, end) {
    const xobject = get(getDict(this.resources, 'XObject'), name);
    if (!isStream(xobject)) return;
    const subtype = getName(xobject, 'Subtype');
    if (subtype === 'Image') this.paint(visitor, { kind: 'image', start, end, local: [0, 0, 1, 1], name, xobject });
    else if (subtype === 'Form') {
      const bbox = numbersOf(get(xobject, 'BBox'));
      this.paint(visitor, {
        kind: 'form',
        start,
        end,
        name,
        xobject,
        formMatrix: matrixOf(get(xobject, 'Matrix')),
        local: bbox.length === 4 ? transformBox(bbox, matrixOf(get(xobject, 'Matrix'))) : null,
        formBox: bbox,
      });
    }
  }

  showText(visitor, operand, start, end, op) {
    const s = this.state;
    const parts = Array.isArray(operand) ? operand : [operand];
    const { font, size: fs, tc, tw, th } = s;
    const vertical = !!font?.vertical;
    const glyphs = [];
    let x = 0;
    for (const part of parts) {
      if (typeof part === 'number') {
        const by = (-part / 1000) * fs * (vertical ? 1 : th);
        x += by;
        continue;
      }
      if (!(part instanceof Uint8Array)) continue;
      const decoded = font ? font.decode(part) : Array.from(part, (code) => ({ code, size: 1, uni: '', width: 0.5 }));
      for (const g of decoded) {
        const space = g.size === 1 && g.code === 32 ? tw : 0;
        const advance = vertical ? -fs + tc + space : (g.width * fs + tc + space) * th;
        glyphs.push({ code: g.code, uni: g.uni, x, w: vertical ? 0 : g.width * fs * th });
        x += advance;
      }
    }
    const item = {
      kind: 'text',
      start,
      end,
      op,
      operand,
      glyphs,
      advance: x,
      vertical,
      tm: this.tm,
      tlm: this.tlm,
    };
    const shift = vertical ? [1, 0, 0, 1, 0, x] : [1, 0, 0, 1, x, 0];
    this.paint(visitor, item);
    this.tm = mul(shift, this.tm);
  }

  paint(visitor, item) {
    const s = this.state;
    item.id = this.count++;
    item.ctm = s.ctm;
    item.state = s;
    item.hidden = this.hidden > 0;
    if (item.kind === 'text') {
      const f = s.font;
      const asc = (f?.ascent ?? 0.85) * s.size;
      const desc = (f?.descent ?? -0.22) * s.size;
      let x0 = 0;
      let x1 = 0;
      for (const g of item.glyphs) {
        x0 = Math.min(x0, g.x);
        x1 = Math.max(x1, g.x + g.w);
      }
      item.trm = mul(item.tm, s.ctm);
      item.local = item.vertical
        ? [-s.size / 2, Math.min(0, item.advance), s.size / 2, 0]
        : [x0, Math.min(asc, desc) + s.rise, x1, Math.max(asc, desc) + s.rise];
      item.box = transformBox(item.local, item.trm);
    } else if (item.local) {
      item.box = transformBox(item.local, s.ctm);
      if (item.strokes) {
        const grow = Math.max(0.25, (s.lineWidth * meanScale(s.ctm)) / 2);
        item.box = [item.box[0] - grow, item.box[1] - grow, item.box[2] + grow, item.box[3] + grow];
      }
    }
    item.visible = item.box ? intersectBox(item.box, s.clip) : null;
    if (boxIsEmpty(item.visible)) item.visible = null;
    visitor.item(item);
  }

  /** Operators that rebuild one level's state from scratch. */
  levelSource(level, { clips = true, transforms = true } = {}) {
    const out = [];
    for (const g of level.geometry) {
      if (g.kind === 'cm') {
        if (transforms) out.push(`${matrixOp(g.m)} cm\n`);
      } else if (g.kind === 'gs') out.push(g.bytes, '\n');
      else if (clips) out.push(...g.bytes, '\n');
    }
    for (const raw of level.style.values()) out.push(raw, '\n');
    return out;
  }

  /** The whole current state, flattened into one level. */
  stateSource(options) {
    return this.levels.flatMap((level) => this.levelSource(level, options));
  }

  /** Close every open q, so what follows runs in the initial state of the stream. */
  closeSource() {
    return [(this.inText ? 'ET\n' : '') + 'Q\n'.repeat(this.levels.length)];
  }

  /** Undo closeSource: reopen the same nesting with the same state. */
  reopenSource(after = 0) {
    const out = this.levels.flatMap((level) => ['q\n', ...this.levelSource(level)]);
    if (this.inText) {
      const back = invert(this.tlm);
      const x = back ? apply(back, this.tm[4], this.tm[5])[0] : 0;
      out.push(`BT\n${matrixOp(this.tlm)} Tm\n`, this.advanceSource(x + after));
    }
    return out;
  }

  /** Move the text position along the line without drawing. */
  advanceSource(tx) {
    const { size, th } = this.state;
    if (Math.abs(tx) < 1e-6) return '';
    if (!size || !th) return `${matrixOp(mul([1, 0, 0, 1, tx, 0], this.tm))} Tm\n`;
    return `[${serialize((-tx * 1000) / (size * th))}] TJ\n`;
  }
}
