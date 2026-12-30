import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, X } from 'lucide-react';
import { Button, IconButton as KitIconButton } from '@/components/Core/Kit';
import { cn } from '@/lib/utils';

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-p1';

export const field = 'h-9 rounded-[10px] border border-[rgba(122,146,236,0.24)] bg-[#090e24] px-3 text-[13px] text-p4 outline-none transition-colors placeholder:text-p5/50 hover:border-[rgba(122,146,236,0.5)] focus:border-p1/60 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:text-base';

/** Bars and panels around the page. */
export const surface = 'bg-[#04060f]';
export const floating = 'bg-[#060a1a] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.36)]';
/** A button that is switched on, next to other controls. The chosen tool gets the full gradient instead. */
const ON = 'bg-[#17235a] text-white shadow-[inset_0_0_0_1px_rgba(122,146,236,0.5)] hover:bg-[#1c2a69]';

/** For controls that must leave the text being edited focused, so formatting applies to the marked letters. */
export const keepFocus = (e) => e.preventDefault();

export const IconButton = ({ active, className, ...rest }) => (
  <KitIconButton size={17} active={active} onPointerDown={keepFocus} className={cn('h-9 min-w-9 rounded-[10px] text-[13px] hover:bg-[#121b45] [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-w-10 [@media(pointer:coarse)]:text-sm', active && ON, className)} {...rest} />
);

export const Divider = () => <span className="mx-1.5 h-5 w-px shrink-0 bg-[rgba(122,146,236,0.28)]" aria-hidden />;

/** A row that scrolls sideways when it does not fit, and fades out on the side where there is more. */
export function Strip({ className, children, ...rest }) {
  const row = useRef(null);
  const [more, setMore] = useState([false, false]);
  const check = useCallback(() => {
    if (!row.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = row.current;
    const next = [scrollLeft > 4, scrollLeft + clientWidth < scrollWidth - 4];
    setMore((old) => (old[0] === next[0] && old[1] === next[1] ? old : next));
  }, []);
  useLayoutEffect(check);
  useEffect(() => {
    const node = row.current;
    const observer = new ResizeObserver(check);
    observer.observe(node);
    // A mouse wheel has no sideways direction.
    const wheel = (e) => {
      if (e.ctrlKey || e.metaKey || e.deltaX || node.scrollWidth <= node.clientWidth) return;
      e.preventDefault();
      node.scrollLeft += e.deltaY;
    };
    node.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer.disconnect();
      node.removeEventListener('wheel', wheel);
    };
  }, [check]);
  const fade = more[0] || more[1] ? `linear-gradient(to right, ${more[0] ? 'transparent, #000 36px' : '#000'}, ${more[1] ? '#000 calc(100% - 36px), transparent' : '#000'})` : undefined;
  return (
    <div ref={row} onScroll={check} className={cn('scroll-hide flex items-center gap-1 overflow-x-auto overflow-y-hidden', className)} style={{ maskImage: fade, WebkitMaskImage: fade }} {...rest}>
      {children}
    </div>
  );
}

/** A small panel next to its button. It is drawn in the page body so scrolling bars cannot clip it. */
export function Popover({ button, children, className, wrap, beside }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(null);
  const anchor = useRef(null);
  const panel = useRef(null);
  const byKeyboard = useRef(false);

  useLayoutEffect(() => {
    if (!open) return undefined;
    const port = window.visualViewport;
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const node = panel.current;
      if (!a || !node) return;
      // The on-screen keyboard covers part of the window. Stay in what is visible.
      const top = port?.offsetTop || 0;
      const bottom = top + (port?.height || window.innerHeight);
      const [above, below] = [a.top - top - 16, bottom - a.bottom - 16];
      const height = node.scrollHeight;
      if (beside) {
        const room = bottom - top - 16;
        setAt({ left: a.right + 10, top: Math.max(top + 8, Math.min(bottom - 8 - Math.min(height, room), a.top + a.height / 2 - height / 2)), maxHeight: room });
        return;
      }
      const under = height <= below || below >= above;
      const room = Math.max(120, under ? below : above);
      setAt({
        left: Math.max(8, Math.min(window.innerWidth - node.offsetWidth - 8, a.left + a.width / 2 - node.offsetWidth / 2)),
        top: under ? a.bottom + 8 : Math.max(top + 8, a.top - 8 - Math.min(height, room)),
        maxHeight: room,
      });
    };
    const scrolled = (e) => !panel.current?.contains(e.target) && place();
    place();
    if (byKeyboard.current) panel.current.querySelector('input, button, a')?.focus({ preventScroll: true });
    const observer = new ResizeObserver(place);
    observer.observe(panel.current);
    window.addEventListener('resize', place);
    port?.addEventListener('resize', place);
    document.addEventListener('scroll', scrolled, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      port?.removeEventListener('resize', place);
      document.removeEventListener('scroll', scrolled, true);
    };
  }, [open, beside]);

  const close = useCallback(() => {
    const inside = panel.current?.contains(document.activeElement);
    setOpen(false);
    setAt(null);
    if (inside) anchor.current?.querySelector('button')?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => {
      if (!panel.current?.contains(e.target) && !anchor.current?.contains(e.target)) close();
    };
    const key = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [open, close]);

  const toggle = (e) => {
    byKeyboard.current = e?.detail === 0;
    if (open) close();
    else setOpen(true);
  };

  return (
    <>
      <span ref={anchor} className={cn('inline-flex shrink-0', wrap)}>
        {button({ open, toggle })}
      </span>
      {open &&
        createPortal(
          <div
            ref={panel}
            data-studio-panel
            className={cn('fixed z-[70] max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-2xl p-1.5 font-text text-p4', floating, className)}
            style={{ left: at?.left ?? 0, top: at?.top ?? 0, maxHeight: at?.maxHeight, opacity: at ? 1 : 0 }}
          >
            {children(close)}
          </div>,
          document.body,
        )}
    </>
  );
}

/** One line of a menu. */
export function MenuItem({ icon: Icon, danger, className, children, ...rest }) {
  return (
    <button
      type="button"
      onPointerDown={keepFocus}
      className={cn(
        'flex min-h-9 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-[13px] transition-colors disabled:pointer-events-none disabled:opacity-35 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:text-sm',
        danger ? 'text-rose-300 hover:bg-rose-500/20 hover:text-rose-100' : 'text-p5 hover:bg-[#121b45] hover:text-white',
        FOCUS,
        className,
      )}
      {...rest}
    >
      {Icon && <Icon size={16} strokeWidth={2.2} aria-hidden className="shrink-0" />}
      {children}
    </button>
  );
}

const SWATCHES = ['#000000', '#4b5563', '#9ca3af', '#ffffff', '#dc2626', '#ea580c', '#f59e0b', '#ffe14d', '#16a34a', '#0d9488', '#0284c7', '#1d4ed8', '#4f46e5', '#7c3aed', '#c026d3', '#e11d48'];

export function ColorButton({ label, value, onChange, none, icon: Icon }) {
  return (
    <Popover
      className="p-3"
      button={({ toggle, open }) => (
        <IconButton label={label} onClick={toggle} aria-expanded={open}>
          {Icon && <Icon size={18} strokeWidth={2.2} aria-hidden />}
          <span
            className="size-5 rounded-full shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.35)]"
            style={{ background: value || 'linear-gradient(to top right, #fff 45%, #e11d48 45%, #e11d48 55%, #fff 55%)' }}
          />
        </IconButton>
      )}
    >
      {(close) => (
        <>
          <p className="mb-1.5 px-1.5 text-[13px] font-medium text-p5">{label}</p>
          <div className="grid w-max grid-cols-8">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                aria-pressed={value?.toLowerCase() === c}
                onPointerDown={keepFocus}
                onClick={() => {
                  onChange(c);
                  close();
                }}
                className={cn('group flex size-8 items-center justify-center rounded-full [@media(pointer:coarse)]:size-10', FOCUS)}
              >
                <span
                  className={cn('size-6 rounded-full shadow-[inset_0_0_0_1px_rgba(255,255,255,0.25)] transition-transform group-hover:scale-110 [@media(pointer:coarse)]:size-7', value?.toLowerCase() === c && 'outline outline-2 outline-offset-2 outline-p1')}
                  style={{ background: c }}
                />
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <label className={cn(field, 'flex flex-1 cursor-pointer items-center gap-2 focus-within:border-p1/60')}>
              <input type="color" value={value || '#000000'} onChange={(e) => onChange(e.target.value)} className="h-6 w-8 cursor-pointer border-0 bg-transparent p-0" />
              Custom
            </label>
            {none && (
              <Button
                size="sm"
                tone="quiet"
                onPointerDown={keepFocus}
                onClick={() => {
                  onChange(null);
                  close();
                }}
              >
                None
              </Button>
            )}
          </div>
        </>
      )}
    </Popover>
  );
}

/** Number box that applies on Enter or when left, with - and + buttons. `name` is a short visible label. */
export function NumberField({ label, name, value, onChange, min = 0, max = 999, step = 1 }) {
  const shown = value === null || value === undefined ? '' : String(+value.toFixed(1));
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const apply = (v) => {
    const n = Math.max(min, Math.min(max, v));
    if (Number.isFinite(n) && text !== '' && Math.abs(n - value) > 0.001) onChange(n);
    else setText(shown);
  };
  const stepper = (way, Sign, to) => (
    <button
      type="button"
      aria-label={`${label}: ${way}`}
      onPointerDown={keepFocus}
      onClick={() => onChange(to)}
      className={cn('flex h-full w-7 items-center justify-center rounded-[10px] text-p5/80 transition-colors hover:bg-[#1a265c] hover:text-white [@media(pointer:coarse)]:w-10', FOCUS)}
    >
      <Sign size={14} strokeWidth={2.6} aria-hidden />
    </button>
  );
  return (
    <span className="flex h-9 shrink-0 items-center rounded-[10px] bg-[#090e24] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.24)] [@media(pointer:coarse)]:h-10" title={label}>
      {name && <span className="pl-3 pr-1 text-[13px] text-p5/70">{name}</span>}
      {stepper('less', Minus, Math.max(min, +(value - step).toFixed(2)))}
      <input
        aria-label={label}
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => apply(parseFloat(text))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            setText(shown);
            e.currentTarget.blur();
          }
          e.stopPropagation();
        }}
        className="h-full w-9 rounded-[9px] bg-transparent text-center text-[13px] font-medium tabular-nums text-p4 outline-none focus:bg-[#17235a] [@media(pointer:coarse)]:text-base"
      />
      {stepper('more', Plus, Math.min(max, +(value + step).toFixed(2)))}
    </span>
  );
}

export function Dialog({ title, onClose, children, className }) {
  const panel = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    const first = panel.current?.querySelector('[data-first]') || panel.current?.querySelector('input:not([type="file"]), button:not([data-close])');
    (first || panel.current)?.focus();
    const key = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Tab') {
        const all = [...panel.current.querySelectorAll('button, input, select, textarea, [tabindex="0"]')].filter((x) => !x.disabled && x.offsetParent);
        const [head, tail] = [all[0], all[all.length - 1]];
        if (e.shiftKey ? document.activeElement === head : document.activeElement === tail) {
          e.preventDefault();
          (e.shiftKey ? tail : head)?.focus();
        }
      }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      before?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 font-text sm:items-center sm:p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()} data-studio-panel>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn('max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-p4 outline-none sm:max-w-md sm:rounded-2xl', floating, className)}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold leading-snug tracking-[-0.015em] text-white">{title}</h2>
          <IconButton icon={X} label="Close" onClick={onClose} data-close className="-mr-2" />
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Open the system file picker. */
export const chooseFile = (accept, onFile) => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.onchange = () => input.files?.[0] && onFile(input.files[0]);
  input.click();
};
