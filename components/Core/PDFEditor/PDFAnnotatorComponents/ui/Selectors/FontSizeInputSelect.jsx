import { ChevronDown } from 'lucide-react';
import useDropdown from '../../hooks/useDropdown';

const FontSizeInputSelect = ({ value, onChange, options = [8, 9, 10, 11, 12, 16, 18, 24, 36, 48, 72] }) => {
	const { open, setOpen, rootRef, selectedItemRef } = useDropdown();

	const handleInput = (e) => {
		const n = parseInt(e.target.value, 10);
		if (Number.isFinite(n) && n > 0) onChange(n);
	};

	return (
		<div ref={rootRef} className="relative w-full">
			<input
				type="number"
				aria-label="Text size"
				min="1"
				className="w-full rounded-xl border border-[#7a92ec]/30 bg-[#04060f] min-h-11 px-3 pr-8 text-base md:text-sm text-p5 focus:outline-none focus:border-p1/70"
				value={value}
				onInput={handleInput}
				onClick={() => setOpen(true)}
			/>
			<button
				type="button"
				className="absolute inset-y-0 right-0 flex items-center pr-2 text-p5/70"
				onClick={() => setOpen(!open)}
				tabIndex={-1}
				aria-label="Text sizes"
			>
				<ChevronDown size={16} aria-hidden />
			</button>

			{open && (
				<div className="absolute z-10 mt-2 max-h-48 w-full overflow-y-auto overscroll-contain rounded-xl bg-[#090e24] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.3)] p-1.5">
					{options.map((sz) => {
						const isSelected = sz === value;
						return (
							<button
								type="button"
								ref={isSelected ? selectedItemRef : null}
								key={sz}
								className={`block min-h-10 w-full rounded-[9px] px-3 text-left text-sm hover:bg-[#121b45] text-p5 ${isSelected ? 'g4' : ''}`}
								onClick={() => {
									onChange(sz);
									setOpen(false);
								}}
							>
								{sz}
							</button>
						);
					})}
				</div>
			)}
		</div>
	);
};

export default FontSizeInputSelect