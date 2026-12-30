"use client";
import * as Radix from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";

/** A drop-down list. `options`: [{ value, label }], with text values that are not empty. */
export default function Select({ id, label, value, options, onChange }) {
  return (
    <Radix.Root value={value} onValueChange={onChange}>
      <Radix.Trigger
        id={id}
        aria-label={label}
        className="group flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-xl bg-[#04060f] px-3.5 text-left text-sm text-p4 shadow-[inset_0_0_0_1px_#2b3768] outline-none transition-shadow hover:shadow-[inset_0_0_0_1px_#4a5da8] focus-visible:shadow-[inset_0_0_0_1.5px_#2ef2ff] data-[state=open]:shadow-[inset_0_0_0_1.5px_#2ef2ff]"
      >
        <span className="min-w-0 truncate">
          <Radix.Value />
        </span>
        <ChevronDown size={16} strokeWidth={2.4} aria-hidden className="shrink-0 text-p1 transition-transform duration-200 group-data-[state=open]:rotate-180" />
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          position="popper"
          sideOffset={6}
          collisionPadding={10}
          className="z-[90] max-h-[min(320px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-2xl bg-[#060a1c] font-text shadow-[inset_0_0_0_1px_rgba(122,146,236,0.4),0_18px_50px_rgba(0,0,0,0.8)]"
        >
          <Radix.Viewport className="p-1.5">
            {options.map((option) => (
              <Radix.Item
                key={option.value}
                value={option.value}
                className="relative flex min-h-10 cursor-pointer select-none items-center justify-between gap-4 rounded-[10px] px-3 text-sm text-p5 outline-none data-[state=checked]:font-semibold data-[state=checked]:text-white data-[highlighted]:bg-[linear-gradient(#253575,#162561)] data-[highlighted]:text-white [@media(pointer:coarse)]:min-h-11"
              >
                <Radix.ItemText>{option.label}</Radix.ItemText>
                <Radix.ItemIndicator>
                  <Check size={15} strokeWidth={2.6} aria-hidden className="text-p1" />
                </Radix.ItemIndicator>
              </Radix.Item>
            ))}
          </Radix.Viewport>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
