// Pictures, shapes, text boxes, groups, diagrams and charts, in both the current and the old notation.
import { attr, dig, emuPx, find, kid, kids, val } from './package';
import { chart } from './chart';
import { css, h, len, svg } from './dom';
import { isHex } from './properties';
import { outline } from './shapes';

const line = (el, theme, ref) => {
  if (kid(el, 'noFill')) return null;
  const solid = kid(el, 'solidFill') || kid(el, 'gradFill');
  const colour = solid ? paint(el, theme, ref) : ref;
  if (!colour) return null;
  const width = (parseFloat(attr(el, 'w')) || (el ? 9525 : 6350)) / 9525;
  const dash = val(kid(el, 'prstDash')) || 'solid';
  const pattern = { dash: [4, 3], dashDot: [4, 3, 1, 3], lgDash: [8, 3], lgDashDot: [8, 3, 1, 3], sysDash: [3, 1], sysDot: [1, 1], dot: [1, 3], sysDashDot: [3, 1, 1, 1] }[dash];
  return { ...colour, width, dash: pattern?.map((v) => v * width).join(' '), start: attr(kid(el, 'headEnd'), 'type'), end: attr(kid(el, 'tailEnd'), 'type') };
};

/** The colour of a fill. Gradients become their middle colour. */
const paint = (el, theme, ref) => {
  if (kid(el, 'noFill')) return null;
  if (kid(el, 'solidFill')) return theme.drawing(kid(el, 'solidFill'), ref);
  const stops = kids(dig(el, 'gradFill', 'gsLst')).map((g) => theme.drawing(g, ref)).filter(Boolean);
  if (stops.length) {
    const mean = [0, 2, 4].map((i) => Math.round(stops.reduce((sum, s) => sum + parseInt(s.hex.slice(i, i + 2), 16), 0) / stops.length));
    return { hex: mean.map((v) => v.toString(16).padStart(2, '0')).join(''), alpha: stops.reduce((sum, s) => sum + s.alpha, 0) / stops.length };
  }
  if (kid(el, 'pattFill')) return theme.drawing(kid(dig(el, 'pattFill'), 'fgClr'), ref);
  return ref;
};

const turnOf = (xfrm) => {
  const angle = (parseFloat(attr(xfrm, 'rot')) || 0) / 60000;
  const [flipX, flipY] = ['flipH', 'flipV'].map((n) => /^(1|true)$/.test(attr(xfrm, n) || ''));
  return { angle, flipX, flipY };
};

const transform = ({ angle, flipX, flipY }) => [angle && `rotate(${angle}deg)`, (flipX || flipY) && `scale(${flipX ? -1 : 1},${flipY ? -1 : 1})`].filter(Boolean).join(' ') || null;

const box = (x, y, w, hh, ...children) => h('div', { position: 'absolute', left: len(x), top: len(y), width: len(w), height: len(hh) }, ...children);

const arrow = (x, y, angle, size) => {
  const at = (r, a) => `${x + r * Math.cos(angle + a)} ${y + r * Math.sin(angle + a)}`;
  return `M${x} ${y}L${at(-size, 0.4)}L${at(-size, -0.4)}z`;
};

/** A shape drawn as a vector picture. */
const vector = (w, hh, geometry, fill, stroke) => {
  const node = svg('svg', { width: Math.max(w, 1), height: Math.max(hh, 1) });
  node.style.cssText = 'position:absolute;left:0;top:0;overflow:visible';
  node.append(
    svg('path', {
      d: geometry.d,
      fill: fill && !geometry.open ? css(fill.hex) : 'none',
      'fill-opacity': fill?.alpha,
      'fill-rule': 'evenodd',
      stroke: stroke ? css(stroke.hex) : 'none',
      'stroke-opacity': stroke?.alpha,
      'stroke-width': stroke?.width,
      'stroke-dasharray': stroke?.dash,
    }),
  );
  if (stroke && geometry.open) {
    const size = Math.max(6, stroke.width * 4);
    const angle = Math.atan2(hh, w);
    const head = (type, x, y, a) => type && type !== 'none' && node.append(svg('path', { d: arrow(x, y, a, size), fill: css(stroke.hex) }));
    head(stroke.start, 0, 0, angle + Math.PI);
    head(stroke.end, w, hh, angle);
  }
  return node;
};

const readInsets = (body) => [['lIns', 9.6], ['tIns', 4.8], ['rIns', 9.6], ['bIns', 4.8]].map(([name, normal]) => (attr(body, name) === null ? normal : emuPx(attr(body, name))));

/** Text inside a shape. */
const textArea = (builder, content, insets, body, w, hh, ctx, look = {}) => {
  const [left, top, right, bottom] = insets;
  const upright = { vert270: -90, vert: 90 }[attr(body, 'vert')] || 0;
  const [iw, ih] = [Math.max(4, w - left - right), Math.max(4, hh - top - bottom)];
  const width = upright ? ih : iw;
  const area = h('div', {
    position: 'absolute',
    display: 'flex',
    'flex-direction': 'column',
    'justify-content': { ctr: 'center', b: 'flex-end' }[attr(body, 'anchor')] || 'flex-start',
    left: len(upright ? left + (iw - ih) / 2 : left),
    top: len(upright ? top + (ih - iw) / 2 : top),
    width: len(width),
    height: len(upright ? iw : ih),
    transform: upright ? `rotate(${upright}deg)` : null,
    'white-space': attr(body, 'wrap') === 'none' ? 'pre' : null,
  });
  const inner = h('div', { flex: 'none' });
  area.append(inner);
  builder.blocks(kids(content), inner, { ...ctx, para: null, isBody: false, table: null, link: null, open: [], width, rtl: false, ...look });
  return area;
};

/** Text of diagrams, which has a notation of its own. */
const plainText = (builder, body, w, hh, style) => {
  const pr = kid(body, 'bodyPr');
  const inset = (name) => emuPx(attr(pr, name) ?? 45720);
  const { css: family, family: known } = builder.fonts.family(builder.theme.fonts.minor.latin || 'Calibri', []);
  const area = h('div', {
    position: 'absolute', inset: '0', display: 'flex', 'flex-direction': 'column', padding: `${len(inset('tIns'))} ${len(inset('rIns'))} ${len(inset('bIns'))} ${len(inset('lIns'))}`, 'box-sizing': 'border-box', width: len(w), height: len(hh),
    'justify-content': { ctr: 'center', b: 'flex-end' }[attr(pr, 'anchor')] || 'flex-start',
  });
  for (const p of kids(body).filter((c) => c.localName === 'p')) {
    const block = h('div', { 'text-align': { ctr: 'center', r: 'right' }[attr(kid(p, 'pPr'), 'algn')] || 'left' });
    for (const r of kids(p).filter((c) => c.localName === 'r')) {
      const rPr = kid(r, 'rPr');
      const size = ((parseFloat(attr(rPr, 'sz')) || 1800) / 100) * (96 / 72);
      const bold = attr(rPr, 'b') === '1';
      const colour = builder.theme.drawing(kid(rPr, 'solidFill')) || style || { hex: '000000' };
      builder.fonts.want(known, bold, attr(rPr, 'i') === '1');
      block.append(h('span', { 'font-family': family, 'font-size': len(size), 'line-height': len(size * 1.1), 'font-weight': bold ? 700 : 400, 'font-style': attr(rPr, 'i') === '1' ? 'italic' : null, color: css(colour.hex) }, kid(r, 't')?.textContent || ''));
    }
    area.append(block);
  }
  return area;
};

const picture = (builder, el, w, hh, ctx) => {
  const fill = kid(el, 'blipFill');
  const blip = kid(fill, 'blip');
  const spPr = kid(el, 'spPr');
  const src = kid(fill, 'srcRect');
  const [l, t, r, b] = ['l', 't', 'r', 'b'].map((n) => (parseFloat(attr(src, n)) || 0) / 100000);
  const [fw, fh] = [w / Math.max(0.01, 1 - l - r), hh / Math.max(0.01, 1 - t - b)];
  const alpha = parseFloat(attr(kid(blip, 'alphaModFix'), 'amt')) / 100000;
  const img = h('img', { position: 'absolute', left: len(-l * fw), top: len(-t * fh), width: len(fw), height: len(fh), 'max-width': 'none', opacity: alpha < 1 ? alpha : null });
  builder.image(img, attr(blip, 'embed') || attr(blip, 'link'), ctx);
  const geometry = outline(spPr, w, hh);
  const isCut = l || t || r || b || geometry.round;
  const holder = h('div', { position: 'absolute', inset: '0', overflow: isCut ? 'hidden' : null, 'border-radius': geometry.name === 'ellipse' ? '50%' : geometry.round ? len(geometry.round) : null }, img);
  const stroke = kid(spPr, 'ln') && line(kid(spPr, 'ln'), builder.theme, null);
  return [holder, stroke && vector(w, hh, geometry, null, stroke)];
};

/** One drawing object as an absolutely placed element. */
const object = (builder, el, x, y, w, hh, ctx) => {
  const { theme } = builder;
  const spPr = kid(el, 'spPr') || kid(el, 'grpSpPr');
  const xfrm = kid(spPr, 'xfrm') || (el.localName === 'graphicFrame' ? kid(el, 'xfrm') : null);
  const node = box(x, y, w, hh);
  node.style.transform = transform(turnOf(xfrm)) || '';
  switch (el.localName) {
    case 'pic':
      node.append(...picture(builder, el, w, hh, ctx).filter(Boolean));
      break;
    case 'wsp':
    case 'sp':
    case 'cxnSp': {
      const style = kid(el, 'style');
      const refer = (name) => {
        const ref = kid(style, name);
        return ref && attr(ref, 'idx') !== '0' ? theme.drawing(ref) : null;
      };
      const fill = paint(spPr, theme, refer('fillRef'));
      const picture2 = kid(spPr, 'blipFill');
      const stroke = line(kid(spPr, 'ln'), theme, refer('lnRef'));
      if (picture2) {
        const img = h('img', { position: 'absolute', left: '0', top: '0', width: len(w), height: len(hh) });
        builder.image(img, attr(kid(picture2, 'blip'), 'embed'), ctx);
        node.append(img);
      }
      if (fill || stroke) node.append(vector(w, hh, outline(spPr, w, hh), fill, stroke));
      const content = dig(el, 'txbx', 'txbxContent');
      const font = theme.drawing(kid(style, 'fontRef'));
      if (content) node.append(textArea(builder, content, readInsets(kid(el, 'bodyPr')), kid(el, 'bodyPr'), w, hh, ctx, { back: fill?.hex || null, table: font && font.hex !== '000000' ? { run: { colour: font.hex } } : null }));
      else if (kid(el, 'txBody')) node.append(plainText(builder, kid(el, 'txBody'), w, hh, font));
      break;
    }
    case 'wgp':
    case 'grpSp':
    case 'wpc':
    case 'lockedCanvas': {
      const [off, ext] = [kid(xfrm, 'chOff'), kid(xfrm, 'chExt')];
      const [cw, ch] = [emuPx(attr(ext, 'cx')) || w, emuPx(attr(ext, 'cy')) || hh];
      const [sx, sy] = [w / cw, hh / ch];
      for (const c of kids(el).filter((k) => !/Pr$/.test(k.localName))) {
        const own = kid(kid(c, 'spPr') || kid(c, 'grpSpPr'), 'xfrm') || kid(c, 'xfrm');
        if (!own) continue;
        const [o, e] = [kid(own, 'off'), kid(own, 'ext')];
        node.append(object(builder, c, (emuPx(attr(o, 'x')) - emuPx(attr(off, 'x'))) * sx, (emuPx(attr(o, 'y')) - emuPx(attr(off, 'y'))) * sy, emuPx(attr(e, 'cx')) * sx, emuPx(attr(e, 'cy')) * sy, ctx));
      }
      break;
    }
    case 'graphicFrame': {
      const inner = dig(el, 'graphic', 'graphicData')?.firstElementChild;
      if (inner) node.append(object(builder, inner, 0, 0, w, hh, ctx));
      break;
    }
    case 'chart': {
      const rel = ctx.rels.get(attr(el, 'id'));
      if (rel && !rel.external) builder.jobs.push(builder.pack.xml(rel.target).then((root) => root && node.append(chart(builder, root, w, hh))).catch(() => builder.warnings.add('A chart could not be drawn.')));
      break;
    }
    case 'relIds': {
      // Diagrams: Word stores what it has drawn next to the data.
      const rel = [...ctx.rels.values()].find((r) => r.type === 'diagramDrawing');
      if (!rel) {
        builder.warnings.add('A diagram without a stored picture was left out.');
        break;
      }
      const ready = builder.pack.xml(rel.target).then((root) => {
        const tree = kid(root, 'spTree');
        for (const c of kids(tree)) {
          const own = dig(c, 'spPr', 'xfrm');
          if (own) node.append(object(builder, c, emuPx(attr(kid(own, 'off'), 'x')), emuPx(attr(kid(own, 'off'), 'y')), emuPx(attr(kid(own, 'ext'), 'cx')), emuPx(attr(kid(own, 'ext'), 'cy')), ctx));
        }
      });
      builder.jobs.push(ready.catch(() => null));
      break;
    }
    default:
      builder.warnings.add('A drawing of an unknown kind was left out.');
  }
  return node;
};

/**
 * Put a drawing where its anchor says.
 * @param {{ w, h, x?, y?, wrap, behind, gaps, sideways, upright }} place `x` from the left edge of the text;
 *   `y` from the paragraph, or from the top of the page when `upright` is "page"
 */
const anchor = (node, place, ctx) => {
  const { para } = ctx;
  const { w, h: hh, x, y, wrap, gaps } = place;
  if (wrap === 'none' || !ctx.isBody) {
    ctx.overlays.push({ el: h('div', { position: 'relative', width: len(w), height: len(hh) }, node), at: para.box, x, y, w, h: hh, onPage: place.upright === 'page', behind: place.behind, inCell: !!ctx.table, room: ctx.width });
    return;
  }
  const full = wrap === 'lines' || w > ctx.width * 0.85;
  const toRight = !full && (place.side === 'left' || (place.side !== 'right' && x + w / 2 > ctx.width / 2));
  const float = h('div', { position: 'relative', float: toRight ? 'right' : 'left' });
  const settle = (top) => {
    const low = Math.max(0, top);
    float.style.width = len(full ? ctx.width : toRight ? Math.max(1, Math.min(ctx.width, ctx.width - x + gaps.left)) : Math.max(1, x + w + gaps.right));
    float.style.height = len(low + hh + gaps.bottom);
    float.style.marginTop = len(Math.min(0, top));
    float.style.shapeOutside = low > gaps.top + 1 ? `inset(${len(low - gaps.top)} 0 0 0)` : '';
    node.style.left = len(toRight ? gaps.left : x);
    node.style.top = len(low);
  };
  node.style.position = 'absolute';
  settle(place.upright === 'page' ? 0 : y + para.gap);
  float.append(node);
  para.floats.push(float);
  if (place.upright === 'page') ctx.pinned.push({ float, at: para.box, y, settle: (offset) => settle(offset + para.gap) });
};

const readPosition = (el, section, room) => {
  const side = (name) => kid(el, name);
  const horizontal = side('positionH');
  const vertical = side('positionV');
  const { width: pw, height: ph, left, right, top, bottom } = section;
  const text = pw - left - right;
  const read = (pos) => ({ from: attr(pos, 'relativeFrom'), align: kid(pos, 'align')?.textContent.trim(), offset: emuPx(kid(pos, 'posOffset')?.textContent), share: kids(pos).find((c) => /^pctPos/.test(c.localName))?.textContent / 100000 });
  const [hor, ver] = [read(horizontal), read(vertical)];
  const areaX = { page: [-left, pw], margin: [0, text], leftMargin: [-left, left], rightMargin: [text, right], insideMargin: [-left, left], outsideMargin: [text, right] }[hor.from] || [0, room];
  const areaY = { page: [0, ph], margin: [top, ph - top - bottom], topMargin: [0, top], bottomMargin: [ph - bottom, bottom], insideMargin: [0, top], outsideMargin: [ph - bottom, bottom] }[ver.from];
  const at = ({ align, offset, share }, [start, length], size) => {
    if (share) return start + length * share;
    if (align === 'center') return start + (length - size) / 2;
    if (align === 'right' || align === 'bottom' || align === 'outside') return start + length - size;
    return align ? start : start + offset;
  };
  return (w, hh) => ({ x: at(hor, areaX, w), y: at(ver, areaY || [0, 0], areaY ? hh : 0), upright: areaY ? 'page' : 'paragraph' });
};

const inlineBox = (node, w, hh) => {
  node.style.position = 'absolute';
  return h('span', { display: 'inline-block', position: 'relative', width: len(w), height: len(hh), 'text-indent': '0', 'text-align': 'left' }, node);
};

export const drawing = (builder, el, target, ctx) => {
  const holder = kids(el)[0];
  const content = dig(holder, 'graphic', 'graphicData')?.firstElementChild;
  if (!content) return;
  if (/^(1|true)$/.test(attr(kid(holder, 'docPr'), 'hidden') || '')) return;
  const extent = kid(holder, 'extent');
  let [w, hh] = [emuPx(attr(extent, 'cx')), emuPx(attr(extent, 'cy'))];
  const isInline = holder.localName === 'inline';
  if (builder.resized && w > ctx.width && (isInline || !kid(holder, 'wrapNone'))) [w, hh] = [ctx.width, (hh * ctx.width) / w];
  ctx.para.hasContent = true;
  if (isInline) {
    const more = kid(holder, 'effectExtent');
    const turned = parseFloat(attr(dig(content, 'spPr', 'xfrm'), 'rot'));
    const [l, t, r, b] = ['l', 't', 'r', 'b'].map((n) => (turned ? emuPx(attr(more, n)) : 0));
    const link = ctx.rels.get(attr(find(kid(holder, 'docPr'), 'hlinkClick'), 'id'));
    const span = inlineBox(object(builder, content, l, t, w, hh, ctx), w + l + r, hh + t + b);
    const href = ctx.link || (link?.external && builder.address(link.target, null));
    if (href) {
      const a = h('a', { color: 'inherit', 'text-decoration': 'none' }, span);
      a.setAttribute('href', href);
      target.append(a);
    } else target.append(span);
    return;
  }
  const wrap = kids(holder).find((c) => /^wrap/.test(c.localName));
  const gap = (name) => emuPx(attr(wrap, name) ?? attr(holder, name));
  const place = readPosition(holder, ctx.section, ctx.width)(w, hh);
  anchor(
    object(builder, content, 0, 0, w, hh, ctx),
    {
      ...place,
      w,
      h: hh,
      wrap: wrap?.localName === 'wrapNone' || !wrap ? 'none' : wrap.localName === 'wrapTopAndBottom' ? 'lines' : 'side',
      side: attr(wrap, 'wrapText'),
      behind: /^(1|true)$/.test(attr(holder, 'behindDoc') || ''),
      gaps: { left: gap('distL'), right: gap('distR'), top: gap('distT'), bottom: gap('distB') },
    },
    ctx,
  );
};

// ---- The old notation (VML)

const readStyle = (el) => Object.fromEntries((attr(el, 'style') || '').split(';').map((s) => s.split(':').map((v) => v.trim())).filter(([k, v]) => k && v));
const UNIT = { pt: 96 / 72, in: 96, cm: 37.795, mm: 3.7795, px: 1, pc: 16 };
const size = (v, plain = 1) => {
  const m = /^(-?[\d.]+)([a-z%]*)$/.exec(v || '');
  return m ? parseFloat(m[1]) * (m[2] ? UNIT[m[2]] || 0 : plain) : 0;
};
const NAMED = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', silver: 'C0C0C0', gray: '808080', window: 'FFFFFF', windowtext: '000000' };
const oldColour = (v, fallback) => {
  const text = (v || '').split(' ')[0].toLowerCase();
  if (NAMED[text]) return NAMED[text];
  const hex = /^#([0-9a-f]{3})$/.test(text) ? text.slice(1).replace(/./g, '$&$&') : text.replace('#', '');
  return isHex(hex) ? hex : fallback;
};
const share = (v) => (v?.endsWith('f') ? parseFloat(v) / 65536 : v?.endsWith('%') ? parseFloat(v) / 100 : parseFloat(v));

const oldObject = (builder, el, x, y, w, hh, ctx) => {
  const node = box(x, y, w, hh);
  const style = readStyle(el);
  const kind = el.localName;
  const turn = { angle: parseFloat(style.rotation) || 0, flipX: /x/.test(style.flip || ''), flipY: /y/.test(style.flip || '') };
  node.style.transform = transform(turn) || '';
  if (kind === 'group') {
    const [cw, ch] = (attr(el, 'coordsize') || '1000,1000').split(',').map(Number);
    const [ox, oy] = (attr(el, 'coordorigin') || '0,0').split(',').map(Number);
    for (const c of kids(el)) {
      if (!/^(shape|rect|roundrect|oval|line|group)$/.test(c.localName)) continue;
      const s = readStyle(c);
      node.append(oldObject(builder, c, ((size(s.left) - ox) * w) / cw, ((size(s.top) - oy) * hh) / ch, (size(s.width) * w) / cw, (size(s.height) * hh) / ch, ctx));
    }
    return node;
  }
  const data = kid(el, 'imagedata');
  const textPath = kid(el, 'textpath');
  const fill = kid(el, 'fill');
  const off = (v) => /^(f|false|0)$/.test(v || '');
  const isPicture = !!data;
  const alpha = share(attr(fill, 'opacity')) || 1;
  if (textPath && attr(textPath, 'string')) {
    wordArt(builder, node, textPath, w, hh, oldColour(attr(el, 'fillcolor'), 'C0C0C0'), alpha);
    return node;
  }
  if (isPicture) {
    const img = h('img', { position: 'absolute', left: '0', top: '0', width: len(w), height: len(hh) });
    builder.image(img, attr(data, 'id'), ctx);
    // Pictures used as a watermark are washed out.
    if (attr(data, 'gain')) img.style.opacity = '0.35';
    node.append(img);
  }
  const type = attr(el, 'type') || '';
  const isBox = kind !== 'shape' || /_x0000_t(202|1|2|3)$/.test(type);
  const filled = !isPicture && isBox && !off(attr(el, 'filled')) && !off(attr(fill, 'on')) && kind !== 'line';
  const stroked = !isPicture && isBox && !off(attr(el, 'stroked')) && !off(attr(kid(el, 'stroke'), 'on'));
  if (filled || stroked) {
    const r = Math.min(w, hh) * (share(attr(el, 'arcsize')) || 0.16667);
    const oval = kind === 'oval' || /t3$/.test(type);
    const d = kind === 'line' ? `M0 0L${w} ${hh}` : oval ? `M0 ${hh / 2}a${w / 2} ${hh / 2} 0 1 1 ${w} 0a${w / 2} ${hh / 2} 0 1 1 ${-w} 0z` : kind === 'roundrect' ? `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${hh - r}A${r} ${r} 0 0 1 ${w - r} ${hh}H${r}A${r} ${r} 0 0 1 0 ${hh - r}V${r}A${r} ${r} 0 0 1 ${r} 0z` : `M0 0H${w}V${hh}H0z`;
    node.append(vector(w, hh, { d, open: kind === 'line' }, filled ? { hex: oldColour(attr(el, 'fillcolor'), 'FFFFFF'), alpha } : null, stroked ? { hex: oldColour(attr(el, 'strokecolor'), '000000'), alpha: 1, width: size(attr(el, 'strokeweight') || '0.75pt', 1) } : null));
  }
  const content = dig(el, 'textbox', 'txbxContent');
  if (content) {
    const stated = (attr(kid(el, 'textbox'), 'inset') || '').split(',');
    const insets = [9.6, 4.8, 9.6, 4.8].map((normal, i) => (stated[i]?.trim() ? size(stated[i].trim()) : normal));
    node.append(textArea(builder, content, insets, null, w, hh, ctx, { back: filled ? oldColour(attr(el, 'fillcolor'), 'FFFFFF') : null }));
  }
  return node;
};

/** Text stretched to a box, as used for watermarks. */
const wordArt = (builder, node, el, w, hh, hex, alpha) => {
  const style = readStyle(el);
  const name = (style['font-family'] || 'Calibri').replace(/["']|&quot;/g, '');
  const bold = /bold/.test(style['font-weight'] || '');
  const { css: family, family: known } = builder.fonts.family(name, []);
  builder.fonts.want(known, bold, false);
  const text = h('div', { position: 'absolute', left: '0', top: '0', 'white-space': 'pre', 'font-family': family, 'font-size': len(hh), 'line-height': len(hh), 'font-weight': bold ? 700 : 400, color: css(hex), opacity: alpha < 1 ? alpha : null, 'transform-origin': '0 0' }, attr(el, 'string'));
  node.append(text);
  builder.after.push(() => {
    const { offsetWidth, offsetHeight } = text;
    if (offsetWidth) text.style.transform = `scale(${w / offsetWidth},${hh / offsetHeight})`;
  });
};

export const legacyDrawing = (builder, el, target, ctx) => {
  for (const shape of kids(el)) {
    if (!/^(shape|rect|roundrect|oval|line|group)$/.test(shape.localName)) continue;
    const style = readStyle(shape);
    if (style.visibility === 'hidden') continue;
    let [w, hh] = [size(style.width), size(style.height)];
    ctx.para.hasContent = true;
    if (/^(t|true|1)$/.test(attr(shape, 'hr') || '')) {
      const thick = Math.max(1, hh);
      target.append(h('span', { display: 'inline-block', width: '100%', height: len(thick), 'vertical-align': 'middle', background: css(oldColour(attr(shape, 'fillcolor'), 'A0A0A0')) }));
      continue;
    }
    if (shape.localName === 'line') {
      const [from, to] = ['from', 'to'].map((n) => (attr(shape, n) || '0,0').split(',').map((v) => size(v.trim())));
      [w, hh] = [Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])];
      style['margin-left'] ??= `${Math.min(from[0], to[0])}px`;
      style['margin-top'] ??= `${Math.min(from[1], to[1])}px`;
    }
    if (!w && !hh) continue;
    if (style.position !== 'absolute') {
      if (builder.resized && w > ctx.width) [w, hh] = [ctx.width, (hh * ctx.width) / w];
      target.append(inlineBox(oldObject(builder, shape, 0, 0, w, hh, ctx), w, hh));
      continue;
    }
    const { width: pw, height: ph, left, right, top, bottom } = ctx.section;
    const relX = style['mso-position-horizontal-relative'] || 'text';
    const relY = style['mso-position-vertical-relative'] || 'text';
    const areaX = { page: [-left, pw], margin: [0, pw - left - right], 'left-margin-area': [-left, left], 'right-margin-area': [pw - left - right, right] }[relX] || [0, ctx.width];
    const areaY = { page: [0, ph], margin: [top, ph - top - bottom] }[relY];
    const place = (how, [start, length], own, offset) => (how === 'center' ? start + (length - own) / 2 : /^(right|bottom|outside)$/.test(how || '') ? start + length - own : how && how !== 'absolute' ? start : start + offset);
    const wrap = kids(shape).find((c) => c.localName === 'wrap');
    const kind = attr(wrap, 'type');
    anchor(
      oldObject(builder, shape, 0, 0, w, hh, ctx),
      {
        w,
        h: hh,
        x: place(style['mso-position-horizontal'], areaX, w, size(style['margin-left'] || style.left)),
        y: place(style['mso-position-vertical'], areaY || [0, 0], areaY ? hh : 0, size(style['margin-top'] || style.top)),
        upright: areaY ? 'page' : 'paragraph',
        wrap: kind === 'topAndBottom' ? 'lines' : kind && kind !== 'none' ? 'side' : 'none',
        side: attr(wrap, 'side'),
        behind: parseFloat(style['z-index']) < 0,
        gaps: { left: 12, right: 12, top: 0, bottom: 0 },
      },
      ctx,
    );
  }
};
