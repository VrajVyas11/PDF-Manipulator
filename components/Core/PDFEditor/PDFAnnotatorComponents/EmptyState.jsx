import { Palette } from 'lucide-react';

const EmptyState = () => (
	<div className="flex flex-col items-center gap-3 px-6 py-10 text-center text-p5/70">
		<Palette size={24} aria-hidden className="text-p5/50" />
		<p className="max-w-[200px] text-[13px] leading-relaxed">Select a mark on the page to change its style.</p>
	</div>
);

export default EmptyState;
