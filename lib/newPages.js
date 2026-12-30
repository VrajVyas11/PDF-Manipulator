// Makes the PDF pages that Add Pages puts between the others. Sizes are [width, height] in points.
import { PDFDocument } from "pdf-lib";
import { imagesToPdf } from "./imagesToPdf";

export async function blankPage(size) {
  const doc = await PDFDocument.create();
  doc.addPage(size);
  return doc.save();
}

/** One page per picture, each picture as large as fits. `skipped` names the files that are no pictures. */
export async function picturePages(files, [width, height]) {
  const { files: made, skipped } = await imagesToPdf(
    files.map((file) => ({ file, rotation: 0 })),
    { paper: "fit", direction: "auto", margin: "none" },
  );
  if (!made.length) return { bytes: null, skipped };
  const doc = await PDFDocument.load(await made[0].blob.arrayBuffer());
  for (const page of doc.getPages()) {
    const own = page.getSize();
    const scale = Math.min(width / own.width, height / own.height);
    page.scaleContent(scale, scale);
    page.setSize(width, height);
    page.translateContent((width - own.width * scale) / 2, (height - own.height * scale) / 2);
  }
  return { bytes: await doc.save(), skipped };
}
