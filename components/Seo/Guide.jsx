import Link from "next/link";
import { Plus } from "lucide-react";
import Art from "@/components/Core/Kit/Art";
import { cn } from "@/lib/utils";
import { JOBS, SITE_REPO, TEXTS, toolBySlug } from "@/lib/seo/site";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-p1";
const FRAME = "rounded-2xl bg-[#04060f] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.24)]";

const FOOT = cn("flex min-h-11 items-center rounded-lg transition-colors hover:text-white", FOCUS);

const Foot = () => (
  <footer className="border-t border-white/10 pt-6 text-sm text-p5/80">
    <nav aria-label="More pages">
      <ul className="flex flex-wrap gap-x-7">
        {[...JOBS, ...TEXTS].map(({ slug, name }) => (
          <li key={slug}>
            <Link href={`/${slug}`} prefetch={false} className={FOOT}>
              {name}
            </Link>
          </li>
        ))}
        <li>
          <a href={SITE_REPO} target="_blank" rel="noopener noreferrer" className={FOOT}>
            Source code
          </a>
        </li>
      </ul>
    </nav>
  </footer>
);

/** The text below a tool or on a page of its own, with the links to the pages that are not in the menu. */
export const Column = ({ children }) => (
  <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-14 px-5 py-14 sm:px-8 md:gap-20 md:py-20">
    {children}
    <Foot />
  </div>
);

const Heading = ({ children }) => <h2 className="mb-6 max-w-[26ch] text-balance font-display text-2xl font-semibold leading-tight tracking-[-0.035em] text-white md:mb-8 md:text-[32px]">{children}</h2>;
export const Text = ({ children, className }) => <p className={cn("text-pretty text-[15px] leading-relaxed text-p5", className)}>{children}</p>;
export const Name = ({ as: Tag = "h3", children }) => <Tag className="mb-1.5 font-display text-base font-semibold leading-snug tracking-[-0.02em] text-white">{children}</Tag>;

export const Steps = ({ title, steps }) => (
  <div>
    <Heading>{title}</Heading>
    <ol className="grid gap-3 md:grid-cols-3 md:gap-4">
      {steps.map((step, i) => (
        <li key={step.title} className={cn(FRAME, "p-5 md:p-6")}>
          <span aria-hidden className="mb-4 block font-display text-[28px] font-semibold leading-none tracking-[-0.04em] text-p1">
            {i + 1}
          </span>
          <Name>{step.title}</Name>
          <Text>{step.text}</Text>
        </li>
      ))}
    </ol>
  </div>
);

export const Features = ({ title, features }) => (
  <div>
    <Heading>{title}</Heading>
    <ul className="grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
      {features.map((feature) => (
        <li key={feature.title}>
          <Name>{feature.title}</Name>
          <Text>{feature.text}</Text>
        </li>
      ))}
    </ul>
  </div>
);

export const Faq = ({ faq }) => (
  <div>
    <Heading>Questions and answers</Heading>
    <div className="grid items-start gap-3 lg:grid-cols-2 lg:gap-4">
      {faq.map(({ q, a }) => (
        <details key={q} className={cn(FRAME, "group")}>
          <summary className={cn("flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-4 [&::-webkit-details-marker]:hidden", FOCUS)}>
            <h3 className="font-display text-[15px] font-semibold leading-snug tracking-[-0.02em] text-white">{q}</h3>
            <Plus size={18} strokeWidth={2.2} aria-hidden className="shrink-0 text-p1 transition-transform duration-200 group-open:rotate-45" />
          </summary>
          <Text className="px-5 pb-5">{a}</Text>
        </details>
      ))}
    </div>
  </div>
);

export const Related = ({ slugs }) => (
  <nav aria-label="Related tools">
    <Heading>Next steps</Heading>
    <ul className="grid gap-3 sm:grid-cols-3 md:gap-4">
      {slugs.map(toolBySlug).map(({ slug, name, link = name, art }) => (
        <li key={slug}>
          <Link href={`/${slug}`} className={cn("group/art flex h-full items-center gap-4 px-4 py-4 transition-[background-color,box-shadow] duration-200 hover:bg-[#090e24] hover:shadow-[inset_0_0_0_1px_rgba(122,146,236,0.6)] sm:flex-col sm:items-stretch sm:pt-6", FRAME, FOCUS)}>
            <Art name={art} id={`related-${art}`} className="h-14 w-24 shrink-0 sm:h-[92px] sm:w-full" />
            <span className="font-display text-[15px] font-semibold tracking-[-0.02em] text-white">{link}</span>
          </Link>
        </li>
      ))}
    </ul>
  </nav>
);
