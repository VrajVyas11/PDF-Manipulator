"use client";
import { track } from "@/lib/track";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, Field, inputClass, useNotify } from "@/components/Core/Kit";
import { boxAt, boxesIn, clampScale, currentBox, MIN_SCALE, PAD, resolveScale, stack } from "./layout";
import { usePdf } from "./usePdf";
import { useFind } from "./useFind";
import { useGestures } from "./useGestures";
import { printPdf } from "./print";
import Page from "./Page";
import Thumbnails from "./Thumbnails";
import Toolbar from "./Toolbar";
import "./viewer.css";

// It fills a parent marked with data-fill, and has a height of its own anywhere else.
const FRAME = "relative flex h-[85dvh] max-h-[1000px] min-h-[460px] w-full flex-col overflow-hidden rounded-2xl bg-black text-left [[data-fill]_&]:h-full [[data-fill]_&]:max-h-none [[data-fill]_&]:min-h-0";
const ZOOM_STEP = 1.2;
// Below this width the thumbnails lie over the page instead of beside it.
const NARROW = 640;

function Centered({ children }) {
  return (
    <div className={cn(FRAME, "items-center justify-center p-6")}>
      <div className="flex w-full max-w-sm flex-col items-center gap-4 text-center">{children}</div>
    </div>
  );
}

function PasswordForm({ wrong, busy, onSubmit }) {
  const [password, setPassword] = useState("");
  return (
    <Centered>
      <p className="font-display text-lg font-semibold tracking-[-0.02em] text-white">This PDF has a password</p>
      <form
        className="flex w-full flex-col gap-4 text-left"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(password);
        }}
      >
        <Field label="Password" error={wrong && !busy && "That password is not right. Check it and try again."}>
          {(id) => <input id={id} type="password" autoComplete="off" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        <Button type="submit" loading={busy} disabled={!password}>
          Open
        </Button>
      </form>
    </Centered>
  );
}

function Reader({ doc, file }) {
  const { pdf, pdfjs, sizes, locked } = doc;
  const notify = useNotify();
  const root = useRef(null);
  const scroller = useRef(null);
  const [view, setView] = useState(null);
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  const [zoom, setZoom] = useState({ fit: "auto", page: 0 });
  const [turn, setTurn] = useState(0);
  const [thumbs, setThumbs] = useState(false);
  const [finding, setFinding] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [printing, setPrinting] = useState(null);

  const turned = useMemo(() => (turn % 180 ? sizes.map(({ w, h }) => ({ w: h, h: w })) : sizes), [sizes, turn]);
  const scale = view ? resolveScale(zoom, turned, view) : 1;
  const layout = useMemo(() => stack(turned.map(({ w, h }) => ({ w: w * scale, h: h * scale }))), [turned, scale]);
  const width = useMemo(() => Math.max(view?.w ?? 0, ...layout.boxes.map((b) => b.w + 2 * PAD)), [layout, view]);
  const height = view?.h ?? 0;
  const current = currentBox(layout, scroll.top, height);
  const [first, last] = boxesIn(layout, scroll.top - height / 2, height * 2);

  // Always the newest values, for code that runs outside of rendering.
  const now = useRef({});
  now.current = { ...now.current, layout, width, scale, current, view };

  useEffect(() => {
    const el = scroller.current;
    const read = () => root.current && setView({ w: el.clientWidth, h: el.clientHeight, outer: root.current.clientWidth, density: window.devicePixelRatio || 1 });
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scrollTo = useCallback((top, left, smooth) => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.current.scrollTo({ top, left, behavior: smooth && !calm ? "smooth" : "instant" });
  }, []);

  // When zoom, rotation, page sizes or the frame change, the point under `focus` stays where it is on screen.
  const before = useRef(null);
  const focus = useRef(null);
  useLayoutEffect(() => {
    const old = before.current;
    const el = scroller.current;
    if (old && (old.layout !== layout || old.width !== width)) {
      const at = focus.current ?? { x: old.view.w / 2, y: 0 };
      const x = focus.current ? at.x : view.w / 2;
      const page = boxAt(old.layout, old.top + at.y);
      const box = old.layout.boxes[page];
      const share = Math.min(1, (old.top + at.y - old.layout.tops[page]) / box.h);
      const across = (old.left + at.x - (old.width - box.w) / 2) / box.w;
      el.scrollTop = layout.tops[page] + share * layout.boxes[page].h - at.y;
      el.scrollLeft = (width - layout.boxes[page].w) / 2 + across * layout.boxes[page].w - x;
      setScroll({ top: el.scrollTop, left: el.scrollLeft });
    } else if (!old && view) {
      // A wide page further down makes the whole area wide. Start in its middle, where the first page is.
      el.scrollLeft = (width - view.w) / 2;
    }
    focus.current = null;
    if (view) before.current = { layout, width, view, top: el.scrollTop, left: el.scrollLeft };
  }, [layout, width, view]);

  const onScroll = (e) => {
    const { scrollTop: top, scrollLeft: left } = e.currentTarget;
    if (before.current) Object.assign(before.current, { top, left });
    setScroll({ top, left });
  };

  const goTo = useCallback(
    (index) => {
      const { layout: l, current: from } = now.current;
      scrollTo(Math.max(0, l.tops[index] - PAD / 2), undefined, Math.abs(index - from) <= 2);
    },
    [scrollTo],
  );

  const goToLink = useCallback(
    async (dest) => {
      try {
        const target = typeof dest === "string" ? await pdf.getDestination(dest) : dest;
        const ref = target[0];
        goTo(typeof ref === "number" ? ref : await pdf.getPageIndex(ref));
      } catch {
        notify.error("This link points to a page that is not in the PDF.");
      }
    },
    [pdf, goTo, notify],
  );

  const zoomTo = useCallback((next, at) => {
    const { view: v, scale: from } = now.current;
    focus.current = at ?? { x: v.w / 2, y: v.h / 2 };
    // A page fitted below the smallest zoom must not grow when zooming out.
    setZoom(from < MIN_SCALE ? Math.max(from, Math.min(next, 1)) : clampScale(next));
  }, []);
  useGestures(scroller, now, zoomTo);

  const startPage = useCallback(() => now.current.current, []);
  const find = useFind(finding ? pdf : null, startPage);
  const { active } = find;
  // Set while a match still has to be brought into view. Its place is known once its page has its text.
  const reveal = useRef(false);
  useEffect(() => {
    if (!active) return;
    reveal.current = true;
    const { layout: l, view: v } = now.current;
    const { scrollTop } = scroller.current;
    const seen = l.tops[active.page] < scrollTop + v.h && l.tops[active.page] + l.boxes[active.page].h > scrollTop;
    if (!seen) scrollTo(l.tops[active.page] - PAD / 2);
  }, [active, scrollTo]);
  const onReveal = useCallback(
    (index, x, y) => {
      if (!reveal.current) return;
      reveal.current = false;
      const { layout: l, width: w, view: v } = now.current;
      const el = scroller.current;
      const box = l.boxes[index];
      const top = l.tops[index] + y * box.h;
      const left = (w - box.w) / 2 + x * box.w;
      const visible = top > el.scrollTop + 24 && top < el.scrollTop + v.h - 48 && left > el.scrollLeft && left < el.scrollLeft + v.w - 48;
      if (!visible) scrollTo(top - v.h / 3, Math.max(0, left - v.w / 2));
    },
    [scrollTo],
  );

  useEffect(() => {
    const change = () => setFullScreen(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  const toggleFullScreen = () => (fullScreen ? document.exitFullscreen() : root.current.requestFullscreen()).catch(() => {});

  const printJob = useRef(null);
  useEffect(
    () => () => {
      printJob.current?.stop.abort();
      printJob.current?.remove?.();
    },
    [],
  );
  const print = async () => {
    printJob.current?.remove?.();
    const stop = new AbortController();
    printJob.current = { stop };
    setPrinting("Preparing to print");
    try {
      printJob.current.remove = await printPdf(pdf, file, { locked, signal: stop.signal, onProgress: (page, total) => setPrinting(`Preparing page ${page} of ${total}`) });
    } catch (error) {
      if (!stop.signal.aborted) notify.error("Printing did not start.", { cause: error, note: "Download the PDF and print it from your PDF app." });
    }
    if (!stop.signal.aborted) setPrinting(null);
  };

  const download = () => {
    const link = document.createElement("a");
    link.href = file;
    link.download = "document.pdf";
    link.click();
    track("file_saved");
  };

  const toggleFind = () => {
    setFinding(!finding);
    if (finding) find.setQuery("");
  };

  const onKeyDown = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const run = {
      f: () => (finding ? root.current.querySelector('input[aria-label="Find in this PDF"]').select() : setFinding(true)),
      "=": () => zoomTo(scale * ZOOM_STEP),
      "+": () => zoomTo(scale * ZOOM_STEP),
      "-": () => zoomTo(scale / ZOOM_STEP),
      0: () => zoomTo(1),
    }[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  };

  const narrow = (view?.outer ?? 0) < NARROW;
  return (
    <div ref={root} data-pdf-viewer onKeyDown={onKeyDown} className={cn(FRAME, fullScreen && "h-full max-h-none rounded-none")}>
      <Toolbar
        width={view?.outer ?? 0}
        current={current}
        total={sizes.length}
        onGo={goTo}
        scale={scale}
        fit={zoom.fit}
        onZoom={(way) => zoomTo(way > 0 ? scale * ZOOM_STEP : scale / ZOOM_STEP)}
        onFit={(fit) => setZoom({ fit, page: current })}
        thumbs={thumbs}
        onThumbs={() => setThumbs(!thumbs)}
        finding={finding}
        onFinding={toggleFind}
        find={find}
        onRotate={() => setTurn((turn + 90) % 360)}
        onPrint={print}
        printing={!!printing}
        onDownload={download}
        fullScreen={fullScreen}
        onFullScreen={document.fullscreenEnabled && toggleFullScreen}
      />
      <div className="relative flex min-h-0 flex-1">
        {thumbs && (
          <Thumbnails
            pdf={pdf}
            sizes={turned}
            turn={turn}
            current={current}
            onSelect={(index) => {
              goTo(index);
              if (narrow) setThumbs(false);
            }}
            className={narrow && "absolute inset-y-0 left-0 z-10 border-r border-[#7a92ec]/30"}
          />
        )}
        <div
          ref={scroller}
          tabIndex={0}
          role="region"
          aria-label="Pages of the PDF"
          onScroll={onScroll}
          className="min-w-0 flex-1 touch-pan-x touch-pan-y overflow-auto overscroll-contain [scrollbar-gutter:stable] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-p1/60"
        >
          <div className="relative" style={{ width, height: layout.total }}>
            {view &&
              Array.from({ length: last - first + 1 }, (_, n) => first + n).map((i) => (
                <Page
                  key={`${i}-${turn}`}
                  pdf={pdf}
                  pdfjs={pdfjs}
                  index={i}
                  scale={scale}
                  density={view.density}
                  turn={turn}
                  left={(width - layout.boxes[i].w) / 2}
                  top={layout.tops[i]}
                  width={layout.boxes[i].w}
                  height={layout.boxes[i].h}
                  hits={find.pages[i]}
                  activeHit={active?.page === i ? active.hit : undefined}
                  onReveal={onReveal}
                  onGoTo={goToLink}
                />
              ))}
          </div>
        </div>
        {printing && (
          <p role="status" className="absolute inset-x-0 bottom-4 z-10 mx-auto flex w-fit items-center gap-2.5 rounded-xl bg-[#090e24] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.3)] px-4 py-2.5 text-sm tabular-nums text-white">
            <Loader2 size={16} aria-hidden className="animate-spin text-p1" />
            {printing}
          </p>
        )}
      </div>
    </div>
  );
}

function Viewer({ file }) {
  const [state, retry] = usePdf(file);
  if (state.status === "ready") return <Reader doc={state} file={file} />;
  if (state.status === "password") return <PasswordForm wrong={state.wrong} busy={state.busy} onSubmit={retry} />;
  if (state.status === "error")
    return (
      <Centered>
        <p className="font-display text-lg font-semibold tracking-[-0.02em] text-white">The preview could not be shown</p>
        <p className="text-sm leading-relaxed text-p5">{state.message ?? "Something went wrong while opening the PDF. Try again."}</p>
        <Button tone="quiet" onClick={() => retry()}>
          Try again
        </Button>
      </Centered>
    );
  return (
    <Centered>
      <p role="status" className="flex items-center gap-3 text-sm text-p5">
        <Loader2 size={18} aria-hidden className="animate-spin text-p1" />
        Opening the PDF
      </p>
    </Centered>
  );
}

/** Shows the PDF at the object URL `file`, with zoom, find, thumbnails, rotate, print and download. */
const PDFViewer = ({ file }) =>
  file ? (
    <Viewer key={file} file={file} />
  ) : (
    <Centered>
      <p className="text-sm text-p5">There is no PDF to show yet.</p>
    </Centered>
  );

export default memo(PDFViewer);
