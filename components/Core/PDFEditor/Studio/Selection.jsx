import { RotateCw } from 'lucide-react';
import { invert, meanScale, mul, unionBox, apply } from '@/lib/pdf-engine/matrix';
import { layoutOf } from './faces';
import { cssBox, cssQuad, frameOf, toPdf } from './model';
import { useEditor } from './store';

const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];
const SIDES = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
const TURN_SNAP = (3 * Math.PI) / 180;

const cursorAt = (hx, hy, frame) => {
  const x = (hx - 0.5) * frame[0] + (hy - 0.5) * frame[2];
  const y = (hx - 0.5) * frame[1] + (hy - 0.5) * frame[3];
  const angle = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 180;
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][Math.round(angle / 45) % 4];
};

/** Follow the pointer until it is released. */
export const track = (event, { move, end }) => {
  const id = event.pointerId;
  const onMove = (e) => e.pointerId === id && move(e);
  const stop = (ok) => (e) => {
    if (e.pointerId !== undefined && e.pointerId !== id) return;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key, true);
    end(e, ok);
  };
  const up = stop(true);
  const cancel = stop(false);
  const key = (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    cancel({ pointerId: id });
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key, true);
};

/** Scale an added object by a change of its unit square. */
const stretch = (o, [sx, sy, ox, oy], corner) => {
  const m = mul([1, 0, 0, 1, ox * o.w, oy * o.h], o.m);
  if (o.kind !== 'text') return { ...o, m, w: Math.max(0.5, o.w * sx), h: Math.max(0.5, o.h * sy) };
  if (corner) return { ...o, m, w: o.w * sx, h: o.h * sx, size: o.size * sx };
  const wide = { ...o, m, auto: false, w: Math.max(o.size * 0.8, o.w * sx) };
  const box = layoutOf(wide);
  return box ? { ...wide, h: box.height } : wide;
};

export default function Selection({ entry, objects, css, toLocal, onMove }) {
  const editor = useEditor();
  const single = objects.length === 1 ? objects[0] : null;
  const o = single?.added;
  const frame = single
    ? frameOf(single, css)
    : (() => {
        const b = objects.reduce((all, x) => unionBox(all, cssBox(x, css)), null);
        return [b[2] - b[0], 0, 0, b[3] - b[1], b[0], b[1]];
      })();
  const at = (hx, hy) => apply(frame, hx, hy);
  const w = Math.hypot(frame[0], frame[1]);
  const h = Math.hypot(frame[2], frame[3]);
  const isText = single?.type === 'text';
  const isLine = o?.kind === 'line';
  const flat = w < 2 || h < 2;

  const resize = (event, hx, hy) => {
    event.preventDefault();
    event.stopPropagation();
    const back = invert(frame);
    if (!back) return;
    const corner = hx !== 0.5 && hy !== 0.5;
    const keeps = corner && (isText || !single || single.type === 'image' || !!single.el);
    const min = [Math.min(1, 6 / w), Math.min(1, 6 / h)];
    const from = toLocal(event);
    const start = apply(back, ...from);
    let result = null;
    track(event, {
      move: (e) => {
        const p = apply(back, ...toLocal(e));
        const d = [p[0] - start[0], p[1] - start[1]];
        let sx = hx === 0.5 ? 1 : Math.max(min[0], 1 + (hx ? d[0] : -d[0]));
        let sy = hy === 0.5 ? 1 : Math.max(min[1], 1 + (hy ? d[1] : -d[1]));
        if (corner && keeps !== e.shiftKey) {
          // Follow whichever direction the pointer moved further along the diagonal.
          const along = ((sx - 1) * w * w + (sy - 1) * h * h) / (w * w + h * h) + 1;
          sx = sy = Math.max(min[0], min[1], along);
        }
        const change = [sx, sy, hx ? 0 : 1 - sx, hy ? 0 : 1 - sy];
        if (o) {
          const next = stretch(o, change, corner);
          result = { patch: next };
          editor.set({ live: { page: entry.id, patch: { [o.id]: next } } });
        } else if (isText && !corner) {
          result = { width: sx, change };
          editor.set({ live: { page: entry.id, stretch: change } });
        } else {
          const by = toPdf(mul(mul(back, [sx, 0, 0, sy, change[2], change[3]]), frame), css);
          result = { by };
          editor.set({ live: { page: entry.id, by } });
        }
      },
      end: (_e, ok) => {
        editor.set({ live: null });
        if (!ok || !result) return;
        if (result.patch) {
          editor.updateAdded(entry.id, o.id, () => result.patch);
          editor.refit(entry.id, o.id);
        } else if (result.width) {
          const { el } = single;
          const now = (single.edit.text?.width || (el.local[2] - el.local[0]) * el.unit) * result.width;
          const shift = toPdf(mul(mul(back, [1, 0, 0, 1, result.change[2], 0]), frame), css);
          editor.change([single], {
            original: (e) => ({ ...e, m: mul(e.m || [1, 0, 0, 1, 0, 0], shift), text: { runs: el.runs, ...e.text, width: now } }),
          });
        } else editor.transform(result.by);
      },
    });
  };

  const turn = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const c = at(0.5, 0.5);
    const angle = (e) => {
      const p = toLocal(e);
      return Math.atan2(p[1] - c[1], p[0] - c[0]);
    };
    const from = angle(event);
    const base = Math.atan2(frame[1], frame[0]);
    let by = null;
    track(event, {
      move: (e) => {
        let a = angle(e) - from;
        const step = e.shiftKey ? Math.PI / 12 : Math.PI / 2;
        const near = Math.round((base + a) / step) * step - base;
        if (e.shiftKey || Math.abs(near - a) < TURN_SNAP) a = near;
        const [cos, sin] = [Math.cos(a), Math.sin(a)];
        by = toPdf(mul(mul([1, 0, 0, 1, -c[0], -c[1]], [cos, sin, -sin, cos, 0, 0]), [1, 0, 0, 1, c[0], c[1]]), css);
        const degrees = ((Math.round(((base + a) * 180) / Math.PI) % 360) + 360) % 360;
        editor.set({ live: { page: entry.id, by, degrees } });
      },
      end: (_e, ok) => {
        editor.set({ live: null });
        if (ok && by) editor.transform(by);
      },
    });
  };

  const dragEnd = (event, which) => {
    event.preventDefault();
    event.stopPropagation();
    const view = mul(o.m, css);
    const ends = [apply(view, o.p[0] * o.w, o.p[1] * o.h), apply(view, o.p[2] * o.w, o.p[3] * o.h)];
    const zoom = meanScale(css);
    let next = null;
    track(event, {
      move: (e) => {
        const other = ends[1 - which];
        let p = toLocal(e);
        if (e.shiftKey) {
          const a = Math.round(Math.atan2(p[1] - other[1], p[0] - other[0]) / (Math.PI / 4)) * (Math.PI / 4);
          const d = Math.hypot(p[0] - other[0], p[1] - other[1]);
          p = [other[0] + d * Math.cos(a), other[1] + d * Math.sin(a)];
        }
        const pts = which ? [other, p] : [p, other];
        next = { ...o, ...lineBetween(pts[0], pts[1], css, zoom) };
        editor.set({ live: { page: entry.id, patch: { [o.id]: next } } });
      },
      end: (_e, ok) => {
        editor.set({ live: null });
        if (ok && next) editor.updateAdded(entry.id, o.id, () => next);
      },
    });
  };

  const knob = (key, [x, y], cursor, onPointerDown, label) => (
    <button
      key={key}
      type="button"
      tabIndex={-1}
      aria-label={label}
      onPointerDown={onPointerDown}
      className="group pointer-events-auto absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
      style={{ left: x, top: y, cursor }}
    >
      <span className="h-2.5 w-2.5 rounded-full border-2 border-[#2f7bff] bg-white shadow group-hover:scale-125" />
    </button>
  );

  const corners = CORNERS.map(([x, y]) => at(x, y));
  const small = w < 34 || h < 34;
  const sides = isLine || flat ? [] : isText ? (single.el && !single.el.para && !single.edit.text ? [] : SIDES.filter(([x]) => x !== 0.5)) : single ? SIDES : [];
  const visible = sides.filter(([x]) => (x === 0.5 ? w > 44 : h > (isText ? 10 : 44)));
  const top = at(0.5, 0);
  const up = [top[0] - at(0.5, 1)[0], top[1] - at(0.5, 1)[1]];
  const upLength = Math.hypot(...up) || 1;
  const grip = 34;
  const above = [top[0] + (up[0] / upLength) * grip, top[1] + (up[1] / upLength) * grip];
  // Near the top edge of the page, the handle goes underneath so it is never out of reach.
  const under = at(0.5, 1);
  const turnAt = upLength > 1 && above[1] < 4 ? [under[0] - (up[0] / upLength) * grip, under[1] - (up[1] / upLength) * grip] : above;

  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <svg className="absolute inset-0 h-full w-full overflow-visible">
        {objects.length > 1 &&
          objects.length < 300 &&
          objects.map((x) => <polygon key={x.id} points={cssQuad(x, css).map((p) => p.join()).join(' ')} fill="none" stroke="#2f7bff" strokeWidth="1" opacity="0.6" />)}
        <polygon
          points={corners.map((p) => p.join()).join(' ')}
          fill="transparent"
          stroke="#2f7bff"
          strokeWidth={isLine ? 0 : 1.5}
          strokeDasharray={objects.length > 1 ? '5 4' : undefined}
          className="pointer-events-auto touch-none"
          style={{ cursor: 'move' }}
          onPointerDown={onMove}
          data-selection
        />
        {flat && !isLine && (
          <polyline points={[corners[0], corners[2]].map((p) => p.join()).join(' ')} stroke="transparent" strokeWidth="18" className="pointer-events-auto touch-none" style={{ cursor: 'move' }} onPointerDown={onMove} />
        )}
      </svg>
      {isLine ? (
        [0, 1].map((i) => knob(i, apply(mul(o.m, css), o.p[i * 2] * o.w, o.p[i * 2 + 1] * o.h), 'crosshair', (e) => dragEnd(e, i), i ? 'End point' : 'Start point'))
      ) : (
        <>
          {(small ? CORNERS.slice(2, 3) : CORNERS).map(([x, y]) => knob(`${x}${y}`, at(x, y), cursorAt(x, y, frame), (e) => resize(e, x, y), 'Resize'))}
          {visible.map(([x, y]) => knob(`${x}${y}`, at(x, y), cursorAt(x, y, frame), (e) => resize(e, x, y), isText ? 'Change width' : 'Resize'))}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Rotate"
            onPointerDown={turn}
            className="pointer-events-auto absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center rounded-full border border-[#2f7bff] bg-white text-[#2f7bff] shadow [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9"
            style={{ left: turnAt[0], top: turnAt[1] }}
          >
            <RotateCw size={14} />
          </button>
        </>
      )}
    </div>
  );
}

/** Geometry of a line object between two css points. */
export const lineBetween = (a, b, css, zoom) => {
  const [x0, y0] = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
  const w = Math.max(0.01, Math.abs(a[0] - b[0]) / zoom);
  const h = Math.max(0.01, Math.abs(a[1] - b[1]) / zoom);
  const part = (v, from, size) => (size <= 0.01 ? 0 : (v - from) / zoom / size);
  return {
    w,
    h,
    p: [part(a[0], x0, w), part(a[1], y0, h), part(b[0], x0, w), part(b[1], y0, h)],
    m: mul([zoom, 0, 0, zoom, x0, y0], invert(css)),
  };
};
