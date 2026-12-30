// Geometry shared by the on-screen preview (SVG) and the PDF writer, so both draw the same curve.
// Commands are ['M', x, y], ['L', x, y], ['C', x1, y1, x2, y2, x, y] and ['Z'], in local points, y down.

const K = 0.5522847498;

const rectPath = (x, y, w, h, r = 0) => {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  if (r <= 0) return [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']];
  const k = r * (1 - K);
  return [
    ['M', x + r, y],
    ['L', x + w - r, y],
    ['C', x + w - k, y, x + w, y + k, x + w, y + r],
    ['L', x + w, y + h - r],
    ['C', x + w, y + h - k, x + w - k, y + h, x + w - r, y + h],
    ['L', x + r, y + h],
    ['C', x + k, y + h, x, y + h - k, x, y + h - r],
    ['L', x, y + r],
    ['C', x, y + k, x + k, y, x + r, y],
    ['Z'],
  ];
};

const ellipsePath = (x, y, w, h) => {
  const rx = w / 2;
  const ry = h / 2;
  const cx = x + rx;
  const cy = y + ry;
  return [
    ['M', cx + rx, cy],
    ['C', cx + rx, cy + ry * K, cx + rx * K, cy + ry, cx, cy + ry],
    ['C', cx - rx * K, cy + ry, cx - rx, cy + ry * K, cx - rx, cy],
    ['C', cx - rx, cy - ry * K, cx - rx * K, cy - ry, cx, cy - ry],
    ['C', cx + rx * K, cy - ry, cx + rx, cy - ry * K, cx + rx, cy],
    ['Z'],
  ];
};

/** Smooth a freehand stroke by running curves through the midpoints. */
const inkPath = (p) => {
  if (p.length < 4) return p.length ? [['M', p[0], p[1]], ['L', p[0] + 0.01, p[1]]] : [];
  if (p.length === 4) return [['M', p[0], p[1]], ['L', p[2], p[3]]];
  const out = [['M', p[0], p[1]]];
  let x = p[0];
  let y = p[1];
  for (let i = 2; i + 3 < p.length; i += 2) {
    const [cx, cy] = [p[i], p[i + 1]];
    const last = i + 5 >= p.length;
    const ex = last ? p[i + 2] : (cx + p[i + 2]) / 2;
    const ey = last ? p[i + 3] : (cy + p[i + 3]) / 2;
    out.push(['C', x + (2 / 3) * (cx - x), y + (2 / 3) * (cy - y), ex + (2 / 3) * (cx - ex), ey + (2 / 3) * (cy - ey), ex, ey]);
    x = ex;
    y = ey;
  }
  return out;
};

const arrowHead = (x, y, angle, size) => {
  const at = (a) => [x - size * Math.cos(angle + a), y - size * Math.sin(angle + a)];
  return [['M', x, y], ['L', ...at(0.42)], ['L', ...at(-0.42)], ['Z']];
};

/** Everything needed to draw a shape: a list of { path, fill, stroke }, where the flags say what applies. */
export const shapeParts = (o) => {
  const inset = o.stroke && o.kind !== 'line' && o.kind !== 'ink' ? o.sw / 2 : 0;
  const box = [inset, inset, Math.max(0.01, o.w - inset * 2), Math.max(0.01, o.h - inset * 2)];
  switch (o.kind) {
    case 'rect':
      return [{ path: rectPath(...box, o.radius || 0), fill: true, stroke: true }];
    case 'ellipse':
      return [{ path: ellipsePath(...box), fill: true, stroke: true }];
    case 'ink':
      return o.paths.map((p) => ({ path: inkPath(p.map((v, i) => v * (i % 2 ? o.h / o.ih : o.w / o.iw))), stroke: true }));
    case 'line': {
      const [x1, y1, x2, y2] = [o.p[0] * o.w, o.p[1] * o.h, o.p[2] * o.w, o.p[3] * o.h];
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = Math.min(Math.max(8, o.sw * 4.5), Math.hypot(x2 - x1, y2 - y1) || 8);
      const back = head * 0.8;
      const from = o.startArrow ? [x1 + back * Math.cos(angle), y1 + back * Math.sin(angle)] : [x1, y1];
      const to = o.endArrow ? [x2 - back * Math.cos(angle), y2 - back * Math.sin(angle)] : [x2, y2];
      const parts = [{ path: [['M', ...from], ['L', ...to]], stroke: true }];
      if (o.endArrow) parts.push({ path: arrowHead(x2, y2, angle, head), fill: 'stroke' });
      if (o.startArrow) parts.push({ path: arrowHead(x1, y1, angle + Math.PI, head), fill: 'stroke' });
      return parts;
    }
    default:
      return [];
  }
};

export const toSvgPath = (path) => path.map(([c, ...n]) => c + n.map((v) => +v.toFixed(3)).join(' ')).join('');

export const dashArray = (o) => (o.dash === 'dash' ? [o.sw * 4, o.sw * 2.5] : o.dash === 'dot' ? [0.01, o.sw * 2] : null);
