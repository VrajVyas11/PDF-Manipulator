import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const Checkbox = ({ label, checked, onChange }) => (
    <label className="flex min-h-10 cursor-pointer select-none items-center gap-2.5 text-[13px] text-p5">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
        <span
            className={cn(
                'flex size-5 shrink-0 items-center justify-center rounded-[7px] border transition-colors duration-200 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-p1',
                checked ? 'border-p1/70 bg-p1/15 text-p1' : 'border-[#7a92ec]/50 bg-[#04060f]',
            )}
        >
            {checked && <Check size={13} strokeWidth={3.5} aria-hidden />}
        </span>
        {label}
    </label>
);

export default Checkbox;
