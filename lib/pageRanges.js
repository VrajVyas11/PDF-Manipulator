// A choice of pages as an ordered list of { page, starts }. `starts` marks where the user typed a new range,
// so "1-3, 4-6" stays two ranges.

export function parseRanges(text, pageCount) {
  const tokens = text.replace(/[–—]/g, "-").split(",").map((token) => token.trim()).filter(Boolean);
  return tokens.flatMap((token) => {
    const match = token.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw new Error(`“${token}” is not a page or a range. Type it like 1-5, 7, 10-12.`);
    const start = Number(match[1]);
    const end = Number(match[2] ?? start);
    if (end < start) throw new Error(`In “${token}” the first page must come before the last.`);
    const first = Math.max(start, 1);
    const last = Math.min(end, pageCount);
    if (first > last) throw new Error(`Page ${token} does not exist. There are pages 1 to ${pageCount}.`);
    return Array.from({ length: last - first + 1 }, (_, i) => ({ page: first + i, starts: i === 0 }));
  });
}

/** The page numbers of every range. */
export function toRanges(picks) {
  const ranges = [];
  picks.forEach(({ page, starts }, i) => {
    if (!i || starts || page !== picks[i - 1].page + 1) ranges.push([]);
    ranges.at(-1).push(page);
  });
  return ranges;
}

export const rangeLabel = (range) => (range.length > 1 ? `${range[0]}-${range.at(-1)}` : `${range[0]}`);

export const formatRanges = (picks) => toRanges(picks).map(rangeLabel).join(", ");

/** Adds pages to the choice, each at its place in `order` (all page numbers as shown). */
export function addPicks(picks, pages, order) {
  const place = new Map(order.map((page, i) => [page, i]));
  const next = [...picks];
  for (const page of pages) {
    if (next.some((pick) => pick.page === page)) continue;
    const after = next.findIndex((pick) => place.get(pick.page) > place.get(page));
    next.splice(after < 0 ? next.length : after, 0, { page, starts: false });
  }
  return next;
}

export const removePick = (picks, page) =>
  picks
    .map((pick, i) => (picks[i - 1]?.page === page && picks[i - 1].starts ? { ...pick, starts: true } : pick))
    .filter((pick) => pick.page !== page);

export const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
