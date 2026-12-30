// Decodes the fonts of a PDF: code to Unicode and width for reading, Unicode to code for writing.
import { Encodings, Font as StandardFont } from '@pdf-lib/standard-fonts';
import { glyphNameToUnicode } from './glyphlist';
import { ContentLexer, Name } from './lexer';
import { get, getDict, getName, getNumber, isArray, isDict, isStream, listOf, matrixOf, nameOf, numbersOf, streamBytes } from './objects';
import { CffFont } from './cff';
import { TrueTypeFont, cffToWebFont } from './ttf';
import { PDFName, PDFNumber } from 'pdf-lib';

const singleByteTable = (label) => {
  const decoder = new TextDecoder(label);
  return Array.from({ length: 256 }, (_, c) => (c < 32 ? '' : decoder.decode(Uint8Array.of(c))));
};

const WIN = singleByteTable('windows-1252');
WIN[0xad] = '-';
WIN[0xa0] = ' ';
const MAC = singleByteTable('macintosh');
MAC[0xca] = ' ';

const STANDARD = WIN.map((ch, c) => (c < 127 ? ch : ''));
STANDARD[0x27] = '\u2019';
STANDARD[0x60] = '\u2018';
Object.entries({
  161: '¡¢£⁄¥ƒ§¤\'“«‹›ﬁﬂ',
  177: '–†‡·',
  182: '¶•‚„”»…‰',
  191: '¿',
  193: '`´ˆ˜¯˘˙¨',
  202: '˚¸',
  205: '˝˛ˇ—',
  225: 'Æ',
  227: 'ª',
  232: 'ŁØŒº',
  241: 'æ',
  245: 'ı',
  248: 'łøœß',
}).forEach(([start, chars]) => Array.from(chars).forEach((ch, i) => (STANDARD[+start + i] = ch)));

/** Glyph names of the characters in the standard Latin encodings. */
const UNICODE_NAMES = new Map(
  Encodings.WinAnsi.supportedCodePoints.map((cp) => [String.fromCodePoint(+cp), Encodings.WinAnsi.encodeUnicodeCodePoint(+cp).name]),
);

const LIGATURES = { ﬀ: 'ff', ﬁ: 'fi', ﬂ: 'fl', ﬃ: 'ffi', ﬄ: 'ffl', ﬅ: 'st', ﬆ: 'st' };
const readable = (text) =>
  text ? text.replace(/[ﬀ-ﬆ]/g, (c) => LIGATURES[c]).replace(/\u00a0/g, ' ').replace(/[\u0000-\u001f\u00ad\ufffe\uffff]/g, '') : '';

const STANDARD_FACES = {
  Helvetica: 'Helvetica',
  Arial: 'Helvetica',
  ArialMT: 'Helvetica',
  Courier: 'Courier',
  CourierNew: 'Courier',
  CourierNewPSMT: 'Courier',
  Times: 'Times',
  TimesNewRoman: 'Times',
  TimesNewRomanPSMT: 'Times',
  TimesNewRomanPS: 'Times',
  Symbol: 'Symbol',
  ZapfDingbats: 'ZapfDingbats',
};

const standardFace = (name, bold, italic) => {
  const family = STANDARD_FACES[name.split(/[-,]/)[0].replace(/\s/g, '')];
  if (!family) return null;
  if (family === 'Symbol' || family === 'ZapfDingbats') return family;
  const slant = family === 'Times' ? 'Italic' : 'Oblique';
  const style = (bold ? 'Bold' : '') + (italic ? slant : '');
  return family + (style ? `-${style}` : family === 'Times' ? '-Roman' : '');
};

const standardCache = new Map();
const loadStandard = (face) => {
  if (!standardCache.has(face)) standardCache.set(face, StandardFont.load(face));
  return standardCache.get(face);
};

const standardWidth = (face, ch) => {
  const encoding = face === 'Symbol' ? Encodings.Symbol : face === 'ZapfDingbats' ? Encodings.ZapfDingbats : Encodings.WinAnsi;
  const cp = ch.codePointAt(0);
  if (!encoding.canEncodeUnicodeCodePoint(cp)) return undefined;
  const w = loadStandard(face).getWidthOfGlyph(encoding.encodeUnicodeCodePoint(cp).name);
  return w === undefined ? undefined : w / 1000;
};

const builtinTable = (face) => {
  const encoding = face === 'Symbol' ? Encodings.Symbol : Encodings.ZapfDingbats;
  const out = new Array(256).fill('');
  for (const cp of encoding.supportedCodePoints.map(Number)) out[encoding.encodeUnicodeCodePoint(cp).code] = String.fromCodePoint(cp);
  return out;
};

const bytesToInt = (bytes) => bytes.reduce((n, b) => n * 256 + b, 0);

const utf16 = (bytes) => {
  if (bytes.length === 1) return String.fromCharCode(bytes[0]);
  let out = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) out += String.fromCharCode(bytes[i] * 256 + bytes[i + 1]);
  return out;
};

const bump = (bytes, by) => {
  const out = bytes.slice();
  for (let i = out.length - 1; i >= 0 && by; i--) {
    const v = out[i] + by;
    out[i] = v & 255;
    by = v >> 8;
  }
  return out;
};

/** Parse a CMap. Handles both ToUnicode maps and embedded code to CID maps. */
const parseCMap = (bytes) => {
  const lexer = new ContentLexer(bytes);
  const map = { uni: new Map(), cid: new Map(), ranges: [], spaces: [], vertical: false };
  for (let op = lexer.next(); op !== null; op = lexer.next()) {
    const a = lexer.operands;
    if (op === 'endcodespacerange') {
      for (let i = 0; i + 1 < a.length; i += 2) {
        if (a[i] instanceof Uint8Array) map.spaces.push({ size: a[i].length, lo: a[i], hi: a[i + 1] });
      }
    } else if (op === 'endbfchar') {
      for (let i = 0; i + 1 < a.length; i += 2) {
        if (!(a[i] instanceof Uint8Array)) continue;
        const to = a[i + 1];
        map.uni.set(bytesToInt(a[i]), to instanceof Name ? glyphNameToUnicode(to.value) : to instanceof Uint8Array ? utf16(to) : '');
      }
    } else if (op === 'endbfrange') {
      for (let i = 0; i + 2 < a.length; i += 3) {
        if (!(a[i] instanceof Uint8Array)) continue;
        const lo = bytesToInt(a[i]);
        const hi = Math.min(bytesToInt(a[i + 1]), lo + 0xffff);
        const to = a[i + 2];
        for (let c = lo; c <= hi; c++) {
          const target = Array.isArray(to) ? to[c - lo] : to;
          if (target instanceof Uint8Array) map.uni.set(c, utf16(Array.isArray(to) ? target : bump(target, c - lo)));
        }
      }
    } else if (op === 'endcidchar') {
      for (let i = 0; i + 1 < a.length; i += 2) map.cid.set(bytesToInt(a[i]), a[i + 1]);
    } else if (op === 'endcidrange') {
      for (let i = 0; i + 2 < a.length; i += 3) map.ranges.push([bytesToInt(a[i]), bytesToInt(a[i + 1]), a[i + 2]]);
    } else if (op === 'def' && a.length >= 2 && a[a.length - 2]?.value === 'WMode') {
      map.vertical = a[a.length - 1] === 1;
    }
  }
  return map;
};

const FONT_NAME_HINTS = {
  serif: /times|serif(?!.*sans)|roman|georgia|garamond|cambria|palatino|bookman|century|minion|caslon|baskerville|didot|bodoni|cmr|cmb|cmti|sfrm|nimbusrom|libertine|charter|playfair|merriweather|lora/i,
  mono: /courier|mono|consol|menlo|typewriter|cmtt|sftt|fixed|inconsolata|source\s*code/i,
  carlito: /calibri|carlito/i,
};

const describe = (dict, descriptor, type) => {
  const raw = getName(dict, 'BaseFont') || getName(descriptor, 'FontName') || (type === 'Type3' ? 'Type 3' : 'Unknown');
  const subset = /^[A-Z]{6}\+/.test(raw);
  const name = raw.replace(/^[A-Z]{6}\+/, '');
  const flags = getNumber(descriptor, 'Flags', 0);
  const weight = getNumber(descriptor, 'FontWeight', 400);
  const bold = /bold|black|heavy|semibold|demi|cmbx|sfbx/i.test(name) || weight >= 600 || !!(flags & 0x40000);
  const italic = /ital|obli|cmti|sfti/i.test(name) || getNumber(descriptor, 'ItalicAngle', 0) !== 0 || !!(flags & 0x40);
  const mono = FONT_NAME_HINTS.mono.test(name) || !!(flags & 1);
  const serif = !/sans|arial|helvet|calibri|verdana|roboto|lato|inter|segoe/i.test(name) && (FONT_NAME_HINTS.serif.test(name) || !!(flags & 2));
  const family = FONT_NAME_HINTS.carlito.test(name) ? 'Carlito' : mono ? 'LiberationMono' : serif ? 'LiberationSerif' : 'LiberationSans';
  return { name, subset, flags, bold, italic, family };
};

/** Common part of all fonts: writing text back in the font's own encoding. */
class BaseFont {
  constructor(info) {
    Object.assign(this, info);
    this.used = new Set();
  }

  get reverse() {
    if (this._reverse) return this._reverse;
    const out = new Map();
    for (const { code, size, uni } of this.codes()) {
      if (!uni || !this.isUsable(code, uni)) continue;
      const known = out.get(uni);
      if (!known || (!this.used.has(known.code) && this.used.has(code))) out.set(uni, { code, size });
    }
    this._maxKey = Math.max(1, ...[...out.keys()].map((k) => k.length));
    return (this._reverse = out);
  }

  /**
   * Encode text with this font. Returns [{ bytes, width, text }] with one entry per glyph, or null if the
   * font has no glyph for some character. A missing space becomes a plain advance.
   */
  encode(text) {
    if (this.vertical) return null;
    const map = this.reverse;
    const out = [];
    for (let i = 0; i < text.length; ) {
      let hit = null;
      let length = Math.min(this._maxKey, text.length - i);
      const first = text.codePointAt(i) > 0xffff ? 2 : 1;
      if (map.has(text.slice(i, i + first))) length = first;
      for (; length > 0 && !hit; length--) {
        const entry = map.get(text.slice(i, i + length));
        if (entry) hit = { entry, length };
      }
      if (hit) {
        const { code, size } = hit.entry;
        const bytes = size === 1 ? [code] : [(code >> 8) & 255, code & 255];
        out.push({ bytes, width: this.width(code), text: text.slice(i, i + hit.length) });
        i += hit.length;
      } else if (text[i] === ' ') {
        out.push({ bytes: null, width: this.spaceWidth, text: ' ' });
        i++;
      } else return null;
    }
    return out;
  }

  get spaceWidth() {
    const entry = this.reverse.get(' ');
    const w = entry ? this.width(entry.code) : 0;
    return w > 0.05 ? w : this.family === 'LiberationMono' ? 0.6 : 0.26;
  }
}

class SimpleFont extends BaseFont {
  constructor(dict, type) {
    const descriptor = getDict(dict, 'FontDescriptor');
    super(describe(dict, descriptor, type));
    this.type = type;
    this.descriptor = descriptor;
    this.toUnicode = readToUnicode(dict);
    this.program = readTrueType(descriptor);
    this.cff = readCff(descriptor);
    this.embedded = type === 'Type3' || hasProgram(descriptor);
    this.face = this.embedded ? null : standardFace(this.name, this.bold, this.italic);
    this.table = this.readEncoding(dict);
    this.first = getNumber(dict, 'FirstChar', 0);
    this.widths = numbersOf(get(dict, 'Widths'));
    this.missing = getNumber(descriptor, 'MissingWidth', 0);
    this.widthScale = type === 'Type3' ? Math.abs(matrixOf(get(dict, 'FontMatrix'))[0]) || 0.001 : 0.001;
    Object.assign(this, metrics(this, dict));
  }

  readEncoding(dict) {
    const encoding = get(dict, 'Encoding');
    const byName = { WinAnsiEncoding: WIN, MacRomanEncoding: MAC, StandardEncoding: STANDARD };
    const symbolic = !!(this.flags & 4) && !(this.flags & 32);
    const face = this.face || standardFace(this.name, false, false);
    let base = byName[nameOf(encoding)] || byName[getName(encoding, 'BaseEncoding')];
    this.explicit = !!base || isDict(encoding);
    if (!base) {
      if (face === 'Symbol' || face === 'ZapfDingbats') base = builtinTable(face);
      else if (this.embedded) base = this.builtin() || (this.type === 'TrueType' && !symbolic ? WIN : STANDARD);
      else base = this.type === 'TrueType' ? WIN : STANDARD;
    }
    const table = base.slice();
    this.names = [];
    if (isDict(encoding)) {
      let code = 0;
      for (const item of listOf(get(encoding, 'Differences'))) {
        if (item instanceof PDFNumber) code = item.asNumber();
        else if (item instanceof PDFName) {
          const name = item.decodeText();
          this.names[code] = name;
          table[code] = name === '.notdef' ? '' : glyphNameToUnicode(name) || table[code] || '';
          code++;
        }
      }
    }
    return table;
  }

  /** The encoding inside the font program itself, for fonts whose dictionary does not state one. */
  builtin() {
    if (this.program) {
      const unicode = this.program.unicodeMap;
      const symbol = this.program.findCmap(3, 0) || this.program.findCmap(1, 0);
      if (!symbol || !unicode.size) return null;
      const byGid = new Map([...unicode].map(([cp, gid]) => [gid, cp]));
      return Array.from({ length: 256 }, (_, c) => {
        const gid = symbol.get(c) || symbol.get(0xf000 + c);
        const cp = gid && byGid.get(gid);
        return cp && (cp < 0xe000 || cp > 0xf8ff) ? String.fromCodePoint(cp) : MAC[c];
      });
    }
    if (this.cff && !this.cff.cid) {
      const { encoding } = this.cff;
      return encoding && Array.from({ length: 256 }, (_, c) => (encoding[c] ? glyphNameToUnicode(encoding[c]) : ''));
    }
    const file = get(this.descriptor, 'FontFile');
    if (!isStream(file)) return null;
    try {
      const bytes = streamBytes(file);
      const clear = new TextDecoder('latin1').decode(bytes.subarray(0, getNumber(file, 'Length1', 8192)));
      const out = new Array(256).fill('');
      let found = false;
      for (const m of clear.matchAll(/dup\s+(\d+)\s*\/([^\s/]+)\s+put/g)) {
        out[+m[1]] = glyphNameToUnicode(m[2]);
        found = true;
      }
      return found ? out : null;
    } catch {
      return null;
    }
  }

  glyphName(code) {
    return this.names[code] || this.cff?.encoding?.[code] || UNICODE_NAMES.get(this.table[code]);
  }

  gidOf(code) {
    const font = this.program;
    if (!font) return this.cff?.byName.get(this.glyphName(code)) || 0;
    const symbol = font.findCmap(3, 0);
    const mac = font.findCmap(1, 0);
    const uni = font.findCmap(3, 1);
    if (this.explicit && uni && !(this.flags & 4)) {
      const ch = this.names[code] ? glyphNameToUnicode(this.names[code]) : this.table[code];
      const gid = ch && uni.get(ch.codePointAt(0));
      if (gid) return gid;
    }
    return symbol?.get(0xf000 + code) || symbol?.get(code) || mac?.get(code) || (this.table[code] && uni?.get(this.table[code].codePointAt(0))) || 0;
  }

  unicode(code) {
    const mapped = this.toUnicode?.uni.get(code);
    if (mapped && mapped !== '\u0000' && mapped !== '\ufffd') return readable(mapped);
    return readable(this.table[code] || '');
  }

  width(code) {
    const w = this.widths[code - this.first];
    if (code >= this.first && w !== undefined) return w * this.widthScale;
    if (this.face) return standardWidth(this.face, this.table[code] || ' ') ?? 0.5;
    if (this.widths.length || this.embedded) return this.missing * this.widthScale;
    return 0.5;
  }

  *codes() {
    for (let code = 0; code < 256; code++) yield { code, size: 1, uni: this.unicode(code) };
  }

  isUsable(code, uni) {
    if (this.used.has(code)) return true;
    if (!this.embedded) return !!this.face || this.width(code) > 0;
    if (this.width(code) <= 0) return false;
    if (this.type === 'Type3') return !!this.names[code];
    if (this.program) return uni === ' ' || this.program.hasOutline(this.gidOf(code));
    if (this.cff?.byName.size) {
      const name = this.glyphName(code);
      if (name) return this.cff.byName.has(name);
    }
    if (!this.subset) return true;
    return !!this.toUnicode?.uni.has(code) || !!this.names[code];
  }

  decode(bytes) {
    const out = [];
    for (const code of bytes) {
      this.used.add(code);
      out.push({ code, size: 1, uni: this.unicode(code), width: this.width(code) });
    }
    return out;
  }
}

const LEGACY_CMAPS = [
  [/^(GBK?|GBpc|GBKp|GBK2K)-/, 'gb18030'],
  [/^(B5|ETen|HKscs|ETenms)/, 'big5'],
  [/^(90ms|90pv|90msp|83pv|Add|Ext)-?/, 'shift_jis'],
  [/^EUC-/, 'euc-jp'],
  [/^KSC/, 'euc-kr'],
];

class CidFont extends BaseFont {
  constructor(dict) {
    const child = listOf(get(dict, 'DescendantFonts'))[0];
    const descriptor = getDict(child, 'FontDescriptor');
    super(describe(dict, descriptor, 'Type0'));
    this.type = 'Type0';
    this.descriptor = descriptor;
    this.embedded = hasProgram(descriptor);
    this.toUnicode = readToUnicode(dict);
    this.program = readTrueType(descriptor);
    this.cff = readCff(descriptor);
    const encoding = get(dict, 'Encoding');
    const name = nameOf(encoding) || getName(encoding, 'CMapName') || '';
    this.vertical = /-V$/.test(name);
    if (isStream(encoding)) {
      this.cmap = parseCMap(streamBytes(encoding));
      this.vertical ||= this.cmap.vertical;
    } else if (/UCS2|UTF16/.test(name)) this.direct = true;
    else if (!/^Identity/.test(name)) {
      const legacy = LEGACY_CMAPS.find(([re]) => re.test(name));
      if (legacy) this.legacy = new TextDecoder(legacy[1]);
    }
    this.defaultWidth = getNumber(child, 'DW', 1000) / 1000;
    this.cidWidths = readCidWidths(get(child, 'W'));
    const gidMap = get(child, 'CIDToGIDMap');
    if (isStream(gidMap)) this.gidMap = streamBytes(gidMap);
    Object.assign(this, metrics(this, child));
  }

  sizeAt(bytes, i) {
    if (this.legacy) return bytes[i] >= 0x81 && i + 1 < bytes.length ? 2 : 1;
    const spaces = this.cmap?.spaces;
    if (spaces?.length) {
      for (const s of spaces) {
        if (i + s.size <= bytes.length && s.lo.every((lo, k) => bytes[i + k] >= lo && bytes[i + k] <= s.hi[k])) return s.size;
      }
      return Math.min(...spaces.map((s) => s.size));
    }
    return 2;
  }

  cidOf(code) {
    if (!this.cmap) return code;
    const direct = this.cmap.cid.get(code);
    if (direct !== undefined) return direct;
    const range = this.cmap.ranges.find((r) => code >= r[0] && code <= r[1]);
    return range ? range[2] + code - range[0] : code;
  }

  gidOf(code) {
    const cid = this.cidOf(code);
    if (this.cff?.byCid) return this.cff.byCid.get(cid) || 0;
    return this.gidMap ? (this.gidMap[cid * 2] << 8) | this.gidMap[cid * 2 + 1] : cid;
  }

  unicode(code, size = 2) {
    const mapped = this.toUnicode?.uni.get(code);
    if (mapped && mapped !== '\u0000' && mapped !== '\ufffd') return readable(mapped);
    if (this.direct) return readable(String.fromCharCode(code));
    if (this.legacy) return readable(this.legacy.decode(size === 1 ? Uint8Array.of(code) : Uint8Array.of(code >> 8, code & 255)));
    if (this.program && this.program.unicodeMap.size) {
      this._byGid ||= new Map([...this.program.unicodeMap].map(([cp, gid]) => [gid, cp]));
      const cp = this._byGid.get(this.gidOf(code));
      if (cp) return readable(String.fromCodePoint(cp));
    }
    return '';
  }

  width(code) {
    if (this.legacy && code < 256) return this.cidWidths.get(code) ?? 0.5;
    return this.cidWidths.get(this.cidOf(code)) ?? this.defaultWidth;
  }

  *codes() {
    const size = this.cmap?.spaces[0]?.size ?? 2;
    if (size > 2 || this.legacy) return;
    const seen = new Set();
    for (const code of [...this.used, ...(this.toUnicode?.uni.keys() || [])]) {
      if (seen.has(code)) continue;
      seen.add(code);
      yield { code, size, uni: this.unicode(code, size) };
    }
  }

  isUsable(code, uni) {
    if (this.used.has(code) || !this.embedded || uni === ' ') return true;
    return this.program?.tables.glyf ? this.program.hasOutline(this.gidOf(code)) : true;
  }

  decode(bytes) {
    const out = [];
    for (let i = 0; i < bytes.length; ) {
      const size = this.sizeAt(bytes, i);
      const code = bytesToInt(Array.from(bytes.subarray(i, i + size)));
      this.used.add(code);
      out.push({ code, size, uni: this.unicode(code, size), width: this.width(code) });
      i += size;
    }
    return out;
  }
}

const hasProgram = (descriptor) => ['FontFile', 'FontFile2', 'FontFile3'].some((k) => isStream(get(descriptor, k)));

const readTrueType = (descriptor) => {
  const file = get(descriptor, 'FontFile2');
  if (!isStream(file)) return null;
  try {
    return new TrueTypeFont(streamBytes(file));
  } catch {
    return null;
  }
};

const readCff = (descriptor) => {
  const file = get(descriptor, 'FontFile3');
  if (!isStream(file) || getName(file, 'Subtype') === 'OpenType') return null;
  try {
    return new CffFont(streamBytes(file));
  } catch {
    return null;
  }
};

const readToUnicode = (dict) => {
  const stream = get(dict, 'ToUnicode');
  if (!isStream(stream)) return null;
  try {
    return parseCMap(streamBytes(stream));
  } catch {
    return null;
  }
};

const readCidWidths = (w) => {
  const out = new Map();
  const items = listOf(w);
  for (let i = 0; i < items.length; ) {
    const first = items[i]?.asNumber?.() ?? 0;
    if (isArray(items[i + 1])) {
      numbersOf(items[i + 1]).forEach((v, k) => out.set(first + k, v / 1000));
      i += 2;
    } else {
      const last = Math.min(items[i + 1]?.asNumber?.() ?? first, first + 0xffff);
      const v = (items[i + 2]?.asNumber?.() ?? 1000) / 1000;
      for (let c = first; c <= last; c++) out.set(c, v);
      i += 3;
    }
  }
  return out;
};

const metrics = (font, dict) => {
  if (font.type === 'Type3') {
    const m = matrixOf(get(dict, 'FontMatrix'));
    const box = numbersOf(get(dict, 'FontBBox'));
    const ys = [box[1] * m[3], box[3] * m[3]];
    const top = Math.max(...ys);
    return top > 0.2 && top < 3 ? { ascent: top, descent: Math.min(...ys) } : { ascent: 0.8, descent: -0.2 };
  }
  let ascent = getNumber(font.descriptor, 'Ascent', 0) / 1000;
  let descent = getNumber(font.descriptor, 'Descent', 0) / 1000;
  if (descent > 0) descent = -descent;
  if (ascent < 0.4 || ascent > 1.4) ascent = 0.85;
  if (descent < -0.6 || descent > -0.05) descent = -0.22;
  return { ascent, descent };
};

export const loadFont = (dict) => {
  const type = getName(dict, 'Subtype');
  return type === 'Type0' ? new CidFont(dict) : new SimpleFont(dict, type || 'Type1');
};

/** The embedded font as a browser web font, or null when that is not possible. */
export const webFontFor = (font) => {
  if (!font.program && !font.cff) return null;
  const map = new Map();
  for (const [uni, { code }] of font.reverse) {
    if (Array.from(uni).length !== 1) continue;
    const gid = font.gidOf(code);
    if (gid) map.set(uni.codePointAt(0), gid);
  }
  if (map.size < 2) return null;
  if (font.program) return font.program.toWebFont(map);
  const advances = new Array(font.cff.numGlyphs).fill(0.5);
  for (const { code } of font.reverse.values()) {
    const gid = font.gidOf(code);
    if (gid < advances.length) advances[gid] = font.width(code);
  }
  return cffToWebFont(font.cff.bytes, map, advances, font);
};
