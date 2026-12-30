// Opens a .docx file and gives access to its parts. Names are compared without their namespace,
// because strict and transitional documents use different ones.
import JSZip from 'jszip';

export class WordFileError extends Error {}

const MAX_UNPACKED = 700 * 1024 * 1024;

export const attr = (el, name) => {
  if (!el) return null;
  for (const a of el.attributes) if (a.localName === name) return a.value;
  return null;
};

/** Drawing extensions this converter understands. Anything else uses the document's own fallback. */
const KNOWN = /^(wps|wpg|wpc|wp14|w14|w15|w16\w*|a14|pic14)$/;

/** Child elements, with alternatives resolved. */
export const kids = (el) => {
  if (!el) return [];
  const out = [];
  for (const c of el.children) {
    if (c.localName === 'AlternateContent') {
      const options = [...c.children];
      const pick = options.find((o) => o.localName === 'Choice' && (o.getAttribute('Requires') || '').split(/\s+/).every((r) => KNOWN.test(r))) || options.find((o) => o.localName === 'Fallback');
      out.push(...kids(pick));
    } else out.push(c);
  }
  return out;
};

export const kid = (el, name) => kids(el).find((c) => c.localName === name) || null;

/** Follow a path of names. */
export const dig = (el, ...names) => names.reduce((e, name) => kid(e, name), el);

export const find = (el, name) => (el ? el.getElementsByTagNameNS('*', name)[0] || null : null);

export const val = (el) => attr(el, 'val');

/** An on/off property: present means on, unless it says otherwise. */
export const isOn = (el) => !!el && !/^(0|false|off|none)$/.test(val(el) ?? '1');

const UNITS = { pt: 20, in: 1440, cm: 566.929, mm: 56.6929, pc: 240, pi: 240 };

/** A length in twentieths of a point, also when it is written with a unit. */
export const twips = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const m = /^(-?[\d.]+)([a-z]*)$/.exec(value);
  if (!m) return null;
  return parseFloat(m[1]) * (UNITS[m[2]] || 1);
};

export const px = (tw) => (tw || 0) / 15;
export const emuPx = (v) => (parseFloat(v) || 0) / 9525;

const resolve = (base, target) => {
  if (target.startsWith('/')) return target.slice(1);
  const path = base.split('/').slice(0, -1);
  for (const step of target.split('/')) {
    if (step === '..') path.pop();
    else if (step !== '.') path.push(step);
  }
  return path.join('/');
};

const contains = (bytes, text) => {
  const wanted = Array.from(text).flatMap((c) => [c.charCodeAt(0), 0]);
  outer: for (let i = 0; i + wanted.length <= bytes.length; i++) {
    if (bytes[i] !== wanted[0]) continue;
    for (let k = 1; k < wanted.length; k++) if (bytes[i + k] !== wanted[k]) continue outer;
    return true;
  }
  return false;
};

export class WordPackage {
  static async open(bytes) {
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
      if (contains(bytes, 'EncryptedPackage')) throw new WordFileError('This file is protected with a password. Open it in Word, remove the password under File, Info, Protect Document, and try again.');
      throw new WordFileError('This is an old .doc file. Open it in Word, save it as .docx, and try again.');
    }
    let zip;
    try {
      zip = await JSZip.loadAsync(bytes);
    } catch {
      throw new WordFileError('This file is damaged or is not a Word document.');
    }
    const size = Object.values(zip.files).reduce((sum, f) => sum + (f._data?.uncompressedSize || 0), 0);
    if (size > MAX_UNPACKED) throw new WordFileError('This document is too large to convert in the browser.');
    const pack = new WordPackage();
    pack.files = new Map(Object.values(zip.files).filter((f) => !f.dir).map((f) => [f.name.replace(/\\/g, '/').replace(/^\//, '').toLowerCase(), f]));
    pack.relations = new Map();
    const root = await pack.rels('');
    pack.main = [...root.values()].find((r) => r.type === 'officeDocument')?.target || 'word/document.xml';
    pack.document = await pack.xml(pack.main);
    if (!pack.document || !kid(pack.document, 'body')) throw new WordFileError('This file is damaged or is not a Word document.');
    return pack;
  }

  has(path) {
    return this.files.has(path.toLowerCase());
  }

  bytes(path) {
    return this.files.get(path.toLowerCase())?.async('uint8array').catch(() => null) ?? Promise.resolve(null);
  }

  /** The root element of an XML part, or null. */
  async xml(path) {
    const bytes = await this.bytes(path);
    if (!bytes) return null;
    const utf16 = bytes[0] === 0xff || bytes[0] === 0xfe ? (bytes[0] === 0xff ? 'utf-16le' : 'utf-16be') : 'utf-8';
    const text = new TextDecoder(utf16).decode(bytes);
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    return doc.getElementsByTagName('parsererror').length ? null : doc.documentElement;
  }

  /** Relations of a part: id to `{ type, target, external }`. */
  async rels(path) {
    if (!this.relations.has(path)) {
      const cut = path.lastIndexOf('/') + 1;
      const root = await this.xml(`${path.slice(0, cut)}_rels/${path.slice(cut)}.rels`);
      const map = new Map();
      for (const r of root?.children || []) {
        const external = r.getAttribute('TargetMode') === 'External';
        const target = r.getAttribute('Target') || '';
        map.set(r.getAttribute('Id'), { type: (r.getAttribute('Type') || '').split('/').pop(), target: external ? target : resolve(path, target), external });
      }
      this.relations.set(path, map);
    }
    return this.relations.get(path);
  }

  /** The part of a kind that belongs to the main document. */
  async related(type) {
    const rel = [...(await this.rels(this.main)).values()].find((r) => r.type === type && !r.external);
    return rel ? { path: rel.target, root: await this.xml(rel.target) } : null;
  }
}
