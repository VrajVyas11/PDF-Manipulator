// The one place that loads pdf.js.
// public/pdfjs holds the cmaps, standard_fonts, wasm and iccs folders of the installed pdfjs-dist.
// Copy them again whenever that package is upgraded, without the quickjs files: they run scripts inside PDFs, which this app does not do.

const CLOSE_TIMEOUT = 3000;

// One worker is started ahead, so opening a file is quick and works when the connection drops.
let spare = null;
const startWorker = () => new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url), { type: "module" });

/** Loads all that `openPdf` needs. */
export async function warmReader() {
  await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (spare) return;
  const port = startWorker();
  port.addEventListener("error", () => {
    if (spare === port) spare = null;
  });
  spare = port;
}

/**
 * Opens a PDF in a worker of its own and leaves `bytes` untouched.
 * Rejects with the pdf.js error: PasswordException, InvalidPDFException and so on.
 * Call `close()` when done. It frees the worker and all memory of the document.
 */
export async function openPdf(bytes, { password } = {}) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const port = spare ?? startWorker();
  spare = null;
  const worker = new pdfjs.PDFWorker({ port });
  const asset = (folder) => new URL(`/pdfjs/${folder}/`, window.location.origin).href;
  const task = pdfjs.getDocument({
    // pdf.js transfers this buffer to its worker, which would empty the caller's copy.
    data: bytes.slice(),
    password,
    worker,
    cMapUrl: asset("cmaps"),
    standardFontDataUrl: asset("standard_fonts"),
    wasmUrl: asset("wasm"),
    iccUrl: asset("iccs"),
  });

  let closing;
  const close = () => {
    const stop = () => {
      worker.destroy();
      port.terminate();
    };
    // A clean shutdown also removes the document's fonts from the page. A stuck worker is ended anyway.
    closing ||= Promise.race([task.destroy(), new Promise((resolve) => setTimeout(resolve, CLOSE_TIMEOUT))]).catch(() => {}).then(stop);
    return closing;
  };

  try {
    const crashed = new Promise((_, reject) => {
      port.addEventListener("error", () => reject(new Error("The PDF reader could not start.")), { once: true });
    });
    return { pdf: await Promise.race([task.promise, crashed]), pdfjs, close };
  } catch (error) {
    close();
    throw error;
  }
}
