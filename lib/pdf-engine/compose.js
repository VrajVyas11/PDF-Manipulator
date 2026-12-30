// Writes edits into a content stream. Every byte that is not part of an edited element is copied
// as is, so unrelated content cannot change.
import { ResourceScope } from './embed';
import { dashArray, shapeParts } from './shapes';
import { faceName, layoutTextBox, measureText, segmentText } from './layout';
import { concatBytes, hexString, matrixOp, nameToken, num, serialize } from './lexer';
import { IDENTITY, apply, boxToQuad, invert, isIdentity, mul } from './matrix';
import { getDict, streamBytes } from './objects';
import { ContentWalker } from './walker';
import { SOFT_HYPHEN } from './analyze';
import { dropPictures } from './sweep';
import { PDFDict } from 'pdf-lib';

const NOT_DRAWN = /[\n\u00ad]/g;
// How much of its spaces a line may lose to stay on its old row.
const MOST_SQUEEZE = 0.3;

const rgb = (hex) => [1, 3, 5].map((i) => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');
const fillOp = (hex) => `${rgb(hex)} rg\n`;
const strokeOp = (hex) => `${rgb(hex)} RG\n`;

/** Express a page-space matrix in the space of a nested stream. */
const toStream = (m, toPage) => {
  if (isIdentity(m)) return IDENTITY;
  const back = invert(toPage);
  return back ? mul(mul(toPage, m), back) : IDENTITY;
};

const pathOps = (path) =>
  path
    .map(([c, ...n]) => (c === 'Z' ? 'h' : `${n.map(num).join(' ')} ${{ M: 'm', L: 'l', C: 'c' }[c]}`))
    .join('\n');

// ---------------------------------------------------------------------------------------------
// Text

const resolveRun = (run, ctx) => {
  const { styles, embed } = ctx;
  const st = styles[run.s] || styles[0];
  const o = run.o || {};
  const fs = o.size ? st.size * (o.size / st.pageSize) : st.size;
  const xScale = Math.hypot(st.lin[0], st.lin[1]);
  const out = { st, o, fs, th: st.th, xScale, color: o.color || ctx.color };
  const restyled = o.family !== undefined || o.bold !== undefined || o.italic !== undefined;
  const glyphs = !restyled && st.font ? st.font.encode(run.t.replace(NOT_DRAWN, '')) : null;
  if (glyphs) return { ...out, glyphs };
  const family = o.family || st.font?.family || 'LiberationSans';
  const bold = o.bold ?? st.font?.bold;
  const italic = o.italic ?? st.font?.italic;
  const face = faceName(family, bold, italic);
  const ttf = embed.face(face);
  if (!o.family && st.font) out.th *= fitRatio(st.font, ttf);
  return { ...out, face, ttf };
};

/** Stretch the stand-in font so words keep roughly the width they had in the original one. */
const SAMPLE = 'etaoinsrhldcumfpgwybv ETAOINSRHLD 0123456789';
const fitRatio = (font, ttf) => {
  let own = 0;
  let other = 0;
  for (const ch of SAMPLE) {
    const entry = font.reverse.get(ch);
    if (!entry) continue;
    own += font.width(entry.code);
    other += ttf.advance(ttf.glyphFor(ch.codePointAt(0)));
  }
  if (own < 1 || other < 1) return 1;
  return Math.max(0.8, Math.min(1.2, own / other));
};

/** Keep the original font for every word it can still spell; only the others change font. */
const splitRun = (run, styles) => {
  if (!run.t) return [];
  const font = (styles[run.s] || styles[0]).font;
  const { family, bold, italic } = run.o || {};
  const fits = (t) => !!font.encode(t.replace(NOT_DRAWN, ''));
  if (!font || family !== undefined || bold !== undefined || italic !== undefined || fits(run.t)) return [run];
  const out = [];
  for (const t of run.t.split(/(?<=\s)/)) {
    const own = fits(t);
    const last = out[out.length - 1];
    if (last && last.own === own) last.t += t;
    else out.push({ ...run, t, own });
  }
  return out;
};

/** Takes no room, but turns into the hyphen it carries when a line ends on it. */
const softHyphen = (r, unit, track) => {
  let hyphen = null;
  const [glyph] = r.glyphs ? r.st.font.encode('-') || [] : [];
  if (glyph) hyphen = { r, bytes: glyph.bytes, text: '-', w: glyph.width * unit + track };
  else if (r.ttf) hyphen = { r, gid: r.ttf.glyphFor(45), cp: 45, text: '-', w: r.ttf.advance(r.ttf.glyphFor(45)) * unit + track };
  return { r, text: SOFT_HYPHEN, soft: true, hyphen, w: 0 };
};

/** Break a run into atoms: one per glyph, or one per word when the browser draws it. */
const atomsOf = (run, ctx, extraTrack) => {
  const r = resolveRun(run, ctx);
  const unit = r.fs * r.th * r.xScale;
  const track = (r.st.tc * (r.fs / (r.st.size || 1)) * r.st.th * r.xScale) + extraTrack;
  const out = [];
  if (r.glyphs) {
    let i = 0;
    const text = run.t;
    for (const g of r.glyphs) {
      while (text[i] === '\n' || text[i] === SOFT_HYPHEN) {
        out.push(text[i] === '\n' ? { r, br: true, w: 0 } : softHyphen(r, unit, track));
        i++;
      }
      out.push({ r, bytes: g.bytes, text: g.text, w: g.width * unit + track, own: g.width * unit });
      i += g.text.length;
    }
    while (text[i] === '\n' || text[i] === SOFT_HYPHEN) {
      out.push(text[i] === '\n' ? { r, br: true, w: 0 } : softHyphen(r, unit, track));
      i++;
    }
    return { atoms: out, track };
  }
  run.t.split('\n').forEach((part, i) => {
    if (i) out.push({ r, br: true, w: 0 });
    for (const seg of segmentText(r.ttf, part)) {
      if (!seg.native) {
        const image = ctx.measure ? null : ctx.embed.raster(r.face, seg.text, r.color || r.st.color || '#000000');
        const w = (image ? image.advance : measureText(r.ttf, r.face, seg.text)) * unit;
        out.push({ r, image, text: seg.text, w, own: w });
        continue;
      }
      for (const ch of seg.text) {
        if (ch === SOFT_HYPHEN) {
          out.push(softHyphen(r, unit, track));
          continue;
        }
        const cp = ch.codePointAt(0);
        const gid = r.ttf.glyphFor(cp) || r.ttf.glyphFor(32);
        const w = r.ttf.advance(gid) * unit;
        out.push({ r, gid, cp, text: ch, w: w + track, own: w });
      }
    }
  });
  return { atoms: out, track };
};

/**
 * Lines that read exactly like a line of the original keep its line break, so an edit only
 * re-wraps the text around it.
 */
const breakLines = (atoms, limits, rows) => {
  const lines = [];
  let line = [];
  let width = 0;
  let breakAt = -1;
  const max = () => (lines.length ? limits.rest : limits.first);
  const known = new Map((rows || []).map((row, n) => [row.trimEnd(), { row, n }]));
  let row;
  const text = atoms.map((a) => (a.br ? '\n' : a.text)).join('');
  const starts = [];
  atoms.reduce((at, a) => (starts.push(at), at + (a.br ? 1 : a.text.length)), 0);
  atoms.forEach((a, i) => (a.at = starts[i]));
  /** Index of the last atom of an original line that starts at atom i, or -1. */
  const rowFrom = (i) => {
    for (const [trimmed, { row: own, n: at }] of known) {
      if (!trimmed || !text.startsWith(trimmed, starts[i])) continue;
      const end = starts[i] + trimmed.length;
      if (!own.endsWith(SOFT_HYPHEN) && !/[-\u2010]$/.test(own) && end < text.length && !/\s/.test(text[end])) continue;
      let j = i;
      while (j + 1 < atoms.length && starts[j + 1] < end) j++;
      // Larger or bolder letters would no longer fit. A little over is fine, the original was squeezed too,
      // as long as the spaces that have to give way stay wide enough to part the words.
      let all = 0;
      let spaces = 0;
      for (let k = i; k <= j; k++) {
        all += atoms[k].w;
        if (atoms[k].text === ' ') spaces += atoms[k].w;
      }
      if (all - max() > Math.min(max() * 0.12, spaces * MOST_SQUEEZE)) return -1;
      while (j + 1 < atoms.length && atoms[j + 1].text === ' ') j++;
      row = at;
      return j;
    }
    return -1;
  };

  const end = (last, br) => {
    const tail = line[line.length - 1];
    const length = line.reduce((n, a) => n + a.text.length, br ? 1 : 0);
    const hyphen = !last && !!tail?.soft && !!tail.hyphen;
    if (hyphen) line = [...line.slice(0, -1), tail.hyphen];
    lines.push({ atoms: line.filter((a) => !a.soft), last, row, length, hyphen });
    row = undefined;
    line = [];
    width = 0;
    breakAt = -1;
  };
  let keepTo = known.size && atoms.length ? rowFrom(0) : -1;
  for (const [i, atom] of atoms.entries()) {
    if (atom.br) {
      end(true, true);
      keepTo = known.size && i + 1 < atoms.length ? rowFrom(i + 1) : -1;
      continue;
    }
    if (i <= keepTo) {
      line.push(atom);
      width += atom.w;
      if (i === keepTo && i + 1 < atoms.length && !atoms[i + 1].br) {
        end(false);
        keepTo = rowFrom(i + 1);
      }
      continue;
    }
    if (width + atom.w > max() + 0.01 && atom.text !== ' ' && line.length) {
      if (breakAt >= 0) {
        const rest = line.splice(breakAt + 1);
        end(false);
        line = rest;
        width = rest.reduce((n, a) => n + a.w, 0);
      } else end(false);
      const from = i - line.length;
      const kept = known.size ? rowFrom(from) : -1;
      if (kept > i) keepTo = kept;
      else if (kept === i) {
        line.push(atom);
        if (i + 1 < atoms.length && !atoms[i + 1].br) {
          end(false);
          keepTo = rowFrom(i + 1);
        } else width += atom.w;
        continue;
      }
    }
    line.push(atom);
    width += atom.w;
    if (atom.text === ' ' || atom.soft || (atom.text === '-' && /[\p{L}]/u.test(line[line.length - 2]?.text || ''))) breakAt = line.length - 1;
  }
  end(true);
  return lines;
};

/**
 * Match the spaces of the new text to those of the original, from both ends, so words that were not
 * edited keep their distance and columns stay where they were.
 */
const keptGaps = (el, atoms) => {
  const { gaps } = el;
  if (!gaps?.length || Math.abs(el.track) > 0) return null;
  const words = (text) => text.split(' ');
  const before = words(el.text);
  const after = words(atoms.map((a) => a.text).join(''));
  const spaces = atoms.filter((a) => a.text === ' ');
  if (before.length !== gaps.length + 1) return null;
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < before.length - head && tail < after.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const swapped = before.length === after.length;
  const out = new Map();
  spaces.forEach((atom, i) => {
    const fromEnd = spaces.length - i;
    // Words before the edit have not moved, so they go exactly where they were.
    if (i < Math.min(head, gaps.length)) out.set(atom, { ...gaps[i], pin: gaps[i].x });
    else if (swapped) out.set(atom, gaps[i]);
    else if (fromEnd <= tail) out.set(atom, gaps[gaps.length - fromEnd]);
  });
  return out;
};

/** Drawn in its original font and size, so it is as wide as it was. */
const isExact = ({ r }) => !!r.glyphs && r.fs === r.st.size;

/** Where the words of an untouched paragraph line were, so it is drawn exactly as before. */
const rowSpot = (el, { atoms, row }) => {
  const spot = el.rowSpots?.[row];
  let n = atoms.length;
  while (n && atoms[n - 1].text === ' ') n--;
  const spaces = atoms.slice(0, n).filter((a) => a.text === ' ');
  if (!spot?.gaps || spot.gaps.length < spaces.length || !atoms.every(isExact)) return null;
  return { x0: spot.x0, gaps: new Map(spaces.map((a, i) => [a, { pin: spot.gaps[i].x + spot.shift }])) };
};

const lineWidth = (atoms) => {
  let n = atoms.length;
  while (n && atoms[n - 1].text === ' ') n--;
  return atoms.slice(0, n).reduce((w, a) => w + a.w, 0);
};

/**
 * Source for the new text of an element, in the coordinates of its stream, plus its new box and where
 * each line went. With `ctx.measure` nothing is drawn.
 */
const retext = (el, edit, ctx) => {
  const { scope } = ctx;
  const { runs, align = el.align || 'left' } = edit;
  const atoms = [];
  let track = 0;
  for (const run of runs.flatMap((r) => splitRun(r, ctx.styles))) {
    const part = atomsOf(run, ctx, el.track || 0);
    atoms.push(...part.atoms);
    track = part.track;
  }
  const [x0, , x1] = el.local;
  const toUnits = 1 / (ctx.pageScale || 1);
  const indent = el.para ? el.indent || 0 : 0;
  const width = edit.width ? edit.width * toUnits : x1 - x0;
  const wraps = el.para || !!edit.width;
  const restAt = Math.max(0, -indent);
  const firstAt = Math.max(0, indent);
  const lines = breakLines(atoms, wraps ? { first: width - firstAt, rest: width - restAt } : { first: Infinity, rest: Infinity }, edit.width ? null : el.rows);

  const grown = Math.max(1e-6, ...atoms.filter((a) => !a.br).map((a) => a.r.fs / (a.r.st.size || 1)));
  const lead = (el.lead || el.size * 1.2) * (atoms.length ? grown : 1);
  const out = [];
  const placed = [];
  const marks = [];
  let read = 0;
  let left = Infinity;
  let right = -Infinity;
  let y = 0;
  let paraStart = true;
  const kept = !wraps && lines.length === 1 && align === 'left' ? keptGaps(el, lines[0].atoms) : null;
  lines.forEach((line, index) => {
    if (index) y -= lead;
    const natural = lineWidth(line.atoms);
    const offset = wraps ? (paraStart ? firstAt : restAt) : 0;
    const room = width - offset;
    let x = x0 + offset;
    let gap = el.wordGap || 0;
    const spot = line.row !== undefined && align === el.align ? rowSpot(el, line) : null;
    const spaces = line.atoms.filter((a) => a.text === ' ').length;
    const inner = natural + gap * spaces;
    if (spot) x = spot.x0;
    else if (align === 'center') x += (room - inner) / 2;
    else if (align === 'right') x += room - inner;
    else if (align === 'justify' && !line.last && spaces) {
      const trimmed = line.atoms.length && line.atoms[line.atoms.length - 1].text === ' ' ? spaces - 1 : spaces;
      if (trimmed > 0) gap = Math.min(el.size * 1.5, (room - natural) / trimmed);
    }
    left = Math.min(left, x);
    paraStart = line.last;
    let piece = null;
    const flush = () => {
      if (piece && !ctx.measure) out.push(drawPiece(piece, el, ctx));
      piece = null;
    };
    let exact = true;
    const from = x;
    let inked = x;
    const gaps = [];
    for (const atom of line.atoms) {
      exact &&= isExact(atom);
      let wide = atom.w + (atom.text === ' ' ? gap : 0);
      const own = kept?.get(atom) || spot?.gaps.get(atom);
      if (own) wide = exact && own.pin !== undefined ? Math.max(0, own.pin - x) : own.tab ? Math.max(atom.w, own.x - x) : atom.w + own.extra;
      if (atom.image !== undefined) {
        flush();
        if (atom.image) {
          const em = atom.r.fs * atom.r.xScale;
          const { w, h, x: ix, y: iy, ref } = atom.image;
          const m = mul([w * em * atom.r.th, 0, 0, h * em, x + ix * em * atom.r.th, y + iy * em], el.frame);
          out.push(`q ${matrixOp(m)} cm ${nameToken(scope.name('XObject', ref))} Do Q\n`);
        }
      } else {
        if (!piece || piece.r !== atom.r) {
          flush();
          piece = { r: atom.r, x, y, track, parts: [], end: x };
        }
        const unit = atom.r.fs * atom.r.th * atom.r.xScale;
        if (atom.bytes || atom.gid !== undefined) piece.parts.push(atom);
        // The space has no glyph, or it was widened: move the pen by the difference.
        const drawn = atom.bytes || atom.gid !== undefined ? atom.w : 0;
        const move = wide - drawn;
        if (Math.abs(move) > 1e-4) piece.parts.push((-move * 1000) / unit);
        piece.end = x + wide;
      }
      if (ctx.marks && atom.at !== undefined) marks.push({ at: atom.at, n: atom.text.length, x, y, w: wide });
      x += wide;
      if (atom.text === ' ') gaps.push(wide);
      else inked = x;
    }
    placed.push({ from: read, to: (read += line.length), x: from, y, width: inked - from, gaps, hyphen: line.hyphen });
    flush();
    right = Math.max(right, x);
  });
  if (!Number.isFinite(left)) [left, right] = [x0, x0 + el.size];
  const wide = wraps ? [x0, x0 + width] : [left, Math.max(right, left + el.size * 0.3)];
  const top = el.local[3];
  const bottom = y + (el.para ? -(el.size * 0.22) : el.local[1]);
  return { source: out, lines: placed, marks, lead, track, quad: boxToQuad([wide[0], bottom, wide[1], top], mul(el.frame, el.toPage)) };
};

/**
 * The lines the new text of an element would be drawn in, in the coordinates of its frame. With
 * `marks`, also where every character goes.
 */
export const measureLines = (el, text, { styles, embed, marks: wanted }) => {
  const { lines, marks, lead, track, quad } = retext(el, text, { styles, embed, marks: wanted, measure: true, pageScale: Math.sqrt(Math.abs(el.toPage[0] * el.toPage[3] - el.toPage[1] * el.toPage[2])) });
  return { lines, lead, track, quad, ...(wanted && { marks }) };
};

const drawPiece = (piece, el, ctx) => {
  const { r, x, y, parts, end } = piece;
  const { st, o, fs, th } = r;
  const { scope, embed } = ctx;
  let font;
  let show;
  if (r.glyphs) {
    font = st.fontName !== null ? nameToken(st.fontName) : null;
    show = (a) => a.bytes;
  } else {
    const entry = embed.font(r.face);
    font = nameToken(scope.name('Font', entry.ref));
    show = (a) => {
      entry.used.set(a.gid, a.cp);
      return [a.gid >> 8, a.gid & 255];
    };
  }
  const array = [];
  let bytes = [];
  const close = () => {
    if (bytes.length) array.push(hexString(bytes));
    bytes = [];
  };
  for (const part of parts) {
    if (typeof part === 'number') {
      close();
      array.push(num(part));
    } else bytes.push(...show(part));
  }
  close();
  const at = apply(el.frame, x, y);
  const color = r.color ? `${fillOp(r.color)}${strokeOp(r.color)}` : st.colorSource ? `${st.colorSource}\n` : '';
  const tc = r.xScale && th ? piece.track / (th * r.xScale) : 0;
  const out = [color, 'BT\n'];
  if (font) out.push(`${font} ${num(fs)} Tf\n`);
  out.push(`${num(tc)} Tc 0 Tw ${num(th * 100)} Tz ${num(st.rise)} Ts ${st.render} Tr\n`);
  out.push(`${st.lin.map(num).join(' ')} ${num(at[0])} ${num(at[1])} Tm\n[${array.join(' ')}] TJ\nET\n`);
  for (const [on, dy] of [
    [o.underline, -0.12],
    [o.strike, 0.26],
  ]) {
    if (!on) continue;
    const em = fs * r.xScale;
    out.push(`q ${matrixOp(el.frame)} cm ${num(x)} ${num(y + dy * em)} ${num(end - x)} ${num(em * 0.06)} re f Q\n`);
  }
  return out.join('');
};

// ---------------------------------------------------------------------------------------------
// Original elements

/**
 * Map element edits to painting operators. Each operator gets what to do with the original
 * (`main`: redraw it with an edit, or drop it) and the copies to draw after it.
 */
const planActions = (elements, edits, { hide, only } = {}) => {
  const plan = new Map();
  const byId = new Map(elements.map((e) => [e.id, e]));
  const entries = Object.entries(edits || {});
  for (const [id, { copy }] of entries) if (copy && byId.has(copy)) byId.set(id, { ...byId.get(copy), id });
  const rank = ([id, edit]) => (edit.copy ? 2 : byId.get(id)?.para ? 1 : 0);
  entries.sort((a, b) => rank(a) - rank(b));

  const slot = (op) => {
    if (!plan.has(op)) plan.set(op, { main: null, copies: [] });
    return plan.get(op);
  };
  const put = (id, edit) => {
    const el = byId.get(id);
    el?.ops.forEach((op, i) => {
      const draws = !edit.del && !(edit.text && i);
      if (!edit.copy) slot(op).main = draws ? { el, edit } : { drop: true };
      else if (draws) slot(op).copies.push({ el, edit });
    });
  };

  if (only) {
    const wanted = new Set(only);
    const ops = new Set(only.flatMap((id) => byId.get(id)?.ops || []));
    for (const id of only) if (!edits?.[id]) put(id, {});
    for (const [id, edit] of entries) if (edit.copy ? wanted.has(id) : byId.get(id)?.ops.some((op) => ops.has(op))) put(id, edit);
    return plan;
  }
  const hidden = new Set(hide);
  for (const [id, edit] of entries) if (!(edit.copy && hidden.has(id))) put(id, edit);
  for (const id of hidden) if (!edits?.[id]?.copy) put(id, { del: true });
  for (const actions of plan.values()) actions.main ||= { edit: {} };
  return plan;
};

const composeStream = (bytes, resources, toPage, prefix, ctx, clip) => {
  const { actions, embed, only } = ctx;
  const scope = new ResourceScope(embed.context, resources);
  const walker = new ContentWalker(bytes, resources, ctx.env);
  if (clip) walker.level.geometry.push({ kind: 'clip', bytes: [clip] });
  const front = [];
  const back = [];
  const out = [];
  let last = 0;
  const copyTo = (at) => {
    if (!only && at > last) out.push(bytes.subarray(last, at));
  };

  const opacity = (edit) => {
    const ref = edit.opacity !== undefined && embed.state(edit.opacity);
    return ref ? [`${nameToken(scope.name('ExtGState', ref))} gs\n`] : [];
  };

  const emission = (item, { el, edit }) => {
    const isText = item.kind === 'text';
    const src = ['q\n'];
    const m = toStream(edit.m, toPage);
    if (!isIdentity(m)) src.push(`${matrixOp(m)} cm\n`);
    if (isText && edit.text) {
      src.push(...walker.stateSource({ clips: false, transforms: false }), ...opacity(edit));
      const made = retext(el, edit.text, { ...ctx, color: edit.color, scope, pageScale: Math.sqrt(Math.abs(toPage[0] * toPage[3] - toPage[1] * toPage[2])) });
      ctx.boxes[el.id] = made.quad;
      src.push(...made.source);
    } else {
      src.push(...walker.stateSource({ clips: !isText }));
      const fill = edit.fill || (isText && edit.color);
      const stroke = edit.stroke || (isText && edit.color);
      if (fill && (isText || item.fills)) src.push(fillOp(fill));
      if (stroke && (isText || item.strokes)) src.push(strokeOp(stroke));
      src.push(...opacity(edit));
      if (isText) {
        const show = item.op === 'Tj' || item.op === 'TJ' ? bytes.subarray(item.start, item.end) : `${serialize(item.operand)} Tj`;
        src.push(`BT\n${matrixOp(item.tm)} Tm\n`, show, '\nET\n');
      } else if (item.kind === 'image' && edit.image && embed.image(edit.image)) {
        src.push(`${nameToken(scope.name('XObject', embed.image(edit.image)))} Do\n`);
      } else src.push(...(item.source || [bytes.subarray(item.start, item.end)]), '\n');
    }
    src.push('Q\n');
    return src;
  };

  const inside = (id) => {
    const start = `${id}/`;
    for (const op of actions.keys()) if (op.startsWith(start)) return true;
    return false;
  };

  walker.run({
    drop: (start, end) => {
      copyTo(start);
      last = end;
    },
    item: (item) => {
      const id = `${prefix}${item.id}`;
      const action = actions.get(id);

      if (item.kind === 'form' && !action && ctx.nested && inside(id)) {
        const name = composeForm(item, resources, toPage, id, ctx, scope);
        copyTo(item.start);
        last = item.end;
        if (only) out.push('q\n', ...walker.stateSource(), `${nameToken(name)} Do\nQ\n`);
        else out.push(`${nameToken(name)} Do\n`);
        return;
      }
      if (!action) return;

      copyTo(item.start);
      last = item.end;
      if (item.mixed && !only) out.push(' n\n');
      const inPlace = [];
      for (const act of [action.main, ...action.copies]) {
        if (!act || act.drop) continue;
        const z = !only && act.edit.z;
        (z === 'front' ? front : z === 'back' ? back : inPlace).push(...emission(item, act));
      }
      if (only) {
        out.push(...inPlace);
        return;
      }
      if (inPlace.length) {
        out.push('\n', ...walker.closeSource(), ...inPlace, ...walker.reopenSource(item.kind === 'text' ? item.advance : 0));
      } else {
        if (item.op === "'") out.push('\nT*\n');
        else if (item.op === '"') out.push(`\n${num(item.state.tw)} Tw ${num(item.state.tc)} Tc T*\n`);
        else out.push('\n');
        if (item.kind === 'text') {
          out.push(
            item.vertical ? `${matrixOp(mul([1, 0, 0, 1, 0, item.advance], item.tm))} Tm\n` : walker.advanceSource(item.advance),
          );
        }
      }
      if (item.clip) out.push('\n', ...item.clip, '\n');
    },
  });
  copyTo(bytes.length);
  const tail = only ? [] : ['\n', (walker.inText ? 'ET\n' : '') + 'Q\n'.repeat(walker.levels.length)];
  return { chunks: only ? out : [...back, 'q\n', clip || '', ...out, ...tail, ...front], scope };
};

const composeForm = (item, resources, toPage, id, ctx, scope) => {
  const { embed } = ctx;
  const own = getDict(item.xobject, 'Resources') || resources;
  const matrix = mul(mul(item.formMatrix, item.ctm), toPage);
  const dict = {};
  for (const [k, v] of item.xobject.dict.entries()) {
    const key = k.decodeText();
    if (!['Length', 'Filter', 'DecodeParms', 'Resources', 'BBox', 'DL', 'F'].includes(key)) dict[key] = v;
  }
  // Edited text may outgrow the form, so its clip moves inside, around the untouched content only.
  const [x0, y0, x1, y1] = item.formBox;
  const clip = `${[x0, y0, x1 - x0, y1 - y0].map(num).join(' ')} re W n\n`;
  const source = streamBytes(item.xobject);
  const inner = composeStream(source, own, matrix, `${id}/`, ctx, clip);
  const content = concatBytes(inner.chunks);
  const pad = 20000;
  const stream = embed.context.flateStream(content, {
    ...dict,
    BBox: [Math.min(x0, x1) - pad, Math.min(y0, y1) - pad, Math.max(x0, x1) + pad, Math.max(y0, y1) + pad],
    Resources: dropPictures(inner.scope.build(), source, content, ctx.dropped) || PDFDict.withContext(embed.context),
  });
  return scope.name('XObject', embed.register(stream));
};

// ---------------------------------------------------------------------------------------------
// Added objects

const drawAdded = (o, scope, embed) => {
  const out = [`q\n${matrixOp(o.m)} cm\n`];
  const state = embed.state(o.opacity ?? 1, o.blend);
  if (state) out.push(`${nameToken(scope.name('ExtGState', state))} gs\n`);
  if (o.kind === 'image') {
    const ref = embed.image(o.asset);
    if (!ref) return '';
    out.push(`${num(o.w)} 0 0 ${num(-o.h)} 0 ${num(o.h)} cm ${nameToken(scope.name('XObject', ref))} Do\n`);
  } else if (o.kind === 'text') {
    if (o.fill) out.push(`${fillOp(o.fill)}0 0 ${num(o.w)} ${num(o.h)} re f\n`);
    const face = faceName(o.family, o.bold, o.italic);
    const ttf = embed.face(face);
    const box = layoutTextBox(o, ttf, face);
    out.push(fillOp(o.color));
    for (const line of box.lines) {
      let x = line.x;
      for (const seg of segmentText(ttf, line.text)) {
        if (seg.native) {
          const entry = embed.font(face);
          const codes = [];
          let w = 0;
          for (const ch of seg.text) {
            const cp = ch.codePointAt(0);
            const gid = ttf.glyphFor(cp) || ttf.glyphFor(32);
            entry.used.set(gid, cp);
            codes.push(gid >> 8, gid & 255);
            w += ttf.advance(gid) * o.size;
          }
          out.push(`BT ${nameToken(scope.name('Font', entry.ref))} ${num(o.size)} Tf 1 0 0 -1 ${num(x)} ${num(line.y)} Tm ${hexString(codes)} Tj ET\n`);
          x += w;
        } else {
          const image = embed.raster(face, seg.text, o.color);
          if (!image) continue;
          const m = [image.w * o.size, 0, 0, -image.h * o.size, x + image.x * o.size, line.y - image.y * o.size];
          out.push(`q ${matrixOp(m)} cm ${nameToken(scope.name('XObject', image.ref))} Do Q\n`);
          x += image.advance * o.size;
        }
      }
      if (line.width > 0) {
        if (o.underline) out.push(`${num(line.x)} ${num(line.y + o.size * 0.1)} ${num(line.width)} ${num(o.size * 0.06)} re f\n`);
        if (o.strike) out.push(`${num(line.x)} ${num(line.y - o.size * 0.3)} ${num(line.width)} ${num(o.size * 0.06)} re f\n`);
      }
    }
  } else {
    if (o.fill) out.push(fillOp(o.fill));
    if (o.stroke) out.push(`${strokeOp(o.stroke)}${num(o.sw)} w 1 J 1 j\n`);
    if (o.kind === 'rect' && !o.radius) out.push('0 J 0 j\n');
    const dash = o.stroke && dashArray(o);
    for (const part of shapeParts(o)) {
      if (part.fill === 'stroke') {
        out.push(`${fillOp(o.stroke)}${pathOps(part.path)}\nf\n`);
        continue;
      }
      const fill = part.fill && o.fill;
      const stroke = part.stroke && o.stroke && o.sw > 0;
      if (!fill && !stroke) continue;
      if (dash) out.push(`[${dash.map(num).join(' ')}] 0 d\n`);
      out.push(`${pathOps(part.path)}\n${fill && stroke ? 'B' : fill ? 'f' : 'S'}\n`);
      if (dash) out.push('[] 0 d\n');
    }
  }
  out.push('Q\n');
  return out.join('');
};

export const assetsOf = (edits) => {
  const ids = new Set();
  for (const o of edits?.added || []) if (o.kind === 'image') ids.add(o.asset);
  for (const e of Object.values(edits?.items || {})) if (e.image) ids.add(e.image);
  return ids;
};

/**
 * Compose a page.
 * @returns {{ content: Uint8Array | null, before: string, after: Uint8Array, resources, boxes, dropped }}
 * `content` is null when no original element changed. The caller then keeps the original streams and
 * puts `before` and `after` around them.
 */
export const composePage = ({ bytes, resources, analysis, edits, embed, env, hide, only, added = true }) => {
  const actions = planActions(analysis?.elements || [], edits?.items, { hide, only });
  const boxes = {};
  // Pictures that the page no longer draws.
  const dropped = new Set();
  let chunks = null;
  let scope = new ResourceScope(embed.context, resources);
  if (bytes && (actions.size || only)) {
    const nested = [...actions.keys()].some((k) => k.includes('/'));
    const made = composeStream(bytes, resources, IDENTITY, '', { actions, styles: analysis.styles, embed, env, only, nested, boxes, dropped });
    chunks = made.chunks;
    scope = made.scope;
  }
  const after = added && !only ? (edits?.added || []).map((o) => drawAdded(o, scope, embed)).join('') : '';
  embed.finish();
  const content = chunks && concatBytes([...chunks, '\n', after]);
  const own = scope.build();
  return { content, after, resources: content && !only ? dropPictures(own, bytes, content, dropped) : own, boxes, dropped };
};
