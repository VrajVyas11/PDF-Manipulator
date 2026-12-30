const GAP = 16;
export const PAD = 16;
export const MIN_SCALE = 0.25;
const MAX_SCALE = 5;

export const clampScale = (scale) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

/** Where each box sits when they are stacked with a gap between them. */
export function stack(boxes, gap = GAP, pad = PAD) {
  const tops = [];
  let y = pad;
  for (const { h } of boxes) {
    tops.push(y);
    y += h + gap;
  }
  return { boxes, tops, total: y - gap + pad };
}

/** Index of the last box that starts at or above `y`. */
export function boxAt({ tops }, y) {
  let low = 0;
  let high = tops.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (tops[mid] <= y) low = mid;
    else high = mid - 1;
  }
  return low;
}

/** First and last box between `top` and `top + height`. */
export const boxesIn = (layout, top, height) => [boxAt(layout, top), boxAt(layout, top + height)];

/** The box a reader would call the current one: the one that fills most of the view. */
export function currentBox(layout, top, height) {
  const { boxes, tops, total } = layout;
  if (top > 0 && top + height >= total - 1) return boxes.length - 1;
  const [first, last] = boxesIn(layout, top, height);
  let best = first;
  let most = 0;
  for (let i = first; i <= last; i += 1) {
    const seen = Math.min(tops[i] + boxes[i].h, top + height) - Math.max(tops[i], top);
    if (seen > most + 1) {
      most = seen;
      best = i;
    }
  }
  return best;
}

/**
 * Scale for a zoom setting: a number, or { fit: "auto" | "width" | "page", page }.
 * "auto" fits the width but never goes above 100%.
 * Fitting may go below MIN_SCALE: a photo saved as a page can be 4000 points wide.
 */
export function resolveScale(zoom, sizes, view) {
  if (typeof zoom === "number") return zoom;
  const { w, h } = sizes[zoom.page];
  const width = (view.w - 2 * PAD) / w;
  if (zoom.fit === "auto") return Math.min(1, width);
  return Math.min(MAX_SCALE, zoom.fit === "page" ? Math.min(width, (view.h - 2 * PAD) / h) : width);
}
