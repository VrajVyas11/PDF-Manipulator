"use client";
import * as Radix from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FRAME, IconButton } from "./index";

/** A window over the whole page for looking at a PDF. */
export default function PreviewDialog({ title = "Preview", note, onClose, children }) {
  return (
    <Radix.Root open onOpenChange={(open) => !open && onClose()}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-[2px]" />
        <Radix.Content
          aria-describedby={undefined}
          className={cn("fixed inset-0 z-[61] flex flex-col overflow-hidden font-text text-p4 outline-none md:inset-[2.5dvh_max(2.5vw,calc(50vw-720px))] md:rounded-2xl", FRAME)}
        >
          <div className="flex shrink-0 items-center gap-3 px-4 py-2.5 md:px-5">
            <div className="min-w-0 flex-1">
              <Radix.Title className="truncate font-display text-base font-semibold leading-snug tracking-[-0.02em] text-white">{title}</Radix.Title>
              {note && <p className="truncate text-[13px] leading-snug text-p5/75">{note}</p>}
            </div>
            <IconButton icon={X} label="Close preview" onClick={onClose} />
          </div>
          <div data-fill className="min-h-0 flex-1 md:px-2.5 md:pb-2.5">{children}</div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
