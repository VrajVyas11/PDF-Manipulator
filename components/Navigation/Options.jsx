import Link from "next/link";

import Art from "../Core/Kit/Art";
import { navLinks } from "../../app/Constants/index";

const ART = { wordtopdf: "word" };

const Options = () => (
  <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
    {navLinks.slice(1, 9).map((card) => (
      <li key={card.id}>
        <Link
          href={card.URL}
          className="group/art flex h-full flex-col gap-5 overflow-hidden rounded-2xl bg-[#04060f] px-3.5 pb-4 pt-5 shadow-[inset_0_0_0_1px_rgba(122,146,236,0.24)] transition-[background-color,box-shadow] duration-200 hover:bg-[#090e24] hover:shadow-[inset_0_0_0_1px_rgba(122,146,236,0.6)] sm:px-4 sm:pt-6 lg:gap-3 lg:pt-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-p1"
        >
          <Art name={ART[card.id] || card.id} id={`home-${card.id}`} className="h-[76px] w-full sm:h-[92px] lg:h-[clamp(52px,calc(20dvh-72px),112px)]" />
          <span className="block">
            <span className="block font-display text-sm font-semibold leading-snug tracking-[-0.02em] text-white">{card.label}</span>
            <span className="mt-1 block text-pretty text-xs leading-relaxed text-p5/80">{card.description}</span>
          </span>
        </Link>
      </li>
    ))}
  </ul>
);

export default Options;
