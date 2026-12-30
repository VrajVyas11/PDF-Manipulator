import { useEffect, useMemo, useRef, useState } from "react";

const DELAY = 200;
const FLUSH_MS = 150;
const NOTHING = { pages: {}, busy: false, hasText: true };

// Lower case without accents. The length stays the same, so positions in the result are positions in the text.
const fold = (text) =>
  text
    .replace(/[^\x00-\x7f]/g, (c) => {
      const plain = c.normalize("NFD")[0].toLowerCase();
      return plain.length === 1 ? plain : c;
    })
    .toLowerCase();

/** The text of a page in one string, and where each of its pieces starts. The pieces match the spans of the text layer. */
async function readPage(pdf, index) {
  const { items } = await (await pdf.getPage(index + 1)).getTextContent();
  const starts = [];
  let text = "";
  for (const { str, hasEOL } of items) {
    if (str === undefined) continue;
    starts.push(text.length);
    text += hasEOL ? `${str} ` : str;
  }
  return { text, starts };
}

const pieceAt = (starts, position) => {
  let i = starts.length - 1;
  while (starts[i] > position) i -= 1;
  return { piece: i, offset: position - starts[i] };
};

const isWordChar = (c) => c !== undefined && /[\p{L}\p{N}_]/u.test(c);

function matchesIn({ text, starts }, query, { matchCase, wholeWords }) {
  const source = (matchCase ? query : fold(query)).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const hits = [];
  for (const match of (matchCase ? text : fold(text)).matchAll(new RegExp(source, "g"))) {
    const end = match.index + match[0].length;
    if (wholeWords && (isWordChar(text[match.index - 1]) || isWordChar(text[end]))) continue;
    hits.push({ from: pieceAt(starts, match.index), to: pieceAt(starts, end - 1) });
  }
  return hits;
}

/** Finds text in the whole document, beginning at the page that `startPage()` returns. */
export function useFind(pdf, startPage) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState({ matchCase: false, wholeWords: false });
  const [found, setFound] = useState(NOTHING);
  const [active, setActive] = useState(null);
  const texts = useRef(new Map());

  useEffect(() => {
    const wanted = query.trim();
    setActive(null);
    if (!pdf || !wanted) {
      setFound(NOTHING);
      return undefined;
    }
    let live = true;
    const run = async () => {
      const pages = {};
      const first = startPage();
      let hasText = false;
      let started = false;
      let flushed = performance.now();
      for (let n = 0; n < pdf.numPages; n += 1) {
        const index = (first + n) % pdf.numPages;
        // A damaged page has no text to find.
        if (!texts.current.has(index)) texts.current.set(index, await readPage(pdf, index).catch(() => ({ text: "", starts: [] })));
        if (!live) return;
        const page = texts.current.get(index);
        hasText ||= page.text.trim() !== "";
        const hits = matchesIn(page, wanted, options);
        if (hits.length) {
          pages[index] = hits;
          if (!started) setActive({ page: index, hit: 0 });
          started = true;
        }
        if (performance.now() - flushed > FLUSH_MS) {
          flushed = performance.now();
          setFound({ pages: { ...pages }, busy: true, hasText: true });
        }
      }
      setFound({ pages, busy: false, hasText });
    };
    setFound((f) => ({ ...f, busy: true }));
    const timer = setTimeout(run, DELAY);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [pdf, query, options, startPage]);

  const flat = useMemo(() => Object.entries(found.pages).flatMap(([page, hits]) => hits.map((_, hit) => ({ page: Number(page), hit }))), [found]);
  const position = active ? flat.findIndex((m) => m.page === active.page && m.hit === active.hit) : -1;
  const step = (by) => flat.length && setActive({ ...flat[(position + by + flat.length) % flat.length] });

  return { query, setQuery, options, setOptions, pages: found.pages, busy: found.busy, hasText: found.hasText, total: flat.length, position, active, step };
}
