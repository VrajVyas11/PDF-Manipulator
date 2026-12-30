import { cn } from '@/lib/utils';

const IDLE = 'text-p5 hover:bg-[#121b45] hover:text-white';
const ACTIVE = {
    plain: 'g4 text-white shadow-[inset_0_1px_0_rgba(196,203,245,0.35)]',
    amber: 'g4 shadow-[inset_0_1px_0_rgba(196,203,245,0.35)] text-amber-300',
    emerald: 'g4 shadow-[inset_0_1px_0_rgba(196,203,245,0.35)] text-emerald-300',
    red: 'g4 shadow-[inset_0_1px_0_rgba(196,203,245,0.35)] text-red-300',
    lime: 'g4 shadow-[inset_0_1px_0_rgba(196,203,245,0.35)] text-p3',
};

/** A toolbar button. `label` is read out and shown on hover. */
const Button = ({ icon: Icon, label, active, tone = 'plain', className, children, ...props }) => (
    <button
        type="button"
        title={label}
        aria-label={label}
        aria-pressed={active}
        className={cn(
            'flex h-9 min-w-9 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 text-[13px] font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-p1',
            active ? ACTIVE[tone] : IDLE,
            className,
        )}
        {...props}
    >
        {Icon && <Icon strokeWidth={2.2} size={17} aria-hidden />}
        {children}
    </button>
);

export default Button;
