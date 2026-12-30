import Link from "next/link";
import { TOOLS } from "@/lib/seo/site";

export const metadata = { title: "Page not found", robots: { index: false } };

// Next.js puts this page into the data of every other page, so it is only text.
const NotFound = () => (
  <section className="mx-auto w-full max-w-[1120px] px-5 sm:px-8 lg:pt-[8dvh]">
    <h1 className="font-display text-[30px] font-semibold leading-[1.1] tracking-[-0.045em] text-white md:text-[38px]">This page does not exist</h1>
    <p className="mb-8 mt-3 max-w-[52ch] text-base leading-relaxed text-p4/90">The address may be old or mistyped. All the tools are here.</p>
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {TOOLS.map(({ slug, name }) => (
        <li key={slug}>
          <Link
            href={`/${slug}`}
            prefetch={false}
            className="flex min-h-16 items-center justify-center rounded-[14px] bg-[#090e24] px-3 text-center font-display text-[15px] font-semibold text-p4 shadow-[inset_0_0_0_1px_rgba(122,146,236,0.3)] transition-colors hover:bg-[#121b45] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-p1"
          >
            {name}
          </Link>
        </li>
      ))}
    </ul>
  </section>
);

export default NotFound;
