// The addresses of the tools before December 2026.
const OLD = {
  MergePDFs: 'merge-pdf',
  SplitPDF: 'split-pdf',
  PDFEditor: 'edit-pdf',
  ImageToPDF: 'image-to-pdf',
  CompressPDF: 'compress-pdf',
  AddPages: 'add-pages-to-pdf',
  ExtractImages: 'extract-images-from-pdf',
  WordToPDF: 'word-to-pdf',
};

const DAY = 86400;

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  redirects: async () => Object.entries(OLD).map(([from, to]) => ({ source: `/${from}`, destination: `/${to}`, permanent: true })),
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    },
    {
      source: '/:folder(images|icons|fonts|pdfjs|og)/:path*',
      headers: [{ key: 'Cache-Control', value: `public, max-age=${DAY}, stale-while-revalidate=${30 * DAY}` }],
    },
  ],
};

export default nextConfig;
