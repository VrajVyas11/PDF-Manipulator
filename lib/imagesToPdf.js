import {
  PDFDocument,
  PDFHexString,
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
} from "pdf-lib";
import { pageFor } from "./imagePage";
import { canvasToBlob, freeCanvas } from "./pdfImages";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function jpegOrientation(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 2;
  while (pos + 10 < bytes.length && bytes[pos] === 0xff && bytes[pos + 1] !== 0xda) {
    if (bytes[pos + 1] === 0xe1 && view.getUint32(pos + 4) === 0x45786966) {
      const tiff = pos + 10;
      const little = view.getUint16(tiff) === 0x4949;
      const directory = tiff + view.getUint32(tiff + 4, little);
      const count = view.getUint16(directory, little);
      for (let i = 0; i < count; i++) {
        const entry = directory + 2 + i * 12;
        if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little);
      }
    }
    pos += 2 + view.getUint16(pos + 2);
  }
  return 1;
}

// Maps the stored pixels (w x h) onto the page the way the EXIF tag asks for,
// so the JPEG itself is embedded untouched.
const ORIENTATION_MATRIX = {
  1: (w, h) => [w, 0, 0, h, 0, 0],
  2: (w, h) => [-w, 0, 0, h, w, 0],
  3: (w, h) => [-w, 0, 0, -h, w, h],
  4: (w, h) => [w, 0, 0, -h, 0, h],
  5: (w, h) => [0, -w, -h, 0, h, w],
  6: (w, h) => [0, -w, h, 0, 0, w],
  7: (w, h) => [0, w, h, 0, 0, 0],
  8: (w, h) => [0, w, -h, 0, h, 0],
};

// Turns a picture of w x h clockwise and moves it back to the corner of the page.
const TURN_MATRIX = {
  0: () => [1, 0, 0, 1, 0, 0],
  90: (w) => [0, -1, 1, 0, 0, w],
  180: (w, h) => [-1, 0, 0, -1, w, h],
  270: (w, h) => [0, 1, -1, 0, h, 0],
};

// PNG pixel data is already in a form PDF understands, so images without
// transparency go in as they are instead of being decoded and compressed again.
async function embedPlainPng(doc, file, bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const [bitDepth, colorType, , , interlaced] = bytes.subarray(24, 29);
  if (interlaced || ![0, 2, 3].includes(colorType)) return null;

  const data = [];
  let palette;
  for (let pos = 8; pos + 8 <= bytes.length; ) {
    const length = view.getUint32(pos);
    const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    const chunk = bytes.subarray(pos + 8, pos + 8 + length);
    if (type === "tRNS") return null;
    if (type === "PLTE") palette = chunk;
    if (type === "IDAT") data.push(chunk);
    pos += 12 + length;
  }
  (await createImageBitmap(file)).close();

  let colorSpace = colorType === 2 ? "DeviceRGB" : "DeviceGray";
  if (colorType === 3) {
    const hex = Array.from(palette, (byte) => byte.toString(16).padStart(2, "0")).join("");
    colorSpace = ["Indexed", "DeviceRGB", palette.length / 3 - 1, PDFHexString.of(hex)];
  }
  const stream = doc.context.stream(new Uint8Array(await new Blob(data).arrayBuffer()), {
    Type: "XObject",
    Subtype: "Image",
    Width: width,
    Height: height,
    ColorSpace: colorSpace,
    BitsPerComponent: bitDepth,
    Filter: "FlateDecode",
    DecodeParms: {
      Predictor: 15,
      Colors: colorType === 2 ? 3 : 1,
      BitsPerComponent: bitDepth,
      Columns: width,
    },
  });
  return { ref: doc.context.register(stream), width, height };
}

async function embedThroughCanvas(doc, file) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  try {
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0);
    let opaque = file.type === "image/bmp";
    if (!opaque) {
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      opaque = true;
      for (let i = 3; i < data.length && opaque; i += 4) opaque = data[i] === 255;
    }
    const blob = await canvasToBlob(canvas, opaque ? "image/jpeg" : "image/png", 0.92);
    const bytes = await blob.arrayBuffer();
    return opaque ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
  } finally {
    bitmap.close();
    freeCanvas(canvas);
  }
}

async function embedImage(doc, file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const image = await doc.embedJpg(bytes);
    try {
      return { image, orientation: jpegOrientation(bytes) };
    } catch {
      // A malformed EXIF block only costs us the rotation hint.
      return { image, orientation: 1 };
    }
  }
  if (PNG_SIGNATURE.every((byte, i) => bytes[i] === byte))
    return { image: (await embedPlainPng(doc, file, bytes)) ?? (await doc.embedPng(bytes)), orientation: 1 };
  return { image: await embedThroughCanvas(doc, file), orientation: 1 };
}

async function addImagePage(doc, { file, rotation }, options) {
  const { image, orientation } = await embedImage(doc, file);
  // Writes the image into the document now, so its source bytes can be freed.
  await image.embed?.();

  const upright = orientation >= 5 && orientation <= 8 ? [image.height, image.width] : [image.width, image.height];
  const [width, height] = rotation % 180 ? [...upright].reverse() : upright;
  const { size, scale } = pageFor(width, height, options);
  const page = doc.addPage(size);
  const key = page.node.newXObject("Image", image.ref);
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(scale, 0, 0, scale, (size[0] - width * scale) / 2, (size[1] - height * scale) / 2),
    concatTransformationMatrix(...TURN_MATRIX[rotation](...upright)),
    concatTransformationMatrix(...(ORIENTATION_MATRIX[orientation] ?? ORIENTATION_MATRIX[1])(image.width, image.height)),
    drawObject(key),
    popGraphicsState()
  );
}

/**
 * Puts each picture on a page of its own.
 * `items`: [{ file, rotation }], rotation clockwise in quarter turns.
 * `options`: { paper: "fit" | "a4" | "letter", direction: "auto" | "portrait" | "landscape", margin: "none" | "small" | "large", separate }
 * Returns the finished files, one for each picture with `separate`, and the names of pictures that could not be read.
 */
export async function imagesToPdf(items, options, onProgress = () => {}) {
  const files = [];
  const skipped = [];
  const finish = async (doc, name) => files.push({ name, blob: new Blob([await doc.save()], { type: "application/pdf" }) });
  let doc = await PDFDocument.create();
  for (const [i, item] of items.entries()) {
    try {
      await addImagePage(doc, item, options);
      if (options.separate) await finish(doc, `${item.file.name.replace(/\.[^.]+$/, "")}.pdf`);
    } catch (error) {
      console.warn(`Skipped ${item.file.name}:`, error);
      skipped.push(item.file.name);
    }
    if (options.separate) doc = await PDFDocument.create();
    onProgress((i + 1) / items.length);
    // Lets the browser paint between images.
    await new Promise((resolve) => setTimeout(resolve));
  }
  if (!options.separate && doc.getPageCount()) await finish(doc, "images.pdf");
  return { files, skipped };
}
