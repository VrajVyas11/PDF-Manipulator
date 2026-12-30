// Turns a laid-out element into a PDF, in the browser: selectable text at the exact place, embedded
// fonts, borders, pictures and links, split over pages between lines.
import { PDFDocument } from 'pdf-lib';
import { Collector, applyFonts } from './collect';
import { FontBook } from './fonts';
import { PT, Painter } from './paint';
import { cutAll, prepareFlow } from './paginate';

/** Let the page breathe between two pieces of work. */
export const pause = () => new Promise((resolve) => setTimeout(resolve));

const picturesReady = (element) => Promise.all([...element.querySelectorAll('img')].map((img) => (img.complete ? null : img.decode().catch(() => null))));

/**
 * @param {HTMLElement} element attached to the document and laid out at the content width (1pt = 96/72px)
 * @param {{ width: number, height: number, margin?: { top?: number, right?: number, bottom?: number, left?: number } }} options sizes in points
 * @returns {Promise<{ bytes: Uint8Array, pageCount: number }>}
 *
 * The element is laid out with the fonts that get embedded while this runs, and is left as it was.
 * It honours `break-before`, `break-after`, `break-inside: avoid`, `orphans` and `widows`; the rows of
 * a `thead` are repeated on every page; `#id` links and headings become links and bookmarks.
 */
export async function domToPdf(element, { width, height, margin = {} }) {
  const { top = 0, bottom = 0, left = 0 } = margin;
  const book = new FontBook();
  const restore = await applyFonts(element, book);
  const collector = new Collector(book);
  try {
    await picturesReady(element);
    const doc = await PDFDocument.create();
    const flow = prepareFlow(collector.collect(element));
    const painter = new Painter(doc, book);
    await painter.prepare(flow);
    const slices = cutAll(flow, (height - top - bottom) / PT);
    for (const [i, slice] of slices.entries()) {
      painter.paintSlice(painter.addPage(width, height), flow, slice, { x: left, y: top });
      if (i % 10 === 9) await pause();
    }
    painter.finish();
    doc.setProducer('PDF Manipulator');
    doc.setCreator('PDF Manipulator');
    return { bytes: await doc.save(), pageCount: slices.length };
  } finally {
    collector.dispose();
    restore();
  }
}
