// Decides which font draws each CSS family. The page is laid out with the same files that go into
// the PDF, so the positions the browser reports are the positions we write.
import { TrueTypeFont } from '../pdf-engine/ttf';
import { faceName, faceUrl } from '../pdf-engine/layout';

/** Families whose widths equal those of a font we ship. */
const SAME_WIDTHS = {
  arial: 'LiberationSans',
  helvetica: 'LiberationSans',
  'helvetica neue': 'LiberationSans',
  'liberation sans': 'LiberationSans',
  arimo: 'LiberationSans',
  'times new roman': 'LiberationSerif',
  times: 'LiberationSerif',
  'liberation serif': 'LiberationSerif',
  tinos: 'LiberationSerif',
  'courier new': 'LiberationMono',
  courier: 'LiberationMono',
  'liberation mono': 'LiberationMono',
  cousine: 'LiberationMono',
  calibri: 'Carlito',
  carlito: 'Carlito',
  cambria: 'Caladea',
  caladea: 'Caladea',
  georgia: 'Gelasio',
  gelasio: 'Gelasio',
};

const GENERIC = {
  serif: 'LiberationSerif',
  'ui-serif': 'LiberationSerif',
  monospace: 'LiberationMono',
  'ui-monospace': 'LiberationMono',
  'sans-serif': 'LiberationSans',
  'ui-sans-serif': 'LiberationSans',
  'system-ui': 'LiberationSans',
  '-apple-system': 'LiberationSans',
};

const SERIF = /serif|roman|times|cambria|georgia|garamond|antiqua|palatino|baskerville|bookman|century|constantia|didot|bodoni|caslon|minion|sitka|charter|merriweather|playfair|lora|song|ming|mincho|batang/i;
const MONO = /mono|courier|consol|menlo|monaco|typewriter|terminal|fixed|code/i;
const HUMANIST = /aptos|candara|corbel|segoe|carlito|gill|lato|open sans|myriad/i;

const closest = (name) =>
  MONO.test(name) ? 'LiberationMono' : SERIF.test(name) && !/sans/i.test(name) ? 'LiberationSerif' : HUMANIST.test(name) ? 'Carlito' : 'LiberationSans';

const cssName = (family) => `pdf-${family}`;
const quote = (name) => `"${name.replace(/["\\]/g, '')}"`;

const loaded = new Map();

/** Load a shipped face for the browser and for the PDF writer. */
const loadFace = (family, bold, italic) => {
  const face = faceName(family, bold, italic);
  if (!loaded.has(face)) {
    loaded.set(
      face,
      (async () => {
        const response = await fetch(faceUrl(face));
        if (!response.ok) throw new Error(`The font ${face} could not be loaded.`);
        const buffer = await response.arrayBuffer();
        const font = new FontFace(cssName(family), buffer, { weight: bold ? '700' : '400', style: italic ? 'italic' : 'normal' });
        document.fonts.add(await font.load());
        return new TrueTypeFont(new Uint8Array(buffer));
      })().catch((error) => {
        loaded.delete(face);
        throw error;
      }),
    );
  }
  return loaded.get(face);
};

let probe;
const widthOf = (font) => {
  probe ||= document.createElement('canvas').getContext('2d');
  probe.font = font;
  return probe.measureText('mmMWli1@gQ&fjy').width;
};

const present = new Map();

/** Whether this browser can draw the family itself, from the system or from a web font. */
const isPresent = (name) => {
  if (!present.has(name)) {
    present.set(
      name,
      ['monospace', 'serif', 'sans-serif'].every((base) => widthOf(`72px ${quote(name)}, ${base}`) !== widthOf(`72px ${base}`)),
    );
  }
  return present.get(name);
};

const parseFamilies = (value) => [...value.matchAll(/"([^"]*)"|'([^']*)'|([^,]+)/g)].map((m) => (m[1] ?? m[2] ?? m[3]).trim()).filter(Boolean);

export class FontBook {
  constructor() {
    this.stacks = new Map();
    this.faces = new Map();
    this.keys = new Map();
    this.custom = new Map();
  }

  /**
   * Add a font that travels with the document. TrueType programs are embedded, others are drawn as outlines.
   * @param {string} family as the document names it
   */
  async addFont(family, bytes, { bold = false, italic = false } = {}) {
    const id = `Doc${[...family].map((c) => (/[a-z0-9]/i.test(c) ? c : '')).join('')}`;
    const font = new FontFace(cssName(id), bytes, { weight: bold ? '700' : '400', style: italic ? 'italic' : 'normal' });
    document.fonts.add(await font.load());
    let ttf = null;
    try {
      ttf = new TrueTypeFont(new Uint8Array(bytes));
      if (!ttf.tables.glyf) ttf = null;
    } catch {
      // The browser reads more formats than the embedder does.
    }
    if (ttf) this.faces.set(faceName(id, bold, italic), ttf);
    const entry = this.custom.get(family.toLowerCase()) || { id, fonts: [] };
    entry.fonts.push(font);
    this.custom.set(family.toLowerCase(), entry);
  }

  /** What draws a CSS font-family value: `{ css, family }`. `family` is empty for a font of this device. */
  resolve(value) {
    if (!this.stacks.has(value)) {
      const names = parseFamilies(value);
      let family = null;
      let local = null;
      for (const name of names) {
        const key = name.toLowerCase();
        if (key.startsWith('pdf-')) family = name.slice(4);
        else family = this.custom.get(key)?.id || SAME_WIDTHS[key] || GENERIC[key] || null;
        if (family) break;
        if (isPresent(name)) {
          local = name;
          break;
        }
      }
      if (!family && !local) family = closest(names[0] || '');
      const rest = names.map((n) => (GENERIC[n.toLowerCase()] ? n : quote(n)));
      const base = family ? [quote(cssName(family)), ...rest] : [quote(local), ...rest];
      this.stacks.set(value, { family, css: [...new Set([...base, 'sans-serif'])].join(', ') });
    }
    return this.stacks.get(value);
  }

  /** Load the shipped faces that `fonts` need: an iterable of `{ family, bold, italic }`. */
  async load(fonts) {
    const jobs = new Map();
    for (const { family, bold, italic } of fonts) {
      if (!family || family.startsWith('Doc')) continue;
      jobs.set(faceName(family, bold, italic), [family, bold, italic]);
    }
    await Promise.all([...jobs].map(async ([name, args]) => this.faces.set(name, await loadFace(...args))));
  }

  /** The font of an element: how to draw it and how to name it on a canvas. Cached per distinct style. */
  fontOf(cs) {
    const key = `${cs.fontStyle}|${cs.fontWeight}|${cs.fontFamily}`;
    if (!this.keys.has(key)) {
      const { family } = this.resolve(cs.fontFamily);
      const bold = +cs.fontWeight > 500;
      const italic = cs.fontStyle !== 'normal';
      const face = family && faceName(family, bold, italic);
      this.keys.set(key, {
        key,
        face,
        ttf: (face && this.faces.get(face)) || null,
        css: (px) => `${italic ? 'italic ' : ''}${cs.fontWeight} ${px}px ${cs.fontFamily}`,
        style: { fontFamily: cs.fontFamily, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle },
      });
    }
    return this.keys.get(key);
  }

  dispose() {
    for (const { fonts } of this.custom.values()) fonts.forEach((f) => document.fonts.delete(f));
  }
}
