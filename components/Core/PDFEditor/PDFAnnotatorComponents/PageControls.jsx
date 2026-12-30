import { useState } from 'react';
import { useScroll } from '@embedpdf/plugin-scroll/react';
import { ChevronDown, ChevronUp } from 'lucide-react';

const ARROW = 'flex size-9 [@media(pointer:coarse)]:size-10 items-center justify-center rounded-xl text-p5 transition-colors duration-200 hover:bg-[#121b45] hover:text-white disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-p1';

const PageControls = () => {
    const { state, provides: scrollApi } = useScroll();
    const [draft, setDraft] = useState(null);
    const totalPages = state?.totalPages || 0;
    const currentPage = state?.currentPage || 1;

    if (!totalPages) return null;

    const goToDraft = () => {
        const page = parseInt(draft, 10);
        setDraft(null);
        if (page) scrollApi?.scrollToPage({ pageNumber: Math.min(totalPages, Math.max(1, page)) });
    };

    return (
        <div className="absolute inset-x-0 bottom-4 z-20 mx-auto flex w-fit items-center gap-1 rounded-2xl bg-[#090e24] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.3)] p-1">
            <button type="button" title="Previous page" aria-label="Previous page" onClick={() => scrollApi?.scrollToPreviousPage()} disabled={currentPage <= 1} className={ARROW}>
                <ChevronUp strokeWidth={2.2} size={17} aria-hidden />
            </button>
            <form
                className="flex h-10 items-center gap-1.5 px-1 text-sm font-medium tabular-nums text-p5"
                onSubmit={(e) => {
                    e.preventDefault();
                    goToDraft();
                }}
            >
                <input
                    inputMode="numeric"
                    aria-label={`Page number, 1 to ${totalPages}`}
                    value={draft ?? currentPage}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
                    onBlur={() => draft !== null && goToDraft()}
                    style={{ width: `${String(totalPages).length + 1.5}ch` }}
                    className="h-8 rounded-[7px] bg-transparent text-center tracking-normal text-white text-base focus:bg-[#121b45] md:text-sm focus:outline-none"
                />
                / {totalPages}
            </form>
            <button type="button" title="Next page" aria-label="Next page" onClick={() => scrollApi?.scrollToNextPage()} disabled={currentPage >= totalPages} className={ARROW}>
                <ChevronDown strokeWidth={2.2} size={17} aria-hidden />
            </button>
        </div>
    );
};

export default PageControls;
