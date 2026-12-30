export const SITE_NAME = "PDF Manipulator";
export const SITE_REPO = "https://github.com/VrajVyas11/PDF-Manipulator";

// The address in links, the sitemap and shared previews. Copies on other hosts also name this one as the original.
export const SITE_URL = (process.env.SITE_URL || "https://pdfmanipulator.vercel.app").replace(/\/+$/, "");

/** The measurement ID of Google Analytics, such as G-ABC123. Without it nothing of Google is loaded. */
export const GOOGLE_ANALYTICS_ID = /^G-[A-Z0-9]+$/.test(process.env.GOOGLE_ANALYTICS_ID ?? "") ? process.env.GOOGLE_ANALYTICS_ID : null;

/** The day the text of the pages last changed, for the sitemap. */
export const UPDATED = "2026-12-30";

/** Every tool page: its address, its name, its drawing in Art.jsx, and a fuller name for links where the short one is unclear. */
export const TOOLS = [
  { slug: "edit-pdf", name: "Edit PDF", art: "edit" },
  { slug: "merge-pdf", name: "Merge PDF", art: "merge" },
  { slug: "split-pdf", name: "Split PDF", art: "split" },
  { slug: "image-to-pdf", name: "Image to PDF", art: "image" },
  { slug: "compress-pdf", name: "Compress PDF", art: "compress" },
  { slug: "add-pages-to-pdf", name: "Add Pages", link: "Add pages to a PDF", art: "addpages" },
  { slug: "extract-images-from-pdf", name: "Extract Images", link: "Extract images from a PDF", art: "extract" },
  { slug: "word-to-pdf", name: "Word to PDF", art: "word" },
];

/** Pages for one job each. They open one of the tools above, set up for that job, and are linked at the bottom of every page. */
export const JOBS = [
  { slug: "sign-pdf", name: "Sign PDF", art: "edit" },
  { slug: "annotate-pdf", name: "Annotate PDF", art: "edit" },
  { slug: "redact-pdf", name: "Redact PDF", art: "edit" },
  { slug: "organize-pdf", name: "Organize PDF", art: "merge" },
  { slug: "rotate-pdf", name: "Rotate PDF", art: "addpages" },
  { slug: "delete-pdf-pages", name: "Delete PDF pages", art: "split" },
];

/** Pages that only hold text. */
export const TEXTS = [
  { slug: "privacy", name: "Privacy" },
];

export const toolBySlug = (slug) => [...TOOLS, ...JOBS].find((tool) => tool.slug === slug);
