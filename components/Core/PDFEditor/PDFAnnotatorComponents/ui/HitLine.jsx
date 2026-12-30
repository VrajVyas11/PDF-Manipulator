import { useEffect, useRef } from 'react'

function HitLine({ hit, onClick, active }) {
    const { before, match, after, truncatedLeft, truncatedRight } = hit.context;
    const ref = useRef(null);

    useEffect(() => {
        if (active && ref.current) {
            ref.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }, [active]);

    return (
        <button
            type="button"
            ref={ref}
            onClick={() => onClick(hit)}
            className={`w-full text-left rounded-xl p-3 transition-colors duration-200
        relative overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-p1
        ${active
                    ? 'g4 text-white shadow-[inset_0_1px_0_rgba(196,203,245,0.35)]'
                    : 'hover:bg-[#121b45]'
                }`}
            aria-current={active ? 'true' : undefined}
        >
            <div className="flex items-start gap-4">
                <div className="min-w-0 flex-1 text-[13px] leading-snug tracking-normal text-p5">
                    <div className="truncate">
                        {truncatedLeft && <span className="text-p5/70">… </span>}
                        <span className="text-p5">{before.slice(-15)}</span>
                        <span className="font-bold text-white">{match}</span>
                        <span className="text-p5">{after}</span>
                        {truncatedRight && <span className="text-p5/70"> …</span>}
                    </div>
                </div>
            </div>
        </button>
    );
}

export default HitLine