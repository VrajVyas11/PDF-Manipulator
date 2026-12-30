import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { invert, isIdentity, mul, unionBox } from '@/lib/pdf-engine/matrix';
import AddedLayer from './AddedLayer';
import { PT } from './editor';
import { cssBox, cssQuad, moveObjects, objectsOf, pageSizeOf, pick, placeBox, toCss, toPdf } from './model';
import Selection, { lineBetween, track } from './Selection';
import { useEditor, useEditorState } from './store';
import { AddedTextEditor, OriginalTextEditor } from './TextEditing';
import { usePainting } from './usePainting';

const SNAP = 5;
const EMPTY = [];
const DRAWS = new Set(['rect', 'ellipse', 'line', 'arrow', 'draw', 'highlight', 'whiteout']);
const CURSORS = { select: 'default', text: 'text', hand: 'grab' };

/** The most common colour in part of a canvas, as #rrggbb. */
const dominantColor = (canvas, x, y, w, h) => {
  if (!canvas?.width) return '#ffffff';
  const probe = document.createElement('canvas');
  probe.width = probe.height = 24;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, x * canvas.width, y * canvas.height, Math.max(1, w * canvas.width), Math.max(1, h * canvas.height), 0, 0, 24, 24);
  const { data } = ctx.getImageData(0, 0, 24, 24);
  const seen = new Map();
  let best = '#ffffff';
  let most = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 250) continue;
    const hex = `#${[data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    const n = (seen.get(hex) || 0) + 1;
    seen.set(hex, n);
    if (n > most) [best, most] = [hex, n];
  }
  return best;
};

/** Pull a moving box onto the edges and centres of its neighbours. */
const snapper = (box, others, page) => {
  const xs = [0, page[0] / 2, page[0]];
  const ys = [0, page[1] / 2, page[1]];
  for (const b of others) {
    xs.push(b[0], (b[0] + b[2]) / 2, b[2]);
    ys.push(b[1], (b[1] + b[3]) / 2, b[3]);
  }
  const near = (mine, all) => {
    let best = null;
    for (const a of mine) for (const b of all) if (Math.abs(b - a) < SNAP && (!best || Math.abs(b - a) < Math.abs(best.d))) best = { d: b - a, at: b };
    return best;
  };
  return (dx, dy) => {
    const x = near([box[0] + dx, (box[0] + box[2]) / 2 + dx, box[2] + dx], xs);
    const y = near([box[1] + dy, (box[1] + box[3]) / 2 + dy, box[3] + dy], ys);
    return { dx: dx + (x?.d || 0), dy: dy + (y?.d || 0), guides: { x: x?.at, y: y?.at } };
  };
};

const contentOf = (edit) => JSON.stringify({ ...edit, m: undefined });

/** How far the lifted elements have moved since they were lifted, or null when they changed in another way. */
const deltaOf = (lift, objects) => {
  let delta;
  for (const [id, from] of lift.from) {
    const now = objects.find((o) => o.id === id);
    if (!now || contentOf(now.edit) !== contentOf(from)) return null;
    const back = invert(from.m || [1, 0, 0, 1, 0, 0]);
    const by = back && mul(back, now.edit.m || [1, 0, 0, 1, 0, 0]);
    if (!by) return null;
    if (delta && by.some((v, i) => Math.abs(v - delta[i]) > 1e-3)) return null;
    delta ||= by;
  }
  return delta;
};

const Detail = ({ entry, items, turns, size, scale, wanted }) => {
  const editor = useEditor();
  const canvas = useRef(null);
  const tick = useEditorState((s) => s.tick);
  const [rect, setRect] = useState(null);
  const key = `${JSON.stringify(items)}|${turns}|${wanted}`;

  useEffect(() => {
    const view = editor.scroller?.getBoundingClientRect();
    const page = editor.views.get(entry.id)?.getBoundingClientRect();
    if (!view || !page) return undefined;
    const box = [Math.max(view.left, page.left), Math.max(view.top, page.top), Math.min(view.right, page.right), Math.min(view.bottom, page.bottom)];
    if (box[2] - box[0] < 2 || box[3] - box[1] < 2) return undefined;
    const f = wanted / scale;
    const crop = [(box[0] - page.left) * f, (box[1] - page.top) * f, (box[2] - box[0]) * f, (box[3] - box[1]) * f].map(Math.round);
    let live = true;
    editor.engine
      .render(`detail:${entry.id}`, { index: entry.src, edits: { items }, width: Math.round(size[0] * wanted), height: Math.round(size[1] * wanted), turns, crop }, 3)
      .then(({ bitmap }) => {
        if (!live || !canvas.current) return bitmap.close();
        canvas.current.width = bitmap.width;
        canvas.current.height = bitmap.height;
        canvas.current.getContext('bitmaprenderer').transferFromImageBitmap(bitmap);
        const [w, h] = [size[0] * wanted, size[1] * wanted];
        setRect({ key, style: { left: `${(crop[0] / w) * 100}%`, top: `${(crop[1] / h) * 100}%`, width: `${(crop[2] / w) * 100}%`, height: `${(crop[3] / h) * 100}%` } });
        return undefined;
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, entry.id, key, tick]);

  return <canvas ref={canvas} className="absolute" style={{ ...rect?.style, visibility: rect?.key === key ? 'visible' : 'hidden' }} />;
};

function PageView({ entry, index, top, left }) {
  const editor = useEditor();
  const root = useRef(null);
  const held = useRef(null);
  const [draft, setDraft] = useState(null);
  const [marquee, setMarquee] = useState(null);
  const [hover, setHover] = useState(null);
  const { info, failed, boxes, blocks, zoom, sharp, tool, selIds, editing, push, settled, live, current, sizes } = useEditorState((s) => ({
    info: entry.src === null ? null : s.info[entry.src],
    failed: entry.src === null ? null : s.failed[entry.src],
    boxes: s.boxes[entry.id],
    blocks: s.blocks,
    zoom: s.zoom,
    sharp: s.sharp,
    tool: s.tool,
    selIds: s.sel.page === entry.id ? s.sel.ids : EMPTY,
    editing: s.editing?.page === entry.id ? s.editing : null,
    push: s.push?.page === entry.id ? s.push : null,
    settled: s.settled?.page === entry.id ? s.settled : null,
    live: s.live?.page === entry.id ? s.live : null,
    current: s.current === index,
    sizes: s.sizes,
  }));

  const size = pageSizeOf(entry, sizes);
  const scale = zoom * PT;
  const [width, height] = [size[0] * scale, size[1] * scale];
  const css = useMemo(() => editor.css(entry, scale), [editor, entry, scale, info]); // eslint-disable-line react-hooks/exhaustive-deps
  const points = useMemo(() => editor.css(entry, 1), [editor, entry, info]); // eslint-disable-line react-hooks/exhaustive-deps
  const objects = useMemo(() => objectsOf(entry, info, boxes, blocks), [entry, info, boxes, blocks]);
  const selection = useMemo(() => {
    const wanted = new Set(selIds);
    return selIds.length ? objects.filter((o) => wanted.has(o.id)) : EMPTY;
  }, [objects, selIds]);

  useEffect(() => {
    editor.load(entry.src);
  }, [editor, entry.src]);

  useEffect(() => {
    const { views } = editor;
    views.set(entry.id, root.current);
    return () => views.delete(entry.id);
  }, [editor, entry.id]);

  // Text that grows pushes what is below it down while it is being typed.
  const below = useMemo(() => (push ? moveObjects(entry.edits, push.objects, push.by) : entry.edits), [entry.edits, push]);
  const typedOver = settled?.edits === entry.edits ? settled : null;
  const editsOriginal = !!editing?.touched && objects.some((o) => o.el && o.id === editing.id);
  const paint = usePainting({ editor, entry, below: below.items, css, size, scale: sharp * PT, cssScale: scale, selection, current, typing: editsOriginal, held: editsOriginal || !!typedOver?.sure });
  const { lift, fresh } = paint;

  // Keep the text just typed on screen until the page has been painted with it.
  useLayoutEffect(() => {
    if (fresh && !editing) held.current?.replaceChildren();
  }, [fresh, editing]);

  const editedObject = editing && objects.find((o) => o.id === editing.id);
  const delta = lift && deltaOf(lift, objects);
  const moving = !!live?.by && selection.some((o) => o.el);
  // The page's own text stays up until something is typed, and typed text until the page shows it.
  const typing = editsOriginal && !!lift?.from.has(editing.id) && !lift.partial;
  const settling = !fresh && !editing && !!typedOver && !!lift?.from.has(typedOver.id) && !lift.partial;
  // Any other change, such as a colour, keeps the old picture until the new one is there.
  const lifted = !!lift && (typing || settling || (lift.whole && ((moving && lift.key === paint.liftKey) || (!fresh && !!delta))));
  const showUnder = lifted && !lift.partial;
  const ghostAt = lifted && !typing && !settling && delta && css ? toCss(mul(delta, moving ? live.by : [1, 0, 0, 1, 0, 0]), css) : null;

  const added = useMemo(() => {
    if (!live || (!live.by && !live.patch)) return below.added;
    const mine = new Set(selIds);
    return entry.edits.added.map((o) => live.patch?.[o.id] || (live.by && mine.has(o.id) ? { ...o, m: mul(o.m, live.by) } : o));
  }, [below.added, entry.edits.added, live, selIds]);

  /** The selection as it looks during a drag. */
  const shown = useMemo(() => {
    if (!live) return selection;
    return selection.map((o) => {
      const patch = live.patch?.[o.id];
      if (patch) return { ...o, added: patch, quad: quadOf(patch) };
      if (live.by) return { ...o, quad: o.quad.map(([x, y]) => [live.by[0] * x + live.by[2] * y + live.by[4], live.by[1] * x + live.by[3] * y + live.by[5]]), added: o.added && { ...o.added, m: mul(o.added.m, live.by) } };
      if (live.stretch) {
        const [bl, br, tr, tl] = o.quad;
        const [sx, , ox] = live.stretch;
        const along = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        return { ...o, quad: [along(bl, br, ox), along(bl, br, ox + sx), along(tl, tr, ox + sx), along(tl, tr, ox)] };
      }
      return o;
    });
  }, [selection, live]);

  const toLocal = (e) => {
    const r = root.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const startMove = (event, onClick) => {
    if (event.button > 0) return;
    event.preventDefault();
    event.stopPropagation();
    let objectsNow = editor.selected();
    if (!objectsNow.length) return;
    const from = [event.clientX, event.clientY];
    const slack = event.pointerType === 'mouse' ? 3 : 7;
    let snap = null;
    let by = null;
    track(event, {
      move: (e) => {
        let dx = e.clientX - from[0];
        let dy = e.clientY - from[1];
        if (!snap) {
          if (Math.hypot(dx, dy) < slack) return;
          editor.finish();
          if (event.altKey) {
            editor.place(entry.id, objectsNow, [1, 0, 0, 1, 0, 0]);
            objectsNow = editor.selected();
          }
          const mine = new Set(objectsNow.map((o) => o.id));
          const all = editor.objects(entry.id);
          const others = all.length > 500 ? [] : all.filter((o) => !mine.has(o.id) && !o.background).map((o) => cssBox(o, css));
          snap = snapper(objectsNow.reduce((b, o) => unionBox(b, cssBox(o, css)), null), others, [width, height]);
          if (!lift || lift.key !== paint.liftKey || lift.partial) paint.cutOut();
        }
        if (e.shiftKey) [dx, dy] = Math.abs(dx) > Math.abs(dy) ? [dx, 0] : [0, dy];
        const to = e.ctrlKey || e.metaKey ? { dx, dy, guides: {} } : snap(dx, dy);
        by = toPdf([1, 0, 0, 1, to.dx, to.dy], css);
        editor.set({ live: { page: entry.id, by, guides: to.guides } });
      },
      end: (e, ok) => {
        if (ok && by) {
          editor.transform(by);
          editor.set({ live: null });
        } else {
          editor.set({ live: null });
          if (ok && !snap) onClick?.(e);
        }
      },
    });
  };

  const pointAt = (e) => pick(objects, css, ...toLocal(e), e.pointerType === 'mouse' ? 3 : 9);

  const clickSelected = (e) => {
    const hit = pointAt(e);
    if (!hit || (hit.background && !selIds.includes(hit.id))) return;
    if (selIds.length === 1 && hit.id === selIds[0]) {
      if (hit.type === 'text') editor.edit(entry.id, hit.id, [e.clientX, e.clientY]);
    } else editor.select(entry.id, [hit.id]);
  };

  const drag = (event, { move, end, click }) => {
    event.preventDefault();
    const from = toLocal(event);
    let started = false;
    track(event, {
      move: (e) => {
        const to = toLocal(e);
        if (!started && Math.hypot(to[0] - from[0], to[1] - from[1]) < 4) return;
        started = true;
        move(from, to, e);
      },
      end: (e, ok) => (started ? end(from, ok ? toLocal(e) : null, e) : ok && click?.(from, e)),
    });
  };

  const drawShape = (event) => {
    const { style } = editor.state;
    const make = (a, b, e) => {
      if (tool === 'line' || tool === 'arrow') {
        let to = b;
        if (e.shiftKey) {
          const angle = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 4)) * (Math.PI / 4);
          const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
          to = [a[0] + d * Math.cos(angle), a[1] + d * Math.sin(angle)];
        }
        const { stroke, sw, dash, opacity } = style.shape;
        return { kind: 'line', stroke: stroke || '#111111', sw, dash, opacity, endArrow: tool === 'arrow', ...lineBetween(a, to, css, scale) };
      }
      let [w, h] = [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
      if (e.shiftKey) w = h = Math.max(w, h);
      const [x, y] = [b[0] < a[0] ? a[0] - w : a[0], b[1] < a[1] ? a[1] - h : a[1]];
      const box = { w: Math.max(1, w) / scale, h: Math.max(1, h) / scale, m: placeBox(css, scale, x, y) };
      if (tool === 'highlight') return { kind: 'rect', fill: style.highlight.fill, blend: 'Multiply', sw: 0, ...box };
      if (tool === 'whiteout') return { kind: 'rect', fill: '#ffffff', sw: 0, ...box };
      return { kind: tool, ...style.shape, ...box };
    };
    drag(event, {
      move: (a, b, e) => setDraft(tool === 'highlight' ? highlight(a, b) || [make(a, b, e)] : [make(a, b, e)]),
      end: (a, b, e) => {
        setDraft(null);
        if (!b) return;
        if (tool === 'highlight') {
          (highlight(a, b) || [make(a, b, e)]).forEach((o, i) => editor.add(entry.id, o, i ? 'highlight' : undefined));
          return;
        }
        const o = make(a, b, e);
        if (tool === 'whiteout') {
          const box = [Math.min(a[0], b[0]) / width, Math.min(a[1], b[1]) / height, Math.abs(a[0] - b[0]) / width, Math.abs(a[1] - b[1]) / height];
          const edge = 3 / width;
          o.fill = dominantColor(paint.full.current, Math.max(0, box[0] - edge), Math.max(0, box[1] - edge), Math.min(1, box[2] + edge * 2), Math.min(1, box[3] + edge * 2));
        }
        editor.created(entry.id, editor.add(entry.id, o));
      },
      click: (a, e) => {
        if (tool === 'highlight' || tool === 'whiteout') return;
        const d = 90 * (tool === 'line' || tool === 'arrow' ? 1 : 0.75);
        editor.created(entry.id, editor.add(entry.id, make(a, [a[0] + d, a[1] + (tool === 'line' || tool === 'arrow' ? 0 : d * 0.7)], e)));
      },
    });
  };

  /** Snap a highlight to the lines of text it crosses. */
  const highlight = (a, b) => {
    if (!info) return null;
    const [x0, x1, y0, y1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    const { fill } = editor.state.style.highlight;
    const lines = objectsOf({ ...entry }, info, boxes, false).filter((o) => o.el && o.type === 'text').map((o) => cssBox(o, css));
    const crossed = lines.filter((l) => l[0] < x1 && l[2] > x0 && (l[1] + l[3]) / 2 > y0 - (l[3] - l[1]) * 0.5 && (l[1] + l[3]) / 2 < y1 + (l[3] - l[1]) * 0.5);
    if (!crossed.length) return null;
    return crossed.map((l) => {
      const [p, q] = crossed.length > 1 ? [l[0], l[2]] : [Math.max(l[0], x0), Math.min(l[2], x1)];
      return { kind: 'rect', fill, blend: 'Multiply', sw: 0, w: (q - p) / scale, h: (l[3] - l[1]) / scale, m: placeBox(css, scale, p, l[1]) };
    });
  };

  const drawInk = (event) => {
    event.preventDefault();
    const { stroke, sw, opacity } = editor.state.style.draw;
    const pts = [...toLocal(event)];
    const make = () => {
      const xs = pts.filter((_, i) => !(i % 2));
      const ys = pts.filter((_, i) => i % 2);
      const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
      const w = Math.max(0.5, (Math.max(...xs) - x0) / scale);
      const h = Math.max(0.5, (Math.max(...ys) - y0) / scale);
      const path = pts.map((v, i) => +((v - (i % 2 ? y0 : x0)) / scale).toFixed(2));
      return { kind: 'ink', stroke, sw, opacity, w, h, iw: w, ih: h, paths: [path], m: placeBox(css, scale, x0, y0) };
    };
    setDraft([make()]);
    track(event, {
      move: (e) => {
        for (const p of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
          const [x, y] = toLocal(p);
          if (Math.hypot(x - pts[pts.length - 2], y - pts[pts.length - 1]) > 1.5) pts.push(x, y);
        }
        setDraft([make()]);
      },
      end: (_e, ok) => {
        setDraft(null);
        if (ok) editor.add(entry.id, make());
      },
    });
  };

  const select = (event) => {
    const hit = pointAt(event);
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    if (event.pointerType === 'touch') {
      // A finger on the page scrolls it. Only a tap selects.
      const from = [event.clientX, event.clientY];
      track(event, {
        move: () => {},
        end: (e, ok) => {
          if (!ok || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10) return;
          if (!hit) editor.clear();
          else if (hit.type === 'text' && selIds.length === 1 && selIds[0] === hit.id) editor.edit(entry.id, hit.id, [e.clientX, e.clientY]);
          else editor.select(entry.id, [hit.id]);
        },
      });
      return;
    }
    if (hit && !hit.background) {
      const has = selIds.includes(hit.id);
      if (additive) {
        editor.select(entry.id, has ? selIds.filter((id) => id !== hit.id) : [...selIds, hit.id]);
        if (has) return;
      } else if (!has) editor.select(entry.id, [hit.id]);
      startMove(event, has && !additive ? clickSelected : undefined);
      return;
    }
    drag(event, {
      move: (a, b) => setMarquee([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]),
      end: (a, b) => {
        setMarquee(null);
        if (!b) return;
        const r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
        const inside = objects.filter((o) => {
          if (o.background) return false;
          const q = cssBox(o, css);
          return q[0] < r[2] && q[2] > r[0] && q[1] < r[3] && q[3] > r[1] && (o.type === 'text' || o.added || (q[0] >= r[0] - 2 && q[2] <= r[2] + 2 && q[1] >= r[1] - 2 && q[3] <= r[3] + 2));
        });
        editor.select(entry.id, [...new Set([...(additive ? selIds : []), ...inside.map((o) => o.id)])]);
      },
      click: () => (hit ? editor.select(entry.id, [hit.id]) : editor.clear()),
    });
  };

  const down = (event) => {
    if (event.button || !css || tool === 'hand' || event.target.closest?.('[data-text-editor]')) return;
    const wasEditing = !!editor.state.editing;
    editor.finish();
    if (editor.state.current !== index) editor.set({ current: index });
    if (tool === 'select') select(event);
    else if (tool === 'text') {
      const act = (a, e) => {
        const hit = pick(objects.filter((o) => o.type === 'text'), css, ...a, 2);
        if (hit) editor.edit(entry.id, hit.id, [e.clientX, e.clientY]);
        else if (wasEditing) editor.setTool('select');
        else editor.addText(entry.id, ...a);
      };
      if (event.pointerType === 'touch') {
        track(event, { move: () => {}, end: (e, ok) => ok && act(toLocal(e), e) });
      } else {
        drag(event, {
          move: (a, b) => setMarquee([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]),
          end: (a, b) => {
            setMarquee(null);
            if (b) editor.addText(entry.id, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(40, Math.abs(a[0] - b[0])));
          },
          click: act,
        });
      }
    } else if (tool === 'draw') drawInk(event);
    else drawShape(event);
  };

  const point = (event) => {
    if (event.pointerType !== 'mouse' || event.buttons || !css || (tool !== 'select' && tool !== 'text')) return;
    const hit = pointAt(event);
    const id = hit && !hit.background && !selIds.includes(hit.id) && (tool === 'select' || hit.type === 'text') ? hit.id : null;
    if (id !== hover) setHover(id);
  };

  const hovered = hover && !live && !editing && objects.find((o) => o.id === hover && !selIds.includes(o.id));
  const cover = useMemo(() => {
    if (!editedObject?.el || showUnder || !editing?.touched) return null;
    const b = cssBox(editedObject, css);
    return dominantColor(paint.full.current, Math.max(0, b[0] / width), Math.max(0, b[1] / height), Math.min(1, (b[2] - b[0]) / width), Math.min(1, (b[3] - b[1]) / height));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, showUnder]);

  return (
    <div
      ref={root}
      data-page={index}
      className="absolute select-none bg-white shadow-[0_2px_18px_rgba(0,0,0,.45)]"
      style={{ top, left, width, height, cursor: hovered ? (tool === 'text' ? 'text' : 'move') : CURSORS[tool] || 'crosshair', touchAction: DRAWS.has(tool) ? 'none' : 'pan-x pan-y', isolation: 'isolate' }}
      onPointerDown={down}
      onPointerMove={point}
      onPointerLeave={() => setHover(null)}
      onDragStart={(e) => e.preventDefault()}
    >
      <canvas ref={paint.full} className="absolute inset-0 h-full w-full" style={{ visibility: showUnder ? 'hidden' : 'visible' }} />
      <canvas ref={paint.under} className="absolute inset-0 h-full w-full" style={{ visibility: showUnder ? 'visible' : 'hidden' }} />
      {paint.capped && !lifted && current && <Detail entry={entry} items={entry.edits.items} turns={entry.rotate / 90} size={size} scale={scale} wanted={paint.wanted} />}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ transformOrigin: '0 0', transform: ghostAt && !isIdentity(ghostAt) ? `matrix(${ghostAt.join(',')})` : undefined, visibility: ghostAt ? 'visible' : 'hidden' }}
      >
        <canvas ref={paint.ghost} className="absolute" style={lift?.rect} />
      </div>

      {points && <AddedLayer objects={added} view={points} size={size} assets={editor.assets} skip={editedObject?.added && editing.id} />}
      {draft && <AddedLayer objects={draft.map((o, i) => ({ id: `draft${i}`, ...o }))} view={points} size={size} assets={editor.assets} />}
      <div ref={held} className="pointer-events-none absolute inset-0" aria-hidden />

      {!paint.ready && !paint.problem && (
        <div className="absolute inset-0 flex items-center justify-center bg-white">
          <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-slate-300 border-t-[#2f7bff]" />
        </div>
      )}
      {paint.problem && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-slate-600">This page could not be drawn. {paint.problem}</div>
      )}
      {failed && !paint.problem && <div className="absolute inset-x-0 top-0 bg-amber-100 px-3 py-1.5 text-center text-xs text-amber-900">{failed}</div>}

      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        {hovered && css && <polygon points={cssQuad(hovered, css).map((p) => p.join()).join(' ')} fill="rgba(47,123,255,.06)" stroke="#2f7bff" strokeOpacity=".65" strokeWidth="1" />}
        {live?.guides?.x !== undefined && <line x1={live.guides.x} x2={live.guides.x} y1={0} y2={height} stroke="#f43f5e" strokeWidth="1" />}
        {live?.guides?.y !== undefined && <line y1={live.guides.y} y2={live.guides.y} x1={0} x2={width} stroke="#f43f5e" strokeWidth="1" />}
        {marquee && <rect x={marquee[0]} y={marquee[1]} width={marquee[2] - marquee[0]} height={marquee[3] - marquee[1]} fill="rgba(47,123,255,.12)" stroke="#2f7bff" />}
      </svg>

      {css && shown.length > 0 && !editing && tool === 'select' && <Selection entry={entry} objects={shown} css={css} toLocal={toLocal} onMove={(e) => startMove(e, clickSelected)} />}
      {editedObject?.el && css && (
        <OriginalTextEditor key={editing.id} entry={entry} object={editedObject} css={css} cover={cover} point={editing.point} touched={!!editing.touched} onLeave={(node) => held.current?.replaceChildren(...(node ? [node] : []))} />
      )}
      {editedObject?.added && css && <AddedTextEditor key={editing.id} entry={entry} object={editedObject} css={css} fresh={editing.fresh} />}
    </div>
  );
}

const quadOf = (o) => [
  [0, 0],
  [o.w, 0],
  [o.w, o.h],
  [0, o.h],
].map(([x, y]) => [o.m[0] * x + o.m[2] * y + o.m[4], o.m[1] * x + o.m[3] * y + o.m[5]]);

export default memo(PageView);
