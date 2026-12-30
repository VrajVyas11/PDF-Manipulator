// Adds fonts, images and graphics states to a pdf-lib document while a page is being composed.
import { PDFDict, PDFHexString } from 'pdf-lib';
import { N, getDict } from './objects';
import { systemFont } from './layout';

/** Thrown when composing needs a font file that is not loaded yet. The caller loads it and retries. */
export class MissingFace extends Error {
  constructor(face) {
    super(`Font ${face} is not loaded`);
    this.face = face;
  }
}

/** Per-stream resource additions. Never touches the original dictionary. */
export class ResourceScope {
  constructor(context, original) {
    this.context = context;
    this.original = original;
    this.added = {};
    this.names = new Map();
    this.next = 0;
  }

  name(kind, ref) {
    const key = `${kind} ${ref}`;
    const known = this.names.get(key);
    if (known) return known;
    const taken = getDict(this.original, kind);
    let name;
    do name = `Ed${this.next++}`;
    while (taken?.has(N(name)));
    (this.added[kind] ||= []).push([name, ref]);
    this.names.set(key, name);
    return name;
  }

  build() {
    const kinds = Object.keys(this.added);
    if (!kinds.length) return this.original;
    const out = PDFDict.withContext(this.context);
    if (this.original) for (const [k, v] of this.original.entries()) out.set(k, v);
    for (const kind of kinds) {
      const sub = PDFDict.withContext(this.context);
      const old = getDict(this.original, kind);
      if (old) for (const [k, v] of old.entries()) sub.set(k, v);
      for (const [name, ref] of this.added[kind]) sub.set(N(name), ref);
      out.set(N(kind), sub);
    }
    return out;
  }
}

const hex4 = (n) => n.toString(16).padStart(4, '0').toUpperCase();

export class Embedder {
  /**
   * @param {import('pdf-lib').PDFDocument} doc
   * @param {{ faces: Map<string, any>, assets: Map<string, any> }} store
   * @param {Map<string, any>} images already embedded images of this document
   */
  constructor(doc, store, images = new Map()) {
    this.doc = doc;
    this.context = doc.context;
    this.store = store;
    this.refs = [];
    this.fonts = new Map();
    this.images = images;
    this.states = new Map();
    this.rasters = new Map();
  }

  register(object) {
    const ref = this.context.register(object);
    this.refs.push(ref);
    return ref;
  }

  face(name) {
    const ttf = this.store.faces.get(name);
    if (!ttf) throw new MissingFace(name);
    return ttf;
  }

  font(name) {
    let entry = this.fonts.get(name);
    if (!entry) {
      const ref = this.context.nextRef();
      this.refs.push(ref);
      entry = { ref, ttf: this.face(name), used: new Map() };
      this.fonts.set(name, entry);
    }
    return entry;
  }

  /** Opacity and blend mode. Returns null when the defaults will do. */
  state(opacity = 1, blend) {
    if (opacity >= 1 && !blend) return null;
    const key = `${opacity}|${blend || ''}`;
    if (!this.states.has(key)) {
      const dict = { Type: 'ExtGState', ca: opacity, CA: opacity };
      if (blend) dict.BM = blend;
      this.states.set(key, this.register(this.context.obj(dict)));
    }
    return this.states.get(key);
  }

  async prepareImages(ids) {
    for (const id of ids) {
      if (this.images.has(id)) continue;
      const asset = this.store.assets.get(id);
      if (!asset) continue;
      const image = asset.mime === 'image/jpeg' ? await this.doc.embedJpg(asset.bytes) : await this.doc.embedPng(asset.bytes);
      await image.embed();
      this.images.set(id, image.ref);
    }
  }

  image(id) {
    return this.images.get(id);
  }

  /** Draw text with the browser's own fonts, for scripts the shipped fonts lack. */
  raster(face, text, color) {
    const key = `${face}|${color}|${text}`;
    if (this.rasters.has(key)) return this.rasters.get(key);
    let out = null;
    if (typeof OffscreenCanvas !== 'undefined') {
      const px = 96;
      const probe = new OffscreenCanvas(1, 1).getContext('2d');
      probe.font = systemFont(face, px);
      const width = probe.measureText(text).width;
      const pad = px * 0.3;
      const w = Math.min(8000, Math.ceil(width + pad * 2));
      const h = Math.ceil(px * 1.9);
      const base = px * 1.3;
      const canvas = new OffscreenCanvas(w, h);
      const g = canvas.getContext('2d');
      g.font = systemFont(face, px);
      g.fillStyle = color;
      g.fillText(text, pad, base);
      const { data } = g.getImageData(0, 0, w, h);
      const rgb = new Uint8Array(w * h * 3);
      const alpha = new Uint8Array(w * h);
      for (let i = 0, j = 0; i < data.length; i += 4) {
        rgb[j++] = data[i];
        rgb[j++] = data[i + 1];
        rgb[j++] = data[i + 2];
        alpha[i / 4] = data[i + 3];
      }
      const common = { Type: 'XObject', Subtype: 'Image', Width: w, Height: h, BitsPerComponent: 8 };
      const mask = this.register(this.context.flateStream(alpha, { ...common, ColorSpace: 'DeviceGray' }));
      const ref = this.register(this.context.flateStream(rgb, { ...common, ColorSpace: 'DeviceRGB', SMask: mask }));
      out = { ref, x: -pad / px, y: -(h - base) / px, w: w / px, h: h / px, advance: width / px };
    }
    this.rasters.set(key, out);
    return out;
  }

  /** Write the font programs, now that every glyph in use is known. */
  finish() {
    const { context } = this;
    for (const [name, { ref, ttf, used }] of this.fonts) {
      const gids = [...used.keys()].sort((a, b) => a - b);
      const base = `EDITOR+${name.replace(/-Regular$/, '')}`;
      const file = ttf.subset(gids);
      const fileRef = this.register(context.flateStream(file, { Length1: file.length }));
      const em = (v) => Math.round(v * 1000);
      const descriptor = this.register(
        context.obj({
          Type: 'FontDescriptor',
          FontName: base,
          Flags: (/Mono/.test(name) ? 1 : 0) | (/Serif/.test(name) ? 2 : 0) | 4 | (/Italic/.test(name) ? 64 : 0),
          FontBBox: ttf.bbox.map(em),
          ItalicAngle: /Italic/.test(name) ? -12 : 0,
          Ascent: em(ttf.ascent),
          Descent: em(ttf.descent),
          CapHeight: 700,
          StemV: /Bold/.test(name) ? 140 : 80,
          FontFile2: fileRef,
        }),
      );
      const child = this.register(
        context.obj({
          Type: 'Font',
          Subtype: 'CIDFontType2',
          BaseFont: base,
          CIDSystemInfo: { Registry: PDFHexString.fromText('Adobe'), Ordering: PDFHexString.fromText('Identity'), Supplement: 0 },
          FontDescriptor: descriptor,
          DW: 1000,
          W: gids.flatMap((g) => [g, [em(ttf.advance(g))]]),
          CIDToGIDMap: 'Identity',
        }),
      );
      const pairs = [...used].map(([gid, cp]) => {
        const text = String.fromCodePoint(cp);
        return `<${hex4(gid)}> <${Array.from({ length: text.length }, (_, i) => hex4(text.charCodeAt(i))).join('')}>`;
      });
      const blocks = [];
      for (let i = 0; i < pairs.length; i += 100) {
        const part = pairs.slice(i, i + 100);
        blocks.push(`${part.length} beginbfchar\n${part.join('\n')}\nendbfchar`);
      }
      const cmap = `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
${blocks.join('\n')}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
      const toUnicode = this.register(context.flateStream(cmap));
      context.assign(
        ref,
        context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: base, Encoding: 'Identity-H', DescendantFonts: [child], ToUnicode: toUnicode }),
      );
    }
  }

  /** Forget everything this embedder added, so the document can be reused for the next preview. */
  dispose() {
    for (const ref of this.refs) this.context.delete(ref);
  }
}

