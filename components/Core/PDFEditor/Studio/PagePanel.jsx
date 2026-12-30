import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Ellipsis, FilePlus2, RotateCw, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import AddedLayer from './AddedLayer';
import { pageSizeOf } from './model';
import { useEditor, useEditorState } from './store';
import { IconButton, MenuItem, Popover, surface } from './ui';

/** Width of a page picture: in the sheet on phones and tablets, and in the panel on a desktop. */
const [SHEET, PANEL] = [144, 112];

function Thumb({ entry, visible, selected, box }) {
  const editor = useEditor();
  const canvas = useRef(null);
  const sizes = useEditorState((s) => s.sizes);
  const info = useEditorState((s) => (entry.src === null ? null : s.info[entry.src]));
  const size = pageSizeOf(entry, sizes);
  const f = Math.min(box / size[0], (box * 1.3) / size[1]);
  const [w, h] = [Math.round(size[0] * f), Math.round(size[1] * f)];
  const { items } = entry.edits;
  const key = useMemo(() => JSON.stringify(items), [items]);
  const points = editor.css(entry, 1);

  useEffect(() => {
    if (!visible || entry.src === null) return undefined;
    let live = true;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const surfaceId = `thumb:${entry.id}`;
    editor.engine
      .render(surfaceId, { index: entry.src, edits: { items }, width: Math.round(w * dpr), height: Math.round(h * dpr), turns: entry.rotate / 90 }, 9)
      .then(({ bitmap }) => {
        if (!live || !canvas.current) return bitmap.close();
        canvas.current.width = bitmap.width;
        canvas.current.height = bitmap.height;
        canvas.current.getContext('bitmaprenderer').transferFromImageBitmap(bitmap);
        return undefined;
      })
      .catch(() => {});
    return () => {
      live = false;
      editor.engine.cancel(surfaceId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, entry.id, entry.src, key, entry.rotate, visible, w, h]);

  return (
    <span
      className={cn('relative block overflow-hidden rounded-[4px] bg-white', selected && 'outline outline-2 outline-offset-4 outline-p1')}
      style={{ width: w, height: h, isolation: 'isolate' }}
    >
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      {visible && points && (info || entry.src === null) && <AddedLayer objects={entry.edits.added} view={points} size={size} assets={editor.assets} />}
    </span>
  );
}

export default function PagePanel({ onClose, goTo, sheet, className }) {
  const editor = useEditor();
  const { pages, current } = useEditorState((s) => ({ pages: s.pages, current: s.current }));
  const list = useRef(null);
  const [near, setNear] = useState(() => new Set());
  const [drag, setDrag] = useState(null);
  const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) =>
        setNear((old) => {
          const next = new Set(old);
          for (const e of entries) next[e.isIntersecting ? 'add' : 'delete'](e.target.dataset.id);
          return next;
        }),
      { root: list.current, rootMargin: '300px' },
    );
    list.current.querySelectorAll('[data-id]').forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [pages]);

  useEffect(() => {
    list.current?.querySelector(`[data-at="${current}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const from = drag ? pages.findIndex((p) => p.id === drag.id) : -1;
  const last = pages.length - 1;

  return (
    <aside className={cn('flex flex-col', surface, className)} aria-label="Pages" data-studio-panel>
      <div className="flex h-12 shrink-0 items-center justify-between pl-4 pr-1.5">
        <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-white">
          Pages <span className="ml-1 font-text text-[13px] font-normal tracking-normal tabular-nums text-p5/60">{pages.length}</span>
        </h2>
        <IconButton icon={X} label="Close pages" onClick={onClose} />
      </div>
      <ol ref={list} className={cn('grid min-h-0 flex-1 content-start gap-x-3 gap-y-5 overflow-y-auto overscroll-contain px-4 pb-6 pt-2', sheet ? 'grid-cols-[repeat(auto-fill,minmax(148px,1fr))]' : 'grid-cols-1')}>
        {pages.map((entry, i) => {
          const n = i + 1;
          const target = drag?.over === i && drag.id !== entry.id;
          return (
            <li
              key={entry.id}
              data-id={entry.id}
              data-at={i}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/x-page', entry.id);
                setDrag({ id: entry.id, over: i });
              }}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                if (drag.over !== i) setDrag({ ...drag, over: i });
              }}
              onDrop={(e) => {
                if (!drag) return;
                e.preventDefault();
                e.stopPropagation();
                editor.movePage(drag.id, i);
                setDrag(null);
              }}
              onDragEnd={() => setDrag(null)}
              className={cn('group/page relative flex cursor-grab flex-col items-center justify-end active:cursor-grabbing', drag?.id === entry.id && 'opacity-35')}
            >
              {target && (
                <span
                  aria-hidden
                  className={cn(
                    'absolute z-10 rounded-full bg-p1',
                    sheet ? cn('inset-y-0 w-[3px]', from < i ? '-right-2' : '-left-2') : cn('inset-x-2 h-[3px]', from < i ? '-bottom-3' : '-top-3'),
                  )}
                />
              )}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  aria-label={`Go to page ${n}`}
                  aria-current={i === current ? 'page' : undefined}
                  className="block cursor-[inherit] rounded-[4px] p-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-p1"
                >
                  <Thumb box={sheet ? SHEET : PANEL} entry={entry} visible={near.has(entry.id)} selected={i === current} />
                </button>
                {!touch && (
                  <span className="absolute bottom-3.5 left-1/2 flex -translate-x-1/2 rounded-full bg-[#060a1a] p-0.5 opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover/page:opacity-100 [&_button]:h-7 [&_button]:min-w-7 [&_button]:rounded-full [&_button]:px-0">
                    <IconButton icon={RotateCw} size={15} label={`Rotate page ${n}`} onClick={() => editor.rotatePage(entry.id)} />
                    <IconButton icon={Copy} size={15} label={`Duplicate page ${n}`} onClick={() => editor.duplicatePage(entry.id)} />
                    <IconButton icon={FilePlus2} size={15} label={`Add a blank page after page ${n}`} onClick={() => editor.insertBlank(entry.id)} />
                    <IconButton icon={Trash2} size={15} tone="danger" label={`Delete page ${n}`} disabled={!last} onClick={() => editor.deletePage(entry.id)} />
                  </span>
                )}
              </div>
              {touch ? (
                <Popover
                  className="w-56"
                  button={({ toggle, open }) => (
                    <IconButton label={`Page ${n} options`} onClick={toggle} aria-expanded={open} className={cn('gap-2 px-4', i === current && 'text-p1')}>
                      <span className="text-sm font-semibold tabular-nums">{n}</span>
                      <Ellipsis size={18} aria-hidden />
                    </IconButton>
                  )}
                >
                  {(close) =>
                    [
                      ['Rotate', RotateCw, () => editor.rotatePage(entry.id)],
                      ['Duplicate', Copy, () => editor.duplicatePage(entry.id)],
                      ['Add a blank page after', FilePlus2, () => editor.insertBlank(entry.id)],
                      ['Move earlier', ArrowUp, () => editor.movePage(entry.id, i - 1), !i],
                      ['Move later', ArrowDown, () => editor.movePage(entry.id, i + 1), i === last],
                      ['Delete', Trash2, () => editor.deletePage(entry.id), !last],
                    ].map(([label, icon, work, off]) => (
                      <MenuItem
                        key={label}
                        icon={icon}
                        danger={label === 'Delete'}
                        disabled={off}
                        onClick={() => {
                          close();
                          work();
                        }}
                      >
                        {label}
                      </MenuItem>
                    ))
                  }
                </Popover>
              ) : (
                <span className="mt-0.5 flex h-8 items-center gap-1 [&_button]:h-7 [&_button]:min-w-7 [&_button]:rounded-full [&_button]:px-0 [&_button]:opacity-0 [&_button]:transition-opacity focus-within:[&_button]:opacity-100 group-hover/page:[&_button]:opacity-100 [&_button:disabled]:!opacity-0">
                  <IconButton icon={ArrowUp} size={15} label={`Move page ${n} earlier`} disabled={!i} onClick={() => editor.movePage(entry.id, i - 1)} />
                  <span className={cn('min-w-6 text-center text-[13px] font-semibold tabular-nums', i === current ? 'text-p1' : 'text-p5/70')}>{n}</span>
                  <IconButton icon={ArrowDown} size={15} label={`Move page ${n} later`} disabled={i === last} onClick={() => editor.movePage(entry.id, i + 1)} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
