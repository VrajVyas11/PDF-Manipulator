import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { Button } from '@/components/Core/Kit';
import { cn } from '@/lib/utils';
import { useEditor, useEditorState } from './store';
import { IconButton, field, floating } from './ui';

export default function FindBar({ onClose, reveal }) {
  const editor = useEditor();
  const input = useRef(null);
  const [query, setQuery] = useState('');
  const [text, setText] = useState('');
  const [at, setAt] = useState(-1);
  const { pages, info, boxes, blocks } = useEditorState((s) => ({ pages: s.pages, info: s.info, boxes: s.boxes, blocks: s.blocks }));

  useEffect(() => input.current?.focus(), []);

  // Text is read page by page, starting where the user is, only once there is something to find.
  const wanted = query.trim().length > 0;
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    (async () => {
      const { current } = editor.state;
      const order = editor.state.pages.map((p, i) => [Math.abs(i - current), p.src]).sort((a, b) => a[0] - b[0]);
      for (const [, src] of order) {
        if (!live) return;
        await editor.load(src);
      }
    })();
    return () => {
      live = false;
    };
  }, [editor, wanted]);

  const loaded = pages.filter((p) => p.src === null || info[p.src] || editor.state.failed[p.src]).length;
  const matches = useMemo(
    () => (wanted ? pages.flatMap((p) => editor.matchesOn(p, query)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, wanted, query, pages, info, boxes, blocks],
  );
  const shown = matches.length ? Math.min(Math.max(at, 0), matches.length - 1) : -1;

  const go = (i) => {
    if (!matches.length) return;
    const next = (i + matches.length) % matches.length;
    setAt(next);
    const m = matches[next];
    editor.setTool('select');
    editor.select(m.page, [m.id]);
    reveal(m.page, m.id);
  };

  const replaceOne = () => {
    if (shown < 0) return;
    if (matches[shown].locked) {
      editor.notify({ title: 'This match cannot be replaced', description: 'Its font does not say which letters it draws.' });
      return;
    }
    editor.replace([matches[shown]], text);
    setAt(shown);
  };

  const replaceAll = () => {
    const n = editor.replace(matches, text);
    const locked = matches.length - n;
    editor.notify({ title: `Replaced ${n} ${n === 1 ? 'match' : 'matches'}`, description: locked ? `${locked} could not be changed because of their font.` : undefined });
    setAt(-1);
  };

  const status = !wanted ? '' : matches.length ? `${shown + 1} of ${matches.length}` : loaded < pages.length ? 'Searching' : 'No matches';
  const escape = (e) => e.key === 'Escape' && onClose();

  return (
    <div role="search" data-studio-panel className={cn('absolute inset-x-2 top-2 z-30 rounded-2xl p-2 sm:left-auto sm:right-4 sm:top-4 sm:w-[26rem]', floating)}>
      <form
        className="flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          go(at < 0 ? 0 : shown + 1);
        }}
      >
        <div className="relative min-w-0 flex-1">
          <input ref={input} value={query} onChange={(e) => (setQuery(e.target.value), setAt(-1))} placeholder="Find" aria-label="Find" className={cn(field, 'w-full', status && 'pr-24')} onKeyDown={escape} />
          <span className={cn('pointer-events-none absolute inset-y-0 right-3 flex items-center text-[13px] tabular-nums', status === 'No matches' ? 'text-rose-300' : 'text-p5/70')} aria-live="polite">
            {status}
          </span>
        </div>
        <IconButton icon={ChevronUp} label="Previous match" onClick={() => go(shown - 1)} disabled={!matches.length} />
        <IconButton icon={ChevronDown} label="Next match" type="submit" disabled={!matches.length} />
        <IconButton icon={X} label="Close find" onClick={onClose} />
      </form>
      <div className="mt-2 flex items-center gap-1.5">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Replace with" aria-label="Replace with" className={cn(field, 'min-w-0 flex-1')} onKeyDown={escape} />
        <Button size="sm" tone="quiet" onClick={replaceOne} disabled={!matches.length}>
          Replace
        </Button>
        <Button size="sm" tone="quiet" title="Replace all" onClick={replaceAll} disabled={!matches.length || loaded < pages.length}>
          All
        </Button>
      </div>
    </div>
  );
}
