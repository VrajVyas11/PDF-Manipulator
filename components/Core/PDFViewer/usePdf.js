import { useCallback, useEffect, useState } from "react";
import { openPdf } from "@/lib/pdfjs";
import { describePdfError } from "@/lib/pdfFile";

// PDF units are 1/72 inch, CSS pixels 1/96 inch. 100% zoom is the real size.
export const CSS_UNITS = 96 / 72;
const BATCH = 40;

const sizeOf = (page) => {
  const { width, height } = page.getViewport({ scale: CSS_UNITS });
  return { w: width, h: height };
};

/** Opens the PDF at `url`. `status` is "loading", "password", "error" or "ready". */
export function usePdf(url) {
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState({});

  useEffect(() => {
    let live = true;
    let doc;
    const open = async () => {
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      const opened = await openPdf(bytes, { password: attempt.password });
      if (!live) {
        opened.close();
        return;
      }
      doc = opened;
      const { pdf, pdfjs } = doc;
      // Start with the size of page 1 for all, then correct it: reading every page first would delay long files.
      const sizes = Array(pdf.numPages).fill(sizeOf(await pdf.getPage(1)));
      if (!live) return;
      setState({ status: "ready", pdf, pdfjs, sizes, locked: attempt.password !== undefined });
      for (let start = 1; start < sizes.length && live; start += BATCH) {
        const numbers = sizes.slice(start, start + BATCH).map((_, i) => start + i);
        const read = await Promise.all(numbers.map((i) => pdf.getPage(i + 1).then(sizeOf, () => sizes[i])));
        const changed = read.some((size, i) => size.w !== sizes[start + i].w || size.h !== sizes[start + i].h);
        read.forEach((size, i) => {
          sizes[start + i] = size;
        });
        if (live && changed) setState((s) => ({ ...s, sizes: [...sizes] }));
      }
    };
    open().catch((error) => {
      if (!live) return;
      if (error?.name === "PasswordException") setState({ status: "password", wrong: attempt.password !== undefined });
      else setState({ status: "error", message: describePdfError(error) });
    });
    return () => {
      live = false;
      doc?.close();
    };
  }, [url, attempt]);

  const retry = useCallback((password) => {
    setState((s) => ({ ...s, busy: true }));
    setAttempt({ password });
  }, []);

  return [state, retry];
}
