// Turns the body of a document, a header, a footer or a note into elements the browser can lay out.
import { attr, dig, kid, kids, px, val } from './package';
import { css, h, len } from './dom';
import { drawing, legacyDrawing } from './drawing';
import { equation } from './math';
import { layer, readParagraph, readRun } from './properties';
import { formatNumber } from './styles';
import { fromSymbolFont, isSymbolFont } from './symbols';
import { table } from './table';

const SAFE_LINK = /^(https?:|mailto:|tel:)/i;
const LINES = { double: 'double', dotted: 'dotted', dottedHeavy: 'dotted', wave: 'wavy', wavyHeavy: 'wavy', wavyDouble: 'wavy' };
/** Fonts for these scripts have higher lines than the Latin fonts they stand next to. */
const EAST_ASIAN = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;
const HANGUL = /[\uac00-\ud7af]/;
const INDIC = /[\u0900-\u0dff]/;
/** Our text runs a trace narrower than Word's, which decides whether the last word of a line fits. */
const SLACK = 0.27;
const isDark = (hex) => !!hex && parseInt(hex.slice(0, 2), 16) * 0.299 + parseInt(hex.slice(2, 4), 16) * 0.587 + parseInt(hex.slice(4, 6), 16) * 0.114 < 90;

/** Content controls, tracked insertions and similar wrappers replaced by what they hold. */
export const flatten = (elements) =>
  elements.flatMap((el) => {
    if (el.localName === 'sdt') return flatten(kids(kid(el, 'sdtContent')));
    if (/^(ins|moveTo|customXml|smartTag)$/.test(el.localName)) return flatten(kids(el));
    if (/^(del|moveFrom)$/.test(el.localName)) return [];
    return [el];
  });

export class Builder {
  constructor(source) {
    Object.assign(this, source);
    this.jobs = [];
    this.urls = [];
    this.after = [];
    /** Space the text of a section left below it. */
    this.tail = 0;
    this.warnings = new Set();
    this.numbers = { footnote: new Map(), endnote: new Map() };
  }

  /** A picture stored in the document, as an object URL. */
  async picture(target) {
    const bytes = await this.pack.bytes(target);
    if (!bytes) return null;
    const type = /\.svg$/i.test(target) ? 'image/svg+xml' : bytes[0] === 0xff ? 'image/jpeg' : bytes[0] === 0x89 ? 'image/png' : '';
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    this.urls.push(url);
    return url;
  }

  /** Fill an image element later. The part's own files only: links to other places are never followed. */
  image(img, id, ctx) {
    const rel = id && ctx.rels.get(id);
    if (!rel || rel.external) {
      img.dataset.missing = '';
      if (rel?.external) this.warnings.add('A picture is only linked, not stored in the document, and was left out.');
      return;
    }
    this.jobs.push(
      this.picture(rel.target)
        .then((url) => {
          if (!url) throw new Error('missing');
          img.src = url;
          return img.decode();
        })
        .catch(() => {
          img.removeAttribute('src');
          img.dataset.missing = '';
          this.warnings.add(/\.(emf|wmf)$/i.test(rel.target) ? 'A picture in the old Windows format EMF or WMF could not be shown.' : 'A picture could not be read and was left out.');
        }),
    );
  }

  /** Lay out a list of blocks in `container`. */
  blocks(elements, container, ctx) {
    const isMain = ctx.isBody && !ctx.table;
    const state = { after: isMain ? this.tail : 0, isTop: isMain, isBroken: false, previous: null, group: null };
    const list = flatten(elements).filter((el) => el.localName === 'p' || el.localName === 'tbl');
    list.forEach((el) => {
      if (el.localName === 'p') this.paragraph(el, container, ctx, state);
      else {
        state.group = null;
        const node = table(this, el, ctx);
        if (!node) return;
        if (node.style.float) container.append(node);
        else {
          node.style.marginTop = len(state.isTop ? 0 : state.after);
          container.append(node);
          state.after = 0;
        }
        state.previous = null;
        state.isTop = false;
        state.isBroken = false;
      }
    });
    if (isMain) this.tail = state.after;
    else if (state.after) container.append(h('div', { height: len(state.after) }));
    return container;
  }

  paragraph(p, container, ctx, state) {
    const { styles, numbering, theme } = this;
    const direct = readParagraph(kid(p, 'pPr'), theme);
    const styleId = styles.map.has(direct.styleId) ? direct.styleId : styles.defaults.paragraph;
    const styled = styles.paragraphStyle(styleId, numbering);
    let props = layer(layer(styles.paragraph, ctx.table?.paragraph), styled.paragraph);
    if (direct.numbering) {
      const level = direct.numbering.level ?? props.numbering?.level ?? 0;
      direct.numbering = { ...props.numbering, ...direct.numbering, level };
      props = layer(props, numbering.level(direct.numbering.id, level)?.paragraph || (direct.numbering.id === '0' ? { indent: { left: 0, first: 0 } } : null));
    }
    props = layer(props, direct);
    const runs = { table: ctx.table?.run, style: styled.run };
    const rtl = !!props.rtl;
    const spacing = props.spacing || {};
    const same = !!state.previous && state.previous.styleId === styleId;
    let before = px(spacing.before);
    let after = px(spacing.after);
    if (same && props.contextual) before = 0;
    if (same && state.previous.contextual) state.after = 0;
    if (state.isBroken && this.compat < 15) before = 0;
    if (props.breakBefore && ctx.isBody) state.isTop = true;
    // Of two neighbouring spaces the larger one counts. At the top of a page only what exceeds the first.
    const gap = (this.addsSpaces ? state.after + before : Math.max(state.after, before)) - (state.isTop ? state.after : 0);
    state.isTop = false;

    const left = px(props.indent?.left);
    const right = px(props.indent?.right);
    const first = px(props.indent?.first);
    const align = { left: 'start', start: 'start', right: 'end', end: 'end', center: 'center', both: 'justify', distribute: 'justify', thaiDistribute: 'justify' }[props.align] || (/kashida/i.test(props.align || '') ? 'justify' : 'start');
    const box = h('div', {
      'margin-top': len(gap),
      'margin-inline-start': len(left),
      'margin-inline-end': len(right + SLACK),
      'text-indent': first ? len(first) : null,
      'text-align': align === 'start' ? null : align,
      direction: rtl ? 'rtl' : ctx.rtl ? 'ltr' : null,
      'break-after': props.keepNext ? 'avoid' : null,
      'break-inside': props.keepLines ? 'avoid' : null,
      orphans: props.widows === false ? 1 : null,
      widows: props.widows === false ? 1 : null,
    });
    if (props.breakBefore && ctx.isBody) container.append(h('div', { 'break-before': 'page' }));

    const para = {
      box,
      rtl,
      runs,
      spacing,
      floats: [],
      gap,
      natural: 0,
      tabs: [],
      hasContent: false,
      endsWithBreak: false,
      back: props.shade || ctx.back,
      stops: (props.tabs || []).filter((t) => t.type !== 'clear' && t.type !== 'bar').map((t) => ({ ...t, at: px(t.at) })).sort((a, b) => a.at - b.at),
    };
    const inner = { ...ctx, para };
    const mark = styles.runProps(runs.table, runs.style, direct.mark);
    const list = props.numbering;
    const isListed = list?.id && list.id !== '0' && !(props.frame && !ctx.isBody);
    if (isListed) this.label(list, layer(mark, { underline: null }), inner);
    this.inline(kids(p), box, inner);
    if (!para.hasContent && !para.endsWithBreak) this.text('\u200b', mark, box, inner);
    state.isBroken = para.endsWithBreak;
    if (para.endsWithBreak) after = 0;
    if (para.tabs.length) box.tabInfo = { tabs: para.tabs, stops: para.stops, left, first, rtl, right: right + SLACK, isFree: !ctx.table };
    if (HANGUL.test(box.textContent)) box.style.wordBreak = 'keep-all';
    // Browsers put half of the extra room of a line above its text. Word puts all of it below, or above when a least height is set.
    const { line = 240, rule = 'auto' } = spacing;
    const extra = rule === 'auto' ? (-para.natural * (line - 240)) / 240 : rule === 'atLeast' ? px(line) - para.natural : 0;
    if (rule === 'auto' ? extra < 0 : extra > 0) Object.assign(box.style, { position: 'relative', top: len(extra / 2) });
    if (ctx.isBody && props.outline >= 0 && props.outline < 9 && box.textContent.replace(/\u200b/g, '').trim()) box.dataset.level = props.outline + 1;

    for (const f of para.floats) container.append(f);
    if (props.frame && this.frame(props.frame, box, container, ctx, mark)) return;
    const framed = props.shade || Object.values(props.borders || {}).some(Boolean);
    if (framed) {
      const outer = left + Math.min(first, 0);
      const key = JSON.stringify([props.borders, props.shade, outer, right, rtl]);
      box.style.marginInlineStart = len(-Math.min(first, 0));
      box.style.marginInlineEnd = len(SLACK);
      if (state.group?.key === key) {
        const line = props.borders?.between;
        if (line) Object.assign(box.style, { borderTop: border(line), paddingTop: len(line.space) });
        state.group.el.append(box);
      } else {
        const el = this.panel(props, outer, right, rtl);
        el.style.marginTop = len(gap);
        box.style.marginTop = '0px';
        el.append(box);
        container.append(el);
        state.group = { key, el };
      }
    } else {
      state.group = null;
      container.append(box);
    }
    state.after = after;
    state.previous = { styleId, contextual: props.contextual };
  }

  /** The frame and background shared by neighbouring paragraphs. */
  panel({ borders = {}, shade }, start, end, rtl) {
    const el = h('div', { background: shade ? css(shade) : null });
    const reach = (b) => (b ? b.space + b.width : 0);
    for (const side of ['top', 'right', 'bottom', 'left']) {
      if (borders[side]) el.style.setProperty(`padding-${side}`, len(borders[side].space));
    }
    setBorders(el, borders);
    el.style.marginLeft = len((rtl ? end : start) - reach(borders.left));
    el.style.marginRight = len((rtl ? start : end) - reach(borders.right));
    return el;
  }

  /** Drop caps and framed paragraphs. Returns whether the paragraph was placed. */
  frame(el, box, container, ctx, mark) {
    const width = px(parseFloat(attr(el, 'w')));
    const align = attr(el, 'xAlign');
    box.style.marginTop = '0px';
    if (/^(drop|margin)$/.test(attr(el, 'dropCap') || '')) {
      const lines = parseInt(attr(el, 'lines'), 10) || 3;
      const size = ((mark.size || 22) * 2) / 3;
      Object.assign(box.style, { float: 'left', marginRight: len(size * 0.04), marginInlineStart: '0px', textIndent: '0px' });
      box.dataset.drop = lines;
      container.append(box);
      return true;
    }
    if (ctx.isBody) {
      if (align !== 'right' && !width) return false;
      Object.assign(box.style, { float: align === 'right' ? 'right' : 'left', marginLeft: align === 'right' ? '12px' : '0px', marginRight: align === 'right' ? '0px' : '12px' });
      if (width) box.style.width = len(width);
      container.append(box);
      return true;
    }
    // In headers and footers a frame sits beside the other text, usually with the page number.
    const x = px(parseFloat(attr(el, 'x')));
    const place = align === 'right' || align === 'outside' ? { right: '0' } : align === 'center' ? { left: '0', right: '0', 'text-align': 'center' } : { left: len(x) };
    box.style.position = 'absolute';
    for (const [k, v] of Object.entries(place)) box.style.setProperty(k, v);
    container.append(h('div', { position: 'relative', height: '0' }, box));
    return true;
  }

  label({ id, level = 0 }, mark, ctx) {
    const { para } = ctx;
    const item = this.numbering.next(id, level);
    if (!item) return;
    const props = layer(mark, item.run);
    const holder = h('span', { display: 'inline-block', 'text-indent': '0', 'white-space': 'pre' });
    if (item.align !== 'left' && item.align !== 'start') holder.dataset.label = item.align;
    const inner = { ...ctx, link: null };
    let beside = props;
    if (item.picture && this.numbering.pictures.has(item.picture)) {
      const size = ((props.size || 22) * 2) / 3;
      const img = h('img', { width: len(size * 0.8), height: len(size * 0.8) });
      const data = this.numbering.pictures.get(item.picture).getElementsByTagNameNS('*', 'imagedata')[0];
      this.image(img, attr(data, 'id'), { rels: this.numbering.rels });
      holder.append(img);
    } else if (item.text) {
      const { symbol } = this.look(props, inner);
      const spans = this.text(item.text, props, holder, inner);
      if (symbol) {
        // The sign itself does not count for the height of the line, except that Symbol reaches higher.
        beside = mark;
        for (const el of spans) el.style.lineHeight = '0';
        const { size, natural } = this.look(mark, inner);
        const { line = 240, rule = 'auto' } = para.spacing;
        if (/^symbol$/i.test(symbol) && rule !== 'exact') holder.append(h('span', { display: 'inline-block', height: len(size * 1.005 + (rule === 'auto' ? (natural * (line - 240)) / 480 : 0)) }));
      }
    }
    if (holder.childNodes.length) para.box.append(holder);
    if (item.after === 'space') this.text('\u00a0', beside, para.box, inner);
    else if (item.after === 'tab') this.tab(beside, para.box, inner);
  }

  /** Runs and everything else a paragraph can hold. */
  inline(elements, target, ctx) {
    for (const el of elements) {
      switch (el.localName) {
        case 'r':
          this.run(el, target, ctx);
          break;
        case 'ins':
        case 'moveTo':
        case 'smartTag':
        case 'customXml':
        case 'dir':
        case 'bdo':
          this.inline(kids(el), target, ctx);
          break;
        case 'sdt':
          this.inline(kids(kid(el, 'sdtContent')), target, ctx);
          break;
        case 'hyperlink': {
          const rel = ctx.rels.get(attr(el, 'id'));
          const anchor = attr(el, 'anchor');
          this.inline(kids(el), target, { ...ctx, link: this.address(rel?.external ? rel.target : '', anchor) });
          break;
        }
        case 'fldSimple': {
          const field = this.field(attr(el, 'instr') || '');
          if (field.live) this.fieldValue(field, kids(el).find((c) => c.localName === 'r'), target, ctx);
          else this.inline(kids(el), target, field.link ? { ...ctx, link: field.link } : ctx);
          break;
        }
        case 'bookmarkStart':
          if (ctx.isBody && attr(el, 'name') !== '_GoBack') target.append(Object.assign(h('span'), { id: attr(el, 'name') }));
          break;
        case 'oMath':
        case 'oMathPara': {
          ctx.para.hasContent = true;
          const props = this.styles.runProps(ctx.para.runs.table, ctx.para.runs.style);
          target.append(equation(el, (((props.size || 20) * 2) / 3), this.fonts, props.colour && props.colour !== 'auto' ? props.colour : '000000'));
          break;
        }
        default:
      }
    }
  }

  address(url, anchor) {
    if (url && SAFE_LINK.test(url)) return anchor ? `${url}#${anchor}` : url;
    return !url && anchor ? `#${anchor}` : null;
  }

  /** What a field instruction means for a fixed page. */
  field(text) {
    const parts = text.match(/"[^"]*"|\S+/g) || [];
    const name = (parts[0] || '').toUpperCase();
    const plain = (s) => (s || '').replace(/"/g, '');
    if (name === 'PAGE' || name === 'NUMPAGES' || name === 'SECTIONPAGES') return { live: name, format: /\\\*\s*(roman|alphabetic)/i.exec(text)?.[0] };
    if (name === 'PAGEREF') return { live: name, target: plain(parts[1]) };
    if (name === 'HYPERLINK') {
      const at = parts.findIndex((p) => /^\\l$/i.test(p));
      const url = parts[1] && !parts[1].startsWith('\\') ? plain(parts[1]) : '';
      return { link: this.address(url, at > 0 ? plain(parts[at + 1]) : null) };
    }
    return {};
  }

  /** A number that is only known once the pages exist. */
  fieldValue(field, run, target, ctx) {
    const props = this.styles.runProps(ctx.para.runs.table, ctx.para.runs.style, readRun(kid(run, 'rPr'), this.theme));
    const old = [...(run?.getElementsByTagNameNS('*', 't') || [])].map((t) => t.textContent).join('');
    const spans = this.text(old || '1', props, target, ctx);
    if (spans[0]) ctx.fields.push({ ...field, el: spans[0] });
  }

  run(r, target, ctx) {
    const { para } = ctx;
    const direct = readRun(kid(r, 'rPr'), this.theme);
    const props = this.styles.runProps(para.runs.table, para.runs.style, direct);
    const { open } = ctx;
    for (const el of kids(r)) {
      const name = el.localName;
      if (name === 'fldChar') {
        const type = attr(el, 'fldCharType');
        if (type === 'begin') open.push({ code: '', phase: 'code', run: r });
        else if (type === 'separate' && open.length) {
          const f = open[open.length - 1];
          Object.assign(f, this.field(f.code), { phase: 'result' });
        } else if (type === 'end' && open.length) {
          const f = open.pop();
          const info = f.phase === 'code' ? this.field(f.code) : f;
          if (info.live && !f.done && !open.some((o) => o.phase === 'code' || o.live)) this.fieldValue(info, r, target, ctx);
        }
        continue;
      }
      if (name === 'instrText') {
        if (open.length) open[open.length - 1].code += el.textContent;
        continue;
      }
      if (open.some((f) => f.phase === 'code')) continue;
      const live = open.find((f) => f.live);
      if (live) {
        if (!live.done && name === 't') {
          this.fieldValue(live, r, target, ctx);
          live.done = true;
        }
        continue;
      }
      if (props.hidden) continue;
      const link = [...open].reverse().find((f) => f.link)?.link;
      this.piece(el, props, target, link ? { ...ctx, link } : ctx);
    }
  }

  /** One child of a run. */
  piece(el, props, target, ctx) {
    const { para } = ctx;
    switch (el.localName) {
      case 't':
        this.text(el.textContent, props, target, ctx);
        break;
      case 'tab':
        this.tab(props, target, ctx);
        break;
      case 'ptab':
        this.tab(props, target, ctx, attr(el, 'alignment') || 'left');
        break;
      case 'br':
      case 'cr': {
        const type = attr(el, 'type');
        if (type === 'page' || type === 'column') {
          if (!ctx.isBody) break;
          target.append(h('span', { display: 'block', 'break-before': type === 'page' ? 'page' : 'column' }));
          para.endsWithBreak = true;
          return;
        }
        this.text('\u200b', props, target, ctx);
        target.append(h('br'));
        break;
      }
      case 'noBreakHyphen':
        this.text('\u2060-\u2060', props, target, ctx);
        break;
      case 'softHyphen':
        this.text('\u00ad', props, target, ctx);
        break;
      case 'sym': {
        const font = attr(el, 'font');
        const sign = String.fromCodePoint(parseInt(attr(el, 'char'), 16) || 0x20);
        this.text(sign, layer(props, { fonts: { ascii: font, hAnsi: font } }), target, ctx);
        break;
      }
      case 'footnoteReference':
      case 'endnoteReference': {
        const kind = el.localName.replace('Reference', '');
        const id = attr(el, 'id');
        if (!this.notes[kind].has(id)) break;
        const seen = this.numbers[kind];
        if (!seen.has(id)) seen.set(id, seen.size + 1);
        const text = formatNumber(seen.get(id), this.noteFormat[kind]);
        const spans = attr(el, 'customMarkFollows') ? this.text('\u200b', props, target, ctx) : this.text(text, layer({ vertical: 'superscript' }, props), target, ctx);
        if (kind === 'footnote' && spans[0]) spans[0].dataset.note = id;
        break;
      }
      case 'footnoteRef':
      case 'endnoteRef':
        this.text(ctx.noteNumber || '', layer({ vertical: 'superscript' }, props), target, ctx);
        break;
      case 'drawing':
        drawing(this, el, target, ctx);
        break;
      case 'pict':
      case 'object':
        legacyDrawing(this, el, target, ctx);
        break;
      case 'ruby': {
        const base = h('span');
        for (const r of kids(kid(el, 'rubyBase'))) this.run(r, base, ctx);
        const top = h('rt');
        for (const r of kids(kid(el, 'rt'))) this.run(r, top, ctx);
        target.append(h('ruby', null, base, top));
        break;
      }
      default:
        return;
    }
    para.endsWithBreak = false;
  }

  /** The look of a run as CSS, and its measures. */
  look(props, ctx, text = '') {
    const { para } = ctx;
    const complex = props.rtl || props.complex;
    const fonts = props.fonts || {};
    let name = (complex ? fonts.cs : null) || fonts.ascii || fonts.hAnsi || 'Times New Roman';
    const symbol = isSymbolFont(name) ? name : null;
    if (symbol) name = 'Arial';
    // Runs in Arabic, Hebrew and similar scripts have settings of their own.
    const bold = !!(complex ? props.boldCs : props.bold);
    const italic = !!(complex ? props.italicCs : props.italic);
    const full = (((complex ? props.sizeCs : props.size) || 20) * 2) / 3;
    const stack = this.fonts.family(name, [fonts.eastAsia, fonts.cs]);
    this.fonts.want(stack.family, bold, italic);
    const { line = 240, rule = 'auto' } = para.spacing;
    const natural = full * Math.max(this.fonts.line(symbol || name, stack), EAST_ASIAN.test(text) ? 1.295 : INDIC.test(text) ? 1.33 : 0);
    const height = rule === 'exact' ? px(line) : rule === 'atLeast' ? Math.max(natural, px(line)) : (natural * line) / 240;
    const small = props.vertical === 'superscript' || props.vertical === 'subscript';
    const shift = small ? (props.vertical === 'superscript' ? -0.34 : 0.14) * full : props.raise ? (-props.raise * 2) / 3 : 0;
    const size = small ? full * 0.65 : full;
    const back = props.highlight || props.shade;
    const auto = isDark(props.shade || para.back) ? 'FFFFFF' : '000000';
    const colour = props.colour && props.colour !== 'auto' ? props.colour : auto;
    const under = props.underline && props.underline.type !== 'none' ? props.underline : null;
    const strike = props.strike || props.doubleStrike;
    const thick = under && /thick|heavy/i.test(under.type);
    return {
      symbol,
      size,
      natural,
      under,
      // Raised and lowered text leaves the line as high as normal text would make it.
      strut: { 'font-family': stack.css, 'font-size': len(full), 'line-height': len(height) },
      isSmall: small,
      style: {
        'font-family': stack.css,
        'font-size': len(size),
        'line-height': small ? '0' : len(height),
        'font-weight': bold ? 700 : 400,
        'font-style': italic ? 'italic' : 'normal',
        color: css(colour),
        background: back ? css(back) : null,
        'letter-spacing': props.spacing ? len(px(props.spacing)) : null,
        'text-decoration-line': [under && 'underline', strike && 'line-through'].filter(Boolean).join(' ') || null,
        'text-decoration-style': under ? LINES[under.type] || (/dash/i.test(under.type) ? 'dashed' : null) : props.doubleStrike ? 'double' : null,
        'text-decoration-color': under?.colour && under.colour !== 'auto' ? css(under.colour) : null,
        'text-decoration-thickness': thick ? len(size * 0.1) : null,
        position: shift ? 'relative' : null,
        top: shift ? len(shift) : null,
        border: props.border ? border(props.border) : null,
        direction: props.rtl && !para.rtl ? 'rtl' : null,
        'unicode-bidi': props.rtl && !para.rtl ? 'embed' : null,
      },
    };
  }

  /** Text in one look. Returns the elements made for it. */
  text(raw, props, target, ctx) {
    if (!raw) return [];
    ctx.para.hasContent = true;
    ctx.para.endsWithBreak = false;
    const look = this.look(props, ctx, raw);
    if (!look.symbol) ctx.para.natural = Math.max(ctx.para.natural, look.natural);
    let text = raw.replace(/[\r\n]+/g, ' ');
    if (look.symbol || /[\uf020-\uf0ff]/.test(text)) text = fromSymbolFont(text, look.symbol || 'Wingdings');
    if (props.caps) text = text.toUpperCase();
    let parts = [[text, look.style]];
    if (props.smallCaps && !props.caps) {
      parts = (text.match(/[\p{Ll}]+|[^\p{Ll}]+/gu) || []).map((s) => (/\p{Ll}/u.test(s) ? [s.toUpperCase(), { ...look.style, 'font-size': len(look.size * 0.8) }] : [s, look.style]));
    }
    if (look.under?.type === 'words') {
      parts = parts.flatMap(([s, style]) => (s.match(/\s+|\S+/g) || []).map((w) => [w, w.trim() ? style : { ...style, 'text-decoration-line': null }]));
    }
    const host = ctx.link ? target.appendChild(link(ctx.link)) : target;
    if (look.isSmall) host.append(h('span', look.strut, '\u200b'));
    return parts.map(([s, style]) => host.appendChild(h('span', style, s)));
  }

  /** A tab. Its width is set once the text around it has been measured. */
  tab(props, target, ctx, align) {
    const { para } = ctx;
    para.hasContent = true;
    const { style, size, under, strut: line, natural } = this.look(props, ctx);
    para.natural = Math.max(para.natural, natural);
    const el = h('span', { display: 'inline-block', width: '1px', height: '0', 'line-height': '0', 'text-indent': '0', 'white-space': 'pre', 'text-align': 'right', overflow: 'visible' });
    for (const k of ['font-family', 'font-size', 'font-weight', 'font-style', 'color']) el.style.setProperty(k, style[k]);
    // The tab itself has no height, so an invisible sign next to it gives the line its height.
    const strut = h('span', line, '\u200b');
    target.append(strut, el);
    para.tabs.push({ el, align, size, line: under && under.type !== 'words' ? (under.colour && under.colour !== 'auto' ? css(under.colour) : style.color) : null });
  }
}

const border = (b) => (b ? `${len(b.width)} ${b.style} ${css(b.colour)}` : 'none');

/** Borders with their exact widths, which the browser would round. */
export const setBorders = (el, borders) => {
  el.borderWidths = {};
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const b = borders[side];
    if (!b) continue;
    el.style.setProperty(`border-${side}`, border(b));
    el.borderWidths[side.charAt(0).toUpperCase() + side.slice(1)] = b.width;
  }
};

const link = (href) => {
  const a = h('a', { color: 'inherit', 'text-decoration': 'none' });
  a.setAttribute('href', href);
  return a;
};

/** The section settings held by a `sectPr`, on top of those before it. */
const readSection = (el, previous) => {
  const size = kid(el, 'pgSz');
  const margin = kid(el, 'pgMar');
  const cols = kid(el, 'cols');
  const numbers = kid(el, 'pgNumType');
  const n = (node, name, fallback) => {
    const v = parseFloat(attr(node, name));
    return Number.isFinite(v) ? v : fallback;
  };
  const refs = (kind) => {
    const out = { ...previous?.[`${kind}s`] };
    for (const r of kids(el)) if (r.localName === `${kind}Reference`) out[attr(r, 'type') || 'default'] = attr(r, 'id');
    return out;
  };
  const gutter = n(margin, 'gutter', 0);
  const list = kids(cols).filter((c) => c.localName === 'col');
  return {
    width: px(n(size, 'w', 12240)),
    height: px(n(size, 'h', 15840)),
    top: px(n(margin, 'top', 1440)),
    bottom: px(n(margin, 'bottom', 1440)),
    left: px(n(margin, 'left', 1440) + gutter),
    right: px(n(margin, 'right', 1440)),
    header: px(n(margin, 'header', 720)),
    footer: px(n(margin, 'footer', 720)),
    type: val(kid(el, 'type')) || 'nextPage',
    columns: Math.max(1, list.length || parseInt(attr(cols, 'num'), 10) || 1),
    space: px(list.length ? n(list[0], 'space', 720) : n(cols, 'space', 720)),
    widths: list.length > 1 ? list.map((c) => ({ width: px(n(c, 'w', 0)), space: px(n(c, 'space', 0)) })) : null,
    separator: /^(1|true|on)$/.test(attr(cols, 'sep') || ''),
    titlePage: !!kid(el, 'titlePg') && !/^(0|false|off)$/.test(val(kid(el, 'titlePg')) ?? '1'),
    start: numbers && attr(numbers, 'start') !== null ? n(numbers, 'start', 1) : null,
    format: attr(numbers, 'fmt') || 'decimal',
    vertical: val(kid(el, 'vAlign')),
    borders: kid(el, 'pgBorders'),
    rtl: !!kid(el, 'bidi'),
    headers: refs('header'),
    footers: refs('footer'),
  };
};

/** Body elements grouped by section. */
export const splitSections = (body) => {
  const sections = [];
  let current = [];
  let previous = null;
  for (const el of flatten(kids(body))) {
    if (el.localName === 'sectPr') {
      sections.push({ elements: current, props: readSection(el, previous) });
      current = null;
      break;
    }
    const end = el.localName === 'p' && dig(el, 'pPr', 'sectPr');
    // An empty paragraph that only ends the section takes no room.
    if (!end || !current.length || kids(el).some((c) => !/^(pPr|proofErr|bookmark\w+|del)$/.test(c.localName))) current.push(el);
    if (end) {
      previous = readSection(end, previous);
      sections.push({ elements: current, props: previous });
      current = [];
    }
  }
  if (current?.length) sections.push({ elements: current, props: previous || readSection(null, null) });
  return sections;
};
