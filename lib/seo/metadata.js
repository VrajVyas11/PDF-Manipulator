import { GUIDES, HOME } from "./guides";
import { SITE_NAME, toolBySlug } from "./site";

const page = ({ path, title, shown, description, image, alt }) => ({
  title,
  description,
  alternates: { canonical: path },
  openGraph: { type: "website", siteName: SITE_NAME, locale: "en_US", url: path, title: shown, description, images: [{ url: image, width: 1200, height: 630, alt }] },
  twitter: { card: "summary_large_image", title: shown, description, images: [{ url: image, alt }] },
});

export const homeMetadata = page({ path: "/", title: { absolute: HOME.title }, shown: HOME.title, description: HOME.description, image: "/og/home.png", alt: `${SITE_NAME}, free PDF tools in the browser` });

/** A page that only holds text. It shares the picture of the home page. */
export const textMetadata = ({ slug, title, description }) => page({ path: `/${slug}`, title, shown: title, description, image: "/og/home.png", alt: `${SITE_NAME}, free PDF tools in the browser` });

export function toolMetadata(slug) {
  const { title, description } = GUIDES[slug];
  return page({ path: `/${slug}`, title, shown: title, description, image: `/og/${slug}.png`, alt: `${toolBySlug(slug).name} with ${SITE_NAME}` });
}
