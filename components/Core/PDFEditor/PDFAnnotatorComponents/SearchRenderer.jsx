import { useState, useRef, useEffect, useCallback } from 'react';
import { Search, FileSearch, X } from 'lucide-react';
import { useSearchCapability } from '@embedpdf/plugin-search/react';
import { useScrollCapability } from '@embedpdf/plugin-scroll/react';
import { MatchFlag } from '@embedpdf/models';
import Checkbox from './ui/Checkbox';
import HitLine from './ui/HitLine';
import useDebounce from './hooks/useDebounce';

const NOTHING = { query: '', results: [], activeResultIndex: -1, loading: false };

const SearchRenderer = ({ onPick }) => {
	const { provides: search } = useSearchCapability();
	const { provides: scroll } = useScrollCapability();
	const inputRef = useRef(null);
	const [found, setFound] = useState(() => (search?.getState().active ? search.getState() : NOTHING));
	const [inputValue, setInputValue] = useState(found.query);
	const [flags, setFlags] = useState(() => search?.getFlags() ?? []);
	const query = useDebounce(inputValue, 120).trim();
	const results = query ? found.results : [];
	const active = found.activeResultIndex;
	const place = query ? results[active] : undefined;

	useEffect(() => {
		inputRef.current.focus({ preventScroll: true });
	}, []);

	useEffect(() => search?.onStateChange(setFound), [search]);

	useEffect(() => {
		if (query) search?.searchAllPages(query);
		else search?.stopSearch();
	}, [query, search]);

	useEffect(() => {
		if (!place) return;
		scroll?.scrollToPage({
			pageNumber: place.pageIndex + 1,
			pageCoordinates: {
				x: Math.min(...place.rects.map((rect) => rect.origin.x)),
				y: Math.min(...place.rects.map((rect) => rect.origin.y)),
			},
			center: true,
		});
	}, [place, scroll]);

	const changeFlag = useCallback(
		(flag, checked) => {
			const next = checked ? [...flags, flag] : flags.filter((f) => f !== flag);
			setFlags(next);
			search?.setFlags(next);
		},
		[flags, search]
	);

	const clearInput = () => {
		setInputValue('');
		inputRef.current.focus();
	};

	const onKeyDown = (e) => {
		if (e.key === 'Escape') clearInput();
		const index = { ArrowDown: active + 1, ArrowUp: active - 1, Enter: active }[e.key];
		if (index === undefined) return;
		e.preventDefault();
		search?.goToResult(index);
		if (e.key === 'Enter' && place) onPick();
	};

	const pages = results.reduce((map, hit, index) => {
		(map[hit.pageIndex] ??= []).push({ hit, index });
		return map;
	}, {});

	let status = '';
	if (results.length) status = `${active + 1} of ${results.length}`;
	else if (query && found.loading) status = 'Searching';

	return (
		<div className="flex h-full w-full flex-col overflow-hidden text-p5">
			<div className="shrink-0 px-3 pb-2 pt-3">
				<div className="relative">
					<Search size={16} aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 my-auto text-p5/70" />
					<input
						ref={inputRef}
						type="text"
						placeholder="Find text"
						aria-label="Find text in this PDF"
						value={inputValue}
						onChange={(e) => setInputValue(e.target.value)}
						onKeyDown={onKeyDown}
						className="min-h-11 w-full rounded-xl bg-[#04060f] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.3)] pl-10 pr-11 text-base md:text-sm tracking-normal text-p5 placeholder:text-p5/70 focus:outline focus:outline-1 focus:outline-p1/70"
					/>
					{inputValue && (
						<button type="button" title="Clear" aria-label="Clear" onClick={clearInput} className="absolute inset-y-0 right-1 my-auto flex size-10 items-center justify-center text-p5/70 hover:text-white">
							<X size={16} strokeWidth={3} aria-hidden />
						</button>
					)}
				</div>
				<div className="mt-1.5 flex flex-wrap items-center gap-x-4">
					<Checkbox label="Match case" checked={flags.includes(MatchFlag.MatchCase)} onChange={(checked) => changeFlag(MatchFlag.MatchCase, checked)} />
					<Checkbox label="Whole words" checked={flags.includes(MatchFlag.MatchWholeWord)} onChange={(checked) => changeFlag(MatchFlag.MatchWholeWord, checked)} />
				</div>
				<p role="status" className="min-h-5 text-[13px] font-semibold tabular-nums text-p5">{status}</p>
			</div>

			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3">
				{query && !found.loading && !results.length && (
					<p className="mt-6 flex items-center justify-center gap-2.5 text-sm text-p5/70">
						<FileSearch size={18} aria-hidden />
						No matches
					</p>
				)}
				{Object.entries(pages).map(([page, hits]) => (
					<div key={page} className="mt-5 first:mt-0">
						<h3 className="px-3 pb-1 text-[13px] font-medium tracking-normal text-p5/70">Page {Number(page) + 1}</h3>
						<div className="flex flex-col gap-0.5">
							{hits.map(({ hit, index }) => (
								<div key={index}>
									<HitLine
										hit={hit}
										active={index === active}
										onClick={() => {
											search.goToResult(index);
											onPick();
										}}
									/>
								</div>
							))}
						</div>
					</div>
				))}
			</div>
		</div>
	);
};

export default SearchRenderer;
