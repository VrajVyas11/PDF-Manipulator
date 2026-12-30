// Tables: grid, merged cells, table styles with their banded rows, borders, shading and margins.
import { attr, isOn, kid, kids, px, twips, val } from './package';
import { flatten, setBorders } from './builder';
import { css, h, len } from './dom';
import { layer } from './properties';
import { readTableProps } from './styles';

const LOOK = { firstRow: 0x20, lastRow: 0x40, firstColumn: 0x80, lastColumn: 0x100, noHBand: 0x200, noVBand: 0x400 };

const readLook = (el) => {
  const bits = parseInt(val(el) || '0', 16);
  return Object.fromEntries(
    Object.entries(LOOK).map(([name, bit]) => {
      const own = attr(el, name);
      return [name, own === null ? !!(bits & bit) : /^(1|true|on)$/.test(own)];
    }),
  );
};

/** The conditional formats that apply to a cell, the weakest first, each with the edges of its area. */
const formats = (look, { rowBand = 1, colBand = 1 }, r, c, span, height, rows, cols) => {
  const first = look.firstRow ? 1 : 0;
  const left = look.firstColumn ? 1 : 0;
  const last = look.lastRow ? 1 : 0;
  const out = [['whole', 0, rows, 0, cols]];
  const isHead = look.firstRow && r === 0;
  const isFoot = look.lastRow && r + height === rows && rows > 1;
  const isLeft = look.firstColumn && c === 0;
  const isRight = look.lastColumn && c + span === cols && cols > 1;
  if (!look.noVBand && !isLeft && !isRight) {
    const band = Math.floor((c - left) / colBand);
    out.push([band % 2 ? 'band2Vert' : 'band1Vert', first, rows - last, left + band * colBand, left + (band + 1) * colBand]);
  }
  if (!look.noHBand && !isHead && !isFoot) {
    const band = Math.floor((r - first) / rowBand);
    out.push([band % 2 ? 'band2Horz' : 'band1Horz', first + band * rowBand, first + (band + 1) * rowBand, 0, cols]);
  }
  if (isLeft) out.push(['firstCol', 0, rows, 0, 1]);
  if (isRight) out.push(['lastCol', 0, rows, cols - 1, cols]);
  if (isHead) out.push(['firstRow', 0, 1, 0, cols]);
  if (isFoot) out.push(['lastRow', rows - 1, rows, 0, cols]);
  for (const [name, on, row, col] of [['neCell', isHead && isRight, 0, cols - 1], ['nwCell', isHead && isLeft, 0, 0], ['seCell', isFoot && isRight, rows - 1, cols - 1], ['swCell', isFoot && isLeft, rows - 1, 0]]) {
    if (on) out.push([name, row, row + 1, col, col + 1]);
  }
  return out;
};

/** How wide the browser draws a border: in whole pixels of the screen. */
const drawn = (width) => (width ? Math.max(1, Math.floor(width * devicePixelRatio + 1e-3)) / devicePixelRatio : 0);

const setEdges = (target, borders, [, r0, r1, c0, c1], r, c, span, height) => {
  if (!borders) return;
  const put = (side, value) => {
    if (value !== undefined) target[side] = value;
  };
  put('top', r === r0 ? borders.top : borders.insideH);
  put('bottom', r + height >= r1 ? borders.bottom : borders.insideH);
  put('left', c === c0 ? borders.left : borders.insideV);
  put('right', c + span >= c1 ? borders.right : borders.insideV);
};

export const table = (builder, el, ctx) => {
  const { styles, theme } = builder;
  const pr = kid(el, 'tblPr');
  const style = styles.tableStyle(val(kid(pr, 'tblStyle')) || styles.defaults.table);
  const direct = readTableProps(pr, theme);
  const base = layer(style.table, direct);
  const look = readLook(kid(pr, 'tblLook'));
  const margins = { top: 0, right: 108, bottom: 0, left: 108, ...base.cellMargins };
  const isFixed = val(kid(pr, 'tblLayout')) === 'fixed' || attr(kid(pr, 'tblLayout'), 'type') === 'fixed';
  const rtl = isOn(kid(pr, 'bidiVisual'));

  // First pass: where every cell sits.
  const rows = [];
  const open = new Map();
  for (const tr of flatten(kids(el)).filter((c) => c.localName === 'tr')) {
    const trPr = kid(tr, 'trPr');
    if (kid(trPr, 'del')) continue;
    const row = { trPr, cells: [], before: parseInt(val(kid(trPr, 'gridBefore')) || '0', 10) || 0 };
    let c = row.before;
    for (const tc of flatten(kids(tr)).filter((k) => k.localName === 'tc')) {
      const tcPr = kid(tc, 'tcPr');
      const span = Math.max(1, parseInt(val(kid(tcPr, 'gridSpan')) || '1', 10) || 1);
      const merge = kid(tcPr, 'vMerge');
      const above = open.get(c);
      if (merge && val(merge) !== 'restart' && above) above.height += 1;
      else {
        const cell = { tc, tcPr, c, span, height: 1 };
        row.cells.push(cell);
        if (merge) open.set(c, cell);
        else open.delete(c);
      }
      c += span;
    }
    row.end = c;
    rows.push(row);
  }
  if (!rows.length) return null;
  const cols = Math.max(...rows.map((r) => r.end));
  const grid = kids(kid(el, 'tblGrid')).filter((g) => g.localName === 'gridCol').map((g) => px(twips(attr(g, 'w')) || 0));

  // Widths: the grid as saved, corrected by cells that state their own.
  const widths = Array.from({ length: cols }, (_, i) => grid[i] || 0);
  const stated = new Array(cols).fill(0);
  for (const row of rows) {
    for (const cell of row.cells) {
      const w = kid(cell.tcPr, 'tcW');
      if (cell.span === 1 && w && attr(w, 'type') !== 'pct' && attr(w, 'type') !== 'auto') stated[cell.c] = Math.max(stated[cell.c], px(twips(attr(w, 'w')) || 0));
    }
  }
  stated.forEach((w, i) => w && (widths[i] = w));
  const room = ctx.width;
  const known = widths.filter(Boolean);
  const spare = known.length ? known.reduce((a, b) => a + b, 0) / known.length : room / cols;
  widths.forEach((w, i) => (widths[i] = w || spare));
  let total = widths.reduce((a, b) => a + b, 0);
  const tblW = kid(pr, 'tblW');
  const wanted = attr(tblW, 'type') === 'pct' ? (room * (attr(tblW, 'w').endsWith('%') ? parseFloat(attr(tblW, 'w')) * 50 : parseFloat(attr(tblW, 'w')))) / 5000 : attr(tblW, 'type') === 'dxa' ? px(twips(attr(tblW, 'w')) || 0) : 0;
  const goal = wanted || (builder.resized && total > room ? room : total);
  if (Math.abs(goal - total) > 1) {
    widths.forEach((w, i) => (widths[i] = (w * goal) / total));
    total = goal;
  }

  const spacing = kid(pr, 'tblCellSpacing') ? px(twips(attr(kid(pr, 'tblCellSpacing'), 'w')) || 0) * 2 : 0;
  const node = h(
    'table',
    {
      'border-collapse': spacing ? 'separate' : 'collapse',
      'border-spacing': spacing ? len(spacing) : null,
      'table-layout': isFixed ? 'fixed' : 'auto',
      width: len(total),
      direction: rtl ? 'rtl' : ctx.rtl ? 'ltr' : null,
    },
    h('colgroup', null, ...widths.map((w) => h('col', { width: len(w) }))),
  );
  const shift = px(base.indent?.left) - (builder.compat < 15 && !ctx.table ? px(margins.left) : 0);
  const place = kid(pr, 'tblpPr');
  if (place) {
    const x = attr(place, 'tblpXSpec');
    const at = px(twips(attr(place, 'tblpX')) || 0) - (attr(place, 'horzAnchor') === 'page' ? ctx.pageLeft || 0 : 0);
    const isWide = total > room * 0.85;
    if (x === 'center' || isWide) node.style.margin = x === 'center' ? '0 auto' : `0 0 0 ${len(isWide && at > 0 ? Math.min(at, Math.max(0, room - total)) : shift)}`;
    else {
      const onRight = x === 'right' || x === 'outside' || at + total / 2 > room / 2;
      node.style.float = onRight ? 'right' : 'left';
      const gapOf = (name) => len(px(twips(attr(place, name)) || 0));
      node.style.margin = `${gapOf('topFromText')} ${onRight ? len(x ? 0 : Math.max(0, room - at - total)) : gapOf('rightFromText')} ${gapOf('bottomFromText')} ${onRight ? gapOf('leftFromText') : len(Math.max(0, at))}`;
    }
  } else if (base.align === 'center') node.style.marginInline = 'auto';
  else if (base.align === 'right' || base.align === 'end') node.style.marginInlineStart = 'auto';
  else node.style.marginInlineStart = len(shift);

  let head = null;
  let body = null;
  rows.forEach((row, r) => {
    const height = kid(row.trPr, 'trHeight');
    const exact = attr(height, 'hRule') === 'exact';
    const high = px(twips(val(height)) || 0);
    const tr = h('tr', { height: high ? len(high) : null, 'break-inside': isOn(kid(row.trPr, 'cantSplit')) || exact ? 'avoid' : null });
    if (row.before) tr.append(Object.assign(h('td', { padding: '0' }), { colSpan: row.before }));
    for (const cell of row.cells) {
      const own = readTableProps(cell.tcPr, theme);
      const edges = {};
      let look2 = { paragraph: style.paragraph, run: style.run, cell: { shade: style.cell.shade ?? base.shade, vertical: style.cell.vertical } };
      const areas = formats(look, base, r, cell.c, cell.span, cell.height, rows.length, cols);
      for (const area of areas) {
        const part = area[0] === 'whole' ? { cell: { borders: base.borders }, whole: true } : style.parts[area[0]];
        if (!part) continue;
        setEdges(edges, layer({ borders: part.table?.borders }, part.cell).borders, area, r, cell.c, cell.span, cell.height);
        if (!part.whole) look2 = { paragraph: layer(look2.paragraph, part.paragraph), run: layer(look2.run, part.run), cell: layer(look2.cell, { shade: part.cell?.shade, vertical: part.cell?.vertical }) };
      }
      for (const side of ['top', 'right', 'bottom', 'left']) if (own.borders?.[side] !== undefined) edges[side] = own.borders[side];
      const shade = own.shade !== undefined ? own.shade : look2.cell.shade;
      const pad = { ...margins, ...own.cellMargins };
      const vertical = own.vertical || look2.cell.vertical;
      const td = h('td', {
        padding: ['top', 'right', 'bottom', 'left'].map((s) => len(px(pad[s] || 0))).join(' '),
        'vertical-align': { center: 'middle', bottom: 'bottom' }[vertical] || 'top',
        background: shade ? css(shade) : null,
      });
      setBorders(td, edges);
      if (cell.span > 1) td.colSpan = cell.span;
      if (cell.height > 1) td.rowSpan = cell.height;
      const width = Math.max(10, widths.slice(cell.c, cell.c + cell.span).reduce((a, b) => a + b, 0) - px(pad.left) - px(pad.right));
      const turn = val(kid(cell.tcPr, 'textDirection'));
      const turned = /^(btLr|tbRl|tbRlV)$/.test(turn || '');
      const inside = { ...ctx, table: { paragraph: look2.paragraph, run: look2.run }, back: shade || ctx.back, width: turned ? high || 200 : width, rtl: ctx.rtl || rtl };
      const holder = turned ? h('div', { width: high ? len(high) : 'max-content' }) : td;
      builder.blocks(kids(cell.tc), holder, inside);
      if (turned) {
        holder.dataset.turn = turn === 'btLr' ? '-90' : '90';
        td.append(holder);
      } else if (exact) {
        const box = h('div', { height: len(Math.max(0, high - px(pad.top) - px(pad.bottom))), overflow: 'hidden' });
        box.append(...td.childNodes);
        td.append(box);
      }
      if (isOn(kid(cell.tcPr, 'noWrap')) && !isFixed) td.style.whiteSpace = 'nowrap';
      // Rows are as high as their text and the exact border below it.
      const { Bottom: thick } = td.borderWidths;
      const slack = thick && !spacing ? thick - drawn(thick) + px(pad.bottom || 0) : 0;
      if (thick && slack >= 0) td.style.paddingBottom = len(slack);
      else if (slack < 0 && td.lastElementChild) {
        td.style.paddingBottom = '0px';
        td.lastElementChild.style.marginBottom = len(slack);
      }
      tr.append(td);
    }
    const isHeader = isOn(kid(row.trPr, 'tblHeader')) && !body;
    if (isHeader) (head ||= node.appendChild(h('thead'))).append(tr);
    else (body ||= node.appendChild(h('tbody'))).append(tr);
  });
  // Half of the outer borders lies inside a table. The columns keep their widths, the text its place.
  if (!spacing && rows[0].cells.length) {
    const { cells } = node.rows[0];
    const [start, end] = [drawn(cells[0].borderWidths?.Left), drawn(cells[cells.length - 1].borderWidths?.Right)];
    node.style.width = len(total + (start + end) / 2);
    if (!place && !/^(center|right|end)$/.test(base.align || '') && !rtl) node.style.marginInlineStart = len(shift - start);
  }
  return node;
};
