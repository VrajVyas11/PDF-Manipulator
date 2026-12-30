"use client";
// The list of files or pictures in Extract Images, Image to PDF and Compress.
import { cn } from "@/lib/utils";

const FOCUS = "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-p1";

/** A round button on the corner of a picture. It shows on hover, on focus, on touch screens, and while `active`. */
export function CornerButton({ icon: Icon, label, active, className, ...rest }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "relative z-10 flex size-10 items-center justify-center rounded-full opacity-0 transition-opacity duration-150 focus-visible:opacity-100 disabled:pointer-events-none group-focus-within/tile:opacity-100 group-hover/tile:opacity-100 [@media(pointer:coarse)]:opacity-100",
        active && "opacity-100",
        FOCUS,
        className,
      )}
      {...rest}
    >
      <span className={cn("flex size-8 items-center justify-center rounded-full transition-colors", active ? "bg-p1 text-black" : "bg-black/80 text-white hover:bg-black")}>
        <Icon size={16} strokeWidth={2.4} aria-hidden />
      </span>
    </button>
  );
}

/** Two short lines under a picture. */
export function Caption({ number, title, note }) {
  return (
    <div className="min-w-0 pt-2.5">
      <p className="truncate text-sm leading-snug text-white" title={title}>
        {number && <span className="mr-1.5 font-semibold tabular-nums">{number}</span>}
        <span className={cn(number ? "text-p5" : "font-medium")}>{title}</span>
      </p>
      {note && <p className="text-[13px] leading-snug tabular-nums text-p5/65">{note}</p>}
    </div>
  );
}
