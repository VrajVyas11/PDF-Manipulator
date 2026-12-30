// Puts the laid-out sections on pages: headers, footers, footnotes, columns and floating objects.
import { PT } from '@/lib/domToPdf/paint';
import { cut, prepareFlow } from '@/lib/domToPdf/paginate';

const NOTE_GAP = 14;
export const NOTE_LINE = 192;
const EPS = 0.6;
/** Word rounds the height of lines up, so its pages are full a trace earlier than the exact sum says. */
const ROUNDING = 1.2;

const bottomOf = (flow) => Math.max(flow.height, flow.end);

export const WHOLE = { from: 0, to: 1e7, done: -1e7, limit: 1e7, next: null, header: null };

/** The first line or picture that a flow starts with. */
const firstHeight = (flow) => {
  const first = flow.atoms[0];
  if (!first) return 0;
  const group = flow.avoid.find((g) => g.top <= first.top + EPS && g.bottom > first.bottom);
  return group && group.bottom - group.top < 600 ? group.bottom : first.bottom;
};

export class Paginator {
  /** @param {(section, first, even) => { header, footer }} bands heights of what repeats on a page */
  constructor(bands, notes) {
    this.bands = bands;
    this.notes = notes;
    this.pages = [];
    this.waiting = [];
  }

  open(section, first) {
    const last = this.pages[this.pages.length - 1];
    const { props } = section;
    const number = first && props.start !== null ? props.start : last ? last.number + 1 : 1;
    const { header, footer } = this.bands(section, first && props.titlePage, number % 2 === 0);
    const top = props.top < 0 ? -props.top : Math.max(props.top, header ? props.header + header.height : 0);
    const bottom = props.height - (props.bottom < 0 ? -props.bottom : Math.max(props.bottom, footer ? props.footer + footer.height : 0));
    const page = { section, last: section, props, number, header, footer, top, bottom: Math.max(bottom, top + 40), parts: [], notes: [], noteHeight: 0, y: top, index: this.pages.length };
    this.pages.push(page);
    if (this.waiting.length) this.take(page, this.waiting.splice(0));
    return page;
  }

  /** Room for footnotes on a page. What does not fit continues on the next one. */
  take(page, notes) {
    for (const note of notes) {
      const room = page.bottom - page.top - page.noteHeight - NOTE_GAP - 60;
      const { flow, from = 0, done = -Infinity } = note;
      const slice = this.waiting.length ? null : cut(flow, from, Math.max(20, room), done);
      if (!slice) {
        this.waiting.push(note);
        continue;
      }
      const height = (slice.next === null ? bottomOf(flow) : slice.to) - from;
      page.notes.push({ flow, slice });
      if (!page.noteHeight) page.noteHeight = NOTE_GAP;
      page.noteHeight += height;
      if (slice.next !== null) this.waiting.push({ flow, from: slice.next, done: slice.limit });
    }
  }

  /** Room taken by the notes that a slice refers to. */
  noteRoom(page, refs) {
    if (!refs.length) return 0;
    const full = refs.reduce((sum, id) => sum + bottomOf(this.notes.get(id)), page.noteHeight ? 0 : NOTE_GAP);
    return Math.min(full, Math.max(60, (page.bottom - page.top) * 0.6 - page.noteHeight));
  }

  /** The largest slice that leaves room for its own footnotes. */
  slice(section, page, from, done, height) {
    const { flow, refs } = section;
    const inside = (s) => refs.filter((r) => r.bottom > s.done + EPS && r.bottom <= s.limit + EPS).map((r) => r.id);
    let result = cut(flow, from, height, done);
    let used = inside(result);
    if (!used.length) return { result, used };
    for (let round = 0; round < 8; round++) {
      const need = this.noteRoom(page, used);
      const next = cut(flow, from, Math.max(20, height - need), done);
      const found = inside(next);
      result = next;
      if (found.length === used.length) return { result, used: found };
      used = found;
    }
    return { result, used };
  }

  add(section, isFirst) {
    const { props, flow, width } = section;
    let page = this.pages[this.pages.length - 1];
    const joins = !isFirst && props.type === 'continuous' && page && Math.abs(page.props.width - props.width) < 1 && Math.abs(page.props.height - props.height) < 1;
    let fresh = false;
    // The space below the last paragraph counts when text goes on under it.
    if (joins) page.y += page.last.tail;
    if (joins && page.y + firstHeight(flow) <= page.bottom - page.noteHeight + EPS) {
      if (props.start !== null && !page.parts.length) page.number = props.start;
    } else {
      if (page && !joins && ((props.type === 'evenPage' && page.number % 2 === 0) || (props.type === 'oddPage' && page.number % 2 === 1))) this.open(section, false);
      page = this.open(section, true);
      fresh = true;
    }
    section.first = page.index;
    page.last = section;
    const pageBreaks = new Set(flow.pageBreaks);
    let from = 0;
    let done = -Infinity;
    for (let guard = 0; guard < 6000; guard++) {
      const top = fresh ? page.top : page.y;
      let height = page.bottom - page.noteHeight - top - ROUNDING;
      const start = { from, done };
      if (props.columns > 1 && section.balanced) height = this.balance(section, from, done, height);
      let lowest = top;
      let next = null;
      let sliceEnd = null;
      for (let c = 0; c < props.columns; c++) {
        const { result, used } = this.slice(section, page, from, done, height);
        const x = props.left + (props.widths ? props.widths.slice(0, c).reduce((sum, w) => sum + w.width + w.space, 0) : c * (width + props.space));
        page.parts.push({ section, flow, slice: result, x, y: top });
        if (used.length) {
          this.take(page, used.map((id) => ({ flow: this.notes.get(id) })));
          if (props.columns > 1) height = Math.min(height, page.bottom - page.noteHeight - top);
        }
        const band = result.header ? result.header.bottom - result.header.top : 0;
        lowest = Math.max(lowest, top + band + (result.next === null ? bottomOf(flow) : result.to) - result.from);
        next = result.next;
        sliceEnd = result;
        if (next === null) break;
        from = next;
        done = result.limit;
        // A page break ends all columns.
        if (pageBreaks.has(next)) break;
      }
      if (props.columns > 1 && props.separator) page.rules = [...(page.rules || []), ...Array.from({ length: props.columns - 1 }, (_, c) => ({ x: props.left + (c + 1) * (width + props.space) - props.space / 2, top, bottom: lowest }))];
      page.y = lowest;
      if (next === null) break;
      if (from <= start.from + 0.01 && sliceEnd.limit <= start.done + 0.01) break;
      page = this.open(section, false);
      fresh = true;
    }
  }

  /** The smallest height at which what is left fits in the columns. */
  balance(section, from, done, height) {
    const { columns } = section.props;
    const fits = (h) => {
      let [a, b] = [from, done];
      for (let c = 0; c < columns; c++) {
        const s = cut(section.flow, a, h, b);
        if (s.next === null) return true;
        if (section.flow.pageBreaks.includes(s.next)) return false;
        [a, b] = [s.next, s.limit];
      }
      return false;
    };
    if (!fits(height)) return height;
    let [low, high] = [10, height];
    for (let i = 0; i < 12; i++) {
      const middle = (low + high) / 2;
      if (fits(middle)) high = middle;
      else low = middle;
    }
    return high;
  }

  finish() {
    while (this.waiting.length) {
      const last = this.pages[this.pages.length - 1];
      this.open(last.section, false);
    }
    return this.pages;
  }
}

/** The page and the height on it where `y` of a section ends up. */
export const locate = (pages, section, y) => {
  for (let i = section.first; i < pages.length; i++) {
    for (const part of pages[i].parts) {
      if (part.section !== section) continue;
      const { slice } = part;
      if (y >= slice.from - EPS && (slice.next === null || y < slice.next - EPS)) {
        const band = slice.header ? slice.header.bottom - slice.header.top : 0;
        return { page: pages[i], x: part.x, y: part.y + band + y - slice.from };
      }
    }
  }
  return null;
};

export const prepareSection = (flow) => {
  flow.pageBreaks = [...flow.forced];
  flow.forced.push(...flow.columnBreaks);
  return prepareFlow(flow, { splitRows: true });
};

export const paintPart = (painter, page, { flow, slice, x, y }) => painter.paintSlice(page, flow, slice, { x: x * PT, y: y * PT });
