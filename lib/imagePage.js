// No PDF page can be larger than this many points.
const MAX_PAGE_SIDE = 14400;
// In points, upright. "fit" takes the size of each picture instead.
const PAPER = { a4: [595.28, 841.89], letter: [612, 792] };
// Part of the shorter side of the page.
const MARGIN = { none: 0, small: 0.03, large: 0.08 };

/** The page for a picture of `width` by `height`, and how much the picture is scaled on it. */
export function pageFor(width, height, { paper, direction, margin }) {
  const part = MARGIN[margin];
  if (paper === "fit") {
    const edge = Math.min(width, height) * part;
    const full = [width + edge * 2, height + edge * 2];
    const scale = Math.min(1, MAX_PAGE_SIDE / Math.max(...full));
    return { size: full.map((side) => side * scale), scale };
  }
  const landscape = direction === "landscape" || (direction === "auto" && width > height);
  const size = landscape ? [...PAPER[paper]].reverse() : PAPER[paper];
  const edge = Math.min(...size) * part;
  return { size, scale: Math.min((size[0] - edge * 2) / width, (size[1] - edge * 2) / height) };
}
