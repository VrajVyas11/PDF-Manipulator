import { cn } from '@/lib/utils';

const NAMES = {
    '#000000': 'Black',
    '#ffffff': 'White',
    '#ff0000': 'Red',
    '#00ff00': 'Green',
    '#0000ff': 'Blue',
    '#ffff00': 'Yellow',
    '#ff00ff': 'Magenta',
    '#00ffff': 'Cyan',
    transparent: 'No colour',
};

const ColorSwatch = ({ color, active, onSelect }) => {
    const style = color === 'transparent'
        ? { backgroundColor: '#fff', backgroundImage: 'linear-gradient(45deg, transparent 45%, red 45%, red 55%, transparent 55%)' }
        : { backgroundColor: color };

    return (
        <button
            type="button"
            title={NAMES[color]}
            aria-label={NAMES[color]}
            aria-pressed={active}
            className="group flex size-10 items-center justify-center rounded-full focus-visible:outline-none"
            onClick={() => onSelect(color)}
        >
            <span
                className={cn('size-7 rounded-full border border-white/20 outline-2 outline-offset-2 group-focus-visible:outline group-focus-visible:outline-p1', active && 'outline outline-p1')}
                style={style}
            />
        </button>
    );
};

export default ColorSwatch;
