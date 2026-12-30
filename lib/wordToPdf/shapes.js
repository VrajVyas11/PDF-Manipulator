// Outlines of the preset shapes of Office as SVG path data, for a box of w by h.
import { attr, kid, kids } from './package';

const poly = (...points) => `M${points.map((p) => p.join(' ')).join('L')}z`;

const star = (w, h, spikes, inner) =>
  poly(...Array.from({ length: spikes * 2 }, (_, i) => {
    const r = i % 2 ? inner : 1;
    const a = (Math.PI * i) / spikes - Math.PI / 2;
    return [(w / 2) * (1 + r * Math.cos(a)), (h / 2) * (1 + r * Math.sin(a))];
  }));

const ellipse = (w, h) => `M0 ${h / 2}a${w / 2} ${h / 2} 0 1 1 ${w} 0a${w / 2} ${h / 2} 0 1 1 ${-w} 0z`;
const round = (w, h, r) => `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0z`;

/** `a(i, fallback)` is the i-th adjustment, as a share. */
const PRESETS = {
  ellipse,
  flowChartConnector: ellipse,
  roundRect: (w, h, a) => round(w, h, Math.min(w, h) * Math.min(0.5, a(0, 0.16667))),
  flowChartAlternateProcess: (w, h) => round(w, h, Math.min(w, h) / 6),
  flowChartTerminator: (w, h) => round(w, h, Math.min(w, h) / 2),
  triangle: (w, h, a) => poly([w * a(0, 0.5), 0], [w, h], [0, h]),
  rtTriangle: (w, h) => poly([0, 0], [w, h], [0, h]),
  diamond: (w, h) => poly([w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]),
  flowChartDecision: (w, h) => PRESETS.diamond(w, h),
  parallelogram: (w, h, a) => ((d) => poly([d, 0], [w, 0], [w - d, h], [0, h]))(Math.min(w, h) * a(0, 0.25)),
  flowChartInputOutput: (w, h) => poly([w / 5, 0], [w, 0], [(w * 4) / 5, h], [0, h]),
  trapezoid: (w, h, a) => ((d) => poly([d, 0], [w - d, 0], [w, h], [0, h]))(Math.min(w, h) * a(0, 0.25)),
  hexagon: (w, h, a) => ((d) => poly([d, 0], [w - d, 0], [w, h / 2], [w - d, h], [d, h], [0, h / 2]))(Math.min(w, h) * a(0, 0.25)),
  octagon: (w, h, a) => ((d) => poly([d, 0], [w - d, 0], [w, d], [w, h - d], [w - d, h], [d, h], [0, h - d], [0, d]))(Math.min(w, h) * a(0, 0.29289)),
  pentagon: (w, h) => poly([w / 2, 0], [w, h * 0.382], [w * 0.809, h], [w * 0.191, h], [0, h * 0.382]),
  homePlate: (w, h, a) => ((d) => poly([0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h]))(Math.min(w, h) * a(0, 0.5)),
  chevron: (w, h, a) => ((d) => poly([0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h], [d, h / 2]))(Math.min(w, h) * a(0, 0.5)),
  rightArrow: (w, h, a) => ((d, t) => poly([0, t], [w - d, t], [w - d, 0], [w, h / 2], [w - d, h], [w - d, h - t], [0, h - t]))(Math.min(w, h) * a(1, 0.5), (h * (1 - a(0, 0.5))) / 2),
  leftArrow: (w, h, a) => ((d, t) => poly([w, t], [d, t], [d, 0], [0, h / 2], [d, h], [d, h - t], [w, h - t]))(Math.min(w, h) * a(1, 0.5), (h * (1 - a(0, 0.5))) / 2),
  downArrow: (w, h, a) => ((d, t) => poly([t, 0], [t, h - d], [0, h - d], [w / 2, h], [w, h - d], [w - t, h - d], [w - t, 0]))(Math.min(w, h) * a(1, 0.5), (w * (1 - a(0, 0.5))) / 2),
  upArrow: (w, h, a) => ((d, t) => poly([t, h], [t, d], [0, d], [w / 2, 0], [w, d], [w - t, d], [w - t, h]))(Math.min(w, h) * a(1, 0.5), (w * (1 - a(0, 0.5))) / 2),
  leftRightArrow: (w, h, a) =>
    ((d, t) => poly([0, h / 2], [d, 0], [d, t], [w - d, t], [w - d, 0], [w, h / 2], [w - d, h], [w - d, h - t], [d, h - t], [d, h]))(Math.min(w, h) * a(1, 0.5), (h * (1 - a(0, 0.5))) / 2),
  plus: (w, h, a) => ((d) => poly([d, 0], [w - d, 0], [w - d, d], [w, d], [w, h - d], [w - d, h - d], [w - d, h], [d, h], [d, h - d], [0, h - d], [0, d], [d, d]))(Math.min(w, h) * a(0, 0.25)),
  star4: (w, h) => star(w, h, 4, 0.38),
  star5: (w, h) => star(w, h, 5, 0.382),
  star6: (w, h) => star(w, h, 6, 0.577),
  star8: (w, h) => star(w, h, 8, 0.75),
  wedgeRectCallout: (w, h, a) => {
    const [x, y] = [w * (0.5 + a(0, -0.20833)), h * (0.5 + a(1, 0.625))];
    const from = x < w / 2 ? w / 6 : (w * 7) / 12;
    return y > h / 2 ? poly([0, 0], [w, 0], [w, h], [from + w / 4, h], [x, y], [from, h], [0, h]) : poly([0, 0], [from, 0], [x, y], [from + w / 4, 0], [w, 0], [w, h], [0, h]);
  },
  donut: (w, h, a) => ((d) => `${ellipse(w, h)}M${d} ${h / 2}a${w / 2 - d} ${h / 2 - d} 0 1 0 ${w - 2 * d} 0a${w / 2 - d} ${h / 2 - d} 0 1 0 ${2 * d - w} 0z`)(Math.min(w, h) * a(0, 0.25)),
  leftBracket: (w, h, a) => ((r) => `M${w} 0A${w} ${r} 0 0 0 0 ${r}V${h - r}A${w} ${r} 0 0 0 ${w} ${h}`)(Math.min(h / 2, Math.min(w, h) * a(0, 0.08333))),
  rightBracket: (w, h, a) => ((r) => `M0 0A${w} ${r} 0 0 1 ${w} ${r}V${h - r}A${w} ${r} 0 0 1 0 ${h}`)(Math.min(h / 2, Math.min(w, h) * a(0, 0.08333))),
  leftBrace: (w, h, a) => ((x, r) => `M${w} 0A${x} ${r} 0 0 0 ${x} ${r}V${h / 2 - r}A${x} ${r} 0 0 1 0 ${h / 2}A${x} ${r} 0 0 1 ${x} ${h / 2 + r}V${h - r}A${x} ${r} 0 0 0 ${w} ${h}`)(w / 2, Math.min(h / 4, Math.min(w, h) * a(0, 0.08333))),
  rightBrace: (w, h, a) => ((x, r) => `M0 0A${x} ${r} 0 0 1 ${x} ${r}V${h / 2 - r}A${x} ${r} 0 0 0 ${w} ${h / 2}A${x} ${r} 0 0 0 ${x} ${h / 2 + r}V${h - r}A${x} ${r} 0 0 1 0 ${h}`)(w / 2, Math.min(h / 4, Math.min(w, h) * a(0, 0.08333))),
  line: (w, h) => `M0 0L${w} ${h}`,
};
PRESETS.straightConnector1 = PRESETS.line;
PRESETS.bentConnector3 = (w, h) => `M0 0H${w / 2}V${h}H${w}`;
PRESETS.curvedConnector3 = (w, h) => `M0 0C${w / 2} 0 ${w / 2} ${h} ${w} ${h}`;

const OPEN = /line|connector|bracket|brace/i;

const custom = (el, w, h) => {
  let d = '';
  for (const path of kids(kid(el, 'pathLst'))) {
    const sx = w / (parseFloat(attr(path, 'w')) || w || 1);
    const sy = h / (parseFloat(attr(path, 'h')) || h || 1);
    let last = [0, 0];
    for (const step of kids(path)) {
      const points = kids(step).filter((p) => p.localName === 'pt').map((p) => [(parseFloat(attr(p, 'x')) || 0) * sx, (parseFloat(attr(p, 'y')) || 0) * sy]);
      const type = { moveTo: 'M', lnTo: 'L', cubicBezTo: 'C', quadBezTo: 'Q' }[step.localName];
      if (type && points.length) {
        d += type + points.map((p) => p.join(' ')).join(' ');
        last = points[points.length - 1];
      } else if (step.localName === 'arcTo') {
        const [rx, ry, start, sweep] = ['wR', 'hR', 'stAng', 'swAng'].map((n) => parseFloat(attr(step, n)) || 0);
        const [a, b] = [(start / 60000) * (Math.PI / 180), ((start + sweep) / 60000) * (Math.PI / 180)];
        const to = [last[0] + rx * sx * (Math.cos(b) - Math.cos(a)), last[1] + ry * sy * (Math.sin(b) - Math.sin(a))];
        d += `A${rx * sx} ${ry * sy} 0 ${Math.abs(sweep) > 10800000 ? 1 : 0} ${sweep > 0 ? 1 : 0} ${to.join(' ')}`;
        last = to;
      } else if (step.localName === 'close') d += 'z';
    }
  }
  return d;
};

/** `{ d, open, round }` of the geometry in a `spPr`. `round` is the corner radius when a plain box can stand for it. */
export const outline = (spPr, w, h) => {
  const own = kid(spPr, 'custGeom');
  if (own) return { d: custom(own, w, h), open: false };
  const preset = kid(spPr, 'prstGeom');
  const name = attr(preset, 'prst') || 'rect';
  const values = kids(kid(preset, 'avLst')).map((g) => parseFloat((attr(g, 'fmla') || '').replace('val', '')) / 100000);
  const a = (i, fallback) => (Number.isFinite(values[i]) ? values[i] : fallback);
  return { d: PRESETS[name] ? PRESETS[name](w, h, a) : `M0 0H${w}V${h}H0z`, open: OPEN.test(name), name, round: name === 'roundRect' ? Math.min(w, h) * a(0, 0.16667) : name === 'ellipse' ? Math.min(w, h) / 2 : 0 };
};
