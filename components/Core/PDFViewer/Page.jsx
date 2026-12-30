import { memo, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CSS_UNITS } from "./usePdf";
import { smoothSelection } from "./textSelection";

// Phones refuse larger canvases.
const MAX_PIXELS = 16_000_000;
// Pages that only fly past while scrolling, and the steps of a zoom gesture, are not worth drawing.
const SETTLE_MS = 60;

const percent = (value, whole) => `${(100 * value) / whole}%`;

const safeUrl = (url) => (/^(https?|mailto):/i.test(url ?? "") ? url : null);

function useLinks(page, rotation) {
  const [links, setLinks] = useState([]);
  useEffect(() => {
    if (!page) return undefined;
    let live = true;
    const read = async () => {
      const annotations = await page.getAnnotations();
      if (!live) return;
      const viewport = page.getViewport({ scale: 1, rotation });
      setLinks(
        annotations
          .filter((a) => a.subtype === "Link" && (safeUrl(a.url) || a.dest))
          .map(({ id, url, dest, rect }) => {
            const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(rect);
            return {
              id,
              dest,
              url: safeUrl(url),
              style: {
                left: percent(Math.min(x1, x2), viewport.width),
                top: percent(Math.min(y1, y2), viewport.height),
                width: percent(Math.abs(x2 - x1), viewport.width),
                height: percent(Math.abs(y2 - y1), viewport.height),
              },
            };
          }),
      );
    };
    // The page is still readable without its links.
    read().catch(() => {});
    return () => {
      live = false;
    };
  }, [page, rotation]);
  return links;
}

/** Boxes around the found text, as percentages of the page so that they stay right at any zoom. */
function boxesOf(hits, spans, frame) {
  const whole = frame.getBoundingClientRect();
  return hits.map(({ from, to }) => {
    const boxes = [];
    for (let i = from.piece; i <= to.piece; i += 1) {
      const node = spans[i]?.firstChild;
      if (!node) continue;
      const range = document.createRange();
      range.setStart(node, i === from.piece ? Math.min(from.offset, node.length) : 0);
      range.setEnd(node, i === to.piece ? Math.min(to.offset + 1, node.length) : node.length);
      const box = range.getBoundingClientRect();
      if (!box.width) continue;
      boxes.push({
        left: percent(box.left - whole.left, whole.width),
        top: percent(box.top - whole.top, whole.height),
        width: percent(box.width, whole.width),
        height: percent(box.height, whole.height),
      });
    }
    return boxes;
  });
}

function Page({ pdf, pdfjs, index, scale, density, turn, left, top, width, height, hits, activeHit, onReveal, onGoTo }) {
  const frame = useRef(null);
  const paper = useRef(null);
  const text = useRef(null);
  const [page, setPage] = useState(null);
  const [drawn, setDrawn] = useState(false);
  const [failed, setFailed] = useState(false);
  const [spans, setSpans] = useState(null);
  const [marks, setMarks] = useState([]);
  const rotation = page ? (page.rotate + turn) % 360 : 0;
  const links = useLinks(page, rotation);

  useEffect(() => {
    let live = true;
    let loaded;
    pdf.getPage(index + 1).then(
      (p) => {
        if (!live) return;
        loaded = p;
        setPage(p);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      // Frees the pictures of the page. The page itself can be drawn again.
      loaded?.cleanup();
    };
  }, [pdf, index]);

  useEffect(() => {
    if (!page) return undefined;
    let task;
    const draw = async () => {
      const wanted = page.getViewport({ scale: scale * CSS_UNITS * density, rotation });
      const limit = Math.min(1, Math.sqrt(MAX_PIXELS / (wanted.width * wanted.height)));
      const viewport = page.getViewport({ scale: scale * CSS_UNITS * density * limit, rotation });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      canvas.className = "block h-full w-full";
      task = page.render({ canvas, viewport });
      await task.promise;
      const old = paper.current?.firstChild;
      paper.current?.replaceChildren(canvas);
      if (old) old.width = 0;
      setDrawn(true);
      setFailed(false);
    };
    const timer = setTimeout(() => {
      draw().catch((error) => error?.name !== "RenderingCancelledException" && setFailed(true));
    }, SETTLE_MS);
    return () => {
      clearTimeout(timer);
      task?.cancel();
    };
  }, [page, scale, density, rotation]);

  useEffect(() => {
    const holder = paper.current;
    return () => {
      if (holder.firstChild) holder.firstChild.width = 0;
    };
  }, []);

  useEffect(() => {
    if (!page) return undefined;
    const container = text.current;
    let live = true;
    let layer;
    let stopSelection;
    const build = async () => {
      const content = await page.getTextContent();
      if (!live) return;
      layer = new pdfjs.TextLayer({ textContentSource: content, container, viewport: page.getViewport({ scale: 1, rotation }) });
      await layer.render();
      if (!live) return;
      stopSelection = smoothSelection(container);
      setSpans(layer.textDivs);
    };
    // Without a text layer the page still shows, only its text cannot be selected.
    build().catch(() => {});
    return () => {
      live = false;
      layer?.cancel();
      stopSelection?.();
      container.replaceChildren();
      setSpans(null);
    };
  }, [page, pdfjs, rotation]);

  useEffect(() => {
    setMarks(hits && spans ? boxesOf(hits, spans, frame.current) : []);
  }, [hits, spans]);

  useEffect(() => {
    const [box] = marks[activeHit] ?? [];
    if (box) onReveal(index, parseFloat(box.left) / 100, parseFloat(box.top) / 100);
  }, [marks, activeHit, index, onReveal]);

  return (
    <div
      ref={frame}
      data-page={index + 1}
      data-drawn={drawn}
      className="absolute overflow-hidden bg-white"
      style={{ left, top, width, height, "--total-scale-factor": scale * CSS_UNITS * (page?.userUnit ?? 1) }}
    >
      <div ref={paper} className="absolute inset-0" />
      {marks.map((boxes, hit) =>
        boxes.map((box, i) => (
          <span
            key={`${hit}-${i}`}
            data-mark={hit === activeHit ? "active" : "match"}
            className={cn("pointer-events-none absolute rounded-[2px] mix-blend-multiply", hit === activeHit ? "bg-[#ff9f2e]" : "bg-[#ffe564]")}
            style={box}
          />
        )),
      )}
      <div ref={text} className="pv-text" />
      {links.map(({ id, url, dest, style: place }) =>
        url ? (
          <a key={id} href={url} title={url} target="_blank" rel="noopener noreferrer" className="absolute z-1 hover:bg-[#2f6df6]/15" style={place} />
        ) : (
          <button key={id} type="button" aria-label="Go to the linked page" onClick={() => onGoTo(dest)} className="absolute z-1 hover:bg-[#2f6df6]/15" style={place} />
        ),
      )}
      {!drawn && !failed && <div aria-hidden className="absolute inset-0 animate-pulse bg-neutral-200" />}
      {failed && !drawn && <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-slate-600">Page {index + 1} could not be shown.</p>}
    </div>
  );
}

export default memo(Page);
