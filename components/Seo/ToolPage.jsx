// A tool, and below its start screen the text about it. The text goes away while a file is open (StartScreen.module.css).
import { ChevronDown } from "lucide-react";
import { GUIDES } from "@/lib/seo/guides";
import { toolData } from "@/lib/seo/structuredData";
import BackToStage from "./BackToStage";
import { Column, Faq, Features, Related, Steps } from "./Guide";
import JsonLd from "./JsonLd";

export default function ToolPage({ slug, children }) {
  const { heading, steps, features, faq, related } = GUIDES[slug];
  return (
    <>
      <JsonLd data={toolData(slug)} />
      {children}
      <BackToStage data-guide id="how-it-works" aria-label="How it works" className="relative mt-6 lg:mt-8">
        <a
          href="#how-it-works"
          className="absolute bottom-full left-1/2 mb-2 flex min-h-11 -translate-x-1/2 items-center gap-1.5 rounded-xl px-4 text-[13px] text-p5/70 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-p1 [@media(max-height:639px)]:hidden"
        >
          How it works
          <ChevronDown size={16} aria-hidden />
        </a>
        <Column>
          <Steps title={heading} steps={steps} />
          <Features title="What you can do" features={features} />
          <Faq faq={faq} />
          <Related slugs={related} />
        </Column>
      </BackToStage>
    </>
  );
}
