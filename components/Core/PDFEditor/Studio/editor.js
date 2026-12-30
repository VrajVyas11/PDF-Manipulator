import { track } from '@/lib/track';
import { isLoadError } from '@/lib/loadError';
import { faceName } from '@/lib/pdf-engine/layout';
import { IDENTITY, meanScale, mul, unionBox } from '@/lib/pdf-engine/matrix';
import { describePdfError } from '@/lib/pdfFile';
import { cssFace, fitText, loadFace, readyFace } from './faces';
import { cssBox, cssMatrix, editOriginal, emptyEdits, joinRuns, moved, moveObjects, moveQuad, objectsOf, pageSizeOf, placeBox, roomBelow, runsText, spliceRuns, styleRuns, toPdf, uid } from './model';
import { Store } from './store';

/** CSS pixels per PDF point at 100%. */
export const PT = 96 / 72;

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

const HISTORY = 200;
const STICKY = new Set(['draw', 'highlight', 'whiteout', 'hand']);
const TEXT_STYLE = ['family', 'bold', 'italic', 'size', 'color', 'underline', 'strike'];

const newPages = (count) => Array.from({ length: count }, (_, src) => ({ id: uid('p'), src, rotate: 0, edits: emptyEdits() }));

/** Text to search in, without soft hyphens, and where each character came from. */
const searchable = (source) => {
  const spots = [];
  let text = '';
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\u00ad') continue;
    const low = source[i].toLowerCase();
    text += low.length === 1 ? low : source[i];
    spots.push(i);
  }
  return { text, spots };
};

let editors = 0;

export class Editor extends Store {
  constructor(engine, { name, sizes, pages, notify }) {
    super({
      name,
      sizes,
      pages: pages || newPages(sizes.length),
      past: [],
      future: [],
      saved: null,
      info: {},
      failed: {},
      boxes: {},
      tool: 'select',
      style: {
        text: { family: 'LiberationSans', bold: false, italic: false, underline: false, strike: false, size: 14, color: '#111111', align: 'left', lead: 1.2 },
        shape: { fill: null, stroke: '#e11d48', sw: 2, dash: null, radius: 0, opacity: 1 },
        draw: { stroke: '#1d4ed8', sw: 2.5, opacity: 1 },
        highlight: { fill: '#ffe14d' },
      },
      sel: { page: null, ids: [] },
      editing: null,
      // What slides down while text above it grows: { page, objects, by, over }.
      push: null,
      // The text just typed, shown until the page has been painted with it: { page, id, edits }.
      settled: null,
      caret: null,
      live: null,
      zoom: 1,
      sharp: 1,
      current: 0,
      blocks: true,
      busy: null,
      find: null,
    });
    this.engine = engine;
    this.notify = notify;
    this.serial = editors++;
    this.assets = new Map();
    this.fonts = new Map();
    this.views = new Map();
    this.scroller = null;
    this.textApi = null;
    this.state.saved = this.state.pages;
  }

  // -- reading -------------------------------------------------------------------------------

  index(id) {
    return this.state.pages.findIndex((p) => p.id === id);
  }

  page(id) {
    return this.state.pages.find((p) => p.id === id);
  }

  infoOf(entry) {
    return entry?.src === null ? null : this.state.info[entry.src];
  }

  objects(pageId) {
    const entry = this.page(pageId);
    return entry ? objectsOf(entry, this.infoOf(entry), this.state.boxes[pageId], this.state.blocks) : [];
  }

  selected() {
    const { page, ids } = this.state.sel;
    if (!page || !ids.length) return [];
    const wanted = new Set(ids);
    return this.objects(page).filter((o) => wanted.has(o.id));
  }

  css(entry, scale = this.state.zoom * PT) {
    return cssMatrix(entry, this.infoOf(entry), scale);
  }

  get changed() {
    return this.state.pages !== this.state.saved;
  }

  /** Fetch the elements of a source page. */
  async load(src) {
    if (src === null || this.state.info[src] || this.state.failed[src]) return;
    try {
      const info = await this.engine.describe(src);
      info.byId = new Map(info.elements.map((e) => [e.id, e]));
      this.set({ info: { ...this.state.info, [src]: info } });
    } catch (error) {
      if (!this.engine.closed) this.set({ failed: { ...this.state.failed, [src]: error.message } });
    }
  }

  // -- history -------------------------------------------------------------------------------

  /** Record a change to the pages. Changes with the same `merge` key in quick succession undo as one. */
  commit(change, merge) {
    const { pages, past } = this.state;
    const next = change(pages);
    if (!next || next === pages) return;
    const now = performance.now();
    const joined = merge && this.merging?.key === merge && (merge === 'new-text' || now - this.merging.at < 1500) && past.length;
    this.merging = merge ? { key: merge, at: now } : null;
    this.set({ pages: next, past: joined ? past : [...past.slice(1 - HISTORY), pages], future: [] });
  }

  commitPage(id, change, merge) {
    this.commit((pages) => {
      const at = pages.findIndex((p) => p.id === id);
      const edits = at >= 0 && change(pages[at].edits, pages[at]);
      if (!edits || edits === pages[at].edits) return pages;
      const next = [...pages];
      next[at] = { ...pages[at], edits };
      return next;
    }, merge);
  }

  undo() {
    this.finish();
    const { past, pages, future } = this.state;
    if (!past.length) return;
    this.merging = null;
    this.set({ pages: past[past.length - 1], past: past.slice(0, -1), future: [pages, ...future] });
  }

  redo() {
    this.finish();
    const { past, pages, future } = this.state;
    if (!future.length) return;
    this.merging = null;
    this.set({ pages: future[0], past: [...past, pages], future: future.slice(1) });
  }

  // -- selection and tools --------------------------------------------------------------------

  select(page, ids) {
    const { sel, editing } = this.state;
    if (editing && !(editing.page === page && ids.length === 1 && ids[0] === editing.id)) this.finish();
    if (sel.page === page && sel.ids.length === ids.length && sel.ids.every((id, i) => id === ids[i])) return;
    this.set({ sel: { page: ids.length ? page : null, ids } });
  }

  clear() {
    this.finish();
    if (this.state.sel.ids.length) this.set({ sel: { page: null, ids: [] } });
  }

  setTool(tool) {
    this.finish();
    this.set({ tool, sel: tool === 'select' ? this.state.sel : { page: null, ids: [] } });
  }

  created(pageId, id) {
    const { tool } = this.state;
    if (STICKY.has(tool)) return;
    this.set({ tool: 'select', sel: { page: pageId, ids: [id] } });
  }

  edit(pageId, id, point) {
    this.finish();
    const object = this.objects(pageId).find((o) => o.id === id);
    if (!object || object.type !== 'text') return;
    if (object.el && !object.el.editable) {
      this.notify({
        title: 'This text can be moved, recoloured or deleted, but not retyped',
        description: 'The PDF does not say which letters its font draws. Delete it and add new text instead.',
      });
      return;
    }
    this.set({ tool: 'select', sel: { page: pageId, ids: [id] }, editing: { page: pageId, id, point }, caret: null });
  }

  /** Close the text being typed, keeping what was typed. */
  finish() {
    const { editing } = this.state;
    if (!editing) return;
    const api = this.textApi;
    this.textApi = null;
    this.batch(() => {
      const { push } = this.state;
      const made = api?.result?.();
      this.set({ editing: null, caret: null, push: null });
      api?.commit?.();
      if (!made) return;
      const { page, id } = editing;
      const merge = `edit:${uid('t')}`;
      this.commitPage(
        page,
        (edits) => {
          const next = { ...edits, items: editOriginal(edits.items, made.object, made.change) };
          return push && !next.items[id]?.del ? moveObjects(next, push.objects, push.by) : next;
        },
        merge,
      );
      const boxes = { ...this.state.boxes[page], ...(made.quad && { [id]: made.quad }) };
      // `sure` when the lines on screen are the final ones. Otherwise the page has to be painted again.
      this.set({ settled: { page, id, edits: this.page(page)?.edits, sure: made.settled }, boxes: { ...this.state.boxes, [page]: boxes } });
      if (!made.settled) this.flow(page, id, merge);
      else if (push?.over) this.warnOver();
    });
  }

  /** Something was typed: from now on the typed text is shown instead of the page's own. */
  touch() {
    const { editing } = this.state;
    if (editing && !editing.touched) this.set({ editing: { ...editing, touched: true } });
  }

  warnOver() {
    this.notify({ title: 'Some content now runs off the page', description: 'Undo, or make the text smaller so everything fits.' });
  }

  roomFor(pageId, object) {
    const entry = this.page(pageId);
    const css = entry && this.css(entry, 1);
    const room = css && roomBelow(object, this.objects(pageId), css);
    return room ? { page: pageId, objects: room.objects, by: toPdf([1, 0, 0, 1, 0, room.by], css), over: room.bottom > pageSizeOf(entry, this.state.sizes)[1] } : null;
  }

  /** Show what is below the text being typed further down, as far as it has grown. */
  pushBelow(pageId, object) {
    const push = this.roomFor(pageId, object);
    const key = (p) => p && JSON.stringify([p.by.map((v) => +v.toFixed(2)), p.objects.map((o) => o.id)]);
    if (key(push) !== key(this.state.push)) this.set({ push });
  }

  /** After text changed without being typed in, slide down what it has grown over. Part of the same undo step. */
  async flow(pageId, id, merge) {
    const find = () => this.objects(pageId).find((o) => o.id === id);
    const before = find();
    if (!before?.el?.editable || !before.edit.text) return;
    const { text } = before.edit;
    const made = await this.engine.call('layout', { index: this.page(pageId).src, id: before.edit.copy || id, text }).catch(() => null);
    const object = find();
    if (!made || object?.edit.text !== text) return;
    const push = this.roomFor(pageId, { ...object, quad: moveQuad(made.quad, object.edit.m) });
    if (!push) return;
    // The change and what follows from it are undone together, however long the engine took.
    if (this.merging?.key === merge) this.merging.at = performance.now();
    const { settled } = this.state;
    this.commitPage(pageId, (edits) => moveObjects(edits, push.objects, push.by), merge);
    if (settled?.page === pageId && settled.id === id) this.set({ settled: { ...settled, edits: this.page(pageId)?.edits } });
    if (push.over) this.warnOver();
  }

  /** The same for several texts of a page, from the top down, so each moves what is below it only once. */
  async flowAll(pageId, ids, merge) {
    const entry = this.page(pageId);
    const css = entry && this.css(entry, 1);
    if (!css) return;
    const top = new Map(this.objects(pageId).map((o) => [o.id, cssBox(o, css)[1]]));
    for (const id of [...ids].sort((a, b) => top.get(a) - top.get(b))) await this.flow(pageId, id, merge);
  }

  setStyle(kind, patch) {
    const { style } = this.state;
    this.set({ style: { ...style, [kind]: { ...style[kind], ...patch } } });
  }

  // -- changing objects -------------------------------------------------------------------------

  /** Change selected objects: `original` maps an edit, `added` maps an object. */
  change(objects, { original, added }, merge) {
    const page = this.state.sel.page;
    this.commitPage(
      page,
      (edits) => {
        let { items } = edits;
        const mine = new Set(objects.filter((o) => o.added).map((o) => o.id));
        if (original) for (const o of objects) if (o.el) items = editOriginal(items, o, (edit) => original(edit, o));
        const list = added && mine.size ? edits.added.map((o) => (mine.has(o.id) ? added(o) : o)) : edits.added;
        return { items, added: list };
      },
      merge,
    );
  }

  /** Move, scale or turn the selection. `by` works in PDF space. */
  transform(by, merge) {
    this.change(this.selected(), { original: (e) => ({ ...e, m: moved(e.m, by) }), added: (o) => ({ ...o, m: mul(o.m, by) }) }, merge);
  }

  nudge(dx, dy) {
    const entry = this.page(this.state.sel.page);
    const css = entry && this.css(entry);
    const scale = this.state.zoom * PT;
    if (css) this.transform(toPdf([1, 0, 0, 1, dx * scale, dy * scale], css), `nudge:${this.state.sel.ids}`);
  }

  remove() {
    const { sel } = this.state;
    const objects = this.selected();
    if (!objects.length) return;
    this.finish();
    const mine = new Set(objects.map((o) => o.id));
    this.commitPage(sel.page, (edits) => {
      let { items } = edits;
      for (const o of objects) {
        if (o.copy) {
          items = { ...items };
          delete items[o.id];
        } else if (o.el) items = editOriginal(items, o, () => ({ del: true }));
      }
      return { items, added: edits.added.filter((o) => !mine.has(o.id)) };
    });
    this.set({ sel: { page: null, ids: [] } });
  }

  /** Put copies on a page. Original elements can only be copied within their own source page. */
  place(pageId, objects, by) {
    const ids = [];
    this.commitPage(pageId, (edits) => {
      const items = { ...edits.items };
      const added = [...edits.added];
      for (const o of objects) {
        if (o.added) {
          const id = uid('a');
          added.push({ ...o.added, id, m: mul(o.added.m, by) });
          ids.push(id);
        } else {
          const id = uid('c');
          items[id] = { ...o.edit, copy: o.edit.copy || o.id, m: moved(o.edit.m, by) };
          ids.push(id);
        }
      }
      return { items, added };
    });
    if (ids.length) this.set({ tool: 'select', sel: { page: pageId, ids } });
  }

  shift(entry, dx, dy) {
    return toPdf([1, 0, 0, 1, dx * PT * this.state.zoom, dy * PT * this.state.zoom], this.css(entry));
  }

  duplicate() {
    this.finish();
    const entry = this.page(this.state.sel.page);
    const objects = this.selected();
    if (entry && objects.length) this.place(entry.id, objects, this.shift(entry, 12, 12));
  }

  copy() {
    const entry = this.page(this.state.sel.page);
    const objects = this.selected();
    if (!entry || !objects.length) return false;
    this.clipboard = { src: entry.src, page: entry.id, objects, times: 0 };
    return true;
  }

  paste() {
    const clip = this.clipboard;
    if (!clip) return false;
    const target = this.state.pages[this.state.current];
    const same = target.src === clip.src && clip.src !== null;
    const objects = clip.objects.filter((o) => o.added || same);
    if (!objects.length) {
      this.notify({ title: 'Original page content can only be pasted on the page it came from' });
      return true;
    }
    clip.times += 1;
    const step = target.id === clip.page ? 12 * clip.times : 0;
    this.place(target.id, objects, this.shift(target, step, step));
    return true;
  }

  selectAll() {
    this.finish();
    const entry = this.state.pages[this.state.current];
    this.set({ tool: 'select' });
    this.select(entry.id, this.objects(entry.id).filter((o) => !o.background).map((o) => o.id));
  }

  /** 'front' or 'back'. Added objects always stay above the original page. */
  arrange(z) {
    const { sel } = this.state;
    const objects = this.selected();
    const mine = new Set(objects.map((o) => o.id));
    this.commitPage(sel.page, (edits) => {
      let { items } = edits;
      for (const o of objects) if (o.el) items = editOriginal(items, o, (e) => ({ ...e, z }));
      const [ours, rest] = [edits.added.filter((o) => mine.has(o.id)), edits.added.filter((o) => !mine.has(o.id))];
      return { items, added: ours.length ? (z === 'front' ? [...rest, ...ours] : [...ours, ...rest]) : edits.added };
    });
  }

  /** Line objects up with each other, or with the page when only one is selected. */
  align(how) {
    const { sel, sizes, zoom } = this.state;
    const entry = this.page(sel.page);
    const css = this.css(entry);
    const objects = this.selected();
    const [w, h] = pageSizeOf(entry, sizes);
    const boxes = new Map(objects.map((o) => [o.id, cssBox(o, css)]));
    const all = objects.length > 1 ? [...boxes.values()].reduce(unionBox, null) : [0, 0, w * zoom * PT, h * zoom * PT];
    const by = new Map();
    for (const [id, b] of boxes) {
      const dx = { left: all[0] - b[0], center: (all[0] + all[2] - b[0] - b[2]) / 2, right: all[2] - b[2] }[how] || 0;
      const dy = { top: all[1] - b[1], middle: (all[1] + all[3] - b[1] - b[3]) / 2, bottom: all[3] - b[3] }[how] || 0;
      by.set(id, toPdf([1, 0, 0, 1, dx, dy], css));
    }
    this.change(objects, { original: (e, o) => ({ ...e, m: moved(e.m, by.get(o.id)) }), added: (o) => ({ ...o, m: mul(o.m, by.get(o.id)) }) });
  }

  /** What the selected text has grown over, if anything. */
  room() {
    const { sel, editing } = this.state;
    const [object, more] = this.selected();
    if (!object || more || editing || object.type !== 'text') return null;
    return roomBelow(object, this.objects(sel.page), this.css(this.page(sel.page), 1));
  }

  /** Slide down what the selected text has grown over. */
  makeRoom() {
    const room = this.room();
    if (!room) return;
    const entry = this.page(this.state.sel.page);
    const by = toPdf([1, 0, 0, 1, 0, room.by], this.css(entry, 1));
    this.commitPage(entry.id, (edits) => moveObjects(edits, room.objects, by));
    if (room.bottom > pageSizeOf(entry, this.state.sizes)[1]) this.warnOver();
  }

  /** Where the selected object links to: an address, or '' for nowhere. Null when it cannot have a link. */
  linkOf() {
    const [o, more] = this.selected();
    if (!o || more) return null;
    if (o.added) return o.added.link || '';
    if (o.edit.link !== undefined || o.copy) return o.edit.link || '';
    const mine = new Set([o.id, ...(o.el.lines || [])]);
    return this.infoOf(this.page(this.state.sel.page))?.links?.find((l) => mine.has(l.owner))?.url || '';
  }

  /** Link the selected object to an address. An empty one removes its link. */
  setLink(link) {
    this.finish();
    this.change(this.selected(), { original: (e) => ({ ...e, link }), added: (o) => ({ ...o, link }) });
  }

  /** Put original elements back the way they were. */
  reset() {
    this.finish();
    this.change(this.selected().filter((o) => o.el), { original: (e) => (e.copy ? { copy: e.copy } : {}) });
  }

  // -- text --------------------------------------------------------------------------------------

  /** Style of an original element's first characters, in displayed points. */
  textStyle(object) {
    if (object.added) return object.added;
    const { styles } = this.infoOf(this.page(this.state.sel.page));
    const caret = this.state.editing?.id === object.id && this.state.caret;
    const run = caret || object.edit.text?.runs?.[0] || object.el.runs?.[0];
    const own = styles[run?.s] || styles[0] || {};
    const o = run?.o || {};
    const scale = meanScale(object.edit.m || IDENTITY);
    return {
      family: o.family || null,
      fontName: own.name,
      bold: o.bold ?? own.bold,
      italic: o.italic ?? own.italic,
      underline: !!o.underline,
      strike: !!o.strike,
      size: (o.size || own.size) * scale,
      color: o.color || object.edit.color || own.color || '#000000',
      align: this.textApi?.align?.() || object.edit.text?.align || object.el.align || 'left',
      opacity: object.edit.opacity ?? 1,
      scale,
    };
  }

  /** Change how selected text looks. While typing, only the marked characters change. */
  async formatText(patch) {
    const objects = this.selected().filter((o) => o.type === 'text');
    if (!objects.length) return;
    if (this.state.editing && this.textApi?.format) {
      this.textApi.format(patch);
      return;
    }
    const merge = `text:${Object.keys(patch)}:${this.state.sel.ids}`;
    const colorOnly = Object.keys(patch).join() === 'color';
    const runPatch = Object.fromEntries(Object.entries(patch).filter(([k]) => TEXT_STYLE.includes(k)));
    this.change(
      objects,
      {
        original: (edit, o) => {
          if (colorOnly) {
            const runs = edit.text?.runs.map((r) => ({ ...r, o: { ...r.o, color: undefined } }));
            return { ...edit, color: patch.color, ...(runs && { text: { ...edit.text, runs: joinRuns(runs) } }) };
          }
          if (!o.el.editable) return edit;
          const text = edit.text || { runs: o.el.runs };
          const scale = meanScale(edit.m || IDENTITY);
          const own = runPatch.size ? { ...runPatch, size: runPatch.size / scale } : runPatch;
          return {
            ...edit,
            text: {
              ...text,
              runs: Object.keys(own).length ? styleRuns(text.runs, 0, Infinity, own) : text.runs,
              ...(patch.align && { align: patch.align }),
            },
          };
        },
        added: (o) => fitText({ ...o, ...patch }),
      },
      merge,
    );
    if (objects.some((o) => o.el && !o.el.editable) && !colorOnly) {
      this.notify({ title: 'Some of this text cannot change font', description: 'Its font does not say which letters it draws.' });
    }
    const page = this.state.sel.page;
    await Promise.all(objects.filter((o) => o.added).map((o) => this.refit(page, o.id)));
    if (!colorOnly) await this.flowAll(page, objects.filter((o) => o.el).map((o) => o.id), merge);
  }

  /** Correct the size of a text box once its font has loaded. Not an undo step. */
  async refit(pageId, id) {
    const find = () => this.page(pageId)?.edits.added.find((o) => o.id === id);
    const o = find();
    if (!o || o.kind !== 'text') return;
    const face = faceName(o.family, o.bold, o.italic);
    if (!readyFace(face)) await loadFace(face).catch(() => {});
    const now = find();
    const fitted = now && fitText(now);
    if (!fitted || fitted === now) return;
    this.set({
      pages: this.state.pages.map((p) =>
        p.id === pageId ? { ...p, edits: { ...p.edits, added: p.edits.added.map((x) => (x.id === id ? fitted : x)) } } : p,
      ),
    });
  }

  /** CSS font of every style on a page, using the PDF's own fonts where the browser accepts them. */
  async loadFonts(src, styles) {
    if (!this.fonts.has(src)) this.fonts.set(src, new Map());
    const known = this.fonts.get(src);
    const missing = styles.filter((s) => !known.has(s));
    if (!missing.length) return known;
    const files = await this.engine.call('webFonts', { index: src, styles: missing }).catch(() => []);
    await Promise.all(
      files.map(async ({ s, id, file }) => {
        const family = `${id}-${this.serial}`;
        try {
          if (![...document.fonts].some((f) => f.family.replace(/"/g, '') === family)) {
            const font = new FontFace(family, file);
            await font.load();
            document.fonts.add(font);
          }
          known.set(s, `"${family}"`);
        } catch {
          // The browser rejected the embedded font. A similar one is used while typing.
        }
      }),
    );
    missing.forEach((s) => known.has(s) || known.set(s, null));
    const own = this.infoOf({ src })?.styles || [];
    await Promise.all(styles.map((s) => own[s] && loadFace(faceName(own[s].family, own[s].bold, own[s].italic)).catch(() => {})));
    return known;
  }

  cssFont(src, run) {
    const own = this.state.info[src].styles[run.s];
    const o = run.o || {};
    const restyled = o.family !== undefined || o.bold !== undefined || o.italic !== undefined;
    const embedded = !restyled && this.fonts.get(src)?.get(run.s);
    const [family, bold, italic] = [o.family || own.family, o.bold ?? own.bold, o.italic ?? own.italic];
    if (!embedded) loadFace(faceName(family, bold, italic)).catch(() => {});
    return `${embedded ? `${embedded}, ` : ''}${cssFace(family, bold, italic)}`;
  }

  // -- adding ------------------------------------------------------------------------------------

  add(pageId, object, merge) {
    const o = { id: uid('a'), opacity: 1, ...object };
    this.commitPage(pageId, (edits) => ({ ...edits, added: [...edits.added, o] }), merge);
    return o.id;
  }

  updateAdded(pageId, id, change, merge) {
    this.commitPage(pageId, (edits) => ({ ...edits, added: edits.added.map((o) => (o.id === id ? change(o) : o)) }), merge);
  }

  addText(pageId, x, y, width) {
    const { style, zoom } = this.state;
    const entry = this.page(pageId);
    const size = style.text.size;
    const scale = zoom * PT;
    const lift = width ? 0 : size * style.text.lead * scale * 0.5;
    const o = fitText({ kind: 'text', ...style.text, text: '', auto: !width, w: width ? width / scale : size, h: size * style.text.lead, m: placeBox(this.css(entry), scale, x, y - lift) });
    const id = this.add(pageId, o, 'new-text');
    this.set({ tool: 'select', sel: { page: pageId, ids: [id] }, editing: { page: pageId, id, fresh: true }, caret: null });
    this.refit(pageId, id);
  }

  pasteText(text) {
    const { style } = this.state;
    const o = fitText({ kind: 'text', ...style.text, text: text.replace(/\r\n?/g, '\n').trimEnd(), auto: text.length < 60, w: 300, h: style.text.size * style.text.lead });
    this.placeCentre(o);
    this.refit(this.state.sel.page, this.state.sel.ids[0]);
  }

  /** Turn a chosen file into an asset the engine can embed. */
  async readImage(file) {
    const isJpeg = file.type === 'image/jpeg';
    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      bitmap = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`${file.name || 'This image'} could not be read.`));
        img.src = URL.createObjectURL(file);
      });
    }
    const [w, h] = [bitmap.naturalWidth || bitmap.width, bitmap.naturalHeight || bitmap.height];
    if (!w || !h) throw new Error(`${file.name || 'This image'} has no size and cannot be placed.`);
    const shrink = Math.min(1, 4096 / Math.max(w, h));
    let blob = file;
    // Redrawing applies the camera's rotation, which PDF readers ignore.
    if (isJpeg || file.type !== 'image/png' || shrink < 1) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * shrink);
      canvas.height = Math.round(h * shrink);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      blob = await new Promise((resolve) => canvas.toBlob(resolve, isJpeg ? 'image/jpeg' : 'image/png', 0.92));
      if (!blob) throw new Error('This image is too large to place.');
    }
    return { ...(await this.addAsset(new Uint8Array(await blob.arrayBuffer()), blob.type)), w, h };
  }

  async addAsset(bytes, mime, id = uid('img')) {
    this.assets.set(id, { bytes, mime, url: URL.createObjectURL(new Blob([bytes], { type: mime })) });
    await this.engine.addAsset(id, { bytes, mime });
    return { id };
  }

  /** Place an object, sized in points, in the middle of what the user is looking at. */
  placeCentre(object, at) {
    const { pages, current, zoom, sizes } = this.state;
    const entry = (at && this.page(at.page)) || pages[current];
    const css = this.css(entry);
    if (!css) throw new Error('This page is still loading. Try again in a moment.');
    const scale = zoom * PT;
    const [pw, ph] = pageSizeOf(entry, sizes);
    const fit = Math.min(1, (pw * 0.7) / object.w, (ph * 0.7) / object.h);
    const [w, h] = [object.w * fit, object.h * fit];
    let [cx, cy] = at ? [at.x, at.y] : [(pw * scale) / 2, (ph * scale) / 2];
    const view = !at && this.scroller?.getBoundingClientRect();
    const page = this.views.get(entry.id)?.getBoundingClientRect();
    if (view && page) {
      cx = (Math.max(view.left, page.left) + Math.min(view.right, page.right)) / 2 - page.left;
      cy = (Math.max(view.top, page.top) + Math.min(view.bottom, page.bottom)) / 2 - page.top;
    }
    const keep = (v, size, max) => Math.max(0, Math.min(max * scale - size * scale, v - (size * scale) / 2));
    const id = this.add(entry.id, { ...object, w, h, m: placeBox(css, scale, keep(cx, w, pw), keep(cy, h, ph)) });
    this.set({ tool: 'select', sel: { page: entry.id, ids: [id] } });
  }

  async addImage(file, at) {
    try {
      const { id, w, h } = await this.readImage(file);
      this.placeCentre({ kind: 'image', asset: id, w: w * 0.75, h: h * 0.75 }, at);
    } catch (error) {
      this.notify({ title: 'The image was not added', description: error.message, variant: 'destructive' });
    }
  }

  /** Swap the picture of the selected image and keep its place. */
  async replaceImage(file) {
    const [object] = this.selected();
    const { page } = this.state.sel;
    if (!object) return;
    try {
      const { id, w, h } = await this.readImage(file);
      if (this.state.sel.page !== page) this.select(page, [object.id]);
      this.change([object], { original: (e) => ({ ...e, image: id }), added: (o) => ({ ...o, asset: id, h: (o.w * h) / w }) });
    } catch (error) {
      this.notify({ title: 'The image was not replaced', description: error.message, variant: 'destructive' });
    }
  }

  // -- pages -------------------------------------------------------------------------------------

  changePages(change) {
    this.finish();
    this.set({ sel: { page: null, ids: [] } });
    this.commit(change);
  }

  rotatePage(id, turn = 90) {
    this.changePages((pages) => pages.map((p) => (p.id === id ? { ...p, rotate: (p.rotate + turn + 360) % 360 } : p)));
  }

  deletePage(id) {
    if (this.state.pages.length < 2) {
      this.notify({ title: 'A PDF needs at least one page' });
      return;
    }
    this.changePages((pages) => pages.filter((p) => p.id !== id));
  }

  duplicatePage(id) {
    this.changePages((pages) => {
      const at = pages.findIndex((p) => p.id === id);
      const page = pages[at];
      const copy = { ...page, id: uid('p'), edits: { ...page.edits, added: page.edits.added.map((o) => ({ ...o, id: uid('a') })) } };
      return [...pages.slice(0, at + 1), copy, ...pages.slice(at + 1)];
    });
  }

  insertBlank(id) {
    const [width, height] = pageSizeOf(this.page(id), this.state.sizes);
    this.changePages((pages) => {
      const at = pages.findIndex((p) => p.id === id) + 1;
      return [...pages.slice(0, at), { id: uid('p'), src: null, width, height, rotate: 0, edits: emptyEdits() }, ...pages.slice(at)];
    });
  }

  movePage(id, to) {
    this.changePages((pages) => {
      const at = pages.findIndex((p) => p.id === id);
      if (at < 0 || to < 0 || to >= pages.length || at === to) return pages;
      const next = [...pages];
      next.splice(to, 0, ...next.splice(at, 1));
      return next;
    });
  }

  // -- find --------------------------------------------------------------------------------------

  matchesOn(entry, query) {
    if (entry.src !== null && !this.state.info[entry.src]) return [];
    const needle = query.toLowerCase();
    const out = [];
    for (const o of this.objects(entry.id)) {
      if (o.type !== 'text') continue;
      const { text, spots } = searchable(o.added ? o.added.text : runsText(o.edit.text?.runs || o.el.runs));
      for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length)) {
        const at = spots[i];
        out.push({ page: entry.id, id: o.id, at, length: spots[i + needle.length - 1] + 1 - at, locked: !!o.el && !o.el.editable });
      }
    }
    return out;
  }

  /** Replace matches. Returns how many were replaced. */
  replace(matches, text) {
    this.finish();
    const usable = matches.filter((m) => !m.locked);
    const byPage = new Map();
    for (const m of usable) byPage.set(m.page, [...(byPage.get(m.page) || []), m]);
    const merge = `replace:${uid('r')}`;
    this.commit((pages) =>
      pages.map((p) => {
        const mine = byPage.get(p.id);
        if (!mine) return p;
        const objects = new Map(this.objects(p.id).map((o) => [o.id, o]));
        let { items, added } = p.edits;
        for (const id of new Set(mine.map((m) => m.id))) {
          const spots = mine.filter((m) => m.id === id).sort((a, b) => b.at - a.at);
          const o = objects.get(id);
          if (!o) continue;
          if (o.added) {
            const next = spots.reduce((t, { at, length }) => t.slice(0, at) + text + t.slice(at + length), o.added.text);
            added = added.map((x) => (x.id === id ? fitText({ ...x, text: next }) : x));
          } else {
            const runs = spots.reduce((r, { at, length }) => spliceRuns(r, at, at + length, text), o.edit.text?.runs || o.el.runs);
            items = editOriginal(items, o, (edit) => ({ ...edit, text: { ...edit.text, runs } }));
          }
        }
        return { ...p, edits: { items, added } };
      }),
      merge,
    );
    this.flowPages(byPage, merge);
    return usable.length;
  }

  async flowPages(byPage, merge) {
    for (const [page, matches] of byPage) await this.flowAll(page, new Set(matches.map((m) => m.id)), merge);
  }

  // -- output --------------------------------------------------------------------------------------

  /** What is needed to rebuild this session. */
  snapshot() {
    const used = JSON.stringify(this.state.pages);
    return {
      pages: this.state.pages,
      assets: [...this.assets].filter(([id]) => used.includes(id)).map(([id, { bytes, mime }]) => ({ id, bytes, mime })),
    };
  }

  async exportBytes(onProgress) {
    this.finish();
    const { pages } = this.state;
    const bytes = await this.engine.export({ pages }, onProgress);
    return { bytes, pages };
  }

  async download() {
    if (this.state.busy) return;
    this.set({ busy: { label: 'Preparing', progress: 0 } });
    try {
      const { bytes, pages } = await this.exportBytes((progress) => this.set({ busy: { label: 'Preparing', progress } }));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.state.name.replace(/\.pdf$/i, '') || 'document'}-edited.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      this.set({ saved: pages });
      track('file_saved');
      this.notify({ title: 'Your PDF is ready', description: `${a.download} was sent to your downloads.` });
    } catch (error) {
      this.notify({ title: 'The PDF could not be created', description: `${isLoadError(error) ? describePdfError(error) : error.message} Your edits are still here.`, variant: 'destructive' });
    } finally {
      this.set({ busy: null });
    }
  }

  dispose() {
    this.engine.dispose();
    for (const { url } of this.assets.values()) URL.revokeObjectURL(url);
    for (const font of [...document.fonts]) if (font.family.replace(/"/g, '').endsWith(`-${this.serial}`) && font.family.includes('pdf-font-')) document.fonts.delete(font);
  }
}
