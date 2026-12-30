import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { faceName } from '@/lib/pdf-engine/layout';
import { IDENTITY, meanScale, mul } from '@/lib/pdf-engine/matrix';
import { cssFace, fitText, useFace } from './faces';
import { joinRuns, moveQuad, runsText, styleRuns } from './model';
import { useEditor } from './store';
import { deletion, difference, editLines, replaceText, sliceRuns } from './typing';

const cssOf = (m) => `matrix(${m.map((v) => +v.toFixed(6)).join(',')})`;

// ---------------------------------------------------------------------------------------------
// Where the caret is, as a number of characters from the start

const offsetOf = (root, node, offset) => {
  const range = document.createRange();
  range.selectNodeContents(root);
  range.setEnd(node, offset);
  return range.toString().length;
};

const readSelection = (root) => {
  const sel = window.getSelection();
  if (!sel.rangeCount || !root.contains(sel.anchorNode) || !root.contains(sel.focusNode)) return null;
  const range = sel.getRangeAt(0);
  return [offsetOf(root, range.startContainer, range.startOffset), offsetOf(root, range.endContainer, range.endOffset)];
};

/** `down`: at the end of a line that wraps, go to the start of the next one. */
const spotAt = (root, lines, text, offset, down) => {
  let at = lines.findIndex((l) => l.from <= offset && offset <= l.to);
  if (at < 0) at = lines.length - 1;
  while (lines[at + 1]?.from === offset && (down || text[offset - 1] === '\n')) at++;
  const line = root.children[at];
  if (!line) return [root, 0];
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  let left = offset - lines[at].from;
  let last = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (left <= node.data.length) return [node, left];
    left -= node.data.length;
    last = node;
  }
  return last ? [last, last.data.length] : [line, 0];
};

const caretFromPoint = (root, x, y) => {
  const at = document.caretPositionFromPoint?.(x, y);
  const range = at ? null : document.caretRangeFromPoint?.(x, y);
  const [node, offset] = at ? [at.offsetNode, at.offset] : range ? [range.startContainer, range.startOffset] : [];
  return node && root.contains(node) ? offsetOf(root, node, offset) : null;
};

const widthOf = (node) => parseFloat(getComputedStyle(node).width) || 0;

/** Keep the caret in view while typing. */
const follow = (scroller) => {
  const sel = window.getSelection();
  if (!scroller || !sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  const box = range.getClientRects()[0] || range.startContainer.parentElement?.getBoundingClientRect();
  if (!box) return;
  const view = scroller.getBoundingClientRect();
  const bottom = Math.min(view.bottom, (window.visualViewport?.height ?? Infinity) + (window.visualViewport?.offsetTop ?? 0));
  if (box.bottom > bottom - 24) scroller.scrollTop += box.bottom - bottom + 48;
  else if (box.top < view.top + 8) scroller.scrollTop -= view.top - box.top + 32;
};

/**
 * Type into the page's own text, in place. The browser only shows the text and the caret: the lines
 * come from the engine, so they break exactly where the PDF will break them. Until something changes,
 * the letters are see-through and the page itself stays visible.
 */
export function OriginalTextEditor({ entry, object, css, cover, point, touched, onLeave }) {
  const editor = useEditor();
  const root = useRef(null);
  const holder = useRef(null);
  const shell = useRef(null);
  const frame = useRef(null);
  const [ready, setReady] = useState(false);
  const { el, edit } = object;
  const info = editor.state.info[entry.src];
  const m = edit.m || IDENTITY;
  const [align, setAlign] = useState(edit.text?.align || el.align || 'left');
  /** Everything about the text being typed. It lives outside React, because it changes with every key. */
  const now = useRef(null);
  if (!now.current) {
    const runs = joinRuns(edit.text?.runs || el.runs);
    now.current = { first: runs, runs, align, lines: [], sel: [0, 0], past: [], future: [], waiting: [], ready: false, composing: false, layout: null };
  }
  const seen = useRef(false);
  seen.current = touched;

  const local = mul(mul(el.basis, m), css);
  const k = meanScale(local);
  const place = mul([1 / k, 0, 0, -1 / k, 0, 0], local);
  const wraps = !!el.para || !!edit.text?.width;
  const width = (edit.text?.width ? edit.text.width / el.unit : el.local[2] - el.local[0]) * k;
  const kNow = useRef(k);
  kNow.current = k;

  const styleOf = (run) => {
    const own = info.styles[run.s] || info.styles[0];
    const o = run.o || {};
    const bold = o.bold ?? own.bold;
    const italic = o.italic ?? own.italic;
    const embedded = o.family === undefined && o.bold === undefined && o.italic === undefined && editor.fonts.get(entry.src)?.get(run.s);
    const line = [o.underline && 'underline', o.strike && 'line-through'].filter(Boolean).join(' ');
    return {
      fontFamily: editor.cssFont(entry.src, run),
      // An embedded font is already bold or italic. Asking again would make the browser slant it twice.
      fontWeight: embedded ? 'normal' : bold ? 'bold' : 'normal',
      fontStyle: embedded ? 'normal' : italic ? 'italic' : 'normal',
      fontSize: `${((o.size || own.size) / el.unit) * kNow.current}px`,
      color: o.color || edit.color || own.color || '#000',
      textDecoration: line || 'none',
      // The line height comes from the block alone, so mixed sizes do not push lines apart.
      lineHeight: '0',
    };
  };

  /** Show the text in its lines, each as wide as the engine makes it. */
  const draw = () => {
    const t = now.current;
    const scale = kNow.current;
    const lead = (t.lead || el.lead || el.size * 1.2) * scale;
    const spaced = [];
    const nodes = t.lines.map((line) => {
      const node = document.createElement('div');
      node.dataset.line = '';
      Object.assign(node.style, { height: `${lead}px`, lineHeight: `${lead}px`, marginLeft: `${((line.x ?? el.local[0]) - el.local[0]) * scale}px`, width: 'max-content', whiteSpace: 'pre' });
      if (line.hyphen) node.className = "after:content-['-']";
      const runs = sliceRuns(t.runs, line.from, line.to);
      const gaps = line.stale ? null : line.gaps;
      const uneven = gaps?.length > 1 && Math.max(...gaps) - Math.min(...gaps) > el.size * 0.12;
      let gap = 0;
      for (const run of runs) {
        const span = document.createElement('span');
        Object.assign(span.style, styleOf(run));
        if (uneven && run.t.includes(' ')) {
          for (const part of run.t.split(/( )/)) {
            if (part !== ' ') {
              if (part) span.append(part);
              continue;
            }
            const space = document.createElement('span');
            space.textContent = ' ';
            space.style.display = 'inline-block';
            space.style.width = `${gaps[gap++] * scale}px`;
            span.append(space);
          }
        } else span.textContent = run.t;
        node.append(span);
      }
      if (!runs.length || runsText(runs) === '\n') node.append(Object.assign(document.createElement('br'), { className: 'pad' }));
      if (line.stale) Object.assign(node.style, line.spacing);
      else if (gaps && runs.length) spaced.push([node, line, uneven]);
      return node;
    });
    root.current.replaceChildren(...nodes);
    if (t.track) for (const [node] of spaced) node.style.letterSpacing = `${t.track * scale}px`;
    const drawn = spaced.map(([node]) => widthOf(node));
    spaced.forEach(([node, line, uneven], i) => {
      const { gaps } = line;
      const text = runsText(sliceRuns(t.runs, line.from, line.to));
      const trailing = text.length - text.trimEnd().length - (text.endsWith('\n') ? 1 : 0);
      const target = (line.width + gaps.slice(gaps.length - Math.max(0, trailing)).reduce((n, g) => n + g, 0)) * scale;
      const off = target - drawn[i];
      const each = gaps.length ? off / gaps.length : 0;
      const spacing = {};
      if (!uneven && gaps.length && each > -el.size * scale * 0.12) spacing.wordSpacing = `${each.toFixed(3)}px`;
      else {
        const letters = Math.max(1, text.length);
        const by = Math.max(-0.12, Math.min(0.12, off / letters / (el.size * scale))) * el.size * scale;
        spacing.letterSpacing = `${(by + (t.track || 0) * scale).toFixed(3)}px`;
      }
      line.spacing = spacing;
      Object.assign(node.style, spacing);
    });
    settle();
  };

  /** Put the first baseline where the PDF has it, and the outline around the lines. */
  const settle = () => {
    const first = root.current?.querySelector('[data-line] span') || root.current?.firstElementChild;
    if (!first) return;
    const probe = document.createElement('span');
    probe.style.cssText = 'display:inline-block;width:0;height:0';
    first.prepend(probe);
    const base = probe.offsetTop + probe.offsetHeight;
    probe.remove();
    holder.current.style.top = `${-base}px`;
    const scale = kNow.current;
    const below = (el.para ? el.size * 0.22 : -el.local[1]) + (now.current.lines.length - 1) * (now.current.lead || el.lead || el.size * 1.2);
    Object.assign(frame.current.style, { top: `${-el.local[3] * scale}px`, height: `${(el.local[3] + below) * scale}px`, width: `${root.current.offsetWidth}px` });
  };

  const select = ([a, b], down) => {
    const t = now.current;
    const text = runsText(t.runs);
    t.sel = [a, b];
    const range = document.createRange();
    range.setStart(...spotAt(root.current, t.lines, text, a, down));
    range.setEnd(...spotAt(root.current, t.lines, text, b, a === b && down));
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  };

  /** Tell the interface which style is at the caret. */
  const note = () => {
    const at = root.current && readSelection(root.current);
    if (!at) return;
    now.current.sel = at;
    let left = at[0] === at[1] ? Math.max(1, at[0]) : at[0] + 1;
    const run = now.current.runs.find((r) => (left -= r.t.length) <= 0);
    const caret = run && { s: run.s, o: run.o || {} };
    if (caret && JSON.stringify(caret) !== JSON.stringify(editor.state.caret)) editor.set({ caret });
  };

  /** Ask the engine where the lines go now, one question at a time. */
  const measure = async () => {
    const t = now.current;
    if (t.busy) {
      t.again = true;
      return;
    }
    t.busy = true;
    try {
      do {
        t.again = false;
        const made = await editor.engine.call('layout', { index: entry.src, id: edit.copy || object.id, text: { ...edit.text, runs: t.runs, align: t.align } }).catch(() => null);
        if (!t.live) return;
        if (made && !t.again) arrange(made);
      } while (t.again);
    } finally {
      t.busy = false;
    }
  };

  const arrange = (made) => {
    const t = now.current;
    t.layout = made;
    t.lead = made.lead;
    t.track = made.track;
    t.lines = made.lines;
    if (!t.ready) return;
    if (seen.current) editor.pushBelow(entry.id, { ...object, edit: { ...edit, text: { ...edit.text, runs: t.runs } }, quad: moveQuad(made.quad, edit.m) });
    // Changing the text under an input method would end the word it is composing.
    if (t.composing) return;
    const focused = document.activeElement === root.current;
    const at = (focused && readSelection(root.current)) || t.sel;
    draw();
    if (focused) {
      select(at);
      follow(editor.scroller);
    }
  };

  const touch = () => {
    if (!editor.state.editing?.touched) editor.touch();
  };

  const remember = (kind) => {
    const t = now.current;
    const at = performance.now();
    if (!(kind && t.kind === kind && at - t.at < 800)) t.past.push({ runs: t.runs, lines: t.lines, sel: t.sel });
    [t.kind, t.at] = [kind, at];
    t.future = [];
  };

  /** Replace characters a..b, show it, and ask for the new lines. */
  const change = (a, b, typed, { down, kind } = {}) => {
    const t = now.current;
    const plain = runsText(t.first).includes('\u00a0') ? typed : typed.replace(/\u00a0/g, ' ');
    remember(kind);
    t.lines = editLines(t.lines, a, b, plain);
    t.runs = replaceText(t.runs, a, b, plain, { s: t.first[0]?.s || 0 });
    touch();
    draw();
    select([a + plain.length, a + plain.length], down);
    follow(editor.scroller);
    note();
    measure();
  };

  const step = (from, to) => {
    const t = now.current;
    const last = t[from].pop();
    if (!last) return false;
    t[to].push({ runs: t.runs, lines: t.lines, sel: t.sel });
    t.runs = last.runs;
    t.lines = last.lines;
    t.kind = null;
    touch();
    draw();
    select(last.sel);
    note();
    measure();
    return true;
  };

  /** Read what the browser or an input method typed by itself. */
  const readBack = (removed) => {
    const t = now.current;
    const text = root.current.textContent;
    const before = runsText(t.runs);
    const sel = readSelection(root.current);
    const found = difference(before, text, sel ? sel[0] : undefined);
    if (found) {
      const [a, b, typed] = found;
      t.lines = editLines(t.lines, a, b, typed);
      t.runs = replaceText(t.runs, a, b, typed, { s: t.first[0]?.s || 0 });
      if (sel) t.sel = sel;
    } else if (removed && sel && sel[0] === sel[1] && !t.composing) {
      // The browser joined two of our lines instead of deleting a character.
      const [a, b] = deletion(removed, before, sel[0], t.lines);
      if (b > a) change(a, b, '');
    }
    return !!found;
  };

  const onBeforeInput = (e) => {
    const t = now.current;
    if (!t.ready) {
      e.preventDefault();
      if (/^insertText$/.test(e.inputType) && e.data) t.waiting.push((typeof t.waiting.at(-1) === 'string' ? t.waiting.pop() : '') + e.data);
      return;
    }
    if (t.composing || e.inputType === 'insertCompositionText' || !e.cancelable) return;
    e.preventDefault();
    const type = e.inputType;
    const own = e.getTargetRanges?.()[0];
    const spot = () => readSelection(root.current) || t.sel;
    const ranged = /Replacement|Drop/.test(type) && own && root.current.contains(own.startContainer);
    const [a, b] = ranged ? [offsetOf(root.current, own.startContainer, own.startOffset), offsetOf(root.current, own.endContainer, own.endOffset)] : spot();
    t.sel = [a, b];
    if (type.startsWith('insert')) {
      const typed = /LineBreak|Paragraph/.test(type) ? '\n' : (e.data ?? e.dataTransfer?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, ' ');
      if (typed) change(a, b, typed, { kind: typed.length === 1 && a === b && /\S/.test(typed) && 'type' });
    } else if (type.startsWith('delete')) {
      const text = runsText(t.runs);
      const down = a === b && t.lines.some((l) => l.from === a) && !t.lines.some((l) => l.from < a && a < l.to);
      const [from, to] = a === b ? deletion(type, text, a, t.lines) : [a, b];
      if (to > from) change(from, to, '', { down: down && /Forward/.test(type), kind: a === b && 'delete' });
    }
  };

  const onInput = (e) => {
    if (!now.current.ready) return;
    if (!now.current.composing) remember('type');
    readBack(/^delete/.test(e.inputType || '') && e.inputType);
    touch();
    if (!now.current.composing) {
      const { sel } = now.current;
      draw();
      select(sel);
      measure();
    }
  };

  const onKeyDown = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    const back = key === 'z' && !e.shiftKey;
    if (!back && key !== 'y' && !(key === 'z' && e.shiftKey)) return;
    e.preventDefault();
    e.stopPropagation();
    // With nothing left to undo in this text, undo what was done before it.
    if (!(back ? step('past', 'future') : step('future', 'past')) && back && !now.current.past.length) editor.undo();
  };

  useLayoutEffect(() => {
    const t = now.current;
    t.live = true;
    const node = shell.current;
    const box = root.current;
    const styles = [...new Set(t.runs.map((r) => r.s))];
    box.focus({ preventScroll: true });

    const format = (patch) => {
      if (!t.ready) {
        t.waiting.push(patch);
        return;
      }
      const { align: to, ...rest } = patch;
      remember();
      if (to) {
        t.align = to;
        setAlign(to);
      }
      if (Object.keys(rest).length) {
        const [a, b] = t.sel;
        const own = rest.size ? { ...rest, size: rest.size / meanScale(m) } : rest;
        t.runs = a === b ? styleRuns(t.runs, 0, runsText(t.runs).length, own) : styleRuns(t.runs, a, b, own);
        t.lines = t.lines.map((l) => ({ ...l, stale: true }));
      }
      touch();
      draw();
      if (document.activeElement === box || !document.activeElement?.matches?.('input')) box.focus({ preventScroll: true });
      if (document.activeElement === box) select(t.sel);
      note();
      measure();
      editor.set({});
    };

    const begin = () => {
      if (!t.live || !root.current) return;
      if (!t.lines.length) {
        // The engine gave no lines. Keep the text on one line per paragraph rather than losing it.
        t.lines = editLines([{ from: 0, to: 0, x: el.local[0], stale: true }], 0, 0, runsText(t.runs));
      }
      t.ready = true;
      draw();
      setReady(true);
      if (document.activeElement !== box) box.focus({ preventScroll: true });
      const at = point ? caretFromPoint(box, point[0], point[1]) : null;
      const end = runsText(t.runs).length;
      select(at === null ? (point ? [end, end] : [0, end]) : [at, at]);
      note();
      // What was typed or pressed before the text was ready, in its order.
      for (const next of t.waiting.splice(0)) {
        if (typeof next === 'string') change(...t.sel, next);
        else format(next);
      }
    };
    Promise.allSettled([editor.loadFonts(entry.src, styles), measure()]).then(begin);

    const start = () => {
      if (!t.ready) return;
      remember();
      t.composing = true;
    };
    const stop = () => {
      if (!t.composing) return;
      readBack();
      t.composing = false;
      const { sel } = t;
      draw();
      select(sel);
      note();
      measure();
    };
    const on = { beforeinput: onBeforeInput, input: onInput, keydown: onKeyDown, compositionstart: start, compositionend: stop };
    for (const [name, work] of Object.entries(on)) box.addEventListener(name, work);
    document.addEventListener('selectionchange', note);

    editor.textApi = {
      align: () => t.align,
      format,
      /** The finished edit, or null when nothing changed. */
      result: () => {
        // Until the box has been filled there is nothing in it to save.
        if (!t.ready) return null;
        if (t.composing) readBack();
        const runs = joinRuns(t.runs).map((r) => ({ ...r }));
        const last = runs[runs.length - 1];
        if (last) last.t = last.t.replace(/\n+$/, '');
        const before = edit.text?.align || el.align || 'left';
        if (JSON.stringify(joinRuns(runs)) === JSON.stringify(t.first) && t.align === before) return null;
        return {
          object,
          settled: !t.busy,
          quad: t.layout?.quad,
          change: (e) => (runsText(runs).trim() ? { ...e, text: { ...e.text, runs: joinRuns(runs), ...((t.align !== before || e.text?.align) && { align: t.align }) } } : { del: true }),
        };
      },
    };
    return () => {
      t.live = false;
      for (const [name, work] of Object.entries(on)) box.removeEventListener(name, work);
      document.removeEventListener('selectionchange', note);
      const copy = seen.current && t.ready ? node.cloneNode(true) : null;
      copy?.querySelector('[contenteditable]').removeAttribute('contenteditable');
      copy?.querySelector('[data-frame]').remove();
      onLeave(copy);
    };
    // The editor is created once per edit; later props only move it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Zooming changes the pixel size of every span.
  useLayoutEffect(() => {
    if (!ready || now.current.composing) return;
    const focused = document.activeElement === root.current;
    draw();
    if (focused) select(now.current.sel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k]);

  const strut = useMemo(() => editor.cssFont(entry.src, now.current.first[0] || { s: 0 }), [editor, entry.src]);

  return (
    <div ref={shell} className="absolute left-0 top-0" style={{ transform: cssOf(place), transformOrigin: '0 0' }} data-text-editor>
      <div ref={frame} data-frame className="pointer-events-none absolute outline outline-[1.5px] outline-offset-2 outline-[#2f7bff]" style={{ left: el.local[0] * k }} />
      <div ref={holder} className="absolute" style={{ left: el.local[0] * k }}>
        <div
          ref={root}
          contentEditable="plaintext-only"
          suppressContentEditableWarning
          role="textbox"
          aria-label="Edit text"
          aria-multiline="true"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className="relative cursor-text outline-none selection:bg-[rgba(47,123,255,0.3)]"
          style={{
            width: wraps ? width : 'max-content',
            minWidth: wraps ? undefined : Math.max(8, align === 'left' ? 8 : width),
            whiteSpace: 'pre',
            fontSize: el.size * k,
            fontFamily: strut,
            WebkitTextSizeAdjust: 'none',
            textSizeAdjust: 'none',
            background: (touched && cover) || 'transparent',
            color: '#000',
            WebkitTextFillColor: touched ? undefined : 'transparent',
            caretColor: '#2f7bff',
            fontKerning: 'none',
            fontVariantLigatures: 'none',
            userSelect: 'text',
            WebkitUserSelect: 'text',
            opacity: ready ? 1 : 0,
            touchAction: 'auto',
          }}
        />
      </div>
    </div>
  );
}

/** Type into a text box the user added. */
export function AddedTextEditor({ entry, object, css, fresh }) {
  const editor = useEditor();
  const ref = useRef(null);
  const o = object.added;
  useFace(faceName(o.family, o.bold, o.italic));
  const place = mul(o.m, css);
  const k = meanScale(place);
  const latest = useRef(o.text);
  latest.current = o.text;

  useLayoutEffect(() => {
    const node = ref.current;
    node.focus({ preventScroll: true });
    if (fresh) node.setSelectionRange(o.text.length, o.text.length);
    else node.select();
    const { id } = o;
    editor.textApi = {
      commit: () => {
        if (latest.current.trim()) return;
        // An empty box leaves nothing behind, not even an undo step when it was never used.
        if (fresh && editor.merging?.key === 'new-text' && editor.state.past.length) {
          const { past } = editor.state;
          editor.merging = null;
          editor.set({ pages: past[past.length - 1], past: past.slice(0, -1), sel: { page: null, ids: [] } });
        } else {
          editor.commitPage(entry.id, (edits) => ({ ...edits, added: edits.added.filter((x) => x.id !== id) }), `type:${id}`);
          editor.set({ sel: { page: null, ids: [] } });
        }
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="absolute left-0 top-0" style={{ transform: cssOf(mul([1 / k, 0, 0, 1 / k, 0, 0], place)), transformOrigin: '0 0' }} data-text-editor>
      <textarea
        ref={ref}
        value={o.text}
        placeholder={o.auto ? 'Type here' : ''}
        spellCheck={false}
        aria-label="Text"
        wrap={o.auto ? 'off' : 'soft'}
        onChange={(e) => {
          const text = e.target.value;
          editor.updateAdded(entry.id, o.id, (x) => fitText({ ...x, text }), fresh && editor.merging?.key === 'new-text' ? 'new-text' : `type:${o.id}`);
        }}
        className="absolute left-0 top-0 block resize-none overflow-hidden border-0 p-0 outline outline-2 outline-offset-2 outline-[#2f7bff] placeholder:text-slate-400"
        style={{
          width: o.auto ? Math.max(o.w * k + o.size * k * 0.6, o.text ? 0 : o.size * k * 5) : o.w * k,
          height: Math.max(o.h * k, o.size * o.lead * k),
          font: `${o.size * k}px ${cssFace(o.family, o.bold, o.italic)}`,
          lineHeight: `${o.size * o.lead * k}px`,
          color: o.color,
          background: o.fill || 'transparent',
          textAlign: o.auto ? 'left' : o.align,
          textDecoration: [o.underline && 'underline', o.strike && 'line-through'].filter(Boolean).join(' ') || 'none',
          fontKerning: 'none',
          fontVariantLigatures: 'none',
          whiteSpace: o.auto ? 'pre' : 'pre-wrap',
          WebkitTextSizeAdjust: 'none',
          textSizeAdjust: 'none',
          userSelect: 'text',
          WebkitUserSelect: 'text',
          touchAction: 'auto',
        }}
      />
    </div>
  );
}
