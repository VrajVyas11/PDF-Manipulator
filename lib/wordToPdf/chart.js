// Draws a chart from the values Word stored with it: columns, bars, lines, areas, pies, rings and points.
import { attr, dig, find, kid, kids, val } from './package';
import { css, svg } from './dom';

const GREY = '595959';
const RULE = 'D9D9D9';

const texts = (el) => [...(el?.getElementsByTagNameNS('*', 't') || [])].map((t) => t.textContent).join('');
const points = (el) => {
  const cache = find(el, 'strCache') || find(el, 'numCache') || find(el, 'strLit') || find(el, 'numLit') || find(el, 'lvl');
  const out = [];
  for (const p of kids(cache)) if (p.localName === 'pt') out[+attr(p, 'idx')] = kid(p, 'v')?.textContent ?? '';
  const count = parseInt(val(kid(cache, 'ptCount')), 10) || out.length;
  return Array.from({ length: Math.min(count, 5000) }, (_, i) => out[i] ?? null);
};
const numbers = (el) => points(el).map((v) => (v === null || v === '' ? null : parseFloat(v)));

/** Round steps for an axis that covers `low` to `high`. */
const scale = (low, high, fixedLow, fixedHigh, fixedStep) => {
  if (low === high) high = low + 1;
  const min = fixedLow ?? (low >= 0 && low < high * 0.85 ? 0 : low);
  const rough = ((fixedHigh ?? high) - min) / 6;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = fixedStep || [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough * 0.999);
  const from = fixedLow ?? Math.floor(min / step) * step;
  let to = fixedHigh ?? Math.ceil(high / step - 1e-9) * step;
  if (fixedHigh === undefined && to - high < step * 0.25 && high > 0) to += step;
  return { from, to, ticks: Array.from({ length: Math.min(60, Math.round((to - from) / step) + 1) }, (_, i) => from + i * step) };
};

const show = (v, format = '') => {
  const isShare = /%/.test(format);
  const places = /\.(0+)/.exec(format)?.[1].length;
  const n = isShare ? v * 100 : v;
  const text = places === undefined ? String(+n.toPrecision(10)) : n.toFixed(places);
  const grouped = /#,##/.test(format) ? text.replace(/\B(?=(\d{3})+(?!\d))/, ',').replace(/\d+/, (d) => (+d).toLocaleString('en-US')) : text;
  return `${/^"?([$€£])/.exec(format)?.[1] || ''}${grouped}${isShare ? '%' : ''}`;
};

export const chart = (builder, root, w, h) => {
  const { theme, fonts } = builder;
  const main = kid(root, 'chart');
  const plot = kid(main, 'plotArea');
  const stack = fonts.family(theme.fonts.minor.latin || 'Calibri', []);
  fonts.want(stack.family, false, false);
  const base = ((parseFloat(attr(find(kid(root, 'txPr'), 'defRPr'), 'sz')) || 1000) / 100) * (96 / 72);
  const node = svg('svg', { width: w, height: h });
  node.style.cssText = `position:absolute;left:0;top:0;overflow:visible;font-family:${stack.css};font-weight:400;font-style:normal;line-height:normal;white-space:pre;letter-spacing:0`;
  const measure = document.createElement('canvas').getContext('2d');
  const wide = (text, size) => {
    measure.font = `${size}px ${stack.css}`;
    return measure.measureText(text).width;
  };
  const write = (text, x, y, { size = base, anchor = 'middle', colour = GREY, turn } = {}) => {
    const el = svg('text', { x, y, 'text-anchor': anchor, fill: css(colour), 'font-size': size, transform: turn ? `rotate(${turn} ${x} ${y})` : null }, text);
    node.append(el);
  };
  const draw = (d, { fill = null, stroke = null, width = 1 } = {}) => node.append(svg('path', { d, fill: fill ? css(fill) : 'none', stroke: stroke ? css(stroke) : 'none', 'stroke-width': width, 'stroke-linejoin': 'round' }));
  const accent = (i) => {
    const hex = theme.colour(`accent${(i % 6) + 1}`) || ['4F81BD', 'C0504D', '9BBB59', '8064A2', '4BACC6', 'F79646'][i % 6];
    const round = Math.floor(i / 6);
    return round ? [0, 2, 4].map((k) => Math.round(parseInt(hex.slice(k, k + 2), 16) * (round % 2 ? 0.6 : 0.8)).toString(16).padStart(2, '0')).join('') : hex;
  };
  const filled = (el, isLine) => theme.drawing(kid(isLine ? dig(el, 'spPr', 'ln') : kid(el, 'spPr'), 'solidFill'))?.hex;

  const space = kid(root, 'spPr');
  const back = theme.drawing(kid(space, 'solidFill'));
  const frame = theme.drawing(dig(space, 'ln', 'solidFill'));
  // A chart without any settings of its own is white with a thin, rounded frame.
  const isPlain = !space;
  const corner = !kid(root, 'roundedCorners') || val(kid(root, 'roundedCorners')) !== '0' ? 9 : 0;
  const line = frame?.hex || (isPlain ? '868686' : null);
  const edge = corner && line ? `M${corner} 0H${w - corner}A${corner} ${corner} 0 0 1 ${w} ${corner}V${h - corner}A${corner} ${corner} 0 0 1 ${w - corner} ${h}H${corner}A${corner} ${corner} 0 0 1 0 ${h - corner}V${corner}A${corner} ${corner} 0 0 1 ${corner} 0z` : `M0 0H${w}V${h}H0z`;
  if (back || line) draw(edge, { fill: back?.hex || (isPlain ? 'FFFFFF' : null), stroke: line });

  const isOn = (el, name) => el && kid(el, name) && !/^(0|false)$/.test(val(kid(el, name)) ?? '1');
  const groups = kids(plot).filter((c) => /Chart$/.test(c.localName));
  let order = 0;
  const series = groups.flatMap((g) => {
    const kind = g.localName.replace(/3D|Chart/g, '');
    return kids(g).filter((s) => s.localName === 'ser').map((s) => {
      const index = parseInt(val(kid(s, 'idx')) ?? order, 10);
      order += 1;
      const isLine = kind === 'line' || kind === 'scatter' || kind === 'radar';
      return {
        kind,
        group: g,
        el: s,
        name: points(kid(s, 'tx'))[0] || texts(kid(s, 'tx')) || kid(kid(s, 'tx'), 'v')?.textContent || `Series ${order}`,
        labels: points(kid(s, 'cat')),
        x: numbers(kid(s, 'xVal')),
        values: numbers(kid(s, kind === 'scatter' || kind === 'bubble' ? 'yVal' : 'val')),
        format: find(kid(s, 'val') || kid(s, 'yVal'), 'formatCode')?.textContent,
        colour: filled(s, isLine) || filled(s) || accent(index),
        bare: kind === 'scatter' && !!kid(dig(s, 'spPr', 'ln'), 'noFill'),
        marked: val(dig(s, 'marker', 'symbol')) !== 'none' && (kind === 'scatter' || (kind === 'line' && val(kid(g, 'marker')) !== '0')),
        smooth: kind === 'line' && (kid(s, 'smooth') ? isOn(s, 'smooth') : true),
        dots: new Map(kids(s).filter((c) => c.localName === 'dPt').map((c) => [+val(kid(c, 'idx')), filled(c)])),
        shown: [kid(s, 'dLbls'), kid(g, 'dLbls')].find(Boolean),
      };
    });
  });
  if (!series.length) return node;
  const isRound = /^(pie|doughnut|ofPie)$/.test(series[0].kind);

  // Title and legend take their room first.
  const area = { x: 10, y: 10, r: w - 10, b: h - 10 };
  const title = kid(main, 'title');
  if (title && val(kid(main, 'autoTitleDeleted')) !== '1') {
    const text = texts(kid(title, 'tx')) || (series.length === 1 ? series[0].name : 'Chart Title');
    const pr = find(kid(title, 'tx'), 'rPr') || find(title, 'defRPr');
    const size = attr(pr, 'sz') ? (parseFloat(attr(pr, 'sz')) / 75) : base * 1.4;
    write(text, w / 2, area.y + size, { size, colour: theme.drawing(kid(pr, 'solidFill'))?.hex || GREY });
    area.y += size * 1.7;
  }
  const legend = kid(main, 'legend');
  if (legend) {
    const items = isRound ? series[0].values.map((_, i) => ({ text: series[0].labels[i] ?? String(i + 1), colour: series[0].dots.get(i) || accent(i) })) : series.map((s) => ({ text: s.name, colour: s.colour, isLine: s.kind === 'line' }));
    const at = val(kid(legend, 'legendPos')) || 'r';
    const key = base * 0.6;
    const swatch = (x, y, { colour, isLine }) => (isLine ? draw(`M${x - key / 2} ${y}H${x + key * 1.2}`, { stroke: colour, width: 2.5 }) : draw(`M${x} ${y - key / 2}h${key}v${key}h${-key}z`, { fill: colour }));
    const widths = items.map((i) => wide(i.text, base) + key + base * 1.6);
    if (at === 'b' || at === 't') {
      const rows = [[]];
      let used = 0;
      items.forEach((item, i) => {
        if (used + widths[i] > w - 20 && rows[rows.length - 1].length) {
          rows.push([]);
          used = 0;
        }
        rows[rows.length - 1].push(i);
        used += widths[i];
      });
      const height = rows.length * base * 1.5;
      let y = at === 'b' ? area.b - height + base : area.y + base * 0.6;
      if (at === 'b') area.b -= height + base * 0.4;
      else area.y += height + base * 0.4;
      for (const row of rows) {
        let x = (w - row.reduce((sum, i) => sum + widths[i], 0) + base) / 2;
        for (const i of row) {
          swatch(x, y - base * 0.32, items[i]);
          write(items[i].text, x + key * 1.8, y, { anchor: 'start' });
          x += widths[i];
        }
        y += base * 1.5;
      }
    } else {
      const width = Math.min(w * 0.4, Math.max(...widths));
      const x = at === 'l' ? area.x : area.r - width + base * 0.6;
      let y = (area.y + area.b - items.length * base * 1.6) / 2 + base;
      for (const item of items) {
        swatch(x, y - base * 0.32, item);
        write(item.text, x + key * 1.8, y, { anchor: 'start' });
        y += base * 1.6;
      }
      if (at === 'l') area.x += width;
      else area.r -= width;
    }
  }

  if (isRound) {
    const [s] = series;
    const values = s.values.map((v) => Math.max(0, v || 0));
    const total = values.reduce((a, b) => a + b, 0) || 1;
    const [cx, cy] = [(area.x + area.r) / 2, (area.y + area.b) / 2];
    const r = Math.min(area.r - area.x, area.b - area.y) / 2 - 2;
    const hole = s.kind === 'doughnut' ? (r * (parseFloat(val(kid(s.group, 'holeSize'))) || 50)) / 100 : 0;
    let from = ((parseFloat(val(kid(s.group, 'firstSliceAng'))) || 0) * Math.PI) / 180 - Math.PI / 2;
    const spot = (radius, a) => `${cx + radius * Math.cos(a)} ${cy + radius * Math.sin(a)}`;
    values.forEach((v, i) => {
      if (!v) return;
      const to = from + Math.min((v / total) * Math.PI * 2, Math.PI * 2 - 1e-4);
      const large = to - from > Math.PI ? 1 : 0;
      const inner = hole ? `L${spot(hole, to)}A${hole} ${hole} 0 ${large} 0 ${spot(hole, from)}z` : `L${cx} ${cy}z`;
      draw(`M${spot(r, from)}A${r} ${r} 0 ${large} 1 ${spot(r, to)}${inner}`, { fill: s.dots.get(i) || accent(i), stroke: 'FFFFFF', width: 1.5 });
      const label = [isOn(s.shown, 'showCatName') && s.labels[i], isOn(s.shown, 'showVal') && show(v, s.format), isOn(s.shown, 'showPercent') && `${Math.round((v / total) * 100)}%`].filter(Boolean).join('; ');
      const middle = (from + to) / 2;
      const reach = hole ? (r + hole) / 2 : r * 0.68;
      if (label) write(label, cx + reach * Math.cos(middle), cy + reach * Math.sin(middle) + base * 0.35, { colour: '404040' });
      from = to;
    });
    return node;
  }

  const isFlat = series.some((s) => s.kind === 'bar' && val(kid(s.group, 'barDir')) === 'bar');
  const stacking = (s) => val(kid(s.group, 'grouping')) || 'standard';
  const count = Math.max(...series.map((s) => s.values.length), 1);
  const xs = series.flatMap((s) => (s.kind === 'scatter' || s.kind === 'bubble' ? s.x : [])).filter((v) => v !== null);
  const isPoints = xs.length > 0;
  const labels = series.find((s) => s.labels.length)?.labels || [];

  // Stacked series start where the one before them ended.
  const sums = { up: new Array(count).fill(0), down: new Array(count).fill(0) };
  const totals = Array.from({ length: count }, (_, i) => series.reduce((sum, s) => sum + (/ercent/.test(stacking(s)) ? Math.abs(s.values[i] || 0) : 0), 0));
  for (const s of series) {
    const mode = stacking(s);
    const isStack = /tacked/.test(mode);
    s.spans = Array.from({ length: count }, (_, i) => {
      let v = s.values[i] ?? null;
      if (v === null) return null;
      if (/ercent/.test(mode)) v = totals[i] ? v / totals[i] : 0;
      if (!isStack) return [0, v];
      const side = v < 0 ? sums.down : sums.up;
      const start = side[i];
      side[i] += v;
      return [start, start + v];
    });
    s.isStack = isStack;
  }
  const ends = series.flatMap((s) => s.spans.filter(Boolean).flatMap((v) => (s.isStack || s.kind === 'bar' || s.kind === 'area' ? v : [v[1]])));
  const axes = kids(plot).filter((c) => /Ax$/.test(c.localName));
  const valueAxis = axes.filter((a) => a.localName === 'valAx')[isPoints ? 1 : 0];
  const otherAxis = isPoints ? axes.find((a) => a.localName === 'valAx') : axes.find((a) => /^(cat|date)Ax$/.test(a.localName));
  const limit = (axis, name) => {
    const v = parseFloat(val(dig(axis, 'scaling', name)));
    return Number.isFinite(v) ? v : undefined;
  };
  const share = series.some((s) => /ercent/.test(stacking(s)));
  const value = scale(Math.min(...ends), Math.max(...ends), limit(valueAxis, 'min'), share ? 1 : limit(valueAxis, 'max'), parseFloat(val(kid(valueAxis, 'majorUnit'))) || undefined);
  const across = isPoints ? scale(Math.min(...xs), Math.max(...xs), limit(otherAxis, 'min'), limit(otherAxis, 'max')) : null;
  const format = share ? '0%' : attr(kid(valueAxis, 'numFmt'), 'formatCode') || series[0].format;
  const gone = (axis) => val(kid(axis, 'delete')) === '1';
  const names = Array.from({ length: count }, (_, i) => labels[i] ?? String(i + 1));

  for (const [axis, side] of [[valueAxis, isFlat ? 'b' : 'l'], [otherAxis, isFlat ? 'l' : 'b']]) {
    const text = texts(kid(kid(axis, 'title'), 'tx'));
    if (!text) continue;
    if (side === 'l') {
      write(text, area.x + base * 0.8, (area.y + area.b) / 2, { turn: -90 });
      area.x += base * 1.6;
    } else {
      write(text, (area.x + area.r) / 2, area.b - 2);
      area.b -= base * 1.6;
    }
  }
  const leftTexts = isFlat ? names : value.ticks.map((t) => show(t, format));
  if (!gone(isFlat ? otherAxis : valueAxis)) area.x += Math.min(w * 0.35, Math.max(...leftTexts.map((t) => wide(t, base)))) + base * 0.6;
  if (!gone(isFlat ? valueAxis : otherAxis)) area.b -= base * 1.5;
  const [aw, ah] = [area.r - area.x, area.b - area.y];
  const V = (v) => (isFlat ? area.x + ((v - value.from) / (value.to - value.from)) * aw : area.b - ((v - value.from) / (value.to - value.from)) * ah);

  for (const t of value.ticks) {
    if (kid(valueAxis, 'majorGridlines')) draw(isFlat ? `M${V(t)} ${area.y}V${area.b}` : `M${area.x} ${V(t)}H${area.r}`, { stroke: filled(kid(valueAxis, 'majorGridlines'), true) || RULE });
    if (gone(valueAxis)) continue;
    if (isFlat) write(show(t, format), V(t), area.b + base * 1.2);
    else write(show(t, format), area.x - base * 0.5, V(t) + base * 0.35, { anchor: 'end' });
  }
  const zero = V(Math.max(value.from, Math.min(0, value.to)));
  const slot = (isFlat ? ah : aw) / count;
  const X = across ? (v) => area.x + ((v - across.from) / (across.to - across.from)) * aw : (i) => area.x + (i + 0.5) * slot;
  if (across) for (const t of across.ticks) write(show(t), X(t), area.b + base * 1.2);
  else if (!gone(otherAxis)) {
    const every = isFlat ? Math.ceil((base * 1.2) / slot) : Math.ceil((Math.max(...names.map((t) => wide(t, base))) + 4) / slot);
    names.forEach((t, i) => {
      if (i % Math.max(1, every)) return;
      if (isFlat) write(t, area.x - base * 0.5, area.b - (i + 0.5) * slot + base * 0.35, { anchor: 'end' });
      else write(t, X(i), area.b + base * 1.2);
    });
  }

  const bars = series.filter((s) => s.kind === 'bar');
  const lanes = bars.some((s) => !s.isStack) ? bars.length : 1;
  const gap = (parseFloat(val(kid(bars[0]?.group, 'gapWidth'))) || 150) / 100;
  const overlap = lanes > 1 ? (parseFloat(val(kid(bars[0]?.group, 'overlap'))) || 0) / 100 : 0;
  const thick = slot / (lanes - (lanes - 1) * overlap + gap);
  const label = (s, i, x, y) => {
    if (isOn(s.shown, 'showVal')) write(show(s.values[i], s.format), x, y, { colour: '404040', anchor: isFlat ? 'start' : 'middle' });
  };
  for (const s of [...series].sort((a, b) => ['area', 'bar', 'line'].indexOf(a.kind) - ['area', 'bar', 'line'].indexOf(b.kind))) {
    if (s.kind === 'bar') {
      const lane = lanes > 1 ? bars.indexOf(s) : 0;
      s.spans.forEach((span, i) => {
        if (!span) return;
        const start = i * slot + (gap * thick) / 2 + lane * thick * (1 - overlap);
        const [a, b] = [V(span[0]), V(span[1])];
        const colour = s.dots.get(i) || s.colour;
        if (isFlat) draw(`M${Math.min(a, b)} ${area.b - start - thick}h${Math.abs(b - a)}v${thick}h${-Math.abs(b - a)}z`, { fill: colour });
        else draw(`M${area.x + start} ${Math.min(a, b)}h${thick}v${Math.abs(b - a)}h${-thick}z`, { fill: colour });
        if (isFlat) label(s, i, b + 4, area.b - start - thick / 2 + base * 0.35);
        else label(s, i, area.x + start + thick / 2, s.isStack ? (a + b) / 2 + base * 0.35 : b - 4);
      });
      continue;
    }
    const spots = s.spans.map((span, i) => (span ? [X(across ? s.x[i] ?? i + 1 : i), V(span[1]), V(span[0])] : null));
    if (s.kind === 'area') {
      const on = spots.filter(Boolean);
      if (on.length) draw(`M${on.map((p) => `${p[0]} ${p[1]}`).join('L')}L${[...on].reverse().map((p) => `${p[0]} ${p[2]}`).join('L')}z`, { fill: s.colour });
      continue;
    }
    let d = '';
    let isOpen = false;
    spots.forEach((p, i) => {
      if (p && isOpen && s.smooth) {
        const from = spots[i - 1];
        const [before, after] = [spots[i - 2] || from, spots[i + 1] || p];
        d += `C${from[0] + (p[0] - before[0]) / 6} ${from[1] + (p[1] - before[1]) / 6} ${p[0] - (after[0] - from[0]) / 6} ${p[1] - (after[1] - from[1]) / 6} ${p[0]} ${p[1]}`;
      } else if (p) d += `${isOpen ? 'L' : 'M'}${p[0]} ${p[1]}`;
      isOpen = !!p;
    });
    if (d && !s.bare) draw(d, { stroke: s.colour, width: (parseFloat(attr(dig(s.el, 'spPr', 'ln'), 'w')) || 28575) / 9525 });
    spots.forEach((p, i) => {
      if (!p) return;
      if (s.marked || s.bare) draw(`M${p[0] - 3.5} ${p[1]}a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0z`, { fill: s.colour });
      label(s, i, p[0], p[1] - 7);
    });
  }
  if (!gone(otherAxis)) draw(isFlat ? `M${zero} ${area.y}V${area.b}` : `M${area.x} ${zero}H${area.r}`, { stroke: filled(otherAxis, true) || 'BFBFBF' });
  return node;
};
