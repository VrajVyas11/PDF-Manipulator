// PDFium wrapper: open documents and paint pages to RGBA.
import { init } from '@embedpdf/pdfium';

const RENDER_ANNOTATIONS = 0x01;
const REVERSE_BYTE_ORDER = 0x10;
const REMOVE_SECURITY = 3;
const ERROR_PASSWORD = 4;
const PAGE_CACHE = 6;

export class PasswordError extends Error {
  constructor() {
    super('This PDF is protected with a password.');
    this.name = 'PasswordError';
  }
}

export class Renderer {
  static async create(wasmBinary) {
    const pdfium = await init({ wasmBinary });
    pdfium.PDFiumExt_Init();
    return new Renderer(pdfium);
  }

  constructor(pdfium) {
    this.m = pdfium;
    this.rt = pdfium.pdfium;
  }

  open(bytes, password = '') {
    const ptr = this.rt.wasmExports.malloc(bytes.length);
    if (!ptr) throw new Error('This PDF is too large for the memory available.');
    this.rt.HEAPU8.set(bytes, ptr);
    const doc = this.m.FPDF_LoadMemDocument(ptr, bytes.length, password);
    if (!doc) {
      const code = this.m.FPDF_GetLastError();
      this.rt.wasmExports.free(ptr);
      if (code === ERROR_PASSWORD) throw new PasswordError();
      throw new Error('This file could not be read as a PDF. It may be damaged.');
    }
    return new RenderDoc(this, doc, ptr);
  }
}

class RenderDoc {
  constructor(renderer, doc, ptr) {
    this.r = renderer;
    this.m = renderer.m;
    this.rt = renderer.rt;
    this.doc = doc;
    this.ptr = ptr;
    this.pages = new Map();
  }

  get pageCount() {
    return this.m.FPDF_GetPageCount(this.doc);
  }

  get encrypted() {
    return this.m.FPDF_GetSecurityHandlerRevision(this.doc) >= 0;
  }

  /** Displayed page size in points, rotation included. */
  pageSize(index) {
    const at = this.rt.wasmExports.malloc(8);
    const ok = this.m.FPDF_GetPageSizeByIndexF(this.doc, index, at);
    const size = ok ? [this.rt.getValue(at, 'float'), this.rt.getValue(at + 4, 'float')] : [612, 792];
    this.rt.wasmExports.free(at);
    return size;
  }

  page(index) {
    let page = this.pages.get(index);
    if (page) this.pages.delete(index);
    else {
      page = this.m.FPDF_LoadPage(this.doc, index);
      if (!page) throw new Error(`Page ${index + 1} could not be read.`);
    }
    this.pages.set(index, page);
    if (this.pages.size > PAGE_CACHE) {
      const [oldest, handle] = this.pages.entries().next().value;
      this.m.FPDF_ClosePage(handle);
      this.pages.delete(oldest);
    }
    return page;
  }

  /**
   * Paint a page, or the part of it inside `crop` (pixels at the target scale).
   * `turns` adds quarter turns on top of the page's own rotation.
   */
  render(index, { width, height, crop, turns = 0, transparent = false }) {
    const { m, rt } = this;
    const [x, y, w, h] = crop || [0, 0, width, height];
    const page = this.page(index);
    const size = w * h * 4;
    const buffer = rt.wasmExports.malloc(size);
    if (!buffer) throw new Error('Not enough memory to draw this page.');
    const bitmap = m.FPDFBitmap_CreateEx(w, h, 4, buffer, w * 4);
    try {
      m.FPDFBitmap_FillRect(bitmap, 0, 0, w, h, transparent ? 0 : 0xffffffff);
      m.FPDF_RenderPageBitmap(bitmap, page, -x, -y, width, height, turns, RENDER_ANNOTATIONS | REVERSE_BYTE_ORDER);
      return { width: w, height: h, data: new Uint8ClampedArray(rt.HEAPU8.slice(buffer, buffer + size).buffer) };
    } finally {
      m.FPDFBitmap_Destroy(bitmap);
      rt.wasmExports.free(buffer);
    }
  }

  /**
   * The document rewritten by PDFium: repaired cross references and no encryption. With `rebuild`
   * the pages are imported into a new document, which survives damage a plain save carries over.
   */
  rewrite({ rebuild = false } = {}) {
    const { m, rt } = this;
    const writer = m.PDFiumExt_OpenFileWriter();
    const fresh = rebuild ? m.FPDF_CreateNewDocument() : 0;
    try {
      if (fresh && !m.FPDF_ImportPagesByIndex(fresh, this.doc, 0, 0, 0)) throw new Error('This PDF could not be prepared for editing.');
      m.FPDF_SaveAsCopy(fresh || this.doc, writer, REMOVE_SECURITY);
      const size = m.PDFiumExt_GetFileWriterSize(writer);
      if (!size) throw new Error('This PDF could not be prepared for editing.');
      const at = rt.wasmExports.malloc(size);
      m.PDFiumExt_GetFileWriterData(writer, at, size);
      const out = rt.HEAPU8.slice(at, at + size);
      rt.wasmExports.free(at);
      return out;
    } finally {
      m.PDFiumExt_CloseFileWriter(writer);
      if (fresh) m.FPDF_CloseDocument(fresh);
    }
  }

  close() {
    for (const page of this.pages.values()) this.m.FPDF_ClosePage(page);
    this.pages.clear();
    this.m.FPDF_CloseDocument(this.doc);
    this.rt.wasmExports.free(this.ptr);
  }
}
