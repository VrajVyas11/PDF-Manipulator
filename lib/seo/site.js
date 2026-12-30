export const SITE_NAME = "PDF Manipulator";
export const SITE_REPO = "https://github.com/VrajVyas11/PDF-Manipulator";

// The address in links, the sitemap and shared previews. Copies on other hosts also name this one as the original.
export const SITE_URL = (process.env.SITE_URL || "https://pdfmanipulator.vercel.app").replace(/\/+$/, "");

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

export const toolBySlug = (slug) => TOOLS.find((tool) => tool.slug === slug);
