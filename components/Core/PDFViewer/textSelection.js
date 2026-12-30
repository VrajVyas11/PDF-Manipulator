// Text of a page is many separate spans. Without help a drag that leaves a span selects to the end of the page,
// so a filler element is kept right behind the last selected span, as in pdf.js's own viewer.

const layers = new Map();
let listening = null;
let previous = null;

const reset = (filler, layer) => {
  layer.append(filler);
  filler.style.width = "";
  filler.style.height = "";
  filler.style.userSelect = "";
  layer.classList.remove("pv-selecting");
};

function followSelection() {
  const selection = document.getSelection();
  if (!selection.rangeCount) {
    layers.forEach(reset);
    return;
  }
  const range = selection.getRangeAt(0);
  layers.forEach((filler, layer) => {
    if (range.intersectsNode(layer)) layer.classList.add("pv-selecting");
    else reset(filler, layer);
  });
  const movesStart =
    previous && (range.compareBoundaryPoints(Range.END_TO_END, previous) === 0 || range.compareBoundaryPoints(Range.START_TO_END, previous) === 0);
  previous = range.cloneRange();
  let anchor = movesStart ? range.startContainer : range.endContainer;
  if (anchor.nodeType === Node.TEXT_NODE) anchor = anchor.parentNode;
  if (!movesStart && range.endOffset === 0) {
    while (anchor && !anchor.previousSibling) anchor = anchor.parentNode;
    anchor = anchor?.previousSibling;
  }
  const layer = anchor?.parentElement?.closest(".pv-text");
  const filler = layers.get(layer);
  if (!filler || anchor === filler) return;
  filler.style.width = layer.style.width;
  filler.style.height = layer.style.height;
  filler.style.userSelect = "text";
  anchor.parentElement.insertBefore(filler, movesStart ? anchor : anchor.nextSibling);
}

/** Makes selecting in a finished text layer smooth. Returns the function that stops it. */
export function smoothSelection(layer) {
  const filler = document.createElement("div");
  filler.className = "pv-end";
  layer.append(filler);
  layers.set(layer, filler);
  if (!listening) {
    listening = new AbortController();
    const { signal } = listening;
    const stop = () => layers.forEach(reset);
    document.addEventListener("selectionchange", followSelection, { signal });
    document.addEventListener("pointerup", stop, { signal });
    window.addEventListener("blur", stop, { signal });
  }
  return () => {
    layers.delete(layer);
    if (layers.size) return;
    listening.abort();
    listening = null;
    previous = null;
  };
}
