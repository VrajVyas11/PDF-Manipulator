// A page that only holds text: its title, a short start and its sections.
import { Column } from "./Guide";

export default function TextPage({ title, intro, children }) {
  return (
    <Column>
      <header>
        <h1 className="max-w-[24ch] text-balance font-display text-[30px] font-bold leading-[1.12] tracking-[-0.045em] text-white md:text-[42px]">{title}</h1>
        <p className="mt-4 max-w-[62ch] text-pretty text-base leading-relaxed text-p4/90 md:text-[17px]">{intro}</p>
      </header>
      {children}
    </Column>
  );
}
