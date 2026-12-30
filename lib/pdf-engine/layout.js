// Line breaking and text measuring shared by the editor UI and the PDF writer.

export const FAMILIES = [
  { id: 'LiberationSans', label: 'Sans (Arial)', css: 'Arial, Helvetica, sans-serif' },
  { id: 'LiberationSerif', label: 'Serif (Times)', css: '"Times New Roman", Times, serif' },
  { id: 'Carlito', label: 'Carlito (Calibri)', css: 'Calibri, Arial, sans-serif' },
  { id: 'LiberationMono', label: 'Mono (Courier)', css: '"Courier New", Courier, monospace' },
];

export const faceName = (family, bold, italic) => `${family}-${bold ? 'Bold' : ''}${italic ? 'Italic' : ''}${bold || italic ? '' : 'Regular'}`;

export const faceUrl = (face) => `/fonts/${face}.ttf`;

/** Font stack for scripts the shipped fonts do not cover. The browser shapes these with its own fonts. */
export const systemFont = (face, px) =>
  `${/Italic/.test(face) ? 'italic ' : ''}${/Bold/.test(face) ? '700 ' : ''}${px}px ${
    face.startsWith('LiberationSerif') ? 'serif' : face.startsWith('LiberationMono') ? 'monospace' : 'system-ui, sans-serif'
  }`;

const covered = (ttf, text) => {
  for (const ch of text) if (!ttf.glyphFor(ch.codePointAt(0))) return false;
  return true;
};

/**
 * Split text into pieces the font can draw and pieces it cannot. Whole words move together, because
 * scripts such as Devanagari and Arabic are shaped word by word.
 */
export const segmentText = (ttf, text) => {
  const out = [];
  for (const word of text.split(/(\s+)/)) {
    if (!word) continue;
    const native = covered(ttf, word) || !word.trim();
    const last = out[out.length - 1];
    if (last && last.native === native) last.text += word;
    else if (last && !last.native && !word.trim()) last.text += word;
    else out.push({ native, text: word });
  }
  for (let i = 0; i < out.length; i++) {
    const trail = !out[i].native && /\s+$/.exec(out[i].text);
    if (!trail) continue;
    out[i].text = out[i].text.slice(0, trail.index);
    if (out[i + 1]?.native) out[i + 1].text = trail[0] + out[i + 1].text;
    else out.splice(i + 1, 0, { native: true, text: trail[0] });
  }
  return out;
};

let measurer;
const measureSystem = (face, text) => {
  if (measurer === undefined) {
    measurer =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(1, 1).getContext('2d')
        : typeof document !== 'undefined'
          ? document.createElement('canvas').getContext('2d')
          : null;
  }
  if (!measurer) return text.length * 0.6;
  measurer.font = systemFont(face, 100);
  return measurer.measureText(text).width / 100;
};

/** Width in em. */
export const measureText = (ttf, face, text) =>
  segmentText(ttf, text).reduce((sum, seg) => {
    if (!seg.native) return sum + measureSystem(face, seg.text);
    let w = 0;
    for (const ch of seg.text) w += ttf.advance(ttf.glyphFor(ch.codePointAt(0)) || ttf.glyphFor(32));
    return sum + w;
  }, 0);

/**
 * Break text into lines no wider than `max` (same unit as `measure` returns).
 * @returns {{ text: string, width: number, last: boolean }[]} `last` marks the end of a paragraph.
 */
const wrapText = (text, measure, max) => {
  const out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const token of para.split(/(\s+)/)) {
      if (!token) continue;
      if (!line || !token.trim() || measure(line + token) <= max + 1e-3) {
        line += token;
      } else {
        out.push({ text: line.trimEnd(), last: false });
        line = token;
      }
      while (line.trim().length > 1 && !/\s/.test(line.trim()) && measure(line.trimEnd()) > max + 1e-3) {
        const chars = Array.from(line);
        let n = chars.length - 1;
        while (n > 1 && measure(chars.slice(0, n).join('')) > max + 1e-3) n--;
        out.push({ text: chars.slice(0, n).join(''), last: false });
        line = chars.slice(n).join('');
      }
    }
    out.push({ text: line, last: true });
  }
  for (const l of out) l.width = measure(l.text);
  return out;
};

const TEXT_LEAD = 1.2;

/** Lay out a text box. Coordinates are local points, y down, baseline at `y`. */
export const layoutTextBox = (o, ttf, face) => {
  const measure = (t) => measureText(ttf, face, t) * o.size;
  const lines = wrapText(o.text, measure, o.auto ? Infinity : o.w);
  const lead = o.size * (o.lead || TEXT_LEAD);
  const ascent = ttf.ascent * o.size;
  const height = (ttf.ascent - ttf.descent) * o.size;
  const width = o.auto ? Math.max(o.size * 0.5, ...lines.map((l) => l.width)) : o.w;
  return {
    width,
    height: Math.max(lead * lines.length, height),
    lines: lines.map((l, i) => ({
      ...l,
      x: o.align === 'center' ? (width - l.width) / 2 : o.align === 'right' ? width - l.width : 0,
      y: i * lead + (lead - height) / 2 + ascent,
    })),
  };
};
