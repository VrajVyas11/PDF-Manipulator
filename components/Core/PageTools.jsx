"use client";
// What Merge, Split and Add Pages have in common: the list of pages, the layout, the preview and the main action.
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { warmUp } from "@/lib/loadError";
import { count, drawThumbs, readPdf, readPdfFile, warmFiles } from "@/lib/pageFiles";
import { warmReader } from "@/lib/pdfjs";
import { ControlFrame, FRAME, OpenInfo, OpenTitle, useNotify, useObjectUrl } from "./Kit";
import PreviewDialog from "./Kit/PreviewDialog";

const Waiting = ({ children }) => (
  <div role="status" className="flex h-full min-h-64 flex-col items-center justify-center gap-3 text-sm text-p5">
    <Loader2 size={22} aria-hidden className="animate-spin text-p1" />
    {children}
  </div>
);

const loadViewer = () => import("./PDFViewer");
const PDFViewer = dynamic(loadViewer, { ssr: false, loading: () => <Waiting>Opening the preview</Waiting> });

const THUMB_FLUSH = 150;
const REBUILD_DELAY = 400;

/**
 * Pages of all added files. A page is { id, serial, source: { id, name, doc }, index, ...extra }, where `serial`
 * counts from 1 in the order of upload. `thumbs` maps page ids to pictures.
 */
export function usePageList() {
  const notify = useNotify();
  const [pages, setPages] = useState([]);
  const [thumbs, setThumbs] = useState({});
  const [reading, setReading] = useState(0);
  const session = useRef({ id: 0, sources: 0, pages: 0, urls: [], fresh: {} });

  const reset = useCallback(() => {
    const { id, urls } = session.current;
    urls.forEach((url) => URL.revokeObjectURL(url));
    session.current = { id: id + 1, sources: 0, pages: 0, urls: [], fresh: {} };
  }, []);
  useEffect(() => reset, [reset]);
  useEffect(() => warmUp(warmFiles, warmReader, loadViewer), []);

  const draw = useCallback(async (bytes, added) => {
    const own = session.current;
    const isActive = () => own === session.current;
    // Pictures arrive quickly. Showing them in groups keeps long lists smooth.
    const show = (id, url) => {
      if (!isActive()) return url && URL.revokeObjectURL(url);
      if (url) own.urls.push(url);
      if (!Object.keys(own.fresh).length) {
        setTimeout(() => {
          const { fresh } = own;
          own.fresh = {};
          if (isActive()) setThumbs((all) => ({ ...all, ...fresh }));
        }, THUMB_FLUSH);
      }
      own.fresh[id] = url;
    };
    try {
      await drawThumbs(bytes, added, isActive, show);
    } catch (error) {
      console.warn("Thumbnails unavailable:", error);
      added.forEach(({ id }) => show(id, null));
    }
  }, []);

  // `after` is the id of the page to insert behind, null for the start. Without it pages go to the end.
  const insert = useCallback((doc, name, { after, ...extra } = {}) => {
    const own = session.current;
    const source = { id: own.sources++, name, doc };
    const added = doc.getPageIndices().map((index) => ({ id: `${own.id}-${own.pages}`, serial: ++own.pages, source, index, ...extra }));
    setPages((all) => {
      const at = after === null ? 0 : all.findIndex(({ id }) => id === after) + 1 || all.length;
      return [...all.slice(0, at), ...added, ...all.slice(at)];
    });
    return added;
  }, []);

  const insertPdf = useCallback(
    async (bytes, name, options) => {
      const own = session.current;
      const doc = await readPdf(bytes);
      if (own !== session.current) return [];
      const added = insert(doc, name, options);
      draw(bytes, added);
      return added;
    },
    [insert, draw],
  );

  const addFiles = useCallback(
    async (files) => {
      const own = session.current;
      const problems = [];
      const read = [];
      setReading((n) => n + 1);
      for (const file of files) {
        try {
          const { bytes, doc } = await readPdfFile(file);
          if (own !== session.current) break;
          read.push([bytes, insert(doc, file.name)]);
        } catch (error) {
          problems.push(error);
        }
      }
      setReading((n) => n - 1);
      if (problems.length) {
        const [first, ...others] = problems;
        notify.error(first.message, { note: others.map(({ message }) => message).join(" "), cause: first.cause });
      }
      for (const [bytes, added] of read) await draw(bytes, added);
    },
    [insert, draw, notify],
  );

  const clear = useCallback(() => {
    reset();
    setPages([]);
    setThumbs({});
  }, [reset]);

  return { pages, setPages, thumbs, reading: reading > 0, addFiles, insertPdf, clear };
}

/** Props for the whole page, so a file dropped beside the drop zone is added too and does not replace the page. */
export const dropAnywhere = (onFiles) => ({
  onDragOver: (e) => e.dataTransfer.types.includes("Files") && e.preventDefault(),
  onDrop: (e) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    onFiles([...e.dataTransfer.files]);
  },
});

/** `build(input)` runs once per input, however often the result is asked for. */
export function useResult(input, build) {
  const last = useRef(null);
  const latest = useRef(build);
  latest.current = build;
  return useCallback(() => {
    if (last.current?.input !== input) {
      const made = { input, promise: latest.current(input) };
      made.promise.catch(() => {
        if (last.current === made) last.current = null;
      });
      last.current = made;
    }
    return last.current.promise;
  }, [input]);
}

/** Shows the PDF that `getBytes` resolves to in a window over the page. */
export function PreviewPanel({ getBytes, onClose, title }) {
  const notify = useNotify();
  const first = useRef(true);
  const close = useRef(onClose);
  close.current = onClose;
  const [blob, setBlob] = useState(null);
  const url = useObjectUrl(blob);

  useEffect(() => {
    let active = true;
    // While pages are being dragged, wait for the final order.
    const timer = setTimeout(
      () => {
        first.current = false;
        getBytes().then(
          (bytes) => active && setBlob(new Blob([bytes], { type: "application/pdf" })),
          (error) => {
            console.error("Preview failed:", error);
            if (!active) return;
            notify.error("The preview could not be made.", { note: "Try again, or leave out the page you added last.", cause: error });
            close.current();
          },
        );
      },
      first.current ? 0 : REBUILD_DELAY,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [getBytes, notify]);

  return (
    <PreviewDialog title={title} onClose={onClose}>
      {url ? <PDFViewer file={url} /> : <Waiting>Preparing the preview</Waiting>}
    </PreviewDialog>
  );
}

/** Keeps the end of the page clear of the floating ActionBar on small screens. */
const BarSpace = () => <div aria-hidden className="h-28 lg:hidden" />;

const RAIL_BAR = "lg:static lg:mt-auto lg:flex-col lg:items-stretch lg:gap-3 lg:rounded-none lg:bg-transparent lg:p-0 lg:shadow-none";

/** The result and the main action, always in view: a floating bar, or the foot of the control panel with `inRail`. */
export function ActionBar({ title, note, inRail, children }) {
  return (
    <>
      {!inRail && <BarSpace />}
      <div
        className={cn(
          "fixed inset-x-3 bottom-3 z-30 flex flex-col gap-3 rounded-2xl p-2.5 sm:flex-row sm:items-center sm:justify-between sm:pl-4 lg:sticky lg:inset-x-0 lg:bottom-3",
          FRAME,
          inRail && RAIL_BAR,
        )}
      >
        <div className="min-w-0 px-1 sm:px-0" role="status">
          <p className="truncate text-sm font-semibold leading-snug text-white">{title}</p>
          {note && <p className={cn("truncate text-[13px] leading-snug text-p5/75", inRail && "lg:whitespace-normal")}>{note}</p>}
        </div>
        <div className={cn("flex shrink-0 gap-2 [&>button]:max-sm:flex-1", inRail && "lg:[&>button]:flex-1 lg:[&>button]:px-2")}>{children}</div>
      </div>
    </>
  );
}

/**
 * A tool page with a file open: the title and the pages at the left, and one panel as high as the window at the right.
 * The panel holds `add` (more files), `tools` (buttons for everything on the page) and `controls`. On small screens it stands under the title.
 */
export function PageDesk({ art, title, info, add, tools, controls, children }) {
  return (
    <div className="flex flex-col gap-6 lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-8 lg:gap-y-4 xl:gap-x-10">
      <OpenTitle title={title}>{info}</OpenTitle>
      <aside className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:min-h-0">
        <ControlFrame art={art}>
          <div className="flex flex-col gap-2.5">
            {add}
            <div className="flex gap-2 [&>button]:min-w-0 [&>button]:flex-auto [&>button]:gap-1.5 [&>button]:px-1 [&>button]:text-[12.5px]">{tools}</div>
          </div>
          {controls}
        </ControlFrame>
      </aside>
      {/* The space at the sides keeps the outline of a chosen page inside the area that scrolls. */}
      <div className="flex min-w-0 flex-col gap-5 lg:-ml-2 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:py-2 lg:pl-2 lg:pr-3 lg:[justify-content:safe_center]">{children}</div>
      <BarSpace />
    </div>
  );
}

// Up to four pages stand large in the middle, side by side.
const FEW = [
  "",
  "lg:grid-cols-[minmax(0,17.5rem)]",
  "lg:grid-cols-[repeat(2,minmax(0,16.5rem))]",
  "lg:grid-cols-[repeat(3,minmax(0,16rem))]",
  "lg:grid-cols-[repeat(4,minmax(0,15rem))]",
];

/** The columns for `total` pages. */
export const pageGrid = (total) => cn("sm:grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))] md:gap-x-6 md:gap-y-7", FEW[total] && cn(FEW[total], "lg:justify-center"));

/** What is open, shown under the title of the page. */
export const Opened = ({ sources, total }) => (
  <OpenInfo name={sources.length === 1 ? sources[0].name : count(sources.length, "file")}>
    {count(total, "page")}
    {total > 1 && ". Drag to reorder"}
  </OpenInfo>
);
