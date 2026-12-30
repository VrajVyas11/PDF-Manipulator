// Keeps a page's canvases up to date.
//
// `full` is the page as it is now. `lift` splits the page while something is being moved: `under`
// is the page without the selected elements and `ghost` is only those elements, so they can follow
// the pointer without waiting for the PDF engine.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Superseded } from '@/lib/pdf-engine/client';
import { quadToBox, unionBox } from '@/lib/pdf-engine/matrix';
import { cssQuad } from './model';

const MAX_PIXELS = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 5e6 : 12e6;
const NO_ITEMS = '{}';

const show = (canvas, bitmap) => {
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('bitmaprenderer').transferFromImageBitmap(bitmap);
};

const without = (items, ids) => {
  const skip = new Set(ids);
  return JSON.stringify(Object.entries(items).filter(([id]) => !skip.has(id)));
};

/**
 * `below` are the page's edits with whatever is being pushed down. `held` is set while typed text
 * covers its element: the split page then stays up even when it is a moment behind.
 */
export const usePainting = ({ editor, entry, below, css, size, scale, cssScale, selection, current, typing, held }) => {
  const { items } = entry.edits;
  const full = useRef(null);
  const under = useRef(null);
  const ghost = useRef(null);
  const [fullKey, setFullKey] = useState(null);
  const [lift, setLift] = useState(null);
  const [problem, setProblem] = useState(null);

  const dpr = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 3);
  const wanted = scale * dpr;
  const limited = Math.min(wanted, Math.sqrt(MAX_PIXELS / (size[0] * size[1])));
  const width = Math.max(1, Math.round(size[0] * limited));
  const height = Math.max(1, Math.round(size[1] * limited));
  const turns = entry.rotate / 90;
  const itemsKey = useMemo(() => (Object.keys(items).length ? JSON.stringify(items) : NO_ITEMS), [items]);
  const key = `${itemsKey}|${turns}`;
  const belowKey = useMemo(() => (below === items ? itemsKey : JSON.stringify(below)), [below, items, itemsKey]);
  const sizeKey = `${width}x${height}|${turns}`;
  const blank = entry.src === null;

  useEffect(() => {
    if (blank) return undefined;
    const surface = `full:${entry.id}`;
    let live = true;
    editor.engine
      .render(surface, { index: entry.src, edits: { items }, width, height, turns }, current ? 1 : 4)
      .then(({ bitmap, boxes }) => {
        if (!live || !full.current) {
          bitmap.close();
          return;
        }
        show(full.current, bitmap);
        const had = editor.state.boxes[entry.id];
        if (JSON.stringify(had || {}) !== JSON.stringify(boxes)) editor.set({ boxes: { ...editor.state.boxes, [entry.id]: boxes } });
        setProblem(null);
        setFullKey(key);
      })
      .catch((error) => {
        if (live && !(error instanceof Superseded) && !editor.engine.closed) setProblem(error.message);
      });
    return () => {
      live = false;
      editor.engine.cancel(surface);
    };
    // `items` is covered by its key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, entry.id, entry.src, key, width, height, blank]);

  // Prepare to move whatever is selected.
  const ids = useMemo(() => selection.filter((o) => o.el).map((o) => o.id), [selection]);
  const idsKey = ids.join();
  const lines = useMemo(() => selection.flatMap((o) => (o.el?.para && !o.copy ? [o.id, ...o.el.lines] : [o.id])), [selection]);

  useEffect(() => {
    if (blank || !idsKey || !css) return undefined;
    let live = true;
    const surfaces = [`under:${entry.id}`, `ghost:${entry.id}`];
    const timer = setTimeout(async () => {
      const box = selection.filter((o) => o.el).reduce((b, o) => unionBox(b, quadToBox(cssQuad(o, css))), null);
      const f = width / (size[0] * cssScale);
      const pad = Math.min(60, 8 + (box[3] - box[1]) * 0.3);
      const x0 = Math.floor(Math.max(-width * 0.25, (box[0] - pad) * f));
      const y0 = Math.floor(Math.max(-height * 0.25, (box[1] - pad) * f));
      const x1 = Math.ceil(Math.min(width * 1.25, (box[2] + pad) * f));
      const y1 = Math.ceil(Math.min(height * 1.25, (box[3] + pad) * f));
      if (x1 <= x0 || y1 <= y0) return;
      const target = { index: entry.src, edits: { items: below }, width, height, turns };
      try {
        const [a, b] = await Promise.all([
          editor.engine.render(surfaces[0], { ...target, hide: ids }, typing ? 0 : 2),
          typing ? null : editor.engine.render(surfaces[1], { ...target, only: ids, crop: [x0, y0, x1 - x0, y1 - y0] }, 2),
        ]);
        if (!live || !under.current) {
          a.bitmap.close();
          b?.bitmap.close();
          return;
        }
        show(under.current, a.bitmap);
        if (b) show(ghost.current, b.bitmap);
        setLift({
          key: idsKey,
          lines,
          turns,
          whole: !!b,
          others: without(below, lines),
          rect: { left: `${(x0 / width) * 100}%`, top: `${(y0 / height) * 100}%`, width: `${((x1 - x0) / width) * 100}%`, height: `${((y1 - y0) / height) * 100}%` },
          from: new Map(selection.map((o) => [o.id, o.edit])),
        });
      } catch (error) {
        // Without a lift, the drag shows a cut-out of the page instead.
        if (!(error instanceof Superseded)) console.warn(error);
      }
    }, typing ? 0 : 90);
    return () => {
      live = false;
      clearTimeout(timer);
      surfaces.forEach((s) => editor.engine.cancel(s));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, entry.id, idsKey, belowKey, sizeKey, blank, !css]);

  /** Until the lift is ready, move a cut-out of the page as it is. */
  const cutOut = async () => {
    const canvas = full.current;
    if (!canvas?.width || blank || !idsKey) return;
    const box = selection.filter((o) => o.el).reduce((b, o) => unionBox(b, quadToBox(cssQuad(o, css))), null);
    const f = canvas.width / (size[0] * cssScale);
    const x0 = Math.max(0, Math.floor(box[0] * f - 1));
    const y0 = Math.max(0, Math.floor(box[1] * f - 1));
    const w = Math.min(canvas.width, Math.ceil(box[2] * f + 1)) - x0;
    const h = Math.min(canvas.height, Math.ceil(box[3] * f + 1)) - y0;
    if (w < 1 || h < 1) return;
    const bitmap = await createImageBitmap(canvas, x0, y0, w, h);
    if (!ghost.current || !editor.state.live) {
      bitmap.close();
      return;
    }
    show(ghost.current, bitmap);
    const part = (v, all) => `${(v / all) * 100}%`;
    setLift({
      key: idsKey,
      lines,
      turns,
      partial: true,
      whole: true,
      others: without(items, lines),
      rect: { left: part(x0, canvas.width), top: part(y0, canvas.height), width: part(w, canvas.width), height: part(h, canvas.height) },
      from: new Map(selection.map((o) => [o.id, o.edit])),
    });
  };

  const fresh = blank || fullKey === key;
  const usable = !!lift && lift.turns === turns && (held || lift.others === without(below, lift.lines));

  return { full, under, ghost, lift: usable ? lift : null, liftKey: idsKey, fresh, ready: blank || fullKey !== null, problem, capped: !blank && limited < wanted * 0.98, wanted, cutOut };
};
