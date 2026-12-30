import { JOBS, SITE_URL, TEXTS, TOOLS, UPDATED } from "@/lib/seo/site";

const sitemap = () => [
  { url: `${SITE_URL}/`, lastModified: UPDATED, images: [`${SITE_URL}/og/home.png`] },
  ...[...TOOLS, ...JOBS].map(({ slug }) => ({ url: `${SITE_URL}/${slug}`, lastModified: UPDATED, images: [`${SITE_URL}/og/${slug}.png`] })),
  ...TEXTS.map(({ slug }) => ({ url: `${SITE_URL}/${slug}`, lastModified: UPDATED })),
];

export default sitemap;
