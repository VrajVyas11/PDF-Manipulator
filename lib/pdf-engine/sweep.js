// Takes out of a document what the visitor deleted. pdf-lib writes every object it has read, also those
// that nothing uses any more, so deleted words, pictures and pages could still be read in the saved file.
import { PDFArray, PDFDict, PDFRef, PDFStream } from 'pdf-lib';
import { nameToken } from './lexer';
import { N, get, getDict, getName, getRaw, inherited, isArray, isDict } from './objects';

const latin = new TextDecoder('latin1');
const DELIMITER = /[\s/<>[\](){}%]/;

/** Whether a content stream names a resource. A name spelled with #-codes counts as every name. */
const mentions = (content) => {
  const text = latin.decode(content);
  const coded = /\/[^\s/<>[\](){}%]*#/.test(text);
  return (name) => {
    const token = nameToken(name);
    for (let at = text.indexOf(token); at >= 0; at = text.indexOf(token, at + 1)) if (at + token.length >= text.length || DELIMITER.test(text[at + token.length])) return true;
    return coded;
  };
};

/** The resources without the pictures for which `isGone(name, ref)` holds. */
const without = (resources, isGone) => {
  const pictures = getDict(resources, 'XObject');
  if (!pictures) return resources;
  // A form without resources of its own draws with those of the page.
  const borrows = pictures.entries().some(([key]) => getName(get(pictures, key.decodeText()), 'Subtype') === 'Form' && !getDict(get(pictures, key.decodeText()), 'Resources'));
  const gone = borrows ? [] : pictures.entries().filter(([key, value]) => value instanceof PDFRef && isGone(key.decodeText(), value));
  if (!gone.length) return resources;
  const copy = (dict) => {
    const out = PDFDict.withContext(resources.context);
    for (const [key, value] of dict.entries()) out.set(key, value);
    return out;
  };
  const out = copy(resources);
  const left = copy(pictures);
  gone.forEach(([key]) => left.delete(key));
  out.set(N('XObject'), left);
  return out;
};

/** The resources of an edited stream without the pictures it drew before and draws no more. Those are put in `dropped`. */
export const dropPictures = (resources, before, after, dropped) => {
  if (!resources) return resources;
  let drew;
  let draws;
  return without(resources, (name, ref) => {
    drew ||= mentions(before);
    draws ||= mentions(after);
    if (!drew(name) || draws(name)) return false;
    dropped.add(String(ref));
    return true;
  });
};

/** Pages often share one list of pictures, so a dropped one is also taken off the lists of pages that never draw it. */
const unlist = (pages, dropped, contentOf) => {
  for (const { node } of pages) {
    const resources = inherited(node, 'Resources');
    if (!isDict(resources)) continue;
    let draws;
    node.set(N('Resources'), without(resources, (name, ref) => {
      if (!dropped.has(String(ref))) return false;
      draws ||= mentions(contentOf(node));
      return !draws(name);
    }));
  }
  for (const { node } of pages) for (let up = getDict(node, 'Parent'), n = 0; up && n < 64; up = getDict(up, 'Parent'), n++) up.delete(N('Resources'));
};

/** Take a form field off the list it stands in, and its parent too when that is left empty. */
const dropField = (doc, ref) => {
  const field = doc.context.lookup(ref);
  if (!isDict(field)) return;
  const parentRef = getRaw(field, 'Parent');
  const parent = getDict(field, 'Parent');
  const list = parent ? get(parent, 'Kids') : get(getDict(doc.catalog, 'AcroForm'), 'Fields');
  if (!isArray(list)) return;
  for (let i = list.size() - 1; i >= 0; i--) if (String(list.get(i)) === String(ref)) list.remove(i);
  if (parent && !list.size() && parentRef instanceof PDFRef) dropField(doc, parentRef);
};

/** Empty a deleted page. Bookmarks and links may still point at it, so the object itself stays. */
const clearPage = (doc, { node }) => {
  const annots = get(node, 'Annots');
  for (let i = 0; isArray(annots) && i < annots.size(); i++) {
    const ref = annots.get(i);
    if (ref instanceof PDFRef && getName(doc.context.lookup(ref), 'Subtype') === 'Widget') dropField(doc, ref);
  }
  for (const [key] of node.entries()) if (!['Type', 'MediaBox'].includes(key.decodeText())) node.delete(key);
};

/** Delete every object that cannot be reached from the document. */
const deleteUnused = ({ context }) => {
  const seen = new Set();
  const { Root, Info, Encrypt, ID } = context.trailerInfo;
  const open = [Root, Info, Encrypt, ID];
  while (open.length) {
    let value = open.pop();
    if (value instanceof PDFRef) {
      if (seen.has(value)) continue;
      seen.add(value);
      value = context.lookup(value);
    }
    if (value instanceof PDFStream) value = value.dict;
    if (value instanceof PDFDict) for (const [, inner] of value.entries()) open.push(inner);
    else if (value instanceof PDFArray) for (let i = 0; i < value.size(); i++) open.push(value.get(i));
  }
  for (const [ref] of context.enumerateIndirectObjects()) if (!seen.has(ref)) context.delete(ref);
};

/**
 * The last step before saving. `pages` are those of the result, `edited` the ones among them with changes,
 * `deleted` the pages left out, and `dropped` the pictures that `dropPictures` found.
 */
export const sweep = async (doc, { pages, edited, deleted, dropped, contentOf }) => {
  deleted.forEach((page) => clearPage(doc, page));
  // Small pictures and working copies of a page as it was.
  for (const { node } of edited) for (const key of ['Thumb', 'PieceInfo']) node.delete(N(key));
  if (dropped.size) unlist(pages, dropped, contentOf);
  await doc.flush();
  deleteUnused(doc);
};
