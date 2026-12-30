import { PDFArray, PDFDocument, PDFName, PDFRawStream, PDFStream } from "pdf-lib";
import {
  PARALLEL_DECODES,
  canvasToBlob,
  freeCanvas,
  listImages,
  loadPdfLibDoc,
  renderImages,
} from "./pdfImages";
import { openPdf } from "./pdfjs";

const name = PDFName.of;
const MIN_IMAGE_BYTES = 8 * 1024;

const jpegQuality = (quality) => 0.1 + 0.8 * quality;
const maxImageSide = (quality) => Math.round(700 + 1600 * quality);

// Browsers rotate JPEGs by their EXIF tag but PDF viewers ignore it, so the tag
// has to go before the browser decodes an image that came out of a PDF.
function withoutExif(bytes) {
  const parts = [bytes.subarray(0, 2)];
  let pos = 2;
  while (pos + 4 <= bytes.length && bytes[pos] === 0xff && bytes[pos + 1] !== 0xda) {
    const end = pos + 2 + ((bytes[pos + 2] << 8) | bytes[pos + 3]);
    if (bytes[pos + 1] !== 0xe1) parts.push(bytes.subarray(pos, end));
    pos = end;
  }
  parts.push(bytes.subarray(pos));
  return new Blob(parts, { type: "image/jpeg" });
}

async function encodeJpeg(source, width, height, quality) {
  const scale = Math.min(1, maxImageSide(quality) / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  try {
    const context = canvas.getContext("2d", { alpha: false });
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToBlob(canvas, "image/jpeg", jpegQuality(quality));
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    freeCanvas(canvas);
  }
}

function canRecompress(image) {
  const { softMask, mask, stream, bitsPerComponent, isStencil, isLossy } = image;
  const hasMatte = softMask instanceof PDFStream && softMask.dict.has(name("Matte"));
  return (
    !isStencil &&
    !hasMatte &&
    !(mask instanceof PDFArray) &&
    !stream.dict.has(name("SMaskInData")) &&
    stream.contents.length > MIN_IMAGE_BYTES &&
    (isLossy || bitsPerComponent === 8 || bitsPerComponent === 16)
  );
}

function replaceImage(doc, image, jpeg) {
  if (jpeg.bytes.length > image.stream.contents.length * 0.9) return;
  const { dict } = image.stream;
  dict.delete(name("DecodeParms"));
  dict.delete(name("Decode"));
  dict.set(name("Filter"), name("DCTDecode"));
  dict.set(name("BitsPerComponent"), doc.context.obj(8));
  dict.set(name("Width"), doc.context.obj(jpeg.width));
  dict.set(name("Height"), doc.context.obj(jpeg.height));
  if (!(image.isJpegFile && image.channels === 3)) dict.set(name("ColorSpace"), name("DeviceRGB"));
  doc.context.assign(image.ref, PDFRawStream.of(dict, jpeg.bytes));
}

function deflatePlainStreams(doc) {
  for (const [ref, stream] of doc.context.enumerateIndirectObjects()) {
    if (!(stream instanceof PDFRawStream) || stream.contents.length < 512) continue;
    const { dict } = stream;
    if (dict.has(name("Filter")) || dict.has(name("F")) || dict.get(name("Type")) === name("Metadata")) continue;
    const { contents } = doc.context.flateStream(stream.contents);
    if (contents.length >= stream.contents.length) continue;
    dict.set(name("Filter"), name("FlateDecode"));
    doc.context.assign(ref, PDFRawStream.of(dict, contents));
  }
}

// Shrinks the pictures inside the PDF and leaves text, links and vectors alone.
async function shrinkImages(doc, quality, onProgress) {
  const images = listImages(doc).filter(canRecompress);
  let done = 0;
  const step = () => onProgress(++done / images.length);

  const queue = images.filter((image) => image.isJpegFile);
  const recompressNext = async () => {
    for (let image = queue.shift(); image; image = queue.shift()) {
      try {
        const bitmap = await createImageBitmap(withoutExif(image.stream.contents), {
          colorSpaceConversion: "none",
        });
        try {
          replaceImage(doc, image, await encodeJpeg(bitmap, bitmap.width, bitmap.height, quality));
        } finally {
          bitmap.close();
        }
      } catch (error) {
        console.warn("Kept an image that could not be recompressed:", error);
      }
      step();
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_DECODES }, recompressNext));

  const others = images.filter((image) => !image.isJpegFile);
  await renderImages(
    doc,
    others,
    { withAlpha: false, maxSide: maxImageSide(quality) },
    async (image, canvas) => {
      if (canvas) replaceImage(doc, image, await encodeJpeg(canvas, canvas.width, canvas.height, quality));
      step();
    }
  );

  deflatePlainStreams(doc);
  return doc.save({ updateFieldAppearances: false, addDefaultPage: false, objectsPerTick: 500 });
}

// Redraws every page as one JPEG. Gives up once the result passes maxBytes.
async function flattenPages(pdf, quality, maxBytes, onProgress) {
  const out = await PDFDocument.create();
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  let total = 0;
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const size = page.getViewport({ scale: 1 });
      const scale = Math.min(1.2 + 0.8 * quality, 2600 / Math.max(size.width, size.height));
      const viewport = page.getViewport({ scale });
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      await page.render({ canvasContext: context, viewport }).promise;
      page.cleanup();

      const blob = await canvasToBlob(canvas, "image/jpeg", jpegQuality(quality));
      total += blob.size;
      if (total > maxBytes) return null;
      const image = await out.embedJpg(await blob.arrayBuffer());
      out
        .addPage([size.width, size.height])
        .drawImage(image, { x: 0, y: 0, width: size.width, height: size.height });
      onProgress(i / pdf.numPages);
    }
  } finally {
    freeCanvas(canvas);
  }
  const bytes = await out.save();
  return bytes.length <= maxBytes ? bytes : null;
}

export async function compressPdf(file, quality, onProgress = () => {}) {
  const original = new Uint8Array(await file.arrayBuffer());
  let best = original;
  let numPages = 0;

  try {
    const doc = await loadPdfLibDoc(original);
    numPages = doc.getPageCount();
    const shrunk = await shrinkImages(doc, quality, onProgress);
    if (shrunk.length < best.length) best = shrunk;
  } catch (error) {
    console.warn("Falling back to page images:", error);
  }

  // Flattening loses selectable text, so it is only tried when shrinking the
  // pictures barely helped, and only kept when it at least halves the file.
  const flatteningCouldHelp =
    !numPages || (best.length > original.length * 0.7 && best.length / numPages > 100 * 1024);
  let flattened = false;
  if (flatteningCouldHelp) {
    const { pdf, close } = await openPdf(original);
    try {
      const bytes = await flattenPages(pdf, quality, best.length * 0.5, onProgress);
      if (bytes) {
        best = bytes;
        flattened = true;
      }
    } finally {
      close();
    }
  }

  return {
    blob: best === original ? file : new Blob([best], { type: "application/pdf" }),
    size: best.length,
    unchanged: best === original,
    flattened,
  };
}
