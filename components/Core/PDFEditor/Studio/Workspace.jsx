import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  ChevronDown,
  ChevronUp,
  Circle,
  Ellipsis,
  Eraser,
  Files,
  Hand,
  Highlighter,
  ImagePlus,
  Maximize,
  MousePointer2,
  MoveHorizontal,
  MoveUpRight,
  PenLine,
  Redo2,
  Search,
  Shapes,
  Signature,
  Slash,
  Square,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/Core/Kit';
import { cn } from '@/lib/utils';
import { MAX_ZOOM, MIN_ZOOM, PT } from './editor';
import FindBar from './FindBar';
import { cssBox, pageSizeOf } from './model';
import PagePanel from './PagePanel';
import PageView from './PageView';
import PropertyBar from './PropertyBar';
import SignatureDialog from './SignatureDialog';
import { track } from './Selection';
import { useEditor, useEditorState } from './store';
import { Dialog, Divider, IconButton, MenuItem, Popover, chooseFile, floating, surface } from './ui';

const TOOL_GROUPS = [
  [
    { id: 'select', icon: MousePointer2, label: 'Select', key: 'v' },
    { id: 'hand', icon: Hand, label: 'Pan', key: 'h', desktop: true },
  ],
  [
    { id: 'text', icon: Type, label: 'Text', key: 't' },
    { id: 'image', icon: ImagePlus, label: 'Image', key: 'i' },
    { id: 'sign', icon: Signature, label: 'Sign', key: 's' },
  ],
  [
    { id: 'draw', icon: PenLine, label: 'Draw', key: 'd' },
    { id: 'highlight', icon: Highlighter, label: 'Highlight', key: 'm' },
    { id: 'whiteout', icon: Eraser, label: 'Cover', key: 'w' },
  ],
  [
    { id: 'rect', icon: Square, label: 'Rectangle', key: 'r' },
    { id: 'ellipse', icon: Circle, label: 'Ellipse', key: 'o' },
    { id: 'line', icon: Slash, label: 'Line', key: 'l' },
    { id: 'arrow', icon: MoveUpRight, label: 'Arrow', key: 'a' },
  ],
];
const TOOLS = TOOL_GROUPS.flat();
/** On a wide screen the shapes share one button, which leaves room between the tools. */
const RAIL = TOOL_GROUPS.slice(0, -1);
const SHAPES = TOOL_GROUPS.at(-1);
const RAIL_BUTTON = 'h-[clamp(48px,7.4dvh,64px)] w-full gap-2';
const RAIL_LINE = 'mt-[clamp(6px,1.4dvh,12px)] border-t border-[rgba(122,146,236,0.2)] pt-[clamp(6px,1.4dvh,12px)]';
const TOUCH_TOOLS = TOOLS.filter((t) => !t.desktop);
/** On a phone these are always in reach. The rest are one tap away. */
const QUICK = ['select', 'text', 'sign', 'draw', 'image'].map((id) => TOOLS.find((t) => t.id === id));
const REST = TOUCH_TOOLS.filter((t) => !QUICK.includes(t));

const layoutPages = (pages, sizes, zoom, viewWidth) => {
  const pad = viewWidth < 640 ? 10 : 32;
  const gap = viewWidth < 640 ? 12 : 22;
  const boxes = pages.map((p) => pageSizeOf(p, sizes).map((v) => v * zoom * PT));
  const width = Math.max(viewWidth, ...boxes.map(([w]) => w + pad * 2));
  let top = pad;
  const spots = boxes.map(([w, h]) => {
    const spot = { top, left: Math.round((width - w) / 2), width: w, height: h };
    top += h + gap;
    return spot;
  });
  // Room at the end, so the last lines can be scrolled clear of the bars.
  return { spots, width, height: top - gap + Math.max(pad, 90) };
};

const useWindowSize = () => {
  const [size, setSize] = useState(() => [window.innerWidth, window.innerHeight]);
  useEffect(() => {
    const update = () => setSize([window.innerWidth, window.innerHeight]);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return size;
};

function ToolButton({ tool: { icon: Icon, label, key }, active, onClick, bare, className, ...rest }) {
  return (
    <button
      type="button"
      title={key ? `${label} (${key.toUpperCase()})` : label}
      aria-label={bare ? label : undefined}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex shrink-0 flex-col items-center justify-center gap-[5px] rounded-xl text-[13px] font-medium leading-none transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-p1',
        active ? 'g4 text-white brightness-110 shadow-[inset_0_1px_0_rgba(196,203,245,0.35)]' : 'text-p5/80 hover:bg-[#121b45] hover:text-white',
        className,
      )}
      {...rest}
    >
      <Icon size={17} strokeWidth={2.2} aria-hidden className={cn(active && 'text-p1')} />
      {!bare && label}
    </button>
  );
}

export default function Workspace({ onClose, onReplaceFile, sign = false }) {
  const editor = useEditor();
  const scroller = useRef(null);
  const shell = useRef(null);
  const anchor = useRef(null);
  // How the zoom follows the window: 'start' (page width, at most 100%), 'width', or null once the user has zoomed.
  const fitted = useRef('start');
  const [windowWidth, windowHeight] = useWindowSize();
  const narrow = windowWidth < 1024;
  const phone = windowWidth < 640;
  // A phone on its side: height is scarce, so the tools stand next to the page.
  const sideways = narrow && windowHeight < 500 && windowWidth > windowHeight;
  const [keyboard, setKeyboard] = useState(false);
  const [view, setView] = useState({ width: 0, height: 0, top: 0 });
  const [panel, setPanel] = useState(() => window.innerWidth >= 1280);
  const [finding, setFinding] = useState(false);
  const [signing, setSigning] = useState(sign);
  const [leaving, setLeaving] = useState(false);
  const { pages, sizes, zoom, tool, name, busy, canUndo, canRedo, current, editing, changed } = useEditorState((s) => ({
    pages: s.pages,
    sizes: s.sizes,
    zoom: s.zoom,
    tool: s.tool,
    name: s.name,
    busy: s.busy,
    canUndo: s.past.length > 0,
    canRedo: s.future.length > 0,
    current: s.current,
    editing: !!s.editing,
    changed: s.pages !== s.saved,
  }));

  const layout = useMemo(() => layoutPages(pages, sizes, zoom, view.width || 800), [pages, sizes, zoom, view.width]);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  // -- zoom ----------------------------------------------------------------------------------

  const setZoom = useCallback(
    (next, at) => {
      const node = scroller.current;
      const old = layoutRef.current;
      const value = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next));
      if (!node || Math.abs(value - editor.state.zoom) < 1e-4) return;
      const r = node.getBoundingClientRect();
      const [px, py] = at ? [at[0] - r.left, at[1] - r.top] : [r.width / 2, r.height / 2];
      const [x, y] = [node.scrollLeft + px, node.scrollTop + py];
      let i = old.spots.findIndex((s) => y < s.top + s.height + 11);
      if (i < 0) i = old.spots.length - 1;
      const s = old.spots[i];
      anchor.current = { i, fx: (x - s.left) / s.width, fy: (y - s.top) / s.height, px, py };
      editor.set({ zoom: value });
    },
    [editor],
  );

  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    const s = a && layout.spots[a.i];
    if (!s) return;
    scroller.current.scrollLeft = s.left + a.fx * s.width - a.px;
    scroller.current.scrollTop = s.top + a.fy * s.height - a.py;
  }, [layout]);

  // Pages are drawn at the final zoom once it stops changing. Until then the browser scales them.
  useEffect(() => {
    const timer = setTimeout(() => editor.state.sharp !== zoom && editor.set({ sharp: zoom }), 140);
    return () => clearTimeout(timer);
  }, [editor, zoom]);

  const fit = useCallback(
    (how) => {
      const whole = how === 'page';
      const node = scroller.current;
      if (!node?.clientWidth) return;
      const { pages: all, sizes: known, current: at } = editor.state;
      const pad = node.clientWidth < 640 ? 10 : 32;
      const [w, h] = whole ? pageSizeOf(all[at], known) : [Math.max(...all.map((p) => pageSizeOf(p, known)[0])), 0];
      const byWidth = (node.clientWidth - pad * 2) / (w * PT);
      const next = whole ? Math.min(byWidth, (node.clientHeight - pad * 2) / (h * PT)) : how === 'width' || node.clientWidth < 1024 ? byWidth : Math.min(byWidth, 1);
      fitted.current = whole ? null : how;
      setZoom(next);
    },
    [editor, setZoom],
  );

  const zoomBy = useCallback(
    (f, at) => {
      fitted.current = null;
      setZoom(editor.state.zoom * f, at);
    },
    [editor, setZoom],
  );

  // Bars and the on-screen keyboard take room at the bottom. Keep the selection above them.
  const uncover = useCallback(
    (lost) => {
      const node = scroller.current;
      const [object] = editor.selected();
      const entry = object && editor.page(editor.state.sel.page);
      const css = entry && editor.css(entry);
      const spot = css && layoutRef.current.spots[editor.index(entry.id)];
      if (!spot) return;
      const box = cssBox(object, css);
      const [top, bottom] = [spot.top + box[1] - node.scrollTop, spot.top + box[3] - node.scrollTop];
      const hidden = Math.min(lost, bottom + 24 - node.clientHeight, top - 16);
      if (hidden > 0) node.scrollTop += hidden;
    },
    [editor],
  );

  useLayoutEffect(() => {
    const node = scroller.current;
    editor.scroller = node;
    let height = node.clientHeight;
    const measure = () => {
      const lost = height - node.clientHeight;
      height = node.clientHeight;
      setView((v) => ({ ...v, width: node.clientWidth, height }));
      if (lost > 0) uncover(lost);
      if (fitted.current && !editor.state.editing) fit(fitted.current);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [editor, fit, uncover]);

  // Turning or removing a page can change the widest page.
  const widest = Math.max(...pages.map((p) => pageSizeOf(p, sizes)[0]));
  useLayoutEffect(() => {
    if (fitted.current) fit(fitted.current);
  }, [widest, fit]);

  // -- scrolling -----------------------------------------------------------------------------

  const settle = useRef(0);
  const onScroll = () => {
    const node = scroller.current;
    const { spots } = layoutRef.current;
    const top = node.scrollTop;
    setView((v) => (Math.abs(v.top - top) > 80 ? { ...v, top } : v));
    const middle = top + node.clientHeight * 0.4;
    let i = spots.findIndex((s) => middle < s.top + s.height + 11);
    if (i < 0) i = spots.length - 1;
    if (i !== editor.state.current && !editor.state.live) editor.set({ current: i });
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      setView((v) => ({ ...v, top: node.scrollTop }));
      editor.set({ tick: (editor.state.tick || 0) + 1 });
    }, 120);
  };
  useEffect(() => () => clearTimeout(settle.current), []);

  const goTo = useCallback((i) => {
    const s = layoutRef.current.spots[i];
    if (s) scroller.current?.scrollTo({ top: s.top - 12 });
  }, []);

  const reveal = useCallback(
    (pageId, id) => {
      const i = editor.index(pageId);
      const spot = layoutRef.current.spots[i];
      const css = spot && editor.css(editor.page(pageId));
      const object = css && editor.objects(pageId).find((o) => o.id === id);
      if (!object) return goTo(i);
      const box = cssBox(object, css);
      const node = scroller.current;
      node.scrollTo({ top: spot.top + box[1] - node.clientHeight * 0.4, left: spot.left + box[0] - node.clientWidth * 0.3 });
      return undefined;
    },
    [editor, goTo],
  );

  const margin = view.height * 0.75;
  const shown = pages
    .map((entry, i) => ({ entry, i, spot: layout.spots[i] }))
    .filter(({ i, spot }) => (spot.top < view.top + view.height + margin && spot.top + spot.height > view.top - margin) || i === current);

  // -- touch and wheel -----------------------------------------------------------------------

  useEffect(() => {
    const node = scroller.current;
    const wheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomBy(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.008), [e.clientX, e.clientY]);
    };
    let pinch = null;
    const spread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e) => {
      if (e.touches.length === 2) pinch = { d: spread(e.touches), zoom: editor.state.zoom };
    };
    const move = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      fitted.current = null;
      const [a, b] = e.touches;
      setZoom((pinch.zoom * spread(e.touches)) / pinch.d, [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2]);
    };
    const stop = (e) => {
      if (e.touches.length < 2) pinch = null;
    };
    node.addEventListener('wheel', wheel, { passive: false });
    node.addEventListener('touchstart', start, { passive: true });
    node.addEventListener('touchmove', move, { passive: false });
    node.addEventListener('touchend', stop);
    node.addEventListener('touchcancel', stop);
    return () => {
      node.removeEventListener('wheel', wheel);
      node.removeEventListener('touchstart', start);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('touchend', stop);
      node.removeEventListener('touchcancel', stop);
    };
  }, [editor, setZoom, zoomBy]);

  const pan = (event) => {
    if (event.pointerType !== 'mouse' || !(event.button === 1 || (tool === 'hand' && event.button === 0))) return;
    event.preventDefault();
    const node = scroller.current;
    const from = [event.clientX, event.clientY, node.scrollLeft, node.scrollTop];
    track(event, {
      move: (e) => {
        node.scrollLeft = from[2] - (e.clientX - from[0]);
        node.scrollTop = from[3] - (e.clientY - from[1]);
      },
      end: () => {},
    });
  };

  // The on-screen keyboard covers the bottom of the window on phones. Stay inside what is visible.
  useEffect(() => {
    const port = window.visualViewport;
    if (!port) return undefined;
    const place = () => {
      const node = shell.current;
      if (!node || port.scale > 1.01) return;
      const covered = window.innerHeight - port.height > 60;
      node.style.height = covered ? `${port.height}px` : '';
      node.style.top = covered ? `${port.offsetTop}px` : '';
      setKeyboard(covered);
    };
    port.addEventListener('resize', place);
    port.addEventListener('scroll', place);
    return () => {
      port.removeEventListener('resize', place);
      port.removeEventListener('scroll', place);
    };
  }, []);

  useEffect(() => {
    if (narrow) setPanel(false);
  }, [narrow]);

  // -- commands ------------------------------------------------------------------------------

  const choose = useCallback(
    (id) => {
      if (id === 'image') chooseFile('image/*', (file) => editor.addImage(file));
      else if (id === 'sign') setSigning(true);
      else editor.setTool(id);
    },
    [editor],
  );

  const leave = useCallback(() => {
    editor.finish();
    if (editor.changed) setLeaving(true);
    else onClose();
  }, [editor, onClose]);

  useEffect(() => {
    const down = (e) => {
      if (document.querySelector('[role="dialog"]')) return;
      const { target } = e;
      const mod = e.ctrlKey || e.metaKey;
      const typing = target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
      const key = e.key.toLowerCase();
      const run = (work) => {
        e.preventDefault();
        work();
      };
      if (mod && key === 's') return run(() => editor.download());
      if (mod && key === 'f') return run(() => setFinding(true));
      if (mod && (key === '=' || key === '+')) return run(() => zoomBy(1.2));
      if (mod && key === '-') return run(() => zoomBy(1 / 1.2));
      if (mod && key === '0') return run(() => fit('start'));
      if (typing) {
        const inPage = target.closest?.('[data-text-editor]');
        if (!inPage) return undefined;
        if (key === 'escape' || (mod && key === 'enter')) return run(() => editor.finish());
        const style = mod && { b: 'bold', i: 'italic', u: 'underline' }[key];
        const [object] = editor.selected();
        if (style && object) return run(() => editor.formatText({ [style]: !editor.textStyle(object)[style] }));
        return undefined;
      }
      const picked = editor.state.sel.ids.length > 0;
      if (mod && key === 'z') return run(() => (e.shiftKey ? editor.redo() : editor.undo()));
      if (mod && key === 'y') return run(() => editor.redo());
      if (mod && key === 'a') return run(() => editor.selectAll());
      if (mod && key === 'd') return run(() => editor.duplicate());
      const style = mod && picked && { b: 'bold', i: 'italic', u: 'underline' }[key];
      if (style) {
        const [object] = editor.selected();
        if (object?.type === 'text') return run(() => editor.formatText({ [style]: !editor.textStyle(object)[style] }));
      }
      if (mod || e.altKey) return undefined;
      if (key === 'escape' && narrow && panel) return run(() => setPanel(false));
      if (key === 'escape') return run(() => (editor.state.tool !== 'select' ? editor.setTool('select') : finding ? setFinding(false) : editor.clear()));
      if (picked) {
        if (key === 'delete' || key === 'backspace') return run(() => editor.remove());
        const step = e.shiftKey ? 10 : 1;
        const by = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[key];
        if (by) return run(() => editor.nudge(...by));
        if (key === 'enter' && target.tagName !== 'BUTTON') {
          const [object] = editor.selected();
          if (object?.type === 'text') return run(() => editor.edit(editor.state.sel.page, object.id));
        }
      }
      const match = TOOLS.find((t) => t.key === key);
      if (match) return run(() => choose(match.id));
      return undefined;
    };
    const typingIn = (e) => e.target.isContentEditable || /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
    const copy = (e) => {
      if (typingIn(e) || !editor.copy()) return;
      e.preventDefault();
      // Marks the clipboard as ours, so a later paste of something else wins.
      e.clipboardData.setData('text/plain', editor.selected().map((o) => o.added?.text || o.el?.text || '').filter(Boolean).join('\n') || ' ');
      editor.copied = e.clipboardData.getData('text/plain');
    };
    const cut = (e) => {
      if (typingIn(e)) return;
      copy(e);
      if (e.defaultPrevented) editor.remove();
    };
    const paste = (e) => {
      if (typingIn(e)) return;
      const image = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
      const text = e.clipboardData.getData('text/plain');
      e.preventDefault();
      if (image) editor.addImage(image);
      else if (editor.clipboard && text === editor.copied) editor.paste();
      else if (text.trim()) editor.pasteText(text);
    };
    window.addEventListener('keydown', down);
    document.addEventListener('copy', copy);
    document.addEventListener('cut', cut);
    document.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('keydown', down);
      document.removeEventListener('copy', copy);
      document.removeEventListener('cut', cut);
      document.removeEventListener('paste', paste);
    };
  }, [editor, choose, fit, zoomBy, finding, narrow, panel]);

  const drop = (e) => {
    const file = [...(e.dataTransfer?.files || [])][0];
    if (!file) return;
    e.preventDefault();
    if (file.type.startsWith('image/')) {
      const page = document.elementsFromPoint(e.clientX, e.clientY).map((n) => n.closest?.('[data-page]')).find(Boolean);
      const r = page?.getBoundingClientRect();
      editor.addImage(file, r && { page: editor.state.pages[+page.dataset.page].id, x: e.clientX - r.left, y: e.clientY - r.top });
    } else if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) onReplaceFile(file);
    else editor.notify({ title: 'Drop an image to add it to the page' });
  };

  const button = (t, className, bare) => <ToolButton key={t.id} tool={t} active={tool === t.id} onClick={() => choose(t.id)} bare={bare} className={className} />;

  /** The tools that fit on a phone, then one button for the rest. It shows the chosen tool when that is one of them. */
  const quickTools = (className, bare) => {
    const other = REST.find((t) => t.id === tool);
    return (
      <>
        {QUICK.map((t) => button(t, className, bare))}
        <Popover
          button={({ toggle, open }) => <ToolButton tool={{ icon: other?.icon || Shapes, label: other?.label || 'More' }} active={!!other} bare={bare} onClick={toggle} title="More tools" aria-expanded={open} className={cn(className, !bare && 'w-full')} />}
          className="p-2.5"
          wrap={bare ? undefined : 'min-w-0 flex-[1.5]'}
        >
          {(close) => (
            <div className="grid grid-cols-3 gap-1">
              {REST.map((t) => (
                <ToolButton
                  key={t.id}
                  tool={t}
                  active={tool === t.id}
                  onClick={() => {
                    choose(t.id);
                    close();
                  }}
                  className="h-16 w-[88px]"
                />
              ))}
            </div>
          )}
        </Popover>
      </>
    );
  };

  const shape = SHAPES.find((t) => t.id === tool);

  const count = `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`;
  const pill = cn('absolute bottom-3 right-3 z-20 flex items-center rounded-full text-[13px] font-medium tabular-nums text-p4 lg:bottom-4 lg:right-5', floating);

  return (
    <div
      ref={shell}
      className="fixed inset-x-0 top-0 z-[60] flex h-dvh flex-col overflow-hidden bg-black font-text pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-p4"
      onDragOver={(e) => e.dataTransfer?.types?.includes('Files') && e.preventDefault()}
      onDrop={drop}
      data-studio
    >
      {!(keyboard && sideways) && (
        <header className={cn('flex shrink-0 items-center gap-0.5 px-2 lg:gap-1 lg:px-4', surface, sideways ? 'h-12' : 'h-14')}>
          <IconButton icon={X} label="Close editor" onClick={leave} />
          <Image src="/images/UI_Nav/logo.svg" alt="" width={26} height={26} className="mx-1.5 hidden shrink-0 sm:block" />
          <div className="min-w-0 flex-1 px-1 lg:max-w-80 lg:flex-initial lg:pr-3">
            <p className="truncate text-sm font-semibold leading-tight text-white" title={name}>
              {name}
            </p>
            {!sideways && <p className="mt-0.5 truncate text-[13px] leading-tight text-p5/60">{changed ? 'Not downloaded yet' : count}</p>}
          </div>
          {!phone && (
            <IconButton icon={Files} label="Pages" active={panel} onClick={() => setPanel((v) => !v)} className="px-3 font-medium">
              <span className="hidden lg:inline">Pages</span>
            </IconButton>
          )}
          {!narrow && <Divider />}
          <IconButton icon={Undo2} label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => editor.undo()} />
          <IconButton icon={Redo2} label="Redo (Ctrl+Y)" disabled={!canRedo} onClick={() => editor.redo()} />
          <span className="hidden flex-1 lg:block" />
          {phone ? (
            <Popover className="w-60" button={({ toggle, open }) => <IconButton icon={Ellipsis} label="More options" onClick={toggle} aria-expanded={open} />}>
              {(close) =>
                [
                  ['Find and replace', Search, () => setFinding(true)],
                  ['Fit width', MoveHorizontal, () => fit('width')],
                  ['Fit page', Maximize, () => fit('page')],
                  ['Zoom in', ZoomIn, () => zoomBy(1.2), true],
                  ['Zoom out', ZoomOut, () => zoomBy(1 / 1.2), true],
                ].map(([label, icon, work, again]) => (
                  <MenuItem
                    key={label}
                    icon={icon}
                    onClick={() => {
                      if (!again) close();
                      work();
                    }}
                  >
                    {label}
                  </MenuItem>
                ))
              }
            </Popover>
          ) : (
            <>
              <IconButton icon={Search} label="Find and replace (Ctrl+F)" active={finding} onClick={() => setFinding((v) => !v)} />
              {!narrow && <Divider />}
              <IconButton icon={ZoomOut} label="Zoom out (Ctrl+-)" onClick={() => zoomBy(1 / 1.2)} />
              <Popover
                className="w-40"
                button={({ toggle, open }) => (
                  <IconButton label="Zoom" onClick={toggle} aria-expanded={open} className="w-14 font-medium tabular-nums">
                    {Math.round(zoom * 100)}%
                  </IconButton>
                )}
              >
                {(close) =>
                  [
                    ['Fit width', () => fit('width')],
                    ['Fit page', () => fit('page')],
                    ...[0.5, 1, 1.5, 2, 4].map((z) => [`${z * 100}%`, () => zoomBy(z / editor.state.zoom)]),
                  ].map(([label, work]) => (
                    <MenuItem
                      key={label}
                      onClick={() => {
                        work();
                        close();
                      }}
                    >
                      {label}
                    </MenuItem>
                  ))
                }
              </Popover>
              <IconButton icon={ZoomIn} label="Zoom in (Ctrl++)" onClick={() => zoomBy(1.2)} />
            </>
          )}
          <Button
            size="sm"
            icon="/images/ButtonUtils/download.svg"
            loading={!!busy}
            onClick={() => editor.download()}
            title="Download (Ctrl+S)"
            aria-label="Download"
            className="ml-1.5 min-w-11 px-3 sm:px-4 lg:ml-3"
          >
            <span className={cn('tabular-nums', !busy && 'hidden sm:inline')}>{busy ? `${Math.round((busy.progress || 0) * 100)}%` : 'Download'}</span>
          </Button>
        </header>
      )}

      {!narrow && <PropertyBar className={cn('h-12 shrink-0 border-t border-[rgba(122,146,236,0.2)] pl-2 pr-4', surface)} />}

      <div className="flex min-h-0 flex-1">
        {!narrow && (
          <nav aria-label="Tools" className={cn('scroll-hide flex w-[92px] shrink-0 flex-col overflow-y-auto border-t border-[rgba(122,146,236,0.2)] px-2.5 py-3', surface)}>
            {RAIL.map((group, i) => (
              <div key={group[0].id} className={cn('flex flex-col gap-1', i > 0 && RAIL_LINE)}>
                {group.map((t) => button(t, RAIL_BUTTON))}
              </div>
            ))}
            <Popover
              beside
              wrap={RAIL_LINE}
              className="p-2.5"
              button={({ toggle, open }) => <ToolButton tool={{ icon: shape?.icon || Shapes, label: shape?.label || 'Shapes' }} active={!!shape} onClick={toggle} title="Shapes" aria-expanded={open} className={RAIL_BUTTON} />}
            >
              {(close) => (
                <div className="grid grid-cols-2 gap-1.5">
                  {SHAPES.map((t) => (
                    <ToolButton
                      key={t.id}
                      tool={t}
                      active={tool === t.id}
                      onClick={() => {
                        choose(t.id);
                        close();
                      }}
                      className="h-[72px] w-[92px] gap-2"
                    />
                  ))}
                </div>
              )}
            </Popover>
          </nav>
        )}
        {sideways && (
          <nav aria-label="Tools" className={cn('scroll-hide flex w-14 shrink-0 flex-col items-center gap-1 overflow-y-auto border-t border-[rgba(122,146,236,0.2)] py-1.5', surface)}>
            {quickTools('size-11', true)}
          </nav>
        )}
        {!narrow && panel && <PagePanel onClose={() => setPanel(false)} goTo={goTo} className="w-[176px] shrink-0 border-l border-t border-[rgba(122,146,236,0.2)]" />}
        <div className="relative flex min-w-0 flex-1 flex-col">
          <main
            ref={scroller}
            onScroll={onScroll}
            onPointerDownCapture={pan}
            onPointerDown={(e) => !e.target.closest('[data-page]') && !(e.pointerType === 'touch') && editor.clear()}
            className="relative min-h-0 w-full flex-1 overflow-auto overscroll-contain outline-none"
            style={{ touchAction: 'pan-x pan-y', cursor: tool === 'hand' ? 'grab' : undefined }}
            tabIndex={-1}
            aria-label="Document"
          >
            <div className="relative" style={{ width: layout.width, height: layout.height }}>
              {shown.map(({ entry, i, spot }) => (
                <PageView key={entry.id} entry={entry} index={i} top={spot.top} left={spot.left} />
              ))}
            </div>
          </main>
          {finding && <FindBar onClose={() => setFinding(false)} reveal={reveal} />}
          <div className="relative">
            {narrow
              ? !editing &&
                !keyboard && (
                  <button type="button" aria-label="Pages" aria-describedby="studio-page" onClick={() => setPanel(true)} className={cn(pill, 'h-10 gap-2 px-3.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-p1')}>
                    <Files size={16} strokeWidth={2.2} aria-hidden />
                    <span id="studio-page">
                      {current + 1} / {pages.length}
                    </span>
                  </button>
                )
              : pages.length > 1 && (
                  <div className={cn(pill, 'p-1 [&_button]:h-8 [&_button]:min-w-8 [&_button]:rounded-full [&_button]:px-0')}>
                    <IconButton icon={ChevronUp} size={16} label="Previous page" disabled={!current} onClick={() => goTo(current - 1)} />
                    <span className="min-w-14 px-1 text-center" aria-live="polite">
                      {current + 1} / {pages.length}
                    </span>
                    <IconButton icon={ChevronDown} size={16} label="Next page" disabled={current === pages.length - 1} onClick={() => goTo(current + 1)} />
                  </div>
                )}
          </div>
          {sideways && <PropertyBar narrow className={cn('h-12 shrink-0', surface)} />}
        </div>
      </div>

      {narrow && !sideways && (
        <footer className={cn('shrink-0 border-t border-[rgba(122,146,236,0.2)] pb-[env(safe-area-inset-bottom)]', surface)}>
          <PropertyBar narrow className={cn('h-[52px]', !keyboard && 'border-b border-[rgba(122,146,236,0.2)]')} />
          {!keyboard && (
            <nav aria-label="Tools" className="flex gap-0.5 p-1.5">
              {windowWidth >= 768 ? TOUCH_TOOLS.map((t) => button(t, 'h-[52px] min-w-0 flex-1')) : quickTools('h-[52px] min-w-0 flex-1')}
            </nav>
          )}
        </footer>
      )}

      {narrow && panel && (
        <div className={cn('absolute inset-0 z-40 flex bg-black/75', !sideways && phone && 'items-end')} onPointerDown={(e) => e.target === e.currentTarget && setPanel(false)}>
          <PagePanel
            sheet
            onClose={() => setPanel(false)}
            goTo={(i) => {
              setPanel(false);
              goTo(i);
            }}
            className={cn('w-full', !sideways && phone ? 'h-[85%] rounded-t-2xl' : 'h-full max-w-md')}
          />
        </div>
      )}
      {signing && <SignatureDialog onClose={() => setSigning(false)} />}
      {leaving && (
        <Dialog title="Leave without downloading?" onClose={() => setLeaving(false)}>
          <p className="text-sm leading-relaxed text-p5">
            {editor.file.password
              ? 'You have changes that are not in a downloaded file yet. This PDF has a password, so they are not kept in the browser and will be lost.'
              : 'You have changes that are not in a downloaded file yet. They stay in this browser, so you can continue later from the start screen.'}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button tone="quiet" onClick={onClose}>
              Leave
            </Button>
            <Button
              data-first
              icon="/images/ButtonUtils/download.svg"
              onClick={() => {
                setLeaving(false);
                editor.download();
              }}
            >
              Download
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
