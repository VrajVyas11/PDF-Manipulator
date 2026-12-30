// Formatting properties: reading them from XML and laying one set over another.
import { attr, isOn, kid, kids, twips, val } from './package';

const HIGHLIGHT = {
  black: '000000', blue: '0000FF', cyan: '00FFFF', green: '00FF00', magenta: 'FF00FF', red: 'FF0000', yellow: 'FFFF00', white: 'FFFFFF',
  darkBlue: '000080', darkCyan: '008080', darkGreen: '008000', darkMagenta: '800080', darkRed: '800000', darkYellow: '808000', darkGray: '808080', lightGray: 'C0C0C0',
};

const THEME_NAMES = { text1: 'dk1', text2: 'dk2', background1: 'lt1', background2: 'lt2', dark1: 'dk1', dark2: 'dk2', light1: 'lt1', light2: 'lt2', tx1: 'dk1', tx2: 'dk2', bg1: 'lt1', bg2: 'lt2', hyperlink: 'hlink', followedHyperlink: 'folHlink' };

const toRgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb) => rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
export const isHex = (v) => /^[0-9a-f]{6}$/i.test(v || '');

const toHsl = ([r, g, b]) => {
  [r, g, b] = [r / 255, g / 255, b / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
};
const fromHsl = ([h, s, l]) => {
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  });
};

export class Theme {
  constructor(root) {
    this.colours = {};
    this.fonts = {};
    for (const c of kids(kid(kid(root, 'themeElements'), 'clrScheme'))) {
      const inner = c.firstElementChild;
      this.colours[c.localName] = attr(inner, 'lastClr') || val(inner) || '000000';
    }
    const scheme = kid(kid(root, 'themeElements'), 'fontScheme');
    for (const kind of ['major', 'minor']) {
      const set = kid(scheme, `${kind}Font`);
      const face = (name) => attr(kid(set, name), 'typeface') || null;
      this.fonts[kind] = { latin: face('latin'), ea: face('ea'), cs: face('cs') };
    }
  }

  /** Font behind a theme name such as `minorHAnsi`. */
  font(name) {
    const m = /^(major|minor)(.*)$/.exec(name || '');
    if (!m) return null;
    const set = this.fonts[m[1]];
    return m[2] === 'EastAsia' ? set.ea : m[2] === 'Bidi' ? set.cs : set.latin;
  }

  colour(name) {
    return this.colours[THEME_NAMES[name] || name] || null;
  }

  /** Colour of a WordprocessingML element, `auto` included. */
  word(el, names = ['val', 'themeColor', 'themeTint', 'themeShade']) {
    if (!el) return null;
    const [plain, theme, tint, shade] = names.map((n) => attr(el, n));
    const base = theme && this.colour(theme);
    if (base) {
      const [h, s, l] = toHsl(toRgb(base));
      if (tint) {
        const t = parseInt(tint, 16) / 255;
        return toHex(fromHsl([h, s, l * t + (1 - t)]));
      }
      if (shade) return toHex(fromHsl([h, s, l * (parseInt(shade, 16) / 255)]));
      return base;
    }
    return isHex(plain) ? plain : plain ? 'auto' : null;
  }

  /** Colour of a DrawingML fill: `{ hex, alpha }`. `placeholder` stands for the colour of a style reference. */
  drawing(el, placeholder) {
    const c = el && kids(el).find((k) => /Clr$/.test(k.localName));
    if (!c) return null;
    let hex = null;
    if (c.localName === 'srgbClr') hex = val(c);
    else if (c.localName === 'schemeClr') hex = val(c) === 'phClr' ? placeholder?.hex : this.colour(val(c));
    else if (c.localName === 'sysClr') hex = attr(c, 'lastClr') || 'FFFFFF';
    else if (c.localName === 'prstClr') hex = HIGHLIGHT[val(c)] || { orange: 'FFA500', gray: '808080', purple: '800080' }[val(c)] || '000000';
    else if (c.localName === 'scrgbClr') hex = toHex(['r', 'g', 'b'].map((n) => (parseFloat(attr(c, n)) / 100000) * 255));
    if (!isHex(hex)) return null;
    let hsl = toHsl(toRgb(hex));
    let alpha = 1;
    for (const m of kids(c)) {
      const f = parseFloat(val(m)) / 100000;
      if (m.localName === 'lumMod') hsl[2] *= f;
      else if (m.localName === 'lumOff') hsl[2] += f;
      else if (m.localName === 'satMod') hsl[1] = Math.min(1, hsl[1] * f);
      else if (m.localName === 'shade') hsl = toHsl(fromHsl(hsl).map((v) => v * f));
      else if (m.localName === 'tint') hsl = toHsl(fromHsl(hsl).map((v) => v * f + 255 * (1 - f)));
      else if (m.localName === 'alpha') alpha = f;
    }
    hsl[2] = Math.max(0, Math.min(1, hsl[2]));
    return { hex: toHex(fromHsl(hsl)), alpha };
  }
}

const PATTERN = /^pct(\d+)$/;

/** Background of a `shd` element as a colour, or null. */
export const readShade = (el, theme) => {
  if (!el) return undefined;
  const fill = theme.word(el, ['fill', 'themeFill', 'themeFillTint', 'themeFillShade']);
  const front = theme.word(el, ['color', 'themeColor', 'themeTint', 'themeShade']);
  const type = val(el);
  const share = type === 'solid' ? 1 : PATTERN.test(type || '') ? PATTERN.exec(type)[1] / 100 : 0;
  if (share) {
    const back = toRgb(isHex(fill) ? fill : 'FFFFFF');
    const top = toRgb(isHex(front) ? front : '000000');
    return toHex(back.map((v, i) => v * (1 - share) + top[i] * share));
  }
  return isHex(fill) ? fill : null;
};

const STYLES = { dashed: 'dashed', dashSmallGap: 'dashed', dotDash: 'dashed', dotDotDash: 'dashed', dotted: 'dotted', double: 'double', triple: 'double', thinThickSmallGap: 'double', thickThinSmallGap: 'double', thinThickThinSmallGap: 'double', thinThickMediumGap: 'double', thickThinMediumGap: 'double' };

/** One border: `{ style, width, colour, space }`, or null for an explicit "no border". Width in pixels. */
const readBorder = (el, theme) => {
  if (!el) return undefined;
  const type = val(el);
  if (!type || type === 'nil' || type === 'none') return null;
  const size = parseFloat(attr(el, 'sz')) || 4;
  const colour = theme.word(el, ['color', 'themeColor', 'themeTint', 'themeShade']);
  const style = STYLES[type] || 'solid';
  const width = (Math.max(size, 2) / 6) * (style === 'double' ? 3 : 1);
  return { style, width: type === 'thick' ? Math.max(width, 2) : width, colour: isHex(colour) ? colour : '000000', space: ((parseFloat(attr(el, 'space')) || 0) * 4) / 3 };
};

export const readBorders = (el, theme) => {
  if (!el) return undefined;
  const out = {};
  for (const c of kids(el)) {
    const side = { start: 'left', end: 'right' }[c.localName] || c.localName;
    out[side] = readBorder(c, theme);
  }
  return out;
};

const TOGGLES = { b: 'bold', bCs: 'boldCs', i: 'italic', iCs: 'italicCs', caps: 'caps', smallCaps: 'smallCaps', strike: 'strike', dstrike: 'doubleStrike', vanish: 'hidden', rtl: 'rtl', cs: 'complex' };

export const readRun = (el, theme) => {
  const out = {};
  for (const c of kids(el)) {
    const name = c.localName;
    if (TOGGLES[name]) out[TOGGLES[name]] = isOn(c);
    else if (name === 'rStyle') out.styleId = val(c);
    else if (name === 'rFonts') {
      const fonts = {};
      for (const kind of ['ascii', 'hAnsi', 'eastAsia', 'cs']) {
        const font = theme.font(attr(c, kind === 'cs' ? 'cstheme' : `${kind}Theme`)) || attr(c, kind);
        if (font) fonts[kind] = font;
      }
      out.fonts = fonts;
    } else if (name === 'sz') out.size = parseFloat(val(c)) || undefined;
    else if (name === 'szCs') out.sizeCs = parseFloat(val(c)) || undefined;
    else if (name === 'color') out.colour = theme.word(c);
    else if (name === 'highlight') out.highlight = HIGHLIGHT[val(c)] || null;
    else if (name === 'shd') out.shade = readShade(c, theme);
    else if (name === 'u') out.underline = { type: val(c) || 'single', colour: theme.word(c, ['color', 'themeColor', 'themeTint', 'themeShade']) };
    else if (name === 'vertAlign') out.vertical = val(c);
    else if (name === 'position') out.raise = parseFloat(val(c)) || 0;
    else if (name === 'spacing') out.spacing = twips(val(c)) || 0;
    else if (name === 'w') out.scale = parseFloat(val(c)) || 100;
    else if (name === 'bdr') out.border = readBorder(c, theme);
  }
  return out;
};

export const readParagraph = (el, theme) => {
  const out = {};
  for (const c of kids(el)) {
    const name = c.localName;
    if (name === 'pStyle') out.styleId = val(c);
    else if (name === 'jc') out.align = val(c);
    else if (name === 'ind') {
      const read = (...names) => names.map((n) => twips(attr(c, n))).find((v) => v !== null);
      const ind = { left: read('start', 'left'), right: read('end', 'right') };
      const hanging = read('hanging');
      const first = read('firstLine');
      if (hanging !== undefined) ind.first = -hanging;
      else if (first !== undefined) ind.first = first;
      out.indent = Object.fromEntries(Object.entries(ind).filter(([, v]) => v !== undefined));
    } else if (name === 'spacing') {
      const s = {};
      for (const k of ['before', 'after', 'line']) if (attr(c, k) !== null) s[k] = twips(attr(c, k));
      if (attr(c, 'line') !== null) s.rule = attr(c, 'lineRule') || 'auto';
      if (/^(1|true|on)$/.test(attr(c, 'beforeAutospacing') || '')) s.before = 280;
      if (/^(1|true|on)$/.test(attr(c, 'afterAutospacing') || '')) s.after = 280;
      out.spacing = s;
    } else if (name === 'contextualSpacing') out.contextual = isOn(c);
    else if (name === 'keepNext') out.keepNext = isOn(c);
    else if (name === 'keepLines') out.keepLines = isOn(c);
    else if (name === 'pageBreakBefore') out.breakBefore = isOn(c);
    else if (name === 'widowControl') out.widows = isOn(c);
    else if (name === 'bidi') out.rtl = isOn(c);
    else if (name === 'outlineLvl') out.outline = parseInt(val(c), 10);
    else if (name === 'pBdr') out.borders = readBorders(c, theme);
    else if (name === 'shd') out.shade = readShade(c, theme);
    else if (name === 'numPr') out.numbering = { id: val(kid(c, 'numId')), level: kid(c, 'ilvl') ? parseInt(val(kid(c, 'ilvl')), 10) || 0 : undefined };
    else if (name === 'tabs') out.tabs = kids(c).map((t) => ({ at: twips(attr(t, 'pos')) || 0, type: val(t), leader: attr(t, 'leader') }));
    else if (name === 'framePr') out.frame = c;
    else if (name === 'rPr') out.mark = readRun(c, theme);
  }
  return out;
};

const DEEP = ['fonts', 'indent', 'spacing', 'borders', 'numbering', 'cellMargins'];

/** `over` laid on top of `base`. */
export const layer = (base, over) => {
  if (!over) return base || {};
  if (!base) return over;
  const out = { ...base };
  for (const [key, value] of Object.entries(over)) {
    if (value === undefined) continue;
    if (DEEP.includes(key) && base[key] && value) {
      out[key] = { ...base[key] };
      for (const [k, v] of Object.entries(value)) if (v !== undefined) out[key][k] = v;
    } else if (key === 'tabs' && base.tabs) {
      const kept = base.tabs.filter((t) => !value.some((n) => Math.abs(n.at - t.at) < 10));
      out.tabs = [...kept, ...value];
    } else out[key] = value;
  }
  return out;
};
