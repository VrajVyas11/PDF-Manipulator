import React from 'react';
import { useScroll } from '@embedpdf/plugin-scroll/react';
import { ThumbnailsPane, ThumbImg } from '@embedpdf/plugin-thumbnail/react';
import { cn } from '@/lib/utils';

const ThumbnailsPanel = React.memo(({ onPick }) => {
    const { state, provides } = useScroll();
    return (
        <ThumbnailsPane className="w-full">
            {(meta) => {
                const page = meta.pageIndex + 1;
                const isActive = state.currentPage === page;
                return (
                    <button
                        type="button"
                        key={meta.pageIndex}
                        aria-label={`Page ${page}`}
                        aria-current={isActive ? 'page' : undefined}
                        style={{ top: meta.top, width: meta.width, height: meta.wrapperHeight }}
                        className={cn(
                            'group absolute left-1/2 flex -translate-x-1/2 flex-col focus-visible:outline-none',
                        )}
                        onClick={() => {
                            provides?.scrollToPage({ pageNumber: page });
                            onPick();
                        }}
                    >
                        <span className={cn('block w-full overflow-hidden rounded-[3px] bg-white outline outline-2 outline-offset-2 transition-[outline-color] duration-200', isActive ? 'outline-p1' : 'outline-transparent group-hover:outline-white/40 group-focus-visible:outline-p5')} style={{ height: meta.height }}>
                            <ThumbImg className="h-full w-full" alt="" meta={meta} />
                        </span>
                        <span className={cn('flex w-full flex-1 items-center justify-center text-[13px] font-semibold tabular-nums tracking-normal', isActive ? 'text-white' : 'text-white/70')}>
                            {page}
                        </span>
                    </button>
                );
            }}
        </ThumbnailsPane>
    );
});
ThumbnailsPanel.displayName = 'ThumbnailsPanel';

export default ThumbnailsPanel;
