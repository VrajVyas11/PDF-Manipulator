// Tokenizer for PDF content streams. Works on raw bytes and reports the byte range of every
// operator, because the composer copies everything it does not edit verbatim.

const WS = new Uint8Array(256);
[0, 9, 10, 12, 13, 32].forEach((c) => (WS[c] = 1));
const DELIM = new Uint8Array(256);
[40, 41, 60, 62, 91, 93, 123, 125, 47, 37].forEach((c) => (DELIM[c] = 1));

const HEX = new Int8Array(256).fill(-1);
for (let i = 0; i < 10; i++) HEX[48 + i] = i;
for (let i = 0; i < 6; i++) HEX[65 + i] = HEX[97 + i] = 10 + i;

/** A name operand. Kept distinct from strings so `/Foo` and `(Foo)` never get mixed up. */
export class Name {
  constructor(value) {
    this.value = value;
  }
}

const EOF = Symbol('eof');
const ARRAY_END = Symbol(']');
const DICT_END = Symbol('>>');

class Op {
  constructor(name) {
    this.name = name;
  }
}

const opCache = new Map();
const operator = (name) => {
  let op = opCache.get(name);
  if (!op) opCache.set(name, (op = new Op(name)));
  return op;
};

const ascii = (bytes, start, end) => {
  let out = '';
  for (let i = start; i < end; i++) out += String.fromCharCode(bytes[i]);
  return out;
};

export class ContentLexer {
  constructor(bytes) {
    this.bytes = bytes;
    this.pos = 0;
    this.operands = [];
    this.start = 0;
    this.end = 0;
  }

  /** Advance to the next operator. Returns its name, or null at the end of the stream. */
  next() {
    const operands = (this.operands = []);
    this.skipSpace();
    this.start = this.pos;
    for (;;) {
      const token = this.read();
      if (token === EOF) return null;
      if (token instanceof Op) {
        if (token.name === 'BI') this.readInlineImage();
        this.end = this.pos;
        return token.name;
      }
      if (token !== ARRAY_END && token !== DICT_END) operands.push(token);
      if (operands.length > 512) operands.shift();
    }
  }

  skipSpace() {
    const b = this.bytes;
    let p = this.pos;
    for (;;) {
      while (p < b.length && WS[b[p]]) p++;
      if (b[p] !== 37) break;
      while (p < b.length && b[p] !== 10 && b[p] !== 13) p++;
    }
    this.pos = p;
  }

  read() {
    this.skipSpace();
    const b = this.bytes;
    const p = this.pos;
    if (p >= b.length) return EOF;
    const c = b[p];
    if ((c >= 48 && c <= 57) || c === 45 || c === 43 || c === 46) return this.readNumber();
    switch (c) {
      case 47:
        return this.readName();
      case 40:
        return this.readString();
      case 60:
        if (b[p + 1] === 60) {
          this.pos = p + 2;
          return this.readDict();
        }
        return this.readHex();
      case 62:
        this.pos = p + (b[p + 1] === 62 ? 2 : 1);
        return DICT_END;
      case 91:
        this.pos = p + 1;
        return this.readArray();
      case 93:
        this.pos = p + 1;
        return ARRAY_END;
      case 41:
      case 123:
      case 125:
        this.pos = p + 1;
        return this.read();
    }
    let e = p + 1;
    while (e < b.length && !WS[b[e]] && !DELIM[b[e]]) e++;
    this.pos = e;
    const word = ascii(b, p, e);
    if (word === 'true') return true;
    if (word === 'false') return false;
    if (word === 'null') return null;
    return operator(word);
  }

  readNumber() {
    const b = this.bytes;
    let p = this.pos;
    let sign = 1;
    while (b[p] === 45 || b[p] === 43) {
      if (b[p] === 45) sign = -1;
      p++;
    }
    let value = 0;
    while (b[p] >= 48 && b[p] <= 57) value = value * 10 + b[p++] - 48;
    if (b[p] === 46) {
      p++;
      let scale = 0.1;
      while ((b[p] >= 48 && b[p] <= 57) || b[p] === 45) {
        if (b[p] === 45) {
          // "0.00-35" appears in the wild; viewers ignore everything from the stray minus on.
          while (p < b.length && !WS[b[p]] && !DELIM[b[p]]) p++;
          break;
        }
        value += (b[p++] - 48) * scale;
        scale /= 10;
      }
    }
    if (p === this.pos) p++;
    this.pos = p;
    return sign * value;
  }

  readName() {
    const b = this.bytes;
    let p = this.pos + 1;
    let out = '';
    while (p < b.length && !WS[b[p]] && !DELIM[b[p]]) {
      if (b[p] === 35 && HEX[b[p + 1]] >= 0 && HEX[b[p + 2]] >= 0) {
        out += String.fromCharCode(HEX[b[p + 1]] * 16 + HEX[b[p + 2]]);
        p += 3;
      } else out += String.fromCharCode(b[p++]);
    }
    this.pos = p;
    return new Name(out);
  }

  readString() {
    const b = this.bytes;
    let p = this.pos + 1;
    let depth = 1;
    const out = [];
    while (p < b.length) {
      let c = b[p++];
      if (c === 41 && --depth === 0) break;
      if (c === 40) depth++;
      if (c === 13) {
        if (b[p] === 10) p++;
        c = 10;
      } else if (c === 92) {
        c = b[p++];
        if (c >= 48 && c <= 55) {
          let oct = c - 48;
          for (let i = 0; i < 2 && b[p] >= 48 && b[p] <= 55; i++) oct = oct * 8 + b[p++] - 48;
          c = oct & 255;
        } else if (c === 110) c = 10;
        else if (c === 114) c = 13;
        else if (c === 116) c = 9;
        else if (c === 98) c = 8;
        else if (c === 102) c = 12;
        else if (c === 13) {
          if (b[p] === 10) p++;
          continue;
        } else if (c === 10) continue;
      }
      out.push(c);
    }
    this.pos = p;
    return Uint8Array.from(out);
  }

  readHex() {
    const b = this.bytes;
    let p = this.pos + 1;
    const out = [];
    let hi = -1;
    while (p < b.length && b[p] !== 62) {
      const v = HEX[b[p++]];
      if (v < 0) continue;
      if (hi < 0) hi = v;
      else {
        out.push(hi * 16 + v);
        hi = -1;
      }
    }
    if (hi >= 0) out.push(hi * 16);
    this.pos = p + 1;
    return Uint8Array.from(out);
  }

  readArray() {
    const out = [];
    for (;;) {
      const before = this.pos;
      const token = this.read();
      if (token === EOF || token === ARRAY_END) return out;
      if (token instanceof Op) {
        // An operator inside an array means the closing bracket is missing.
        this.pos = before;
        return out;
      }
      if (token !== DICT_END) out.push(token);
    }
  }

  readDict() {
    const out = {};
    for (;;) {
      const before = this.pos;
      const key = this.read();
      if (key === EOF || key === DICT_END) return out;
      if (key instanceof Op) {
        this.pos = before;
        return out;
      }
      if (!(key instanceof Name)) continue;
      const value = this.read();
      if (value === EOF || value === DICT_END) return out;
      out[key.value] = value;
    }
  }

  readInlineImage() {
    const b = this.bytes;
    const dict = {};
    for (;;) {
      const key = this.read();
      if (key === EOF) return;
      if (key instanceof Op) {
        if (key.name === 'ID') break;
        continue;
      }
      if (!(key instanceof Name)) continue;
      dict[key.value] = this.read();
    }
    let p = this.pos + 1;
    const w = dict.W ?? dict.Width;
    const h = dict.H ?? dict.Height;
    if (!(dict.F ?? dict.Filter) && w && h) {
      const cs = dict.CS ?? dict.ColorSpace;
      const comps = { G: 1, DeviceGray: 1, RGB: 3, DeviceRGB: 3, CMYK: 4, DeviceCMYK: 4 }[cs?.value] ?? 1;
      const bits = (dict.IM ?? dict.ImageMask) ? 1 : (dict.BPC ?? dict.BitsPerComponent ?? 8);
      p += Math.ceil((w * comps * bits) / 8) * h;
    }
    for (; p < b.length; p++) {
      if (b[p] !== 69 || b[p + 1] !== 73 || !WS[b[p - 1]]) continue;
      if (p + 2 < b.length && !WS[b[p + 2]]) continue;
      // Compressed data can contain " EI " by chance, so require readable content after it.
      let ok = true;
      for (let i = p + 2; i < Math.min(p + 14, b.length); i++) {
        if (b[i] > 126 || (b[i] < 32 && !WS[b[i]])) {
          ok = false;
          break;
        }
      }
      if (ok) break;
    }
    this.pos = Math.min(b.length, p + 2);
  }
}

const encoder = new TextEncoder();
const toBytes = (text) => encoder.encode(text);

export const concatBytes = (chunks) => {
  const parts = chunks.map((c) => (typeof c === 'string' ? toBytes(c) : c));
  const out = new Uint8Array(parts.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

export const num = (n) => {
  if (!Number.isFinite(n)) return '0';
  const s = n.toFixed(Math.abs(n) < 1 ? 9 : 5).replace(/\.?0+$/, '');
  return s === '-0' || s === '' ? '0' : s;
};

export const matrixOp = (m) => m.map(num).join(' ');

export const hexString = (bytes) => {
  let out = '<';
  for (const b of bytes) out += (b < 16 ? '0' : '') + b.toString(16);
  return out + '>';
};

/** Write a parsed operand back out. */
export const serialize = (value) => {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') return num(value);
  if (typeof value === 'boolean') return String(value);
  if (value instanceof Name) return nameToken(value.value);
  if (value instanceof Uint8Array) return hexString(value);
  if (Array.isArray(value)) return `[${value.map(serialize).join(' ')}]`;
  return `<<${Object.entries(value).map(([k, v]) => `${nameToken(k)} ${serialize(v)}`).join(' ')}>>`;
};

export const nameToken = (name) =>
  '/' +
  Array.from(name, (ch) => {
    const c = ch.charCodeAt(0);
    return c < 33 || c > 126 || DELIM[c] || c === 35 ? '#' + c.toString(16).padStart(2, '0') : ch;
  }).join('');
