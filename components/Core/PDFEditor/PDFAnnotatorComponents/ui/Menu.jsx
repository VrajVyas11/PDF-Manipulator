import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import Button from './Button';

const GAP = 8;

/** The entries that can be used at this screen size. */
const entries = (list) => [...list.querySelectorAll('button:not(:disabled)')].filter((item) => item.offsetParent);

/** A toolbar button with a list below it. The list stays inside the annotator and scrolls when there is little room. */
const Menu = ({ icon, label, active, tone, className, children }) => {
    const [open, setOpen] = useState(false);
    const [place, setPlace] = useState(null);
    const root = useRef(null);
    const list = useRef(null);

    useLayoutEffect(() => {
        if (!open) return;
        const frame = root.current.closest('[data-annotator]').getBoundingClientRect();
        const button = root.current.getBoundingClientRect();
        const bottom = Math.min(frame.bottom, window.innerHeight);
        setPlace({
            left: Math.min(0, frame.right - GAP - button.left - list.current.offsetWidth),
            maxHeight: Math.max(176, bottom - button.bottom - 2 * GAP),
        });
        const items = entries(list.current);
        (items.find((item) => item.getAttribute('aria-checked') === 'true') ?? items[0])?.focus({ preventScroll: true });
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e) => !root.current.contains(e.target) && setOpen(false);
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => document.removeEventListener('pointerdown', onPointerDown, true);
    }, [open]);

    const close = () => {
        setOpen(false);
        root.current.querySelector('button').focus({ preventScroll: true });
    };

    const onKeyDown = (e) => {
        if (!open) return;
        if (e.key === 'Escape') close();
        const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const items = entries(list.current);
        items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
    };

    return (
        <div ref={root} className="relative" onKeyDown={onKeyDown}>
            <Button icon={icon} label={label} tone={tone} active={open || active} aria-haspopup="menu" aria-expanded={open} className={className} onClick={() => setOpen(!open)}>
                <ChevronDown strokeWidth={3} size={12} aria-hidden className={cn('transition-transform duration-200', open && 'rotate-180')} />
            </Button>
            {open && (
                <div
                    ref={list}
                    role="menu"
                    aria-label={label}
                    style={place ?? { visibility: 'hidden' }}
                    onClick={(e) => e.target.closest('button') && close()}
                    className="absolute top-full z-10 mt-2 w-max min-w-[184px] overflow-y-auto overscroll-contain rounded-2xl bg-[#090e24] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.3)] p-1.5"
                >
                    {children}
                </div>
            )}
        </div>
    );
};

export const MenuItem = ({ icon: Icon, active, children, ...props }) => (
    <button
        type="button"
        role={active === undefined ? 'menuitem' : 'menuitemradio'}
        aria-checked={active}
        className={cn(
            'flex min-h-10 w-full items-center gap-2.5 rounded-[9px] px-3 py-2 text-left text-sm tracking-normal text-p5 transition-colors duration-200 hover:bg-[#121b45] focus-visible:bg-[#121b45] focus-visible:text-white focus-visible:outline-none disabled:opacity-40',
            active && 'g4 text-white shadow-[inset_0_1px_0_rgba(196,203,245,0.35)]',
        )}
        {...props}
    >
        <Icon strokeWidth={2.2} size={16} aria-hidden className="shrink-0" />
        {children}
    </button>
);

export const MenuHeading = ({ children }) => (
    <p className="px-3 pb-1 pt-3 text-[13px] font-medium text-p5/70 first:pt-1.5">{children}</p>
);

export default Menu;
