"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const HOLD = 220;
const EDGE = 90;

const scrollerOf = (node) => {
  for (let n = node?.parentElement; n; n = n.parentElement) {
    const { overflowY } = getComputedStyle(n);
    if (/(auto|scroll)/.test(overflowY) && n.scrollHeight > n.clientHeight) return n;
  }
  return document.scrollingElement;
};

/**
 * Cards that can be dragged into a new order with a mouse, a finger (press and hold) or the arrow keys.
 * It uses pointer events, not the browser's own drag and drop, which treats pictures as files to upload.
 *
 * `items` need an `id`. `children(item, index, { dragging })` draws a card. Buttons and links inside a
 * card keep working. `onMove(from, to)` changes the order. `onPress(item, event)` is a click, tap, Enter or Space.
 */
export default function SortableGrid({ items, onMove, onPress, children, label = "Pages", className, style, disabled }) {
  const root = useRef(null);
  const nodes = useRef(new Map());
  const before = useRef(new Map());
  const drag = useRef(null);
  const [active, setActive] = useState(null);
  const latest = useRef({ items, onMove });
  latest.current = { items, onMove };

  const boxes = () => new Map([...nodes.current].map(([id, node]) => [id, node.getBoundingClientRect()]));

  // Cards slide from where they were to where they are now.
  useLayoutEffect(() => {
    const old = before.current;
    before.current = new Map();
    if (!old.size || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const [id, node] of nodes.current) {
      const from = old.get(id);
      if (!from || drag.current?.id === id) continue;
      const to = node.getBoundingClientRect();
      const [dx, dy] = [from.left - to.left, from.top - to.top];
      if (dx || dy) node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 180, easing: "ease-out" });
    }
  }, [items]);

  const move = (from, to) => {
    if (from === to || to < 0 || to >= latest.current.items.length) return;
    before.current = boxes();
    latest.current.onMove(from, to);
  };

  const place = () => {
    const d = drag.current;
    const node = d && nodes.current.get(d.id);
    if (!node) return;
    node.style.transform = "none";
    const box = node.getBoundingClientRect();
    node.style.transform = `translate(${d.x - d.grab[0] - box.left}px, ${d.y - d.grab[1] - box.top}px) scale(1.03)`;
  };
  useLayoutEffect(place);

  const follow = () => {
    const d = drag.current;
    if (!d?.on) return;
    place();
    const from = latest.current.items.findIndex((i) => i.id === d.id);
    const grid = root.current.getBoundingClientRect();
    for (const [id, node] of nodes.current) {
      if (id === d.id) continue;
      // The place of the card in the layout. While it slides, its visible box would undo the move just made.
      const left = grid.left + node.offsetLeft - root.current.offsetLeft;
      const top = grid.top + node.offsetTop - root.current.offsetTop;
      const { offsetWidth: width, offsetHeight: height } = node;
      if (d.x > left && d.x < left + width && d.y > top && d.y < top + height) {
        const to = latest.current.items.findIndex((i) => i.id === id);
        // Wait until the pointer passes the middle, so cards of different sizes do not swap back and forth.
        const past = to > from ? d.x > left + width * 0.35 || d.y > top + height * 0.5 : d.x < left + width * 0.65 || d.y < top + height * 0.5;
        if (past && d.settled !== `${from}:${to}`) {
          d.settled = `${to}:${from}`;
          move(from, to);
        }
        return;
      }
    }
    d.settled = null;
  };

  const stop = useRef(() => {});
  useEffect(() => () => stop.current(), []);

  const begin = (event, item) => {
    if (disabled || event.button > 0 || event.target.closest("button, a, input, select, textarea, [data-no-drag]")) return;
    const node = nodes.current.get(item.id);
    const box = node.getBoundingClientRect();
    const touch = event.pointerType === "touch";
    drag.current = { id: item.id, x: event.clientX, y: event.clientY, start: [event.clientX, event.clientY], grab: [event.clientX - box.left, event.clientY - box.top], on: false };
    const scroller = scrollerOf(root.current);
    let frame = 0;
    let timer = 0;

    const lift = () => {
      const d = drag.current;
      if (!d || d.on) return;
      d.on = true;
      setActive(item.id);
      navigator.vibrate?.(10);
      const tick = () => {
        if (!drag.current?.on) return;
        const view = scroller === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
        const { y } = drag.current;
        const speed = y < view.top + EDGE ? y - view.top - EDGE : y > view.bottom - EDGE ? y - view.bottom + EDGE : 0;
        if (speed) {
          scroller.scrollTop += speed / 6;
          follow();
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    const onMovePointer = (e) => {
      const d = drag.current;
      if (!d) return;
      const far = Math.hypot(e.clientX - d.start[0], e.clientY - d.start[1]);
      [d.x, d.y] = [e.clientX, e.clientY];
      if (!d.on) {
        if (touch && far > 8) end();
        else if (!touch && far > 5) lift();
      }
      if (drag.current?.on) {
        e.preventDefault();
        follow();
      }
    };
    const hold = (e) => drag.current?.on && e.preventDefault();
    const end = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMovePointer);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("touchmove", hold);
      const d = drag.current;
      drag.current = null;
      stop.current = () => {};
      if (!d?.on) return;
      // The browser sends a click after a drag. It must not press the card.
      const swallow = (e) => e.stopPropagation();
      window.addEventListener("click", swallow, { capture: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 60);
      const moved = nodes.current.get(d.id);
      if (moved) {
        const { transform } = moved.style;
        moved.style.transform = "";
        moved.animate([{ transform }, { transform: "none" }], { duration: 160, easing: "ease-out" });
      }
      setActive(null);
    };
    stop.current = end;
    window.addEventListener("pointermove", onMovePointer);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("touchmove", hold, { passive: false });
    if (touch) timer = setTimeout(lift, HOLD);
  };

  const onKeyDown = (event, index) => {
    if (disabled || event.target !== event.currentTarget) return;
    if (onPress && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      onPress(items[index], event);
      return;
    }
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    if (event.altKey || event.ctrlKey || event.shiftKey) move(index, index + step);
    else nodes.current.get(items[index + step]?.id)?.focus();
  };

  return (
    <ul ref={root} aria-label={label} className={cn("grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] md:gap-x-7 md:gap-y-8", className)} style={style} onDragStart={(e) => e.preventDefault()}>
      {items.map((item, index) => (
        <li
          key={item.id}
          ref={(node) => {
            if (node) nodes.current.set(item.id, node);
            else nodes.current.delete(item.id);
          }}
          tabIndex={0}
          aria-roledescription="Movable item"
          title={disabled ? undefined : "Drag to move. Or press Shift and an arrow key."}
          onPointerDown={(e) => begin(e, item)}
          onKeyDown={(e) => onKeyDown(e, index)}
          onClick={(e) => !disabled && !e.target.closest("button, a, input, select, textarea, [data-no-drag]") && onPress?.(item, e)}
          onContextMenu={(e) => drag.current && e.preventDefault()}
          className={cn(
            "relative select-none rounded-2xl outline-none [-webkit-touch-callout:none] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-p1",
            !disabled && (active === item.id ? "z-20 cursor-grabbing" : "cursor-grab"),
          )}
        >
          {children(item, index, { dragging: active === item.id })}
        </li>
      ))}
    </ul>
  );
}

/** Move one entry of a list. */
export const reorder = (list, from, to) => {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};
