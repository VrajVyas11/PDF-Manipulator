import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFObjectCopier,
  PDFRawStream,
  PDFStream,
  ParseSpeeds,
  concatTransformationMatrix,
  drawObject,
} from "pdf-lib";
import { isLoadError } from "./loadError";
import { EditorEngine } from "./pdf-engine/client";
import { intersectBox, transformBox, unionBox, viewMatrix, viewSize } from "./pdf-engine/matrix";
import { openPdf } from "./pdfjs";

const name = PDFName.of;
const LOSSY_FILTERS = ["DCTDecode", "DCT", "JPXDecode"];
const IMAGE_KEYS = [
  "Width", "Height", "ColorSpace", "BitsPerComponent", "Decode", "DecodeParms",
  "Filter", "ImageMask", "SMask", "Mask", "SMaskInData",
];
// Safari refuses canvases above roughly this many pixels.
const MAX_CANVAS_PIXELS = 16_000_000;
const RENDER_BATCH_BYTES = 20 * 1024 * 1024;
const RENDER_BATCH_COUNT = 50;
export const PARALLEL_DECODES = 3;

export const loadPdfLibDoc = (bytes) =>
  PDFDocument.load(bytes, { updateMetadata: false, parseSpeed: ParseSpeeds.Fast });

export const canvasToBlob = (canvas, type, quality) =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The browser could not encode the image."))),
      type,
      quality
    )
  );

export function freeCanvas(canvas) {
  canvas.width = 0;
  canvas.height = 0;
}

const lookup = (dict, key) => dict.lookup(name(key));
const nameOf = (object) => (object instanceof PDFName ? object.decodeText() : undefined);
const numberOf = (object) => (object instanceof PDFNumber ? object.asNumber() : undefined);

function filtersOf(dict) {
  const filter = lookup(dict, "Filter");
  if (filter instanceof PDFArray)
    return filter.asArray().map((_, i) => nameOf(filter.lookup(i)));
  return filter ? [nameOf(filter)] : [];
}

function rgbOrGrayChannels(colorSpace) {
  const isArray = colorSpace instanceof PDFArray;
  const family = nameOf(isArray ? colorSpace.lookup(0) : colorSpace);
  if (family === "DeviceRGB" || family === "CalRGB") return 3;
  if (family === "DeviceGray" || family === "CalGray") return 1;
  if (family === "ICCBased" && isArray) {
    const profile = colorSpace.lookup(1);
    const channels = profile instanceof PDFStream ? numberOf(lookup(profile.dict, "N")) : 0;
    return channels === 1 || channels === 3 ? channels : 0;
  }
  return 0;
}

export function listImages(doc) {
  const images = [];
  const masks = new Set();

  for (const [ref, stream] of doc.context.enumerateIndirectObjects()) {
    if (!(stream instanceof PDFRawStream)) continue;
    const { dict } = stream;
    if (nameOf(lookup(dict, "Subtype")) !== "Image") continue;

    const width = numberOf(lookup(dict, "Width"));
    const height = numberOf(lookup(dict, "Height"));
    if (!(width > 0 && height > 0)) continue;

    const softMask = lookup(dict, "SMask");
    const mask = lookup(dict, "Mask");
    if (softMask) masks.add(softMask);
    if (mask instanceof PDFStream) masks.add(mask);

    const filters = filtersOf(dict);
    const channels = rgbOrGrayChannels(lookup(dict, "ColorSpace"));
    const { contents } = stream;

    images.push({
      ref,
      stream,
      width,
      height,
      channels,
      bitsPerComponent: numberOf(lookup(dict, "BitsPerComponent")),
      isStencil: lookup(dict, "ImageMask")?.toString() === "true",
      hasAlpha: Boolean(softMask || mask || numberOf(lookup(dict, "SMaskInData"))),
      softMask,
      mask,
      isLossy: filters.some((filter) => LOSSY_FILTERS.includes(filter)),
      isJpegFile:
        filters.length === 1 &&
        LOSSY_FILTERS.indexOf(filters[0]) < 2 &&
        filters[0] !== "JPXDecode" &&
        channels > 0 &&
        !lookup(dict, "Decode") &&
        !lookup(dict, "DecodeParms") &&
        contents[0] === 0xff &&
        contents[1] === 0xd8,
    });
  }

  return images.filter((image) => !masks.has(image.stream));
}

function* batches(images) {
  let batch = [];
  let bytes = 0;
  for (const image of images) {
    batch.push(image);
    bytes += image.stream.contents.length;
    if (bytes >= RENDER_BATCH_BYTES || batch.length >= RENDER_BATCH_COUNT) {
      yield batch;
      batch = [];
      bytes = 0;
    }
  }
  if (batch.length) yield batch;
}

// Puts each image alone on a page of its own size and lets pdf.js draw it. That
// covers every PDF filter, colour space and mask without decoding them by hand.
export async function renderImages(doc, images, { withAlpha, maxSide = Infinity }, onCanvas) {
  const keys = withAlpha
    ? IMAGE_KEYS
    : IMAGE_KEYS.filter((key) => !["SMask", "Mask", "SMaskInData"].includes(key));

  for (const batch of batches(images)) {
    const sheet = await PDFDocument.create();
    const copier = PDFObjectCopier.for(doc.context, sheet.context);
    for (const { stream, width, height } of batch) {
      const dict = doc.context.obj({ Type: "XObject", Subtype: "Image" });
      for (const key of keys) {
        const value = stream.dict.get(name(key));
        if (value) dict.set(name(key), value);
      }
      const page = sheet.addPage([width, height]);
      const copy = copier.copy(PDFRawStream.of(dict, stream.contents));
      page.node.setXObject(name("Image"), sheet.context.register(copy));
      page.pushOperators(concatTransformationMatrix(width, 0, 0, height, 0, 0), drawObject("Image"));
    }

    const { pdf, close } = await openPdf(await sheet.save({ useObjectStreams: false }));
    try {
      for (let i = 0; i < batch.length; i++) {
        const image = batch[i];
        const canvas = document.createElement("canvas");
        try {
          const page = await pdf.getPage(i + 1);
          const scale = Math.min(
            1,
            maxSide / Math.max(image.width, image.height),
            Math.sqrt(MAX_CANVAS_PIXELS / (image.width * image.height))
          );
          const viewport = page.getViewport({ scale });
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          const context = canvas.getContext("2d");
          await page.render({
            canvasContext: context,
            viewport,
            background: image.isStencil ? "#ffffff" : "rgba(0,0,0,0)",
            // "print" does not wait for animation frames, so a background tab keeps working.
            intent: "print",
          }).promise;
          page.cleanup();
          const opaque = image.isStencil || !(withAlpha && image.hasAlpha);
          const drawn = !opaque || context.getImageData(0, 0, 1, 1).data[3] > 0;
          await onCanvas(image, drawn ? canvas : null);
        } finally {
          freeCanvas(canvas);
        }
      }
    } finally {
      close();
    }
  }
}

// Drawings are found on a picture of the page. Sizes below are in points.
const SCAN_SCALE = 2;
const SCAN_MAX_SIDE = 2400;
const EDGE = 40;
const FIGURE_SCALE = 3;
const FIGURE_MAX_SCALE = 8;
const FIGURE_SIDE = 1600;
const THUMB_SIDE = 480;
const JOIN_GAP = 4;
const MAX_PARTS = 4000;
// Fewer edge pixels than this are noise.
const MIN_SHAPE = 12;

const width = (b) => b[2] - b[0];
const height = (b) => b[3] - b[1];
const area = (b) => Math.max(0, width(b)) * Math.max(0, height(b));
const shared = (a, b) => area(intersectBox(a, b));
const inside = (a, b, part = 0.8) => shared(a, b) >= area(a) * part;
const near = (a, b, gap) =>
  a[0] - gap <= b[2] && b[0] - gap <= a[2] && a[1] - gap <= b[3] && b[1] - gap <= a[3];
const isThin = (b) => Math.min(width(b), height(b)) < 3;

/**
 * Finds the curves and slanted edges of a page. Tables, rules, frames and plain panels only have
 * upright edges, so they leave no trace here. `skip` lists the boxes of text, which is ignored.
 */
function findShapes({ data, width: w, height: h }, scale, skip) {
  const marks = new Uint8Array(w * h);
  const differs = (a, b) =>
    Math.abs(data[a] - data[b]) > EDGE ||
    Math.abs(data[a + 1] - data[b + 1]) > EDGE ||
    Math.abs(data[a + 2] - data[b + 2]) > EDGE;
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const a = (y * w + x) * 4;
      const c = a + w * 4;
      const across = differs(a, a + 4) || differs(c, c + 4);
      const down = across && (differs(a, c) || differs(a + 4, c + 4));
      if (down) marks[y * w + x] = 1;
    }
  }
  for (const b of skip) {
    const x0 = Math.max(0, Math.floor(b[0] * scale) - 2);
    const x1 = Math.min(w, Math.ceil(b[2] * scale) + 2);
    for (let y = Math.max(0, Math.floor(b[1] * scale) - 2); y < Math.min(h, b[3] * scale + 2); y++)
      if (x1 > x0) marks.fill(0, y * w + x0, y * w + x1);
  }

  const shapes = [];
  const stack = [];
  for (let start = 0; start < marks.length; start++) {
    if (!marks[start]) continue;
    let [x0, y0, x1, y1, size] = [w, h, 0, 0, 0];
    marks[start] = 0;
    stack.push(start);
    while (stack.length) {
      const at = stack.pop();
      const x = at % w;
      const y = (at - x) / w;
      size++;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++)
        for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++)
          if (marks[ny * w + nx]) {
            marks[ny * w + nx] = 0;
            stack.push(ny * w + nx);
          }
    }
    // Where two straight lines meet there is a tiny mark too.
    if (x1 - x0 >= 4 && y1 - y0 >= 4) shapes.push({ box: [x0, y0, x1 + 1, y1 + 1].map((v) => v / scale), size });
  }
  return shapes;
}

function groupsOf(parts, linked) {
  const parent = parts.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const order = parts.map((_, i) => i).sort((a, b) => parts[a].box[0] - parts[b].box[0]);
  let active = [];
  for (const i of order) {
    active = active.filter((j) => parts[j].box[2] >= parts[i].box[0] - JOIN_GAP);
    for (const j of active) if (linked(parts[i], parts[j])) parent[find(i)] = find(j);
    active.push(i);
  }
  const groups = new Map();
  parts.forEach((part, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), part]));
  return [...groups.values()].map((list) => ({ parts: list, box: list.reduce((b, p) => unionBox(b, p.box), null) }));
}

// A picture that was cut into strips or tiles: the pieces share whole edges.
const continues = (a, b) => {
  const same = (i, j) => Math.abs(a.box[i] - b.box[j]) < 1;
  const side = (i) => same(i, i) && same(i + 2, i + 2);
  return (side(0) && (same(1, 3) || same(3, 1))) || (side(1) && (same(0, 2) || same(2, 0)));
};

// Three or more upright bars of different lengths on one base line.
const isBarChart = (parts) => {
  const bars = parts.filter((p) => p.fills && !isThin(p.box));
  return [[1, width, height], [3, width, height], [0, height, width], [2, height, width]].some(([base, thickness, length]) =>
    bars.some((first) => {
      const row = bars.filter((b) => Math.abs(b.box[base] - first.box[base]) < 1 && Math.abs(thickness(b.box) - thickness(first.box)) < 1);
      return new Set(row.map((b) => Math.round(length(b.box) / 3))).size >= 3;
    })
  );
};

/**
 * Finds the drawings of a page: vector figures, charts, diagrams, and pictures built from several pieces.
 * `page` comes from the editor engine, `draw(scale)` gives the pixels of the page.
 * Returns boxes in points from the top left of the page as displayed.
 */
export async function findFigures(page, draw) {
  const { elements, box: pageBox, rotate } = page;
  if (!elements.some((e) => e.type === "graphic") && elements.filter((e) => e.type === "image").length < 2) return [];
  const view = viewMatrix(pageBox, rotate);
  const [w, h] = viewSize(pageBox, rotate);
  const sheet = [0, 0, w, h];
  const placed = elements.map((e) => ({ ...e, box: intersectBox(transformBox(e.box, view), sheet) })).filter((e) => width(e.box) > 0 && height(e.box) > 0);
  const lines = placed.filter((e) => e.type === "text" && !e.para);
  // On a page with hardly any text, whatever fills the page is the picture.
  const parts = placed.filter((e) => e.type !== "text" && (!e.background || (e.type === "graphic" && lines.length < 6)));
  if (!parts.length || parts.length > MAX_PARTS) return [];

  const scale = Math.min(SCAN_SCALE, SCAN_MAX_SIDE / Math.max(w, h));
  const shapes = findShapes(await draw(scale), scale, lines.map((l) => l.box));
  // Each shape belongs to the smallest thing around it. Rounded corners do not count.
  for (const p of parts) p.shapes = 0;
  const bySize = [...parts].sort((a, b) => area(a.box) - area(b.box));
  for (const { box, size } of shapes) {
    const owner = bySize.find((p) => inside(box, [p.box[0] - 2, p.box[1] - 2, p.box[2] + 2, p.box[3] + 2], 0.95));
    if (!owner) continue;
    const o = owner.box;
    const edge = (i) => Math.min(Math.abs(box[i] - o[i]), Math.abs(box[i + 2] - o[i + 2]));
    const corner = width(box) < 9 && height(box) < 9 && edge(0) < 2 && edge(1) < 2 && Math.min(width(o), height(o)) > 14;
    if (!corner) owner.shapes += size;
  }
  const textIn = (b) => lines.filter((l) => inside(l.box, b, 0.6));
  const textPart = (b) => textIn(b).reduce((sum, l) => sum + area(l.box), 0) / (area(b) || 1);

  // Panels and tables hold text or separate pictures. They must not tie them together.
  const isHolder = (p) =>
    p.type === "graphic" && p.shapes < MIN_SHAPE &&
    ((area(p.box) > area(sheet) * 0.4 && !p.background) || (textIn(p.box).length > 3 && textPart(p.box) > 0.12));
  const joins = (a, b) => {
    if (a.type === "image" && b.type === "image") return continues(a, b);
    return near(a.box, b.box, JOIN_GAP);
  };
  // A photo with a frame, or on a panel, is still just that photo.
  const isComposition = (images, drawn) => {
    const over = drawn.filter((d) => !isThin(d.box) && images.some((i) => d.order > i.order && shared(d.box, i.box) > area(d.box) * 0.3));
    const beside = drawn.filter((d) => d.shapes >= MIN_SHAPE && !images.some((i) => inside(d.box, i.box, 0.5)));
    const cover = [...over.filter((d) => d.fills), ...beside].reduce((sum, d) => sum + area(d.box), 0);
    return cover > area([...images, ...drawn].reduce((b, p) => unionBox(b, p.box), null)) * 0.1;
  };
  const loose = parts.filter((p) => !isHolder(p));
  const found = [];
  for (const group of groupsOf(loose, joins)) {
    const isTable = textIn(group.box).length > 7 && textPart(group.box) > 0.2;
    const regrouped = isTable ? groupsOf(group.parts.filter((p) => p.shapes >= MIN_SHAPE || p.type === "image"), joins) : [group];
    for (const candidate of regrouped) {
      const images = candidate.parts.filter((p) => p.type === "image");
      const drawn = candidate.parts.filter((p) => p.type === "graphic");
      if (!images.length || !drawn.length || isComposition(images, drawn)) found.push(candidate);
      // A drawing that only touches a photo still counts by itself.
      else found.push(...groupsOf(drawn.filter((d) => !images.some((i) => shared(d.box, i.box) > area(d.box) * 0.3)), joins));
    }
  }

  return found
    .filter((group) => {
      const { box } = group;
      if (Math.min(width(box), height(box)) < 14 || Math.max(width(box), height(box)) < 20) return false;
      if (Math.max(width(box) / height(box), height(box) / width(box)) > 14) return false;
      const images = group.parts.filter((p) => p.type === "image");
      const drawn = group.parts.filter((p) => p.type === "graphic");
      if (!drawn.length) return images.length > 1;
      if (images.length) return true;
      const strength = drawn.reduce((sum, d) => sum + d.shapes, 0);
      if (strength < MIN_SHAPE) return isBarChart(drawn);
      // A button or a label with a rounded frame.
      return !(drawn.length < 3 && textIn(box).length && (textPart(box) > 0.25 || height(box) < 40));
    })
    .filter((group, _, all) => {
      // Bullets, rating dots and the like come in sets.
      const small = (g) => Math.max(width(g.box), height(g.box)) < 36;
      const alike = (g) => Math.abs(width(g.box) - width(group.box)) < 1 && Math.abs(height(g.box) - height(group.box)) < 1;
      return !small(group) || all.filter(alike).length < 3;
    })
    .map(({ box, parts: list }) => {
      // Take the words in the drawing along, and short labels around it such as the numbers of an axis.
      const inParagraph = new Set(placed.flatMap((e) => (e.para ? e.lines : [])));
      const isLabel = (l) => !inParagraph.has(l.id) && width(l.box) < width(box) * 0.34 && near(l.box, box, 7);
      const hasDrawing = list.some((p) => p.type === "graphic");
      const words = lines.filter((l) => l.text.trim() && (inside(l.box, box, 0.1) || (hasDrawing && isLabel(l))));
      const [x0, y0, x1, y1] = words.reduce((b, l) => unionBox(b, l.box), box);
      return intersectBox([x0 - 2, y0 - 2, x1 + 2, y1 + 2], sheet);
    });
}

// Too small, too transparent, or one flat colour without an outline, such as the soft shadow of a drawing.
function isFaint(source, width, height) {
  if (width < 3 || height < 3) return true;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 256 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data, width: w } = context.getImageData(0, 0, canvas.width, canvas.height);
  freeCanvas(canvas);

  let opacity = 0;
  let visible = 0;
  let other = 0;
  let first = null;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    opacity += alpha;
    if (i % (w * 4) && Math.abs(alpha - data[i - 1]) > 90) return false;
    if (i >= w * 4 && Math.abs(alpha - data[i + 3 - w * 4]) > 90) return false;
    if (alpha <= 40) continue;
    visible++;
    first ??= i;
    if ([0, 1, 2].some((c) => Math.abs(data[i + c] - data[first + c]) > 12)) other++;
  }
  return opacity < data.length * 0.25 * 255 * 0.04 || other < visible * 0.03;
}

/** A small copy for the screen. The picture itself is used when it is small already. */
async function thumbnail(source, blob, width, height) {
  const scale = THUMB_SIDE / Math.max(width, height);
  if (scale >= 1) return blob;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  try {
    return await canvasToBlob(canvas, "image/png");
  } finally {
    freeCanvas(canvas);
  }
}

function fingerprint(bytes) {
  let hash = bytes.length;
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 16777619);
  return hash;
}

/** The same text for the same value, also when it is stored again under another reference. */
function valueKey(object) {
  if (object instanceof PDFRawStream) return fingerprint(object.contents);
  if (object instanceof PDFArray) return `[${object.asArray().map((_, i) => valueKey(object.lookup(i)))}]`;
  return String(object);
}

// Equal data can still be different pictures, for example with inverted colours.
const pictureKey = ({ stream }) =>
  [stream, ...["Width", "Height", "BitsPerComponent", "ColorSpace", "Decode", "ImageMask", "SMask", "Mask"].map((key) => lookup(stream.dict, key))].map(valueKey).join();

/** True the first time it sees a picture. Many PDFs store the same logo again for every page. */
function firstTime() {
  const seen = new Set();
  return (...parts) => {
    const key = parts.join();
    return !seen.has(key) && Boolean(seen.add(key));
  };
}

/** The first page each picture appears on, by the text of its reference. */
function pagesOfImages(doc) {
  const pages = new Map();
  doc.getPages().forEach((page, index) => {
    const seen = new Set();
    const visit = (resources) => {
      const objects = resources instanceof PDFDict && lookup(resources, "XObject");
      if (!(objects instanceof PDFDict)) return;
      for (const [key, ref] of objects.entries()) {
        const id = String(ref);
        if (seen.has(id)) continue;
        seen.add(id);
        const object = objects.lookup(key);
        if (!(object instanceof PDFStream)) continue;
        if (nameOf(lookup(object.dict, "Subtype")) === "Form") visit(lookup(object.dict, "Resources"));
        else if (!pages.has(id)) pages.set(id, index + 1);
      }
    };
    visit(page.node.Resources());
  });
  return pages;
}

async function extractStored(doc, onImage, onStep) {
  const pages = pagesOfImages(doc);
  const isNew = firstTime();
  const images = listImages(doc)
    .sort((a, b) => (pages.get(String(a.ref)) ?? Infinity) - (pages.get(String(b.ref)) ?? Infinity))
    .filter((image) => isNew(pictureKey(image)))
    .map((image, order) => ({ ...image, order }));
  let done = 0;
  let failed = 0;
  const step = () => onStep(++done / images.length);
  const give = async (image, blob, extension, { width, height }, source) =>
    onImage({
      kind: "photo",
      blob,
      thumb: await thumbnail(source, blob, width, height),
      extension,
      width,
      height,
      page: pages.get(String(image.ref)),
      order: image.order,
      faint: isFaint(source, width, height),
    });

  const jpegs = images.filter((image) => image.isJpegFile && !image.hasAlpha);
  const toRender = images.filter((image) => !jpegs.includes(image));
  const passThrough = async () => {
    for (let image = jpegs.shift(); image; image = jpegs.shift()) {
      const blob = new Blob([image.stream.contents], { type: "image/jpeg" });
      try {
        const bitmap = await createImageBitmap(blob);
        await give(image, blob, "jpg", image, bitmap);
        bitmap.close();
        step();
      } catch {
        // pdf.js copes with some damaged files the browser rejects.
        toRender.push(image);
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_DECODES }, passThrough));

  await renderImages(doc, toRender, { withAlpha: true }, async (image, canvas) => {
    if (canvas) {
      const asJpeg = image.isLossy && !image.hasAlpha && !image.isStencil;
      const blob = await canvasToBlob(canvas, asJpeg ? "image/jpeg" : "image/png", 0.95);
      await give(image, blob, asJpeg ? "jpg" : "png", canvas, canvas);
    } else {
      failed++;
    }
    step();
  });
  return failed;
}

function pixelsOf(bitmap) {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return { canvas, image: context.getImageData(0, 0, canvas.width, canvas.height) };
}

/** Cuts the empty white border off, apart from a narrow margin. */
function trimWhite({ canvas, image }) {
  const { data, width, height } = image;
  const pixels = new Uint32Array(data.buffer);
  let [x0, y0, x1, y1] = [width, height, 0, 0];
  for (let i = 0; i < pixels.length; i++) {
    if (pixels[i] === 0xffffffff) continue;
    const x = i % width;
    const y = (i - x) / width;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = y;
  }
  const margin = 8;
  [x0, y0] = [Math.max(0, x0 - margin), Math.max(0, y0 - margin)];
  [x1, y1] = [Math.min(width, x1 + margin + 1), Math.min(height, y1 + margin + 1)];
  if (x1 <= x0 || y1 <= y0) return null;
  canvas.width = x1 - x0;
  canvas.height = y1 - y0;
  canvas.getContext("2d").putImageData(image, -x0, -y0);
  return canvas;
}

async function extractDrawings(engine, sizes, onImage, onStep, stopped) {
  const isNew = firstTime();
  for (const [index, [pageWidth, pageHeight]] of sizes.entries()) {
    if (stopped()) return;
    const paint = async (scale, box) => {
      const { bitmap } = await engine.render("figures", {
        index,
        width: Math.max(1, Math.round(pageWidth * scale)),
        height: Math.max(1, Math.round(pageHeight * scale)),
        crop: box && [box[0], box[1], width(box), height(box)].map((v) => Math.max(0, Math.round(v * scale))),
      });
      return pixelsOf(bitmap);
    };
    try {
      const figures = await findFigures(await engine.describe(index), async (scale) => {
        const { canvas, image } = await paint(scale);
        freeCanvas(canvas);
        return image;
      });
      for (const [order, box] of figures.entries()) {
        const scale = Math.min(
          Math.max(FIGURE_SCALE, Math.min(FIGURE_MAX_SCALE, FIGURE_SIDE / Math.max(width(box), height(box)))),
          Math.sqrt(MAX_CANVAS_PIXELS / area(box))
        );
        const canvas = trimWhite(await paint(scale, box));
        if (!canvas) continue;
        const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
        if (!isNew(canvas.width, canvas.height, fingerprint(data))) continue;
        const blob = await canvasToBlob(canvas, "image/png");
        const size = { width: canvas.width, height: canvas.height };
        const thumb = await thumbnail(canvas, blob, size.width, size.height);
        onImage({ kind: "drawing", blob, thumb, extension: "png", ...size, page: index + 1, order });
        freeCanvas(canvas);
      }
    } catch (error) {
      console.warn(`Could not look for drawings on page ${index + 1}:`, error);
    }
    onStep((index + 1) / sizes.length);
  }
}

/**
 * Hands every picture of a PDF to `onImage` as { kind: "photo" | "drawing", blob, thumb, extension, width, height, page, order, faint }.
 * Photos are the stored images at their full quality. Drawings are painted from the page.
 */
export async function extractImages(file, onImage, onProgress = () => {}, stopped = () => false) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const engine = new EditorEngine();
  try {
    const opened = engine.open(bytes).catch((error) => ({ error }));
    let doc;
    try {
      doc = await loadPdfLibDoc(bytes);
      doc.getPageCount();
    } catch {
      // pdf-lib cannot read damaged or protected files. The engine writes a clean copy, with the images as they were.
      const { sizes, error } = await opened;
      if (error) throw error;
      doc = await loadPdfLibDoc(await engine.export({ pages: sizes.map((_, src) => ({ src })) }));
    }
    const failed = await extractStored(doc, onImage, (part) => onProgress(part * 0.4));
    const { sizes, error } = await opened;
    // Without the engine the drawings would be missing and nobody would know.
    if (isLoadError(error)) throw error;
    if (error) console.warn("Could not look for drawings:", error);
    else await extractDrawings(engine, sizes, onImage, (part) => onProgress(0.4 + part * 0.6), stopped);
    return { failed };
  } finally {
    engine.dispose();
  }
}

/** The picture as a PNG or JPEG file. JPEG has no transparency, so it gets a white background. */
export async function convertImage({ blob, extension }, format) {
  if (format === "original" || format === extension) return { blob, extension };
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  try {
    const context = canvas.getContext("2d");
    if (format === "jpg") {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(bitmap, 0, 0);
    return { blob: await canvasToBlob(canvas, format === "jpg" ? "image/jpeg" : "image/png", 0.95), extension: format };
  } finally {
    bitmap.close();
    freeCanvas(canvas);
  }
}
