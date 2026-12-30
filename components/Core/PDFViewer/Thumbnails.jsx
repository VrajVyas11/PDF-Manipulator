import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { boxesIn, stack } from "./layout";

const WIDTH = 104;
const CAPTION = 30;
const DENSITY = 2;

/** Small pictures of the pages in view, drawn one after the other and then kept. */
function usePictures(pdf, turn, first, last) {
  const [pictures, setPictures] = useState({});
  const kept = useRef(pictures);

  useEffect(() => {
    kept.current = {};
    setPictures({});
  }, [pdf, turn]);

  useEffect(() => {
    let live = true;
    let task;
    const draw = async (index) => {
      const page = await pdf.getPage(index + 1);
      if (!live) return;
      const rotation = (page.rotate + turn) % 360;
      const scale = (WIDTH * DENSITY) / page.getViewport({ scale: 1, rotation }).width;
      const viewport = page.getViewport({ scale, rotation });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.max(1, Math.round(viewport.height));
      task = page.render({ canvas, viewport });
      await task.promise;
      const url = canvas.toDataURL("image/jpeg", 0.8);
      canvas.width = 0;
      if (!live) return;
      kept.current = { ...kept.current, [index]: url };
      setPictures(kept.current);
    };
    const run = async () => {
      for (let i = first; i <= last && live; i += 1) {
        // A page that cannot be drawn keeps its empty frame.
        if (!kept.current[i]) await draw(i).catch(() => {});
      }
    };
    const timer = setTimeout(run, 80);
    return () => {
      live = false;
      clearTimeout(timer);
      task?.cancel();
    };
  }, [pdf, turn, first, last]);

  return pictures;
}

export default function Thumbnails({ pdf, sizes, turn, current, onSelect, className }) {
  const list = useRef(null);
  const [view, setView] = useState({ top: 0, height: 600 });
  const layout = useMemo(() => stack(sizes.map(({ w, h }) => ({ w: WIDTH, h: (WIDTH * h) / w + CAPTION })), 10, 12), [sizes]);
  const [first, last] = boxesIn(layout, view.top, view.height);
  const pictures = usePictures(pdf, turn, first, last);

  useEffect(() => {
    const el = list.current;
    const read = () => setView({ top: el.scrollTop, height: el.clientHeight });
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Keep the current page in sight while the document scrolls.
  useEffect(() => {
    const el = list.current;
    const top = layout.tops[current];
    const bottom = top + layout.boxes[current].h;
    if (top < el.scrollTop || bottom > el.scrollTop + el.clientHeight) el.scrollTop = top - (el.clientHeight - layout.boxes[current].h) / 2;
  }, [current, layout]);

  return (
    <nav
      ref={list}
      aria-label="Pages"
      onScroll={(e) => setView({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}
      className={cn("w-[148px] shrink-0 overflow-y-auto overflow-x-hidden overscroll-contain bg-[#070b1c]", className)}
    >
      <div className="relative" style={{ height: layout.total }}>
        {Array.from({ length: last - first + 1 }, (_, n) => first + n).map((i) => (
          <button
            key={i}
            type="button"
            aria-label={`Page ${i + 1}`}
            aria-current={i === current ? "page" : undefined}
            onClick={() => onSelect(i)}
            className="group absolute left-[17px] text-center focus-visible:outline-none"
            style={{ top: layout.tops[i], width: WIDTH, height: layout.boxes[i].h }}
          >
            <span
              className={cn(
                "block overflow-hidden rounded-[3px] bg-white/90 outline outline-2 outline-offset-2 transition-[outline-color]",
                i === current ? "outline-p1" : "outline-transparent group-hover:outline-white/40 group-focus-visible:outline-p5",
              )}
              style={{ height: layout.boxes[i].h - CAPTION }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {pictures[i] && <img src={pictures[i]} alt="" draggable={false} className="h-full w-full" />}
            </span>
            <span className={cn("mt-1.5 block text-[13px] leading-6 tabular-nums tracking-normal", i === current ? "font-semibold text-white" : "text-p5/70")}>{i + 1}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
