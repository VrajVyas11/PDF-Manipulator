// Style sheet and numbering of a document, resolved to plain property sets.
import { attr, kid, kids, twips, val } from './package';
import { layer, readBorders, readParagraph, readRun, readShade } from './properties';

const SWITCHES = ['bold', 'italic', 'boldCs', 'italicCs', 'caps', 'smallCaps', 'strike', 'doubleStrike', 'hidden'];

export const readTableProps = (el, theme) => {
  if (!el) return {};
  const margins = (m) => {
    if (!m) return undefined;
    const out = {};
    for (const c of kids(m)) out[{ start: 'left', end: 'right' }[c.localName] || c.localName] = twips(attr(c, 'w')) || 0;
    return out;
  };
  const out = {
    borders: readBorders(kid(el, 'tblBorders') || kid(el, 'tcBorders'), theme),
    cellMargins: margins(kid(el, 'tblCellMar') || kid(el, 'tcMar')),
    shade: readShade(kid(el, 'shd'), theme),
  };
  const v = kid(el, 'vAlign');
  if (v) out.vertical = val(v);
  const jc = kid(el, 'jc');
  if (jc) out.align = val(jc);
  const ind = kid(el, 'tblInd');
  if (ind) out.indent = { left: twips(attr(ind, 'w')) || 0 };
  const rows = kid(el, 'tblStyleRowBandSize');
  if (rows) out.rowBand = parseInt(val(rows), 10) || 1;
  const cols = kid(el, 'tblStyleColBandSize');
  if (cols) out.colBand = parseInt(val(cols), 10) || 1;
  return out;
};

export class Styles {
  constructor(root, theme) {
    this.theme = theme;
    this.map = new Map();
    this.cache = new Map();
    const defaults = kid(root, 'docDefaults');
    this.run = readRun(kid(kid(defaults, 'rPrDefault'), 'rPr'), theme);
    this.paragraph = readParagraph(kid(kid(defaults, 'pPrDefault'), 'pPr'), theme);
    this.defaults = {};
    for (const s of kids(root)) {
      if (s.localName !== 'style') continue;
      const style = {
        id: attr(s, 'styleId'),
        type: attr(s, 'type') || 'paragraph',
        name: val(kid(s, 'name')) || '',
        base: val(kid(s, 'basedOn')),
        paragraph: readParagraph(kid(s, 'pPr'), theme),
        run: readRun(kid(s, 'rPr'), theme),
        table: readTableProps(kid(s, 'tblPr'), theme),
        cell: readTableProps(kid(s, 'tcPr'), theme),
        parts: {},
      };
      for (const p of kids(s)) {
        if (p.localName !== 'tblStylePr') continue;
        style.parts[attr(p, 'type')] = { paragraph: readParagraph(kid(p, 'pPr'), theme), run: readRun(kid(p, 'rPr'), theme), cell: readTableProps(kid(p, 'tcPr'), theme), table: readTableProps(kid(p, 'tblPr'), theme) };
      }
      const heading = /^heading ([1-9])$/i.exec(style.name);
      if (heading && style.paragraph.outline === undefined) style.paragraph.outline = heading[1] - 1;
      this.map.set(style.id, style);
      if (/^(1|true|on)$/.test(attr(s, 'default') || '')) this.defaults[style.type] = style.id;
    }
  }

  /** A style and its ancestors, the oldest first. */
  chain(id) {
    const out = [];
    for (let s = this.map.get(id); s && !out.includes(s) && out.length < 40; s = this.map.get(s.base)) out.unshift(s);
    return out;
  }

  /** Everything a character style sets. */
  character(id) {
    const key = `c${id}`;
    if (!this.cache.has(key)) this.cache.set(key, this.chain(id).reduce((sum, s) => layer(sum, s.run), {}));
    return this.cache.get(key);
  }

  /** Paragraph and run properties of a paragraph style. Indents of a style win over those of its own list. */
  paragraphStyle(id, numbering) {
    const key = `p${id}`;
    if (!this.cache.has(key)) {
      const out = this.chain(id).reduce(
        (sum, s) => {
          let { paragraph } = sum;
          if (s.paragraph.numbering) {
            const n = { ...paragraph.numbering, ...s.paragraph.numbering };
            if (n.level === undefined) n.level = numbering.levelOfStyle(n.id, s.id);
            paragraph = layer(layer(paragraph, { numbering: n }), numbering.level(n.id, n.level)?.paragraph);
            return { paragraph: layer(paragraph, { ...s.paragraph, numbering: n }), run: layer(sum.run, s.run) };
          }
          return { paragraph: layer(paragraph, s.paragraph), run: layer(sum.run, s.run) };
        },
        { paragraph: {}, run: {} },
      );
      this.cache.set(key, out);
    }
    return this.cache.get(key);
  }

  tableStyle(id) {
    const key = `t${id}`;
    if (!this.cache.has(key)) {
      const out = { paragraph: {}, run: {}, table: {}, cell: {}, parts: {} };
      for (const s of this.chain(id)) {
        for (const k of ['paragraph', 'run', 'table', 'cell']) out[k] = layer(out[k], s[k]);
        for (const [type, part] of Object.entries(s.parts)) {
          const old = out.parts[type] || {};
          out.parts[type] = Object.fromEntries(['paragraph', 'run', 'table', 'cell'].map((k) => [k, layer(old[k], part[k])]));
        }
      }
      this.cache.set(key, out);
    }
    return this.cache.get(key);
  }

  /** Run properties from defaults, table, paragraph style, character style and the run itself. */
  runProps(tableRun, paragraphRun, direct = {}) {
    const id = direct.styleId;
    const styled = id ? this.character(id) : null;
    const out = [tableRun, paragraphRun, styled].reduce((sum, p) => layer(sum, p), this.run);
    // Switches set in several styles cancel each other.
    for (const key of SWITCHES) {
      const layers = [tableRun, paragraphRun, styled].filter((p) => p?.[key] !== undefined);
      if (layers.length > 1) out[key] = layers.filter((p) => p[key]).length % 2 === 1;
    }
    return layer(out, direct);
  }
}

const ROMAN = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
const roman = (n) => {
  let out = '';
  for (const [value, sign] of ROMAN) {
    while (n >= value) {
      out += sign;
      n -= value;
    }
  }
  return out;
};
const letter = (n) => (n > 0 ? String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1) : '');
const from = (signs) => (n) => signs[(n - 1) % signs.length] || String(n);
const digits = (zero) => (n) => String(n).replace(/\d/g, (d) => String.fromCodePoint(zero + +d));
const HAN = '〇一二三四五六七八九';
const chinese = (n) => {
  if (n <= 0 || n > 9999) return String(n);
  let out = '';
  let gap = false;
  for (const [unit, sign] of [[1000, '千'], [100, '百'], [10, '十'], [1, '']]) {
    const d = Math.floor(n / unit) % 10;
    if (d) out += (gap ? '〇' : '') + (unit === 10 && d === 1 && !out ? '' : HAN[d]) + sign;
    gap = !d && !!out;
  }
  return out;
};
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = '. . twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const words = (n) => {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${words(n % 100)}` : ''}`;
  return String(n);
};
const ordinal = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const FORMATS = {
  decimal: String,
  decimalZero: (n) => String(n).padStart(2, '0'),
  lowerLetter: letter,
  upperLetter: (n) => letter(n).toUpperCase(),
  lowerRoman: roman,
  upperRoman: (n) => roman(n).toUpperCase(),
  ordinal,
  cardinalText: (n) => capital(words(n)),
  ordinalText: (n) => capital(ordinal(n)),
  none: () => '',
  numberInDash: (n) => `- ${n} -`,
  decimalEnclosedCircle: (n) => (n < 21 ? String.fromCodePoint(0x2460 + n - 1) : String(n)),
  decimalEnclosedParen: (n) => `(${n})`,
  decimalEnclosedFullstop: (n) => `${n}.`,
  chineseCounting: chinese,
  chineseCountingThousand: chinese,
  japaneseCounting: chinese,
  taiwaneseCounting: chinese,
  taiwaneseCountingThousand: chinese,
  ideographDigital: (n) => String(n).replace(/\d/g, (d) => HAN[d]),
  japaneseDigitalTenThousand: (n) => String(n).replace(/\d/g, (d) => HAN[d]),
  ideographTraditional: from('甲乙丙丁戊己庚辛壬癸'),
  ideographZodiac: from('子丑寅卯辰巳午未申酉戌亥'),
  ganada: from('가나다라마바사아자차카타파하'),
  chosung: from('ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ'),
  aiueo: from('アイウエオカキクケコサシスセソタチツテトナニヌネノ'),
  aiueoFullWidth: from('アイウエオカキクケコサシスセソタチツテトナニヌネノ'),
  iroha: from('イロハニホヘトチリヌルヲワカヨタレソツネナラム'),
  hebrew1: from('אבגדהוזחטיכלמנסעפצקרשת'),
  hebrew2: from('אבגדהוזחטיכלמנסעפצקרשת'),
  arabicAlpha: from('أبتثجحخدذرزسشصضطظعغفقكلمنهوي'),
  arabicAbjad: from('أبجدهوزحطيكلمنسعفصقرشتثخذضظغ'),
  russianLower: from('абвгдежзиклмнопрстуфхцчшщэюя'),
  russianUpper: from('АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЩЭЮЯ'),
  hindiNumbers: digits(0x966),
  thaiNumbers: digits(0xe50),
  decimalFullWidth: digits(0xff10),
};

export const formatNumber = (n, format) => (FORMATS[format] || String)(n);

export class Numbering {
  constructor(root, theme) {
    this.lists = new Map();
    this.counters = new Map();
    this.pictures = new Map();
    const abstracts = new Map();
    const readLevel = (l) => ({
      start: parseInt(val(kid(l, 'start')) ?? '1', 10) || 0,
      format: val(kid(l, 'numFmt')) || 'decimal',
      text: val(kid(l, 'lvlText')) ?? '',
      align: val(kid(l, 'lvlJc')) || 'left',
      after: val(kid(l, 'suff')) || 'tab',
      style: val(kid(l, 'pStyle')),
      picture: val(kid(l, 'lvlPicBulletId')),
      restart: kid(l, 'lvlRestart') ? parseInt(val(kid(l, 'lvlRestart')), 10) : null,
      legal: !!kid(l, 'isLgl'),
      paragraph: readParagraph(kid(l, 'pPr'), theme),
      run: readRun(kid(l, 'rPr'), theme),
    });
    for (const el of kids(root)) {
      if (el.localName === 'numPicBullet') this.pictures.set(attr(el, 'numPicBulletId'), el);
      if (el.localName === 'abstractNum') {
        const levels = [];
        for (const l of kids(el)) if (l.localName === 'lvl') levels[parseInt(attr(l, 'ilvl'), 10)] = readLevel(l);
        abstracts.set(attr(el, 'abstractNumId'), { id: attr(el, 'abstractNumId'), levels, link: val(kid(el, 'numStyleLink')), names: val(kid(el, 'styleLink')) });
      }
    }
    for (const el of kids(root)) {
      if (el.localName !== 'num') continue;
      let source = abstracts.get(val(kid(el, 'abstractNumId')));
      if (source?.link) source = [...abstracts.values()].find((a) => a.names === source.link) || source;
      if (!source) continue;
      const levels = [...source.levels];
      const starts = [];
      for (const o of kids(el)) {
        if (o.localName !== 'lvlOverride') continue;
        const i = parseInt(attr(o, 'ilvl'), 10);
        if (kid(o, 'lvl')) levels[i] = readLevel(kid(o, 'lvl'));
        if (kid(o, 'startOverride')) starts[i] = parseInt(val(kid(o, 'startOverride')), 10);
      }
      this.lists.set(attr(el, 'numId'), { levels, starts, source: source.id });
    }
  }

  level(id, level = 0) {
    return this.lists.get(id)?.levels[level] || null;
  }

  levelOfStyle(id, styleId) {
    const at = this.lists.get(id)?.levels.findIndex((l) => l?.style === styleId) ?? -1;
    return Math.max(0, at);
  }

  /** Count one list item and return its label. */
  next(id, level = 0) {
    const list = this.lists.get(id);
    const own = list?.levels[level];
    if (!own) return null;
    // Lists made from the same definition continue each other's numbers.
    let counts = this.counters.get(list.source);
    if (!counts) this.counters.set(list.source, (counts = { values: [], seen: new Set() }));
    const start = (i) => list.starts[i] ?? list.levels[i]?.start ?? 1;
    if (list.starts[level] !== undefined && !counts.seen.has(`${id}|${level}`)) {
      counts.values[level] = undefined;
      counts.seen.add(`${id}|${level}`);
    }
    for (let i = 0; i < level; i++) counts.values[i] ??= start(i);
    counts.values[level] = counts.values[level] === undefined ? start(level) : counts.values[level] + 1;
    for (let i = level + 1; i < 9; i++) if (list.levels[i]?.restart !== 0) counts.values[i] = undefined;
    const text =
      own.format === 'bullet'
        ? own.text
        : own.text.replace(/%([1-9])/g, (_, d) => formatNumber(counts.values[d - 1] ?? start(d - 1), own.legal && d - 1 < level ? 'decimal' : list.levels[d - 1]?.format));
    return { ...own, text };
  }
}
