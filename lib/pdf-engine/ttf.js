// Small TrueType reader, subsetter and cmap rebuilder. It covers the fonts the editor ships and
// the TrueType programs embedded in documents.

const TAG = (dv, o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));

export class TrueTypeFont {
  constructor(bytes) {
    this.bytes = bytes;
    const dv = (this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    let base = 0;
    if (TAG(dv, 0) === 'ttcf') base = dv.getUint32(12);
    this.tables = {};
    const count = dv.getUint16(base + 4);
    for (let i = 0; i < count; i++) {
      const o = base + 12 + i * 16;
      this.tables[TAG(dv, o)] = { offset: dv.getUint32(o + 8), length: dv.getUint32(o + 12) };
    }
    const { head, hhea, maxp, hmtx } = this.tables;
    if (!head || !maxp) throw new Error('Not a TrueType font');
    this.unitsPerEm = dv.getUint16(head.offset + 18) || 1000;
    this.longLoca = dv.getInt16(head.offset + 50) === 1;
    this.numGlyphs = dv.getUint16(maxp.offset + 4);
    this.ascent = hhea ? dv.getInt16(hhea.offset + 4) / this.unitsPerEm : 0.8;
    this.descent = hhea ? dv.getInt16(hhea.offset + 6) / this.unitsPerEm : -0.2;
    this.numHMetrics = hhea && hmtx ? dv.getUint16(hhea.offset + 34) : 0;
    this.bbox = [36, 38, 40, 42].map((o) => dv.getInt16(head.offset + o) / this.unitsPerEm);
  }

  /** Every cmap subtable as { platform, encoding, map: Map<code, gid> }. */
  get cmaps() {
    if (this._cmaps) return this._cmaps;
    const out = [];
    const table = this.tables.cmap;
    if (table) {
      const n = this.dv.getUint16(table.offset + 2);
      for (let i = 0; i < n; i++) {
        const o = table.offset + 4 + i * 8;
        try {
          const map = this.readCmap(table.offset + this.dv.getUint32(o + 4));
          if (map) out.push({ platform: this.dv.getUint16(o), encoding: this.dv.getUint16(o + 2), map });
        } catch {
          // A damaged subtable only costs us that subtable.
        }
      }
    }
    return (this._cmaps = out);
  }

  readCmap(o) {
    const { dv } = this;
    const map = new Map();
    const format = dv.getUint16(o);
    if (format === 0) {
      for (let c = 0; c < 256; c++) {
        const g = dv.getUint8(o + 6 + c);
        if (g) map.set(c, g);
      }
    } else if (format === 4) {
      const segs = dv.getUint16(o + 6) / 2;
      const ends = o + 14;
      const starts = ends + segs * 2 + 2;
      const deltas = starts + segs * 2;
      const ranges = deltas + segs * 2;
      for (let s = 0; s < segs; s++) {
        const end = dv.getUint16(ends + s * 2);
        const start = dv.getUint16(starts + s * 2);
        const delta = dv.getUint16(deltas + s * 2);
        const range = dv.getUint16(ranges + s * 2);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let g;
          if (!range) g = (c + delta) & 0xffff;
          else {
            const at = ranges + s * 2 + range + (c - start) * 2;
            if (at + 1 >= dv.byteLength) continue;
            g = dv.getUint16(at);
            if (g) g = (g + delta) & 0xffff;
          }
          if (g) map.set(c, g);
        }
      }
    } else if (format === 6) {
      const first = dv.getUint16(o + 6);
      const n = dv.getUint16(o + 8);
      for (let i = 0; i < n; i++) {
        const g = dv.getUint16(o + 10 + i * 2);
        if (g) map.set(first + i, g);
      }
    } else if (format === 12) {
      const n = dv.getUint32(o + 12);
      for (let i = 0; i < n; i++) {
        const at = o + 16 + i * 12;
        const start = dv.getUint32(at);
        const end = Math.min(dv.getUint32(at + 4), start + 0xffff);
        const gid = dv.getUint32(at + 8);
        for (let c = start; c <= end; c++) map.set(c, gid + c - start);
      }
    } else return null;
    return map;
  }

  findCmap(platform, encoding) {
    return this.cmaps.find((t) => t.platform === platform && t.encoding === encoding)?.map;
  }

  get unicodeMap() {
    if (!this._unicode) {
      this._unicode =
        this.findCmap(3, 10) ||
        this.findCmap(3, 1) ||
        this.cmaps.filter((t) => t.platform === 0).sort((a, b) => b.map.size - a.map.size)[0]?.map ||
        new Map();
    }
    return this._unicode;
  }

  glyphFor(codePoint) {
    return this.unicodeMap.get(codePoint) || 0;
  }

  /** Advance width in em units. */
  advance(gid) {
    if (!this.numHMetrics) return 0;
    const i = Math.min(gid, this.numHMetrics - 1);
    return this.dv.getUint16(this.tables.hmtx.offset + i * 4) / this.unitsPerEm;
  }

  glyphRange(gid) {
    const { loca, glyf } = this.tables;
    if (!loca || !glyf || gid >= this.numGlyphs) return null;
    const read = (i) =>
      this.longLoca ? this.dv.getUint32(loca.offset + i * 4) : this.dv.getUint16(loca.offset + i * 2) * 2;
    const start = read(gid);
    const end = read(gid + 1);
    return end > start && glyf.offset + end <= this.dv.byteLength ? [glyf.offset + start, glyf.offset + end] : null;
  }

  hasOutline(gid) {
    return !!this.glyphRange(gid);
  }

  /** Add the components that composite glyphs refer to. */
  closure(gids) {
    const all = new Set([0, ...gids]);
    const queue = [...all];
    while (queue.length) {
      const range = this.glyphRange(queue.pop());
      if (!range || this.dv.getInt16(range[0]) >= 0) continue;
      let p = range[0] + 10;
      for (;;) {
        const flags = this.dv.getUint16(p);
        const gid = this.dv.getUint16(p + 2);
        if (!all.has(gid)) {
          all.add(gid);
          queue.push(gid);
        }
        p += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
        if (!(flags & 0x20)) break;
      }
    }
    return all;
  }

  table(tag) {
    const t = this.tables[tag];
    return t && this.bytes.subarray(t.offset, t.offset + t.length);
  }

  /** A font file holding only the given glyphs. Glyph ids are unchanged. */
  subset(gids) {
    const keep = this.closure(gids);
    const loca = new Uint8Array((this.numGlyphs + 1) * 4);
    const ldv = new DataView(loca.buffer);
    const parts = [];
    let size = 0;
    for (let g = 0; g < this.numGlyphs; g++) {
      ldv.setUint32(g * 4, size);
      const range = keep.has(g) && this.glyphRange(g);
      if (!range) continue;
      const data = this.bytes.subarray(range[0], range[1]);
      parts.push([size, data]);
      size += (data.length + 3) & ~3;
    }
    ldv.setUint32(this.numGlyphs * 4, size);
    const glyf = new Uint8Array(size || 4);
    for (const [at, data] of parts) glyf.set(data, at);
    const head = this.table('head').slice();
    new DataView(head.buffer).setInt16(50, 1);

    const tables = { head, loca, glyf };
    for (const tag of ['cvt ', 'fpgm', 'prep', 'hhea', 'hmtx', 'maxp']) if (this.tables[tag]) tables[tag] = this.table(tag);
    return buildSfnt(tables);
  }

  /**
   * Rebuild an embedded font so a browser accepts it as a web font: same outlines, a fresh
   * Unicode cmap, and the tables that PDF producers strip.
   */
  toWebFont(unicodeToGid) {
    if (!this.tables.glyf || !this.tables.loca || !this.tables.hmtx) return null;
    const tables = nameTables(this, unicodeToGid);
    for (const tag of ['head', 'hhea', 'hmtx', 'maxp', 'loca', 'glyf', 'cvt ', 'fpgm', 'prep']) {
      if (this.tables[tag]) tables[tag] = this.table(tag);
    }
    return buildSfnt(tables);
  }
}

/** The tables PDF producers leave out and browsers insist on. */
const nameTables = (font, unicodeToGid) => {
  const post = new Uint8Array(32);
  new DataView(post.buffer).setUint32(0, 0x00030000);
  return { cmap: buildCmap(unicodeToGid), name: buildName('Embedded'), post, 'OS/2': buildOs2(font, unicodeToGid) };
};

/** Wrap a bare CFF program in an OpenType container. `advances` holds one em-relative width per glyph. */
export const cffToWebFont = (cff, unicodeToGid, advances, { ascent, descent }) => {
  const n = advances.length;
  const em = 1000;
  const head = new Uint8Array(54);
  const h = new DataView(head.buffer);
  h.setUint32(0, 0x00010000);
  h.setUint32(4, 0x00010000);
  h.setUint32(12, 0x5f0f3cf5);
  h.setUint16(16, 3);
  h.setUint16(18, em);
  h.setInt16(38, -200);
  h.setInt16(40, 1000);
  h.setInt16(42, 1000);
  h.setUint16(46, 8);
  h.setInt16(48, 2);
  const hhea = new Uint8Array(36);
  const e = new DataView(hhea.buffer);
  e.setUint32(0, 0x00010000);
  e.setInt16(4, ascent * em);
  e.setInt16(6, descent * em);
  e.setUint16(10, Math.max(...advances) * em);
  e.setInt16(18, 1);
  e.setUint16(34, n);
  const hmtx = new Uint8Array(n * 4);
  const x = new DataView(hmtx.buffer);
  advances.forEach((w, i) => x.setUint16(i * 4, Math.round(w * em)));
  const maxp = new Uint8Array(6);
  const m = new DataView(maxp.buffer);
  m.setUint32(0, 0x00005000);
  m.setUint16(4, n);
  const tables = nameTables({ unitsPerEm: em, ascent, descent }, unicodeToGid);
  return buildSfnt({ ...tables, head, hhea, hmtx, maxp, 'CFF ': cff }, 0x4f54544f);
};

const buildSfnt = (tables, version = 0x00010000) => {
  const tags = Object.keys(tables).sort();
  let offset = 12 + tags.length * 16;
  const size = tags.reduce((n, t) => n + ((tables[t].length + 3) & ~3), offset);
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  const pow = Math.floor(Math.log2(tags.length));
  dv.setUint32(0, version);
  dv.setUint16(4, tags.length);
  dv.setUint16(6, 16 << pow);
  dv.setUint16(8, pow);
  dv.setUint16(10, tags.length * 16 - (16 << pow));
  let headAt = 0;
  tags.forEach((tag, i) => {
    const data = tables[tag];
    out.set(data, offset);
    if (tag === 'head') {
      headAt = offset;
      dv.setUint32(offset + 8, 0);
    }
    const o = 12 + i * 16;
    for (let c = 0; c < 4; c++) dv.setUint8(o + c, tag.charCodeAt(c));
    dv.setUint32(o + 4, checksum(dv, offset, data.length));
    dv.setUint32(o + 8, offset);
    dv.setUint32(o + 12, data.length);
    offset += (data.length + 3) & ~3;
  });
  if (headAt) dv.setUint32(headAt + 8, (0xb1b0afba - checksum(dv, 0, size)) >>> 0);
  return out;
};

const checksum = (dv, offset, length) => {
  let sum = 0;
  const end = offset + ((length + 3) & ~3);
  for (let p = offset; p < end; p += 4) sum = (sum + dv.getUint32(p)) >>> 0;
  return sum;
};

const buildCmap = (map) => {
  const codes = [...map.keys()].filter((c) => c > 0 && c < 0xffff).sort((a, b) => a - b);
  const segs = [];
  for (const c of codes) {
    const g = map.get(c);
    const last = segs[segs.length - 1];
    if (last && c === last.end + 1 && g - c === last.delta) last.end = c;
    else segs.push({ start: c, end: c, delta: g - c });
  }
  segs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const n = segs.length;
  const out = new Uint8Array(12 + 16 + n * 8);
  const dv = new DataView(out.buffer);
  dv.setUint16(2, 1);
  dv.setUint16(4, 3);
  dv.setUint16(6, 1);
  dv.setUint32(8, 12);
  const pow = Math.floor(Math.log2(n));
  dv.setUint16(12, 4);
  dv.setUint16(14, 16 + n * 8);
  dv.setUint16(18, n * 2);
  dv.setUint16(20, 2 << pow);
  dv.setUint16(22, pow);
  dv.setUint16(24, n * 2 - (2 << pow));
  segs.forEach((s, i) => {
    dv.setUint16(26 + i * 2, s.end);
    dv.setUint16(28 + n * 2 + i * 2, s.start);
    dv.setUint16(28 + n * 4 + i * 2, s.delta & 0xffff);
  });
  return out;
};

const buildName = (family) => {
  const records = [
    [1, family],
    [2, 'Regular'],
    [3, family],
    [4, family],
    [5, 'Version 1.0'],
    [6, family],
  ];
  const size = 6 + records.length * 12 + records.reduce((n, r) => n + r[1].length * 2, 0);
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  dv.setUint16(2, records.length);
  dv.setUint16(4, 6 + records.length * 12);
  let at = 0;
  records.forEach(([id, text], i) => {
    const o = 6 + i * 12;
    [3, 1, 0x409, id, text.length * 2, at].forEach((v, k) => dv.setUint16(o + k * 2, v));
    for (let c = 0; c < text.length; c++) dv.setUint16(6 + records.length * 12 + at + c * 2, text.charCodeAt(c));
    at += text.length * 2;
  });
  return out;
};

const buildOs2 = (font, map) => {
  const out = new Uint8Array(96);
  const dv = new DataView(out.buffer);
  const em = font.unitsPerEm;
  const codes = [...map.keys()].filter((c) => c < 0xffff);
  dv.setUint16(0, 3);
  dv.setInt16(2, em / 2);
  dv.setUint16(4, 400);
  dv.setUint16(6, 5);
  dv.setUint16(62, 0x40);
  dv.setUint16(64, codes.length ? Math.min(...codes) : 32);
  dv.setUint16(66, codes.length ? Math.max(...codes) : 126);
  dv.setInt16(68, font.ascent * em);
  dv.setInt16(70, font.descent * em);
  dv.setUint16(74, Math.max(0, font.ascent * em));
  dv.setUint16(76, Math.max(0, -font.descent * em));
  dv.setUint32(78, 1);
  dv.setInt16(86, em / 2);
  dv.setInt16(88, em * 0.7);
  dv.setUint16(92, 32);
  return out;
};
