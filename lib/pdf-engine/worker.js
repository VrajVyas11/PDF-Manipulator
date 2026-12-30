import { EditorDocument } from './document';
import { faceUrl } from './layout';
import { PasswordError, Renderer } from './renderer';
import { TrueTypeFont } from './ttf';

let renderer;
let doc;
// Bundlers may start this worker from a blob, where relative addresses mean nothing.
let origin = self.location.origin;

const fetchBytes = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
};

const start = () => {
  renderer ||= fetchBytes(new URL(String(new URL('@embedpdf/pdfium/pdfium.wasm', import.meta.url)), origin)).then((wasm) => Renderer.create(wasm.buffer));
  return renderer;
};

const loadFace = async (name) => new TrueTypeFont(await fetchBytes(new URL(faceUrl(name), origin)));

const handlers = {
  async warm(args) {
    origin = args.origin;
    await start();
  },
  async open({ bytes, password }) {
    const engine = await start();
    const next = new EditorDocument(bytes, engine, { loadFace }, password);
    doc?.close();
    doc = next;
    return { sizes: doc.pageSizes };
  },
  describe: ({ index }) => doc.describe(index),
  layout: ({ index, id, text }) => doc.layoutText(index, id, text),
  async render({ index, ...options }) {
    const { image, boxes } = await doc.render(index, options);
    const bitmap = await createImageBitmap(new ImageData(image.data, image.width, image.height));
    return { value: { bitmap, boxes }, transfer: [bitmap] };
  },
  async webFonts({ index, styles }) {
    return (await doc.webFonts(index, styles)).map(({ file, ...rest }) => ({ ...rest, file: file.slice() }));
  },
  asset: ({ id, bytes, mime }) => doc.addAsset(id, { bytes, mime }),
  async export({ state }, progress) {
    const value = await doc.export(state, progress);
    return { value, transfer: [value.buffer] };
  },
  close() {
    doc?.close();
    doc = null;
  },
};

// One request at a time: composing a page mutates its cached preview document.
let queue = Promise.resolve();

self.onmessage = ({ data: { id, op, args } }) => {
  queue = queue.then(async () => {
    try {
      const result = await handlers[op](args || {}, (done, total) => self.postMessage({ id, progress: done / total }));
      if (result?.transfer) self.postMessage({ id, value: result.value }, result.transfer);
      else self.postMessage({ id, value: result });
    } catch (error) {
      self.postMessage({
        id,
        error: { message: error?.message || 'Something went wrong.', password: error instanceof PasswordError, fatal: error instanceof WebAssembly.RuntimeError },
      });
    }
  });
};
