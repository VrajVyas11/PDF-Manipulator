// Facts about the pages for search engines, in the vocabulary of schema.org.
import { GUIDES, HOME } from "./guides";
import { SITE_NAME, SITE_REPO, SITE_URL, TOOLS, toolBySlug } from "./site";

const url = (path) => new URL(path, `${SITE_URL}/`).href;
const FREE = { "@type": "Offer", price: "0", priceCurrency: "USD" };
const APP = { applicationCategory: "UtilitiesApplication", operatingSystem: "Any", browserRequirements: "Requires JavaScript", isAccessibleForFree: true, offers: FREE };

const questions = (faq) => ({ "@type": "FAQPage", mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
const graph = (...nodes) => ({ "@context": "https://schema.org", "@graph": nodes });

export const homeData = () =>
  graph(
    { "@type": "WebSite", "@id": url("/#site"), name: SITE_NAME, alternateName: ["PDFManipulator", new URL(SITE_URL).hostname], url: url("/"), description: HOME.description, inLanguage: "en" },
    { "@type": "WebApplication", "@id": url("/#app"), name: SITE_NAME, url: url("/"), description: HOME.description, image: url("/og/home.png"), sameAs: [SITE_REPO], featureList: TOOLS.map(({ name }) => name), ...APP },
    questions(HOME.faq),
  );

export function toolData(slug) {
  const { title, description, features, faq } = GUIDES[slug];
  const { name } = toolBySlug(slug);
  return graph(
    { "@type": "WebApplication", name: `${name}, ${SITE_NAME}`, headline: title, url: url(slug), description, image: url(`/og/${slug}.png`), isPartOf: { "@id": url("/#site") }, featureList: features.map((feature) => feature.title), ...APP },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: SITE_NAME, item: url("/") },
        { "@type": "ListItem", position: 2, name, item: url(slug) },
      ],
    },
    questions(faq),
  );
}
