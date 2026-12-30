"use client";
import { memo, useMemo, useRef, useState } from "react";
import { Check, CheckCheck, Eye, SquareDashed, Trash2 } from "lucide-react";
import { Button, DropZone, Field, inputClass, pageClass, StartScreen, Segmented, useNotify, Workspace } from "@/components/Core/Kit";
import SortableGrid, { reorder } from "@/components/Core/Kit/SortableGrid";
import PageCard from "@/components/Core/Kit/PageCard";
import { ActionBar, Opened, PageDesk, PreviewPanel, dropAnywhere, pageGrid, usePageList, useResult } from "@/components/Core/PageTools";
import { baseName, buildPdf, count, saveFiles } from "@/lib/pageFiles";
import { addPicks, chunk, formatRanges, parseRanges, rangeLabel, removePick, toRanges } from "@/lib/pageRanges";

const MODES = [
  { value: "one", label: "One file" },
  { value: "range", label: "File per range" },
  { value: "page", label: "File per page" },
  { value: "every", label: "Every few pages" },
];

const Tile = memo(function Tile({ thumb, number, note, selected, dragging }) {
  return (
    <PageCard
      thumb={thumb}
      alt={`Page ${number}${selected ? ", chosen" : ""}`}
      selected={selected}
      dragging={dragging}
      note={note}
      badge={
        <span className="inline-flex items-center gap-1.5">
          {number}
          {selected && <Check size={14} strokeWidth={3} aria-hidden />}
        </span>
      }
    />
  );
});

/** Puts the chosen pages in the order they were typed, using only the places they already have. */
const arrange = (pages, picks) => {
  const chosen = [...new Set(picks.map(({ page }) => page))];
  const bySerial = new Map(pages.map((page) => [page.serial, page]));
  const taken = new Set(chosen);
  let next = 0;
  return pages.map((page) => (taken.has(page.serial) ? bySerial.get(chosen[next++]) : page));
};

const outputsOf = (mode, picks, size) => {
  if (mode === "range") return toRanges(picks);
  const all = picks.map(({ page }) => page);
  if (mode === "one") return all.length ? [all] : [];
  return chunk(all, mode === "page" ? 1 : size);
};

export default function SplitPdf() {
  const notify = useNotify();
  const { pages, setPages, thumbs, reading, addFiles, clear } = usePageList();
  const [mode, setMode] = useState("one");
  const [every, setEvery] = useState("2");
  const [picks, setPicks] = useState([]);
  const [text, setText] = useState("");
  const [error, setError] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  // The order before typing began, so half-typed ranges leave no trace.
  const untyped = useRef(null);
  const anchor = useRef(null);

  const total = pages.length;
  const size = /^\d+$/.test(every.trim()) ? Number(every) : 0;
  const wrongSize = mode === "every" && !size;
  // Cutting up a whole file needs no choice of pages first.
  const usesAll = !text.trim() && (mode === "page" || mode === "every");

  const job = useMemo(() => {
    const chosen = usesAll ? pages.map((page) => ({ page: page.serial, starts: false })) : picks;
    const bySerial = new Map(pages.map((page) => [page.serial, page]));
    return error || wrongSize ? [] : outputsOf(mode, chosen, size).map((numbers) => ({ numbers, pages: numbers.map((n) => bySerial.get(n)) }));
  }, [pages, picks, mode, size, usesAll, error, wrongSize]);

  const getFiles = useResult(job, async (parts) => {
    const files = [];
    for (const part of parts) files.push(await buildPdf(part.pages));
    return files;
  });
  const getPreview = useResult(getFiles, async (get) => (await get())[0]);

  const choose = (next, order = pages) => {
    untyped.current = null;
    setPages(order);
    setPicks(next);
    setText(formatRanges(next));
    setError(null);
  };

  const type = (value) => {
    untyped.current ||= pages.map((page) => page.serial);
    setText(value);
    try {
      const next = parseRanges(value, total);
      const place = new Map(untyped.current.map((serial, i) => [serial, i]));
      const before = [...pages].sort((a, b) => (place.get(a.serial) ?? total + a.serial) - (place.get(b.serial) ?? total + b.serial));
      setPages(arrange(before, next));
      setPicks(next);
      setError(null);
    } catch (problem) {
      setError(problem.message);
    }
  };

  const press = (page, event) => {
    const order = pages.map(({ serial }) => serial);
    const from = order.indexOf(anchor.current);
    const to = order.indexOf(page.serial);
    anchor.current = page.serial;
    if (event.shiftKey && from >= 0) choose(addPicks(picks, order.slice(Math.min(from, to), Math.max(from, to) + 1), order));
    else if (picks.some((pick) => pick.page === page.serial)) choose(removePick(picks, page.serial));
    else choose(addPicks(picks, [page.serial], order));
  };

  const move = (from, to) => {
    const order = reorder(pages, from, to);
    const place = new Map(order.map(({ serial }, i) => [serial, i]));
    choose([...picks].sort((a, b) => place.get(a.page) - place.get(b.page)), order);
  };

  const startOver = () => {
    clear();
    setPreviewing(false);
    setPicks([]);
    setText("");
    setError(null);
    untyped.current = null;
    anchor.current = null;
  };

  const download = async () => {
    setSaving(true);
    try {
      const built = await getFiles();
      const name = baseName(pages[0].source.name);
      const used = new Map();
      const files = job.map(({ numbers }, i) => {
        const label = toRanges(numbers.map((page) => ({ page }))).map(rangeLabel).join(", ");
        const short = label.length > 60 ? `${label.slice(0, 60)}...` : label;
        const base = job.length === 1 ? `${name}-split` : `${name} ${numbers.length === 1 ? "page" : "pages"} ${short}`;
        used.set(base, (used.get(base) ?? 0) + 1);
        return { name: `${base}${used.get(base) > 1 ? ` (${used.get(base)})` : ""}.pdf`, bytes: built[i] };
      });
      await saveFiles(files, `${name}-split.zip`);
    } catch (problem) {
      console.error("Split failed:", problem);
      notify.error("The PDF could not be split.", { note: "It may be damaged. Try fewer pages, or another copy of the file.", cause: problem });
    } finally {
      setSaving(false);
    }
  };

  const has = total > 0;
  const sources = [...new Set(pages.map(({ source }) => source))];
  const several = sources.length > 1;
  const chosen = useMemo(() => new Set(picks.map(({ page }) => page)), [picks]);
  const ready = job.length > 0;
  const pageCount = job.reduce((sum, part) => sum + part.pages.length, 0);

  let summary = `${count(job.length, "PDF")} with ${count(pageCount, "page")}`;
  let detail = job.length > 1 ? "Saved together in a zip file" : "Saved as one PDF";
  if (usesAll && ready) detail = `All pages are used. ${detail}`;
  if (!ready) {
    summary = error || wrongSize ? "Nothing to save yet" : "No pages chosen";
    detail = error ? "Correct the page ranges first" : wrongSize ? "Type how many pages go in each PDF" : "Pick pages, or type their numbers";
  }

  const dropZone = (
    <DropZone
      multiple
      compact
      busy={reading}
      accept="application/pdf,.pdf"
      title={reading ? "Reading your file" : has ? "Add another PDF" : "Choose a PDF"}
      onFiles={addFiles}
    />
  );

  return (
    <div className={pageClass(has)} {...dropAnywhere(addFiles)}>
      {!has && (
        <StartScreen art="split" title="Split PDF" text="Take out the pages you need, in any order, as one PDF or several.">
          {dropZone}
        </StartScreen>
      )}
      {has && (
        <Workspace>
          <PageDesk
            art="split"
            title="Split PDF"
            info={<Opened sources={sources} total={total} />}
            add={dropZone}
            tools={
              <>
                <Button tone="quiet" icon={CheckCheck} disabled={chosen.size === total} onClick={() => choose(pages.map((page) => ({ page: page.serial, starts: false })))}>
                  Select all
                </Button>
                <Button tone="quiet" icon={SquareDashed} disabled={!chosen.size && !text} onClick={() => choose([])}>
                  Select none
                </Button>
                <Button tone="quiet" icon={Trash2} aria-label={several ? "Remove files" : "Remove file"} onClick={startOver}>
                  Remove
                </Button>
              </>
            }
            controls={
              <>
                <Segmented label="How to split" value={mode} options={MODES} onChange={setMode} className="grid w-full grid-cols-2 [&>button]:px-1" />
                <Field label="Pages" error={error} note={usesAll ? "Leave this empty to use all pages." : undefined}>
                  {(id) => (
                    <input
                      id={id}
                      value={text}
                      onChange={(e) => type(e.target.value)}
                      aria-invalid={!!error}
                      autoComplete="off"
                      placeholder="1-5, 7, 10-12"
                      className={inputClass}
                    />
                  )}
                </Field>
                {mode === "every" && (
                  <Field label="Pages in each PDF" error={wrongSize ? "Type a number from 1." : null}>
                    {(id) => <input id={id} value={every} inputMode="numeric" autoComplete="off" onChange={(e) => setEvery(e.target.value)} className={inputClass} />}
                  </Field>
                )}
                <ActionBar inRail title={summary} note={detail}>
                  <Button size="lg" tone="quiet" icon={Eye} disabled={!ready} onClick={() => setPreviewing((on) => !on)}>
                    Preview
                  </Button>
                  <Button size="lg" icon="/images/ButtonUtils/download.svg" disabled={!ready} loading={saving} onClick={download}>
                    Download
                  </Button>
                </ActionBar>
              </>
            }
          >
            {ready && previewing && (
              <PreviewPanel title={job.length > 1 ? `Preview of the first of ${job.length} PDFs` : "Preview"} getBytes={getPreview} onClose={() => setPreviewing(false)} />
            )}
            <SortableGrid items={pages} onMove={move} onPress={press} className={pageGrid(total)}>
              {(page, i, { dragging }) => (
                <Tile
                  thumb={thumbs[page.id]}
                  number={page.serial}
                  note={several ? `Page ${page.index + 1}, ${page.source.name}` : undefined}
                  selected={chosen.has(page.serial)}
                  dragging={dragging}
                />
              )}
            </SortableGrid>
          </PageDesk>
        </Workspace>
      )}
    </div>
  );
}
