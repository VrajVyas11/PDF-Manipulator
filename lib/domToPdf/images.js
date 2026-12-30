// Pictures of the page as PDF images. JPEG files go in untouched, everything else through a canvas.

const MAX_SIDE = 5000;

/** An image object from canvas pixels, with a mask when it is not opaque. */
export const rgbaImage = (embedder, data, width, height) => {
  const { context } = embedder;
  const rgb = new Uint8Array(width * height * 3);
  const alpha = new Uint8Array(width * height);
  let opaque = true;
  for (let i = 0, j = 0, k = 0; i < data.length; i += 4, k++) {
    rgb[j++] = data[i];
    rgb[j++] = data[i + 1];
    rgb[j++] = data[i + 2];
    alpha[k] = data[i + 3];
    if (data[i + 3] !== 255) opaque = false;
  }
  const common = { Type: 'XObject', Subtype: 'Image', Width: width, Height: height, BitsPerComponent: 8 };
  const dict = { ...common, ColorSpace: 'DeviceRGB' };
  if (!opaque) dict.SMask = embedder.register(context.flateStream(alpha, { ...common, ColorSpace: 'DeviceGray' }));
  return embedder.register(context.flateStream(rgb, dict));
};

/** Whether a JPEG asks to be turned or mirrored when shown. */
const isTurned = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let p = 2; p + 10 < view.byteLength && view.getUint8(p) === 0xff; p += 2 + view.getUint16(p + 2)) {
    const marker = view.getUint8(p + 1);
    if (marker === 0xda) return false;
    if (marker !== 0xe1 || view.getUint32(p + 4) !== 0x45786966) continue;
    const tiff = p + 10;
    const little = view.getUint16(tiff) === 0x4949;
    const entries = tiff + view.getUint32(tiff + 4, little);
    if (entries + 2 > view.byteLength) return false;
    const count = view.getUint16(entries, little);
    for (let i = 0; i < count && entries + 14 + i * 12 <= view.byteLength; i++) {
      const at = entries + 2 + i * 12;
      if (view.getUint16(at, little) === 0x0112) return view.getUint16(at + 8, little) > 1;
    }
  }
  return false;
};

export class ImageStore {
  constructor(embedder) {
    this.embedder = embedder;
    this.known = new Map();
  }

  /** @param {HTMLImageElement | HTMLCanvasElement} source */
  async embed(source) {
    const key = source.currentSrc || source.src || source;
    if (!this.known.has(key)) this.known.set(key, await this.read(source).catch(() => null));
    return this.known.get(key);
  }

  async read(source) {
    const { embedder } = this;
    const natural = { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height };
    if (!natural.width || !natural.height) return null;
    if (source.src) {
      const bytes = new Uint8Array(await (await fetch(source.currentSrc || source.src)).arrayBuffer());
      if (bytes[0] === 0xff && bytes[1] === 0xd8 && !isTurned(bytes)) {
        try {
          const image = await embedder.doc.embedJpg(bytes);
          await image.embed();
          return image.ref;
        } catch {
          // Not a plain JPEG after all: the canvas below still reads it.
        }
      }
    }
    const scale = Math.min(1, MAX_SIDE / Math.max(natural.width, natural.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(natural.width * scale));
    canvas.height = Math.max(1, Math.round(natural.height * scale));
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(source, 0, 0, canvas.width, canvas.height);
    return rgbaImage(embedder, g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
  }
}
