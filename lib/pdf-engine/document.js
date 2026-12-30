// One open PDF. The source bytes are never modified: previews are composed into small one-page
// documents, and export applies the same edits to a fresh copy of the source.
import { PDFArray, PDFDict, PDFDocument, PDFObjectCopier, PDFRef, degrees } from 'pdf-lib';
import { analyzeContent } from './analyze';
import { assetsOf, composePage, measureLines } from './compose';
import { Embedder, MissingFace } from './embed';
import { loadFont, webFontFor } from './fonts';
import { concatBytes } from './lexer';
import { dropDeadLinks, followLinks, linksOf } from './links';
import { sweep } from './sweep';
import { boxIsEmpty, intersectBox, meanScale, mul } from './matrix';
import { N, get, getDict, getName, inherited, isArray, isDict, isStream, listOf, numbersOf, streamBytes } from './objects';

const LOAD = { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false, parseSpeed: Infinity };
const PREVIEWS = 6;
const PAGE_LINKS = new Set(['P', 'Parent', 'Kids', 'Popup', 'Dest', 'A', 'AA', 'IRT']);
const LETTER = [0, 0, 612, 792];

const normalBox = (v) => {
  const n = numbersOf(v);
  if (n.length < 4) return null;
  const box = [Math.min(n[0], n[2]), Math.min(n[1], n[3]), Math.max(n[0], n[2]), Math.max(n[1], n[3])];
  return box[2] - box[0] > 0 && box[3] - box[1] > 0 ? box : null;
};

const pageBox = (node) => {
  const media = normalBox(inherited(node, 'MediaBox')) || LETTER;
  const crop = normalBox(inherited(node, 'CropBox'));
  const box = crop ? intersectBox(crop, media) : media;
  return boxIsEmpty(box) ? media : box;
};

const pageContent = (node) => {
  const contents = get(node, 'Contents');
  const streams = isStream(contents) ? [contents] : isArray(contents) ? listOf(contents).filter(isStream) : [];
  return concatBytes(streams.flatMap((s) => [streamBytes(s), '\n']));
};

const hiddenLayers = (doc) => {
  const config = getDict(getDict(doc.catalog, 'OCProperties'), 'D');
  const off = get(config, 'OFF');
  const out = new Set();
  if (isArray(off)) for (let i = 0; i < off.size(); i++) if (off.get(i) instanceof PDFRef) out.add(String(off.get(i)));
  return out;
};

const fontLoader = () => {
  const cache = new Map();
  return (dict) => {
    if (!cache.has(dict)) {
      let font = null;
      try {
        font = loadFont(dict);
      } catch {
        // An unreadable font leaves its text movable but not editable.
      }
      cache.set(dict, font);
    }
    return cache.get(dict);
  };
};

export class EditorDocument {
  /**
   * @param {Uint8Array} bytes
   * @param {import('./renderer').Renderer} renderer
   * @param {{ loadFace: (name: string) => Promise<any> }} env
   */
  constructor(bytes, renderer, env, password) {
    this.bytes = bytes;
    this.renderer = renderer;
    this.env = env;
    this.view = renderer.open(bytes, password);
    if (!this.pageCount) {
      this.view.close();
      throw new Error('No pages could be read from this PDF. It may be damaged.');
    }
    this.store = { faces: new Map(), assets: new Map() };
    this.analyses = new Map();
    this.previews = new Map();
  }

  get pageCount() {
    return this.view.pageCount;
  }

  get pageSizes() {
    return Array.from({ length: this.pageCount }, (_, i) => this.view.pageSize(i));
  }

  addAsset(id, asset) {
    this.store.assets.set(id, asset);
  }

  usable(doc) {
    const pages = doc.getPages();
    return pages.length === this.pageCount && pages.every((page) => page?.node);
  }

  /** The source as a pdf-lib document, repaired or decrypted by PDFium when pdf-lib needs that. */
  source() {
    this._source ||= (async () => {
      if (!this.view.encrypted) {
        try {
          const doc = await PDFDocument.load(this.bytes, LOAD);
          if (this.usable(doc)) {
            this.editable = this.bytes;
            return doc;
          }
        } catch {
          // Fall through to the repaired copy.
        }
      }
      for (const rebuild of [false, true]) {
        try {
          this.editable = this.view.rewrite({ rebuild });
          const doc = await PDFDocument.load(this.editable, LOAD);
          if (this.usable(doc)) return doc;
        } catch {
          // Try the next way.
        }
      }
      throw new Error('This PDF can be viewed, but it is too damaged to edit.');
    })();
    return this._source;
  }

  async analyze(index) {
    if (!this.analyses.has(index)) {
      this.analyses.set(
        index,
        this.source().then((doc) => {
          const { node } = doc.getPage(index);
          const box = pageBox(node);
          const rotate = (((inherited(node, 'Rotate')?.asNumber?.() ?? 0) % 360) + 360) % 360;
          const base = { box, rotate };
          this.fontFor ||= fontLoader();
          this.hidden ||= hiddenLayers(doc);
          try {
            const bytes = pageContent(node);
            const found = analyzeContent(bytes, inherited(node, 'Resources'), { box, fontFor: this.fontFor, hiddenLayers: this.hidden });
            return { ...base, ...found, bytes, links: linksOf(node, doc, found.elements) };
          } catch (error) {
            return { ...base, elements: [], styles: [], links: [], under: 0, open: 0, failed: String(error?.message || error) };
          }
        }),
      );
    }
    return this.analyses.get(index);
  }

  /** What the interface needs to know about a page. Everything here can cross a worker boundary. */
  async describe(index) {
    const { box, rotate, elements, styles, links, failed } = await this.analyze(index);
    return {
      box,
      rotate,
      failed,
      links: links.filter((l) => l.url && l.owner).map(({ url, owner }) => ({ url, owner })),
      elements: elements.map((el) => {
        const e = { ...el };
        delete e.ops;
        delete e.toPage;
        delete e.frame;
        return e.type === 'text' ? { ...e, basis: mul(el.frame, el.toPage), unit: meanScale(el.toPage) } : e;
      }),
      styles: styles.map(({ font, pageSize, color, alpha }) => ({
        name: font?.name || 'Unknown font',
        family: font?.family || 'LiberationSans',
        bold: !!font?.bold,
        italic: !!font?.italic,
        size: pageSize,
        color,
        alpha,
      })),
    };
  }

  /** Where the lines of an element go when it reads `text`. Used to type with the PDF's own line breaks. */
  async layoutText(index, id, text, marks) {
    const { elements, styles } = await this.analyze(index);
    const el = elements.find((e) => e.id === id);
    if (!el?.editable) return null;
    const embed = new Embedder(await this.source(), this.store, new Map());
    try {
      for (;;) {
        try {
          return measureLines(el, text, { styles, embed, marks });
        } catch (error) {
          if (!(error instanceof MissingFace)) throw error;
          this.store.faces.set(error.face, await this.env.loadFace(error.face));
        }
      }
    } finally {
      embed.dispose();
    }
  }

  /** Run a composition, loading fonts as it asks for them. */
  async compose(doc, images, options) {
    for (;;) {
      const embed = new Embedder(doc, this.store, images);
      await embed.prepareImages(assetsOf(options.edits));
      try {
        return { embed, ...composePage({ ...options, embed }) };
      } catch (error) {
        embed.dispose();
        if (!(error instanceof MissingFace)) throw error;
        this.store.faces.set(error.face, await this.env.loadFace(error.face));
      }
    }
  }

  /** A one-page document holding everything the page draws, kept for quick re-composition. */
  async previewBase(index) {
    let base = this.previews.get(index);
    if (base) this.previews.delete(index);
    else {
      const source = await this.source();
      const { node } = source.getPage(index);
      const doc = await PDFDocument.create({ updateMetadata: false });
      const copier = PDFObjectCopier.for(source.context, doc.context);
      const page = doc.addPage();
      const copy = (key, value) => value !== undefined && page.node.set(N(key), copier.copy(value));
      for (const key of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) copy(key, inherited(node, key));
      copy('Group', get(node, 'Group'));
      const annots = PDFArray.withContext(source.context);
      for (const annot of listOf(get(node, 'Annots'))) {
        if (!isDict(annot) || /^(Link|Popup)$/.test(getName(annot, 'Subtype') || '')) continue;
        const slim = PDFDict.withContext(source.context);
        // The skipped keys lead to other pages, which would drag the whole document along.
        for (const [key, v] of annot.entries()) if (!PAGE_LINKS.has(key.decodeText())) slim.set(key, v);
        annots.push(slim);
      }
      if (annots.size()) copy('Annots', annots);
      const layers = source.catalog.get(N('OCProperties'));
      if (layers) doc.catalog.set(N('OCProperties'), copier.copy(layers));
      base = { doc, page, fontFor: fontLoader(), images: new Map(), renders: new Map() };
    }
    this.previews.set(index, base);
    if (this.previews.size > PREVIEWS) {
      const [oldest, old] = this.previews.entries().next().value;
      this.closeRenders(old);
      this.previews.delete(oldest);
    }
    return base;
  }

  closeRenders(base) {
    for (const { view } of base.renders.values()) view.close();
    base.renders.clear();
  }

  /** Compose a page with its edits and open the result in PDFium. */
  async preview(index, { edits, hide, only, key }) {
    const base = await this.previewBase(index);
    const id = JSON.stringify([key ?? edits?.items, hide, only]);
    const cached = base.renders.get(id);
    if (cached) return cached;
    const analysis = await this.analyze(index);
    const { doc, page } = base;
    const made = await this.compose(doc, base.images, {
      bytes: analysis.bytes,
      resources: getDict(page.node, 'Resources'),
      analysis,
      edits,
      hide,
      only,
      added: false,
      env: { fontFor: base.fontFor },
    });
    const original = page.node.get(N('Resources'));
    const annots = page.node.get(N('Annots'));
    try {
      const stream = made.embed.register(doc.context.stream(made.content || analysis.bytes));
      page.node.set(N('Contents'), stream);
      if (made.resources) page.node.set(N('Resources'), made.resources);
      if (only) page.node.delete(N('Annots'));
      const bytes = await doc.save({ useObjectStreams: false, updateFieldAppearances: false, addDefaultPage: false });
      const entry = { view: this.renderer.open(bytes), boxes: made.boxes };
      base.renders.set(id, entry);
      if (base.renders.size > 3) {
        const [first, old] = base.renders.entries().next().value;
        old.view.close();
        base.renders.delete(first);
      }
      return entry;
    } finally {
      if (original) page.node.set(N('Resources'), original);
      if (annots) page.node.set(N('Annots'), annots);
      made.embed.dispose();
    }
  }

  /** Paint a page. `source` null means a blank page, which the caller draws itself. */
  async render(index, { edits, hide, only, ...target }) {
    const changed = only || hide?.length || (edits?.items && Object.keys(edits.items).length);
    if (!changed) return { image: this.view.render(index, target), boxes: {} };
    const { view, boxes } = await this.preview(index, { edits, hide, only });
    return { image: view.render(0, { ...target, transparent: !!only }), boxes };
  }

  /** Embedded fonts of a page as browser fonts, so in-place editing looks like the original. */
  async webFonts(index, wanted) {
    const { styles } = await this.analyze(index);
    this.fontFiles ||= new Map();
    const out = [];
    for (const s of wanted) {
      const font = styles[s]?.font;
      if (!font) continue;
      if (!this.fontFiles.has(font)) {
        let file = null;
        try {
          file = webFontFor(font);
        } catch {
          // The editor falls back to a similar font.
        }
        this.fontFiles.set(font, file && { id: `pdf-font-${this.fontFiles.size}`, file });
      }
      const entry = this.fontFiles.get(font);
      if (entry) out.push({ s, id: entry.id, file: entry.file });
    }
    return out;
  }

  /**
   * Build the finished PDF.
   * @param {{ pages: { src: number | null, rotate?: number, width?: number, height?: number, edits?: any }[] }} state
   */
  async export({ pages }, onProgress) {
    await this.source();
    const doc = await PDFDocument.load(this.editable, LOAD);
    const originals = doc.getPages();
    const taken = new Set();
    const images = new Map();
    const fontFor = fontLoader();
    const result = [];
    const edited = [];
    const dropped = new Set();

    for (const [at, entry] of pages.entries()) {
      let page;
      if (entry.src === null) {
        page = doc.addPage([entry.width, entry.height]);
      } else {
        page = originals[entry.src];
        if (taken.has(entry.src)) page = this.clonePage(doc, page);
        else taken.add(entry.src);
      }
      result.push(page);
      onProgress?.(at + 1, pages.length);
    }

    for (const [at, entry] of pages.entries()) {
      const page = result[at];
      const { node, ref } = page;
      const edits = entry.edits;
      const touched = edits && (edits.added?.length || Object.keys(edits.items || {}).length);
      if (touched) {
        const analysis = entry.src === null ? null : await this.analyze(entry.src);
        const original = node.get(N('Contents'));
        const resources = inherited(node, 'Resources');
        const made = await this.compose(doc, images, { bytes: analysis?.bytes, resources, analysis, edits, env: { fontFor } });
        edited.push(page);
        made.dropped.forEach((name) => dropped.add(name));
        const put = (text) => doc.context.register(doc.context.flateStream(text));
        if (made.content) node.set(N('Contents'), put(made.content));
        else {
          const { under = 0, open = 0, inText = false } = analysis || {};
          const list = PDFArray.withContext(doc.context);
          list.push(put('q\n'.repeat(1 + under)));
          const old = doc.context.lookup(original);
          if (isArray(old)) for (let i = 0; i < old.size(); i++) list.push(old.get(i));
          else if (original) list.push(original);
          list.push(put(`\n${inText ? 'ET\n' : ''}${'Q\n'.repeat(1 + open)}${made.after}`));
          node.set(N('Contents'), list);
        }
        if (made.resources) node.set(N('Resources'), made.resources);
        const layout = (el, text) => this.layoutText(entry.src, el.id, text, true);
        await followLinks({ node, ref, doc, analysis, edits, boxes: made.boxes, layout });
      } else dropDeadLinks(node, doc);
      if (entry.rotate) {
        const own = inherited(node, 'Rotate')?.asNumber?.() ?? 0;
        page.setRotation(degrees((((own + entry.rotate) % 360) + 360) % 360));
      }
    }

    const same = pages.length === originals.length && pages.every((p, i) => p.src === i);
    if (!same) {
      for (const page of new Set([...originals, ...result])) {
        for (const key of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) {
          const v = inherited(page.node, key);
          if (v !== undefined && !page.node.get(N(key))) page.node.set(N(key), v);
        }
      }
      while (doc.getPageCount()) doc.removePage(doc.getPageCount() - 1);
      result.forEach((page) => doc.addPage(page));
    }
    const deleted = originals.filter((page, src) => !taken.has(src));
    await sweep(doc, { pages: result, edited, deleted, dropped, contentOf: pageContent });
    return doc.save({ updateFieldAppearances: false, addDefaultPage: false });
  }

  /** A second copy of a page in the same document. Form fields stay with the first one. */
  clonePage(doc, page) {
    const copy = doc.addPage();
    for (const [key, value] of page.node.entries()) {
      if (!['Parent', 'Annots', 'StructParents', 'B'].includes(key.decodeText())) copy.node.set(key, value);
    }
    for (const key of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) {
      const v = inherited(page.node, key);
      if (v !== undefined && !copy.node.get(N(key))) copy.node.set(N(key), v);
    }
    const annots = PDFArray.withContext(doc.context);
    for (const annot of listOf(get(page.node, 'Annots'))) {
      if (!isDict(annot) || /^(Widget|Popup)$/.test(getName(annot, 'Subtype') || '')) continue;
      const clone = annot.clone(doc.context);
      clone.set(N('P'), copy.ref);
      annots.push(doc.context.register(clone));
    }
    if (annots.size()) copy.node.set(N('Annots'), annots);
    return copy;
  }

  close() {
    for (const base of this.previews.values()) this.closeRenders(base);
    this.previews.clear();
    this.view.close();
  }
}
