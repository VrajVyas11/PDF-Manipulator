// Word documents to PDF, in the browser. The document is rebuilt as elements in a hidden container with
// the fonts that get embedded, the browser lays them out, and domToPdf paints them page by page.
import { PDFDocument } from 'pdf-lib';
import { Collector } from '@/lib/domToPdf/collect';
import { PT, Painter } from '@/lib/domToPdf/paint';
import { pause } from '@/lib/domToPdf';
import { Builder, splitSections } from './builder';
import { h, len } from './dom';
import { DocumentFonts } from './fonts';
import { arrange } from './layout';
import { WordFileError, WordPackage, attr, isOn, kid, kids, px, twips, val } from './package';
import { NOTE_LINE, Paginator, WHOLE, locate, paintPart, prepareSection } from './pages';
import { Theme } from './properties';
import { Numbering, Styles, formatNumber } from './styles';

export { WordFileError };

const PAPER = { a4: [793.7, 1122.5], letter: [816, 1056] };
const MARGIN = { narrow: 48, normal: 96, wide: 144 };

/** The section settings with the choices of the user on top. */
const override = (props, { paper, orientation, margins }) => {
  const out = { ...props };
  if (PAPER[paper]) {
    const [short, long] = PAPER[paper];
    [out.width, out.height] = out.width > out.height ? [long, short] : [short, long];
  }
  const isLandscape = out.width > out.height;
  if ((orientation === 'landscape' && !isLandscape) || (orientation === 'portrait' && isLandscape)) [out.width, out.height] = [out.height, out.width];
  if (MARGIN[margins]) {
    const m = MARGIN[margins];
    Object.assign(out, { top: m, right: m, bottom: m, left: m, header: Math.min(out.header, m / 2), footer: Math.min(out.footer, m / 2) });
  }
  const text = out.width - out.left - out.right;
  if (text < 40) [out.left, out.right] = [48, 48];
  if (out.width !== props.width || out.left !== props.left || out.right !== props.right) {
    const old = props.width - props.left - props.right;
    if (out.widths) out.widths = out.widths.map((c) => ({ width: (c.width * (out.width - out.left - out.right)) / old, space: (c.space * (out.width - out.left - out.right)) / old }));
  }
  return out;
};

const readNotes = async (pack, kind) => {
  const part = await pack.related(`${kind}s`);
  const map = new Map();
  for (const n of kids(part?.root)) if (n.localName === kind && !/eparator|otice/.test(attr(n, 'type') || '')) map.set(attr(n, 'id'), n);
  return { map, rels: part ? await pack.rels(part.path) : new Map() };
};

const readSettings = async (pack) => {
  const root = (await pack.related('settings'))?.root;
  const compat = kids(kid(root, 'compat')).find((c) => attr(c, 'name') === 'compatibilityMode');
  return {
    compat: parseInt(val(compat), 10) || 12,
    addsSpaces: isOn(kid(kid(root, 'compat'), 'doNotUseHTMLParagraphAutoSpacing')),
    evenAndOdd: isOn(kid(root, 'evenAndOddHeaders')),
    tab: px(twips(val(kid(root, 'defaultTabStop'))) || 720),
    noteFormat: { footnote: val(kid(kid(root, 'footnotePr'), 'numFmt')) || 'decimal', endnote: val(kid(kid(root, 'endnotePr'), 'numFmt')) || 'lowerRoman' },
  };
};

const titleOf = async (pack) => {
  const rel = [...(await pack.rels('')).values()].find((r) => r.type === 'core-properties');
  const root = rel && (await pack.xml(rel.target));
  return kid(root, 'title')?.textContent.trim() || '';
};

/** A hidden place on the page that the styles of the app do not reach. */
const openStage = () => {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'all:initial;position:fixed;left:-30000px;top:0;width:20000px;height:0;pointer-events:none';
  const root = host.attachShadow({ mode: 'open' });
  const stage = h('div', {
    'font-size': '0', 'line-height': '0', 'white-space': 'pre-wrap', 'overflow-wrap': 'break-word', 'font-kerning': 'none', 'font-variant-ligatures': 'none', 'text-rendering': 'geometricPrecision', hyphens: 'manual', 'text-autospace': 'normal', 'text-size-adjust': '100%', orphans: '2', widows: '2', color: '#000',
  });
  root.append(stage);
  document.body.append(host);
  return { host, stage };
};

class Conversion {
  constructor(options, onProgress) {
    this.options = options;
    this.report = onProgress || (() => {});
  }

  async open(bytes) {
    const pack = await WordPackage.open(bytes);
    const [theme, styles, numbering, settings, footnotes, endnotes, title] = await Promise.all([pack.related('theme'), pack.related('styles'), pack.related('numbering'), readSettings(pack), readNotes(pack, 'footnote'), readNotes(pack, 'endnote'), titleOf(pack)]);
    this.title = title;
    this.settings = settings;
    this.fonts = new DocumentFonts();
    await this.fonts.read(pack);
    const look = new Theme(theme?.root);
    const lists = new Numbering(numbering?.root, look);
    lists.rels = numbering ? await pack.rels(numbering.path) : new Map();
    this.noteParts = { footnote: footnotes, endnote: endnotes };
    this.builder = new Builder({
      pack,
      theme: look,
      styles: new Styles(styles?.root, look),
      numbering: lists,
      fonts: this.fonts,
      notes: { footnote: footnotes.map, endnote: endnotes.map },
      noteFormat: settings.noteFormat,
      compat: settings.compat,
      addsSpaces: settings.addsSpaces,
      resized: ['paper', 'orientation', 'margins'].some((k) => this.options[k] && this.options[k] !== 'document'),
    });
    this.pack = pack;
  }

  /** Build elements for a list of blocks. Returns them with what has to be known about them later. */
  part(elements, width, props, more) {
    const el = h('div', { width: len(width), position: 'relative', display: 'flow-root' });
    const ctx = { rels: new Map(), fields: [], open: [], overlays: [], pinned: [], width, section: props, pageLeft: props.left, table: null, back: null, link: null, rtl: false, isBody: false, ...more };
    this.builder.blocks(elements, el, ctx);
    this.stage.append(el);
    return { el, fields: ctx.fields, overlays: ctx.overlays, pinned: ctx.pinned, props };
  }

  async build() {
    const { builder, pack } = this;
    const rels = await pack.rels(pack.main);
    const sections = splitSections(kid(pack.document, 'body')).filter((s, i, all) => s.elements.length || i === all.length - 1);
    this.bandParts = new Map();
    this.sections = [];
    for (const [i, { elements, props: own }] of sections.entries()) {
      const props = override(own, this.options);
      const text = props.width - props.left - props.right;
      const width = props.widths ? props.widths[0].width : (text - (props.columns - 1) * props.space) / props.columns;
      const section = { ...this.part(elements, width, props, { isBody: true, rels }), props, width, tail: builder.tail };
      if (props.widths) this.spread(section);
      for (const kind of ['headers', 'footers']) for (const id of Object.values(props[kind])) await this.band(rels, id, props);
      this.sections.push(section);
      this.report(0.05 + (0.3 * (i + 1)) / sections.length);
      await pause();
    }
    this.notes = new Map();
    const last = this.sections[this.sections.length - 1];
    for (const kind of ['footnote', 'endnote']) {
      const { map, rels: own } = this.noteParts[kind];
      for (const [id, n] of builder.numbers[kind]) {
        const more = { rels: own, noteNumber: formatNumber(n, builder.noteFormat[kind]) };
        if (kind === 'footnote') this.notes.set(id, this.part(kids(map.get(id)), this.textWidth(last.props), last.props, more));
        else {
          const note = this.part(kids(map.get(id)), last.width, last.props, more);
          if (n === 1) last.el.append(h('div', { 'margin-top': '16px', height: '8px', 'border-top': '1px solid #000', width: len(Math.min(NOTE_LINE, last.width)) }));
          last.el.append(note.el);
          last.fields.push(...note.fields);
        }
      }
    }
    await Promise.all(builder.jobs);
    await this.fonts.load();
    builder.after.forEach((fn) => fn());
    arrange(this.stage, this.settings.tab);
  }

  textWidth({ width, left, right }) {
    return width - left - right;
  }

  /** Columns of different widths: what follows a column break gets the width of its column. */
  spread(section) {
    const { widths } = section.props;
    let at = 0;
    for (const child of section.el.children) {
      const mark = child.querySelector('[style*="break-before: column"]');
      const before = document.createRange();
      if (mark) {
        before.setStart(child, 0);
        before.setEndBefore(mark);
      }
      // A paragraph that starts with the break belongs to the next column.
      const starts = mark && !before.toString().replace(/\u200b/g, '').trim();
      if (starts) at += 1;
      child.style.maxWidth = len(widths[at % widths.length].width);
      if (mark && !starts) at += 1;
    }
    section.el.style.width = len(Math.max(...widths.map((w) => w.width)));
  }

  /** A header or footer, built once for every width it is used at. */
  async band(rels, id, props) {
    const key = `${id}|${props.width}|${props.left}|${props.right}`;
    const rel = rels.get(id);
    if (this.bandParts.has(key) || !rel || rel.external) return;
    const root = await this.pack.xml(rel.target);
    if (!root) return;
    const part = this.part(kids(root), this.textWidth(props), props, { rels: await this.pack.rels(rel.target) });
    this.bandParts.set(key, part);
  }

  bandsFor({ props }, isFirst, isEven) {
    const pick = (set) => {
      const id = isFirst ? set.first : isEven && this.settings.evenAndOdd ? set.even : set.default;
      return this.bandParts.get(`${id}|${props.width}|${props.left}|${props.right}`) || null;
    };
    return { header: pick(props.headers), footer: pick(props.footers) };
  }

  collect(el) {
    return this.collector.collect(el);
  }

  measureBody() {
    for (const [i, s] of this.sections.entries()) {
      s.flow = prepareSection(this.collect(s.el));
      const top = s.el.getBoundingClientRect().top;
      s.refs = [...s.el.querySelectorAll('[data-note]')].map((el) => ({ id: el.dataset.note, bottom: el.getBoundingClientRect().bottom - top }));
      for (const ref of s.refs) {
        // The line decides, not the raised number.
        const line = s.flow.leaves.flatMap((b) => b.lines).find((l) => ref.bottom > l.top && ref.bottom <= l.bottom + 1);
        if (line) ref.bottom = line.bottom;
      }
      s.balanced = this.sections[i + 1]?.props.type === 'continuous';
    }
  }

  paginate() {
    const notes = new Map([...this.notes].map(([id, n]) => [id, (n.flow ||= prepareSection(this.collect(n.el)))]));
    const paginator = new Paginator((section, first, even) => this.bandsFor(section, first, even), notes);
    this.sections.forEach((s, i) => paginator.add(s, i === 0));
    this.pages = paginator.finish();
  }

  label(page) {
    return formatNumber(page.number, page.props.format);
  }

  value(field, page) {
    if (!page) return null;
    const how = /roman|alphabetic/i.exec(field.format || '')?.[0];
    if (field.live === 'NUMPAGES') return String(this.pages.length);
    if (field.live === 'SECTIONPAGES') return String(this.pages.filter((p) => p.section === page.section).length);
    if (how) return formatNumber(page.number, `${how[0] === how[0].toUpperCase() ? 'upper' : 'lower'}${/roman/i.test(how) ? 'Roman' : 'Letter'}`);
    return this.label(page);
  }

  /** Write page numbers into the text and settle what hangs from the page. Returns whether anything moved. */
  resolve() {
    let changed = false;
    for (const s of this.sections) {
      const top = s.el.getBoundingClientRect().top;
      const at = (el) => locate(this.pages, s, el.getBoundingClientRect().top - top + 0.7)?.page;
      const places = s.fields.map((f) => {
        if (f.live !== 'PAGEREF') return at(f.el);
        for (const other of this.sections) if (other.flow.targets.has(f.target)) return locate(this.pages, other, other.flow.targets.get(f.target) + 0.7)?.page;
        return null;
      });
      s.fields.forEach((f, i) => {
        const text = this.value(f, places[i]);
        if (text === null || f.el.textContent === text) return;
        f.el.textContent = text;
        changed = true;
      });
      const pins = s.pinned.map((p) => [p, locate(this.pages, s, p.at.getBoundingClientRect().top - top + 0.7)]);
      for (const [pin, place] of pins) {
        const offset = place && Math.round(pin.y - place.y);
        if (place && Math.abs((pin.offset ?? 0) - offset) > 2) {
          pin.offset = offset;
          pin.settle(offset);
          changed = true;
        }
      }
    }
    return changed;
  }

  async layOut() {
    const { stage } = this;
    for (const part of [...this.bandParts.values(), ...this.sections]) {
      for (const o of part.overlays) {
        stage.append(o.el);
        arrange(o.el, this.settings.tab);
      }
    }
    for (const part of this.bandParts.values()) part.height = part.el.getBoundingClientRect().height;
    for (let round = 0; round < 3; round++) {
      this.measureBody();
      this.report(0.4 + round * 0.1);
      await pause();
      this.paginate();
      if (!this.resolve()) break;
      arrange(stage, this.settings.tab);
    }
  }

  /** Objects that float over or under the text, on the page of their paragraph. */
  async floating(part, find) {
    const top = part.el.getBoundingClientRect().top;
    for (const o of part.overlays) {
      const box = o.at.getBoundingClientRect();
      const place = find(box.top - top);
      if (!place) continue;
      const inCell = o.inCell ? box.left - part.el.getBoundingClientRect().left : 0;
      o.flow ||= this.collect(o.el);
      await this.painter.prepare(o.flow);
      const y = o.onPage ? o.y : place.y + o.y;
      (place.page.floats ||= []).push({ behind: o.behind, flow: o.flow, slice: WHOLE, x: place.x + inCell + o.x, y: Math.min(y, Math.max(0, place.page.props.height - o.h)) });
    }
  }

  async paint() {
    const doc = await PDFDocument.create();
    const painter = new Painter(doc, this.fonts.book);
    this.painter = painter;
    for (const s of this.sections) await painter.prepare(s.flow);
    for (const n of this.notes.values()) if (n.flow) await painter.prepare(n.flow);
    for (const s of this.sections) await this.floating(s, (y) => locate(this.pages, s, y + 0.7));
    for (const page of this.pages) {
      const { props } = page;
      const sheet = painter.addPage(props.width * PT, props.height * PT);
      const bands = [];
      for (const [part, isHeader] of [[page.header, true], [page.footer, false]]) {
        if (!part) continue;
        for (const f of part.fields) f.el.textContent = this.value(f, page) ?? '';
        if (part.fields.length) {
          arrange(part.el, this.settings.tab);
          for (const o of part.overlays) o.flow = null;
        }
        if (part.fields.length || !part.flow) part.flow = this.collect(part.el);
        await painter.prepare(part.flow);
        const y = isHeader ? props.header : props.height - props.footer - part.height;
        bands.push({ flow: part.flow, slice: WHOLE, x: props.left, y });
        await this.floating(part, (at) => ({ page, x: props.left, y: y + at }));
      }
      const floats = page.floats || [];
      const shift = this.verticalShift(page);
      const layers = [...floats.filter((f) => f.behind), ...bands, ...page.parts.map((p) => ({ ...p, y: p.y + shift })), ...floats.filter((f) => !f.behind)];
      for (const layer of layers) paintPart(painter, sheet, layer);
      for (const r of page.rules || []) painter.rule(sheet, r.x * PT, r.top * PT, r.x * PT, r.bottom * PT);
      this.paintNotes(page, sheet);
      this.paintFrame(page, sheet);
      if (this.options.pageNumbers) await this.paintNumber(page, sheet);
      if (page.index % 10 === 9) {
        this.report(0.65 + (0.3 * page.index) / this.pages.length);
        await pause();
      }
    }
    painter.finish();
    if (this.title) doc.setTitle(this.title);
    doc.setProducer('PDF Manipulator');
    doc.setCreator('PDF Manipulator');
    return doc.save();
  }

  /** Pages of a section that is centred, or set to the bottom, between the margins. */
  verticalShift(page) {
    const how = page.props.vertical;
    if (how !== 'center' && how !== 'bottom') return 0;
    const free = Math.max(0, page.bottom - page.noteHeight - page.y);
    return how === 'center' ? free / 2 : free;
  }

  paintNotes(page, sheet) {
    if (!page.notes.length) return;
    let y = page.bottom - page.noteHeight;
    const { left } = page.props;
    this.painter.rule(sheet, left * PT, (y + 6) * PT, (left + NOTE_LINE) * PT, (y + 6) * PT);
    y += 14;
    for (const { flow, slice } of page.notes) {
      paintPart(this.painter, sheet, { flow, slice, x: left, y });
      y += (slice.next === null ? Math.max(flow.height, flow.end) : slice.to) - slice.from;
    }
  }

  /** The border around the page. */
  paintFrame({ props }, sheet) {
    const el = props.borders;
    if (!el) return;
    const fromPage = attr(el, 'offsetFrom') === 'page';
    const at = (side) => {
      const b = kid(el, side);
      if (!b || /^(nil|none)$/.test(val(b) || 'none')) return null;
      return { width: (parseFloat(attr(b, 'sz')) || 4) / 8, space: parseFloat(attr(b, 'space')) || 0, colour: this.builder.theme.word(b, ['color', 'themeColor', 'themeTint', 'themeShade']) };
    };
    const [w, hh] = [props.width * PT, props.height * PT];
    const edge = (side, margin) => (fromPage ? at(side)?.space ?? 0 : margin * PT - (at(side)?.space ?? 0));
    const [x1, y1, x2, y2] = [edge('left', props.left), edge('top', props.top), w - edge('right', props.right), hh - edge('bottom', props.bottom)];
    for (const [side, ...line] of [['top', x1, y1, x2, y1], ['bottom', x1, y2, x2, y2], ['left', x1, y1, x1, y2], ['right', x2, y1, x2, y2]]) {
      const b = at(side);
      if (b) this.painter.rule(sheet, ...line, b.width, b.colour === 'auto' ? null : b.colour);
    }
  }

  /** A page number asked for by the user, unless the page has one of its own. */
  async paintNumber(page, sheet) {
    if ([page.header, page.footer].some((p) => p?.fields.some((f) => f.live === 'PAGE'))) return;
    if (!this.numberBox) {
      const stack = this.fonts.family('Arial', []);
      this.fonts.want(stack.family, false, false);
      await this.fonts.load();
      this.numberBox = h('div', { 'font-family': stack.css, 'font-size': '12px', 'line-height': '16px', color: '#404040', 'text-align': 'center' });
      this.stage.append(this.numberBox);
    }
    this.numberBox.style.width = len(page.props.width);
    this.numberBox.textContent = this.label(page);
    paintPart(this.painter, sheet, { flow: this.collect(this.numberBox), slice: WHOLE, x: 0, y: page.props.height - 36 });
  }

  async run(bytes) {
    this.report(0.02);
    await this.open(bytes);
    const { host, stage } = openStage();
    this.stage = stage;
    this.collector = new Collector(this.fonts.book);
    try {
      await this.build();
      await this.layOut();
      const out = await this.paint();
      const { width, height } = this.pages[0].props;
      return { bytes: out, pageCount: this.pages.length, size: [width * PT, height * PT], warnings: [...this.builder.warnings] };
    } finally {
      this.collector.dispose();
      host.remove();
      this.fonts.book.dispose();
      this.builder.urls.forEach((url) => URL.revokeObjectURL(url));
    }
  }
}

/**
 * @param {Uint8Array} bytes a .docx file
 * @param {{ paper?: 'document' | 'a4' | 'letter', orientation?: 'document' | 'portrait' | 'landscape',
 *   margins?: 'document' | 'narrow' | 'normal' | 'wide', pageNumbers?: boolean }} options
 * @param {(share: number) => void} [onProgress]
 * @returns {Promise<{ bytes: Uint8Array, pageCount: number, size: [number, number], warnings: string[] }>}
 * @throws {WordFileError} with a message for the user when the file cannot be converted
 */
export const wordToPdf = (bytes, options = {}, onProgress) => new Conversion(options, onProgress).run(bytes);
