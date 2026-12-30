import { useEffect } from "react";

const spread = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

/** Zoom with two fingers on a touch screen, and with Ctrl + wheel, which is also what a trackpad pinch sends. */
export function useGestures(scroller, now, zoomTo) {
  useEffect(() => {
    const el = scroller.current;
    let pinch = null;

    const point = (x, y) => {
      const box = el.getBoundingClientRect();
      return { x: x - box.left, y: y - box.top };
    };
    const onWheel = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const pixels = e.deltaMode ? e.deltaY * 20 : e.deltaY;
      zoomTo(now.current.scale * Math.exp(-Math.max(-60, Math.min(60, pixels)) / 200), point(e.clientX, e.clientY));
    };
    const onStart = (e) => {
      pinch = e.touches.length === 2 ? { spread: spread(e.touches), scale: now.current.scale } : null;
    };
    const onMove = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const [a, b] = e.touches;
      zoomTo((pinch.scale * spread(e.touches)) / pinch.spread, point((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2));
    };
    const onEnd = () => {
      pinch = null;
    };

    const active = { passive: false };
    el.addEventListener("wheel", onWheel, active);
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, active);
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("wheel", onWheel, active);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove, active);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [scroller, now, zoomTo]);
}
