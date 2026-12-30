import { SITE_URL, TOOLS, UPDATED } from "@/lib/seo/site";

const sitemap = () => [
  { url: `${SITE_URL}/`, lastModified: UPDATED, images: [`${SITE_URL}/og/home.png`] },
  ...TOOLS.map(({ slug }) => ({ url: `${SITE_URL}/${slug}`, lastModified: UPDATED, images: [`${SITE_URL}/og/${slug}.png`] })),
];

export default sitemap;
