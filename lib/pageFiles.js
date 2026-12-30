// Reading, showing and joining the pages of PDF files: shared by Merge, Split and Add Pages.
import { track } from "./track";
import { openPdf } from "./pdfjs";
import { isPdfFile } from "./pdfFile";

const THUMB_WIDTH = 440;
const THUMB_MAX_HEIGHT = 660;

export const baseName = (name) => name.replace(/\.pdf$/i, "");

export const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const describeError = (error, name) =>
  /encrypted/i.test(error?.message)
    ? `“${name}” is protected with a password. Remove the password and add it again.`
    : `“${name}” could not be read. It may be damaged. Open it in a PDF reader to check, then try again.`;

export async function readPdf(bytes) {
  const { PDFDocument, ParseSpeeds } = await import("pdf-lib");
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, parseSpeed: ParseSpeeds.Fast });
  if (!doc.getPageCount()) throw new Error("This PDF has no pages.");
  return doc;
}

/** Reads one chosen file. Its errors can be shown to the user as they are. */
export async function readPdfFile(file) {
  if (!isPdfFile(file)) throw new Error(`“${file.name}” is not a PDF file.`);
  if (!file.size) throw new Error(`“${file.name}” is empty.`);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return { bytes, doc: await readPdf(bytes) };
  } catch (error) {
    throw new Error(describeError(error, file.name), { cause: error });
  }
}

const canvasUrl = async (canvas) => {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  return blob && URL.createObjectURL(blob);
};

/** Draws pages one after another. `onThumb(id, url)` gets null for a page that cannot be drawn. */
export async function drawThumbs(bytes, pages, isActive, onThumb) {
  const { pdf, close } = await openPdf(bytes);
  const canvas = document.createElement("canvas");
  try {
    for (const { id, index } of pages) {
      if (!isActive()) return;
      let url = null;
      try {
        const page = await pdf.getPage(index + 1);
        const { width, height } = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(THUMB_WIDTH / width, THUMB_MAX_HEIGHT / height) });
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        await page.render({ canvas, viewport }).promise;
        url = await canvasUrl(canvas);
        page.cleanup();
      } catch (error) {
        console.warn(`No thumbnail for page ${index + 1}:`, error);
      }
      onThumb(id, url);
    }
  } finally {
    canvas.width = canvas.height = 0;
    close();
  }
}

/** A copy of a thumbnail turned by `angle` degrees. */
export async function turnThumb(url, angle) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const sideways = angle % 180 !== 0;
  const canvas = document.createElement("canvas");
  canvas.width = sideways ? image.height : image.width;
  canvas.height = sideways ? image.width : image.height;
  const context = canvas.getContext("2d");
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((angle * Math.PI) / 180);
  context.drawImage(image, -image.width / 2, -image.height / 2);
  return canvasUrl(canvas);
}

/** Width and height of a page as it is seen, in points. */
export const pageSize = ({ source, index, rotation = 0 }) => {
  const page = source.doc.getPage(index);
  const { width, height } = page.getCropBox();
  return (page.getRotation().angle + rotation) % 180 ? [height, width] : [width, height];
};

/** The margin of a written page, in points. */
export const marginFor = ([width, height]) => Math.min(72, width * 0.12, height * 0.12);

/** The width between those margins, in CSS pixels. */
export const contentWidth = (size) => ((size[0] - 2 * marginFor(size)) * 96) / 72;

/** Joins pages of any number of documents, in order, into the bytes of a new PDF. */
export async function buildPdf(pages) {
  const { PDFDocument, PDFNull, PDFObjectCopier, PDFPage, degrees } = await import("pdf-lib");
  const out = await PDFDocument.create();
  const copiers = new Map();
  for (const { source } of pages) {
    if (copiers.has(source.doc)) continue;
    const copier = PDFObjectCopier.for(source.doc.context, out.context);
    // Without this, a link or bookmark to a page that is left out would carry that whole page along.
    const wanted = new Set(pages.filter((page) => page.source.doc === source.doc).map((page) => page.index));
    source.doc.getPages().forEach((page, i) => wanted.has(i) || copier.traversedObjects.set(page.ref, PDFNull));
    copiers.set(source.doc, copier);
  }

  const placed = new Set();
  for (const { source, index, rotation = 0 } of pages) {
    const copier = copiers.get(source.doc);
    const original = source.doc.getPage(index);
    // Copying by reference keeps links between the pages working. A repeated page needs a copy of its own.
    const repeated = placed.has(original.ref);
    const copied = copier.copy(repeated ? original.node : original.ref);
    const ref = repeated ? out.context.register(copied) : copied;
    placed.add(original.ref);
    const page = PDFPage.of(out.context.lookup(ref), ref, out);
    if (rotation) page.setRotation(degrees((page.getRotation().angle + rotation) % 360));
    out.addPage(page);
  }
  return out.save();
}

/** Loads what reading and saving need. */
export const warmFiles = () => Promise.all([import("pdf-lib"), import("file-saver"), import("jszip")]);

export async function saveFile(data, name, type = "application/pdf") {
  const { saveAs } = await import("file-saver");
  saveAs(new Blob([data], { type }), name);
  track("file_saved");
}

/** One PDF is saved as it is, several go into a zip. `files`: [{ name, bytes }]. */
export async function saveFiles(files, zipName) {
  if (files.length === 1) return saveFile(files[0].bytes, files[0].name);
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  files.forEach(({ name, bytes }) => zip.file(name, bytes));
  // PDFs are compressed already.
  return saveFile(await zip.generateAsync({ type: "uint8array", compression: "STORE" }), zipName, "application/zip");
}
