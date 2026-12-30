"use client";
// Shown in place of a page that stopped working. Without it the whole window goes blank.
import { useEffect } from "react";
import { Button, pageClass } from "@/components/Core/Kit";
import { LOAD_ERROR, isLoadError, loadErrorNote } from "@/lib/loadError";

export default function PageError({ error }) {
  useEffect(() => console.error("The page stopped working:", error), [error]);
  const isLoading = isLoadError(error);
  return (
    <div className={pageClass(false)}>
      <section role="alert" className="flex flex-1 flex-col items-center justify-center gap-6 px-5 py-7 text-center">
        <div>
          <h1 className="font-display text-[30px] font-semibold leading-[1.1] tracking-[-0.045em] text-white">{isLoading ? LOAD_ERROR : "This page stopped working."}</h1>
          <p className="mx-auto mt-3 max-w-[52ch] text-balance text-base leading-relaxed text-p4/90">{isLoading ? loadErrorNote() : "Reload it and open your file again. Your files are still on your device."}</p>
        </div>
        <Button size="lg" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </section>
    </div>
  );
}
