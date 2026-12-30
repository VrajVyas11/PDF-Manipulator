"use client";
import { FileText } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A page or picture shown as a sheet, with its number and name below. `thumb` is a URL, undefined while
 * loading, null when there is none. `actions` sit on the lower corner and show on hover, on focus and on touch screens.
 */
export default function PageCard({ thumb, alt, title, note, badge, selected, dragging, actions }) {
  return (
    <div className="group/card relative flex h-full flex-col">
      <div className="relative aspect-[10/13] w-full">
        <div className="absolute inset-0 flex items-end justify-center">
        {thumb ? (
          // The picture must never become a browser drag: it would be taken for a file being uploaded.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumb}
            alt={alt || title || ""}
            draggable={false}
            className={cn(
              "pointer-events-none max-h-full max-w-full rounded-[3px] bg-white object-contain outline outline-1 outline-white/10 transition-[outline-color,transform] duration-200",
              !dragging && "group-hover/card:-translate-y-0.5",
              (selected || dragging) && "outline-2 outline-offset-4 outline-p1",
            )}
          />
        ) : (
          <span
            className={cn(
              "flex aspect-[1/1.414] h-full items-center justify-center rounded-[3px] bg-[#070b1c] text-p5/40",
              thumb === undefined && "animate-pulse",
              selected && "outline outline-2 outline-offset-4 outline-p1",
            )}
          >
            {thumb === null && <FileText size={24} strokeWidth={1.5} aria-label="No preview" />}
          </span>
        )}
        </div>
        {actions && (
          <div className="absolute bottom-1.5 right-1.5 flex gap-0.5 rounded-full bg-[#090e24] p-0.5 opacity-0 shadow-[inset_0_0_0_1px_rgba(122,146,236,0.45)] transition-opacity duration-150 focus-within:opacity-100 group-hover/card:opacity-100 [&_button]:h-8 [&_button]:min-w-8 [&_button]:rounded-full [&_button]:px-0 [@media(pointer:coarse)]:opacity-100 [@media(pointer:coarse)]:[&_button]:h-10 [@media(pointer:coarse)]:[&_button]:min-w-10">
            {actions}
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-col items-center px-1 pt-2.5 text-center">
        <p className="flex w-full items-baseline justify-center gap-1.5 text-[13px] leading-snug">
          {badge !== undefined && <span className={cn("shrink-0 font-semibold tabular-nums", selected ? "text-p1" : "text-p4")}>{badge}</span>}
          {title && (
            <span className={cn("truncate", badge === undefined ? "font-medium text-p4" : "text-p5/70")} title={title}>
              {title}
            </span>
          )}
        </p>
        {note && (
          <p className="w-full truncate text-[13px] leading-snug text-p5/55" title={note}>
            {note}
          </p>
        )}
      </div>
    </div>
  );
}
