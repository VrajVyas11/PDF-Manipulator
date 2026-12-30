// Building blocks for the hidden page. Nothing from the document is ever parsed as HTML.

const SVG = 'http://www.w3.org/2000/svg';

const fill = (el, style, children) => {
  if (style) for (const [k, v] of Object.entries(style)) if (v !== undefined && v !== null && v !== '') el.style.setProperty(k, String(v));
  for (const c of children.flat()) if (c !== null && c !== undefined) el.append(c);
  return el;
};

export const h = (tag, style, ...children) => fill(document.createElement(tag), style, children);

export const svg = (tag, attributes, ...children) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) if (v !== undefined && v !== null) el.setAttribute(k, v);
  return fill(el, null, children);
};

export const len = (v) => `${Math.round(v * 1000) / 1000}px`;
export const css = (hex) => `#${hex}`;
