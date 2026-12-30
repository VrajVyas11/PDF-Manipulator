import { cn } from '@/lib/utils';

const TRACK = cn(
	'[&&::-webkit-slider-runnable-track]:![background:linear-gradient(to_right,#fff_var(--done),rgba(255,255,255,0.18)_var(--done))]',
	'[&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:[background:linear-gradient(to_right,#fff_var(--done),rgba(255,255,255,0.18)_var(--done))]',
);
const THUMB = cn(
	'[&&::-webkit-slider-thumb]:!-mt-2 [&&::-webkit-slider-thumb]:!size-5 [&&::-webkit-slider-thumb]:!bg-white',
	'[&&::-moz-range-thumb]:size-5 [&&::-moz-range-thumb]:border-0 [&&::-moz-range-thumb]:bg-white',
);

const Slider = ({ label, value, min = 0, max = 1, step = 0.1, onChange }) => (
	<input
		type="range"
		aria-label={label}
		className={cn('h-10 w-full cursor-pointer appearance-none rounded-xl bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-p1', TRACK, THUMB)}
		value={value}
		min={min}
		max={max}
		step={step}
		onChange={(e) => onChange(parseFloat(e.target.value))}
		style={{ '--done': `${((value - min) / (max - min)) * 100}%` }}
	/>
);

export default Slider;
