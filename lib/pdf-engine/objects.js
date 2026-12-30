// Thin helpers over pdf-lib's object model.
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFStream, PDFString, decodePDFRawStream } from 'pdf-lib';

export const N = (name) => PDFName.of(name);

export const get = (dict, key) => {
  if (!dict) return undefined;
  const d = dict instanceof PDFStream ? dict.dict : dict;
  return d instanceof PDFDict ? d.context.lookup(d.get(N(key))) : undefined;
};

export const getRaw = (dict, key) => {
  const d = dict instanceof PDFStream ? dict.dict : dict;
  return d instanceof PDFDict ? d.get(N(key)) : undefined;
};

export const getDict = (dict, key) => {
  const v = get(dict, key);
  return v instanceof PDFDict ? v : v instanceof PDFStream ? v.dict : undefined;
};

export const getNumber = (dict, key, fallback) => {
  const v = get(dict, key);
  return v instanceof PDFNumber ? v.asNumber() : fallback;
};

export const nameOf = (obj) => (obj instanceof PDFName ? obj.decodeText() : undefined);

export const getName = (dict, key) => nameOf(get(dict, key));

export const listOf = (arr) => {
  if (!(arr instanceof PDFArray)) return [];
  const out = [];
  for (let i = 0; i < arr.size(); i++) out.push(arr.context.lookup(arr.get(i)));
  return out;
};

export const numbersOf = (arr) => listOf(arr).map((v) => (v instanceof PDFNumber ? v.asNumber() : 0));

export const isStream = (v) => v instanceof PDFStream;
export const isDict = (v) => v instanceof PDFDict;
export const isArray = (v) => v instanceof PDFArray;

export const textOf = (v) => (v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : undefined);

export const streamBytes = (stream) => {
  if (stream instanceof PDFRawStream) return decodePDFRawStream(stream).decode();
  if (typeof stream.getUnencodedContents === 'function') return stream.getUnencodedContents();
  return stream.getContents();
};

/** Look a key up on the page, then on its ancestors. */
export const inherited = (node, key) => {
  let cur = node;
  for (let depth = 0; cur && depth < 64; depth++) {
    const v = get(cur, key);
    if (v !== undefined) return v;
    cur = getDict(cur, 'Parent');
  }
  return undefined;
};

export const matrixOf = (v) => {
  const m = numbersOf(v);
  return m.length === 6 ? m : [1, 0, 0, 1, 0, 0];
};
