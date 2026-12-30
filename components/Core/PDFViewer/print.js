const DPI = 150;

const hiddenFrame = () => {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  return frame;
};

const loaded = (element) =>
  new Promise((resolve, reject) => {
    element.onload = resolve;
    element.onerror = reject;
  });

// Chrome and Edge print the file itself, at full quality.
const printsFiles = () => navigator.pdfViewerEnabled && !!window.chrome;

async function printFile(url, frame) {
  frame.src = url;
  document.body.append(frame);
  await loaded(frame);
}

/** Other browsers cannot print a PDF from a page, so they get a picture of every page. */
async function printPictures(pdf, frame, { signal, onProgress }) {
  document.body.append(frame);
  const doc = frame.contentDocument;
  const { width, height } = (await pdf.getPage(1)).getViewport({ scale: 1 });
  const style = doc.createElement("style");
  style.textContent = `@page{size:${width}pt ${height}pt;margin:0}body{margin:0}img{display:block;width:100vw;height:100vh;object-fit:contain;break-after:page}img:last-child{break-after:auto}`;
  doc.head.append(style);
  for (let i = 1; i <= pdf.numPages; i += 1) {
    signal.throwIfAborted();
    onProgress(i, pdf.numPages);
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: DPI / 72 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport, intent: "print" }).promise;
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    canvas.width = 0;
    page.cleanup();
    const image = doc.createElement("img");
    const ready = loaded(image);
    image.src = URL.createObjectURL(blob);
    doc.body.append(image);
    await ready;
  }
}

/** Opens the print dialog. `locked` files would ask for their password again, so they are printed as pictures. */
export async function printPdf(pdf, url, { locked, signal, onProgress }) {
  const frame = hiddenFrame();
  const remove = () => {
    frame.contentDocument?.querySelectorAll("img").forEach((image) => URL.revokeObjectURL(image.src));
    frame.remove();
  };
  try {
    if (printsFiles() && !locked) await printFile(url, frame);
    else await printPictures(pdf, frame, { signal, onProgress });
    signal.throwIfAborted();
    frame.contentWindow.focus();
    frame.contentWindow.print();
  } catch (error) {
    remove();
    throw error;
  }
  // The dialog may still be reading the frame, so the caller removes it later.
  return remove;
}
