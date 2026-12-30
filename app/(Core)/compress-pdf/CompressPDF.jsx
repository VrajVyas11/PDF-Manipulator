"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowRight, Download, Eye, FileX, Loader2, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, DropZone, Field, IconButton, OpenInfo, pageClass, StartScreen, Progress, Segmented, useNotify, useObjectUrl, Workspace } from "@/components/Core/Kit";
import PreviewDialog from "@/components/Core/Kit/PreviewDialog";
import { ActionBar, PageDesk, dropAnywhere } from "@/components/Core/PageTools";
import { describePdfError, formatSize, isPdfFile } from "@/lib/pdfFile";
import { warmUp } from "@/lib/loadError";
import { baseName, count, drawThumbs, saveFile, saveFiles, warmFiles } from "@/lib/pageFiles";
import { warmReader } from "@/lib/pdfjs";

const loadViewer = () => import("@/components/Core/PDFViewer");
const PDFViewer = dynamic(loadViewer, { ssr: false });

const MAX_SIZE = 50 * 1024 * 1024;
const PRESETS = [
  { value: 0.2, label: "Smaller", note: "Pictures lose some detail. Good for email and the web." },
  { value: 0.5, label: "Balanced", note: "A good mix of size and quality for most files." },
  { value: 0.9, label: "Best", note: "Pictures stay close to the original. The file shrinks less." },
];

const problemWith = (file) => {
  if (!isPdfFile(file)) return `“${file.name}” is not a PDF file.`;
  if (!file.size) return `“${file.name}” is empty.`;
  if (file.size > MAX_SIZE) return `“${file.name}” is larger than 50 MB. Split it first, then compress the parts.`;
  return null;
};
const saved = (before, after) => `${Math.min(99, Math.max(1, Math.round((1 - after / before) * 100)))}% smaller`;

const FIGURE = "whitespace-nowrap font-display text-base md:text-lg font-semibold leading-snug tracking-[-0.015em] tabular-nums";
const TEXT = "mt-1.5 max-w-[48ch] text-sm leading-relaxed";

function Outcome({ item: { file, status, result, error } }) {
  if (status === "error") return <p className={cn(TEXT, "text-rose-300")}>{error}</p>;
  if (status !== "done" || result.unchanged)
    return (
      <>
        <p className={cn(FIGURE, "text-white")}>{formatSize(file.size)}</p>
        {result?.unchanged && <p className={cn(TEXT, "text-p5")}>Already as small as it gets at this quality, so it stays as it was.</p>}
      </>
    );
  return (
    <>
      <p className={cn(FIGURE, "flex flex-wrap items-center gap-x-2")}>
        <span className="text-p5/60">{formatSize(file.size)}</span>
        <ArrowRight size={16} aria-label="to" className="shrink-0 text-p5/60" />
        <span className="text-white">{formatSize(result.size)}</span>
      </p>
      <p className="mt-1 text-sm font-medium text-emerald-300">{saved(file.size, result.size)}</p>
      {result.flattened && <p className={cn(TEXT, "text-amber-200/90")}>The pages became pictures to save space, so text can no longer be selected. Choose a higher quality to keep it.</p>}
    </>
  );
}

function FirstPage({ item, large }) {
  const { thumb, status } = item;
  return (
    <div className={cn("relative shrink-0 self-start", large ? "w-28 sm:w-32 xl:w-52" : "w-20 md:w-28")}>
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" draggable={false} className="w-full rounded-[4px] bg-white" />
      ) : (
        <div className={cn("flex aspect-[1/1.414] items-center justify-center rounded-[4px]", thumb === null ? "bg-[#070b1c] text-p5/60" : "animate-pulse bg-[#070b1c]")}>
          {thumb === null && <FileX size={26} strokeWidth={1.6} aria-label="This file cannot be shown" />}
        </div>
      )}
      {status === "busy" && (
        <span className="absolute inset-0 flex items-center justify-center rounded-[4px] bg-black/55">
          <Loader2 size={30} className="animate-spin text-p1" aria-label="Compressing" />
        </span>
      )}
    </div>
  );
}

function Row({ item, large, busy, viewing, onView, onDownload, onRemove }) {
  const { file, status } = item;
  return (
    <li className="flex gap-4 border-t border-[#7a92ec]/25 py-6 first:border-t-0 first:pt-0 md:gap-6">
      <FirstPage item={item} large={large} />
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-[15px] text-p5" title={file.name}>
            {file.name}
          </p>
          <IconButton icon={X} label={`Remove ${file.name}`} disabled={busy} onClick={onRemove} className="-mr-2.5 shrink-0" />
        </div>
        <Outcome item={item} />
        {status === "done" && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" tone="quiet" icon={Eye} aria-label={viewing ? `Close the preview of ${file.name}` : `Preview ${file.name}`} aria-expanded={viewing} onClick={onView}>
              {viewing ? "Close" : "Preview"}
            </Button>
            <Button size="sm" tone="quiet" icon={Download} aria-label={`Download ${file.name}`} onClick={onDownload}>
              Download
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}

function Preview({ item, onClose }) {
  const url = useObjectUrl(item.result.blob);
  return (
    <PreviewDialog note={item.file.name} onClose={onClose}>
      {url && <PDFViewer file={url} />}
    </PreviewDialog>
  );
}

export default function CompressPDF() {
  const notify = useNotify();
  useEffect(() => warmUp(warmFiles, warmReader, () => import("@/lib/compressPdf"), loadViewer), []);
  const [items, setItems] = useState([]);
  const [quality, setQuality] = useState(0.5);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [viewId, setViewId] = useState(null);
  const [saving, setSaving] = useState(false);
  const nextId = useRef(0);
  const alive = useRef(true);
  const latest = useRef(items);
  latest.current = items;
  const drawing = useRef(Promise.resolve());
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      latest.current.forEach(({ thumb }) => thumb && URL.revokeObjectURL(thumb));
    };
  }, []);

  const wanted = (id) => alive.current && latest.current.some((item) => item.id === id);
  const drawFirstPage = async ({ id, file }) => {
    const show = (thumb) => {
      if (wanted(id)) setItems((list) => list.map((item) => (item.id === id ? { ...item, thumb } : item)));
      else if (thumb) URL.revokeObjectURL(thumb);
    };
    if (!wanted(id)) return;
    try {
      await drawThumbs(new Uint8Array(await file.arrayBuffer()), [{ id, index: 0 }], () => wanted(id), (_, url) => show(url));
    } catch {
      // Protected and damaged files. Compressing says what is wrong with them.
      show(null);
    }
  };

  const remove = (gone) => {
    gone.forEach(({ thumb }) => thumb && URL.revokeObjectURL(thumb));
    setItems((list) => list.filter((item) => !gone.includes(item)));
  };

  const addFiles = (files) => {
    const problems = files.map(problemWith).filter(Boolean);
    if (problems.length) notify.error(problems.length === 1 ? problems[0] : `${problems.length} files were left out.`, { note: problems.length > 1 ? problems.join(" ") : undefined });
    const added = files.filter((file) => !problemWith(file)).map((file) => ({ id: nextId.current++, file, status: "waiting" }));
    if (!added.length) return;
    setItems((list) => [...list, ...added]);
    // One after another, so that many files do not open at once.
    for (const item of added) drawing.current = drawing.current.then(() => drawFirstPage(item));
  };

  const changeQuality = (value) => {
    setQuality(value);
    setViewId(null);
    // The results belong to the old quality.
    setItems((list) => list.map(({ id, file, thumb }) => ({ id, file, thumb, status: "waiting" })));
  };

  const waiting = items.filter((item) => item.status === "waiting");
  const done = items.filter((item) => item.status === "done");
  const viewed = done.find((item) => item.id === viewId);
  const before = done.reduce((sum, item) => sum + item.file.size, 0);
  const after = done.reduce((sum, item) => sum + item.result.size, 0);
  const preset = PRESETS.find(({ value }) => value === quality);

  const compress = async () => {
    const update = (id, patch) => setItems((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)));
    setBusy(true);
    setProgress(0);
    try {
      const { compressPdf } = await import("@/lib/compressPdf");
      for (const [i, { id, file }] of waiting.entries()) {
        if (!alive.current) return;
        update(id, { status: "busy" });
        try {
          const result = await compressPdf(file, quality, (part) => setProgress((i + part) / waiting.length));
          update(id, { status: "done", result });
        } catch (error) {
          console.error("Error compressing PDF:", error);
          update(id, { status: "error", error: describePdfError(error) ?? "This file could not be compressed. It may be damaged. Open it in a PDF reader to check, then try again." });
        }
        setProgress((i + 1) / waiting.length);
      }
    } catch (error) {
      console.error("Error loading the compressor:", error);
      notify.error("Compressing could not start. Check your connection and try again.", { cause: error });
    } finally {
      setBusy(false);
    }
  };

  const download = async (list) => {
    setSaving(true);
    try {
      const nameOf = ({ file, result }) => (result.unchanged ? file.name : `${baseName(file.name)}-compressed.pdf`);
      if (list.length === 1) await saveFile(list[0].result.blob, nameOf(list[0]));
      else {
        const used = new Set();
        const files = list.map((item) => {
          let name = nameOf(item);
          for (let n = 2; used.has(name); n++) name = `${baseName(nameOf(item))}-${n}.pdf`;
          used.add(name);
          return { name, bytes: item.result.blob };
        });
        await saveFiles(files, "compressed-pdfs.zip");
      }
    } catch (error) {
      console.error("Download failed:", error);
      notify.error("The download did not work. Try again.", { cause: error });
    } finally {
      setSaving(false);
    }
  };

  const total = items.reduce((sum, item) => sum + item.file.size, 0);
  const finished = !busy && !waiting.length;
  const title = !finished ? count(items.length, "PDF") : !done.length ? "Nothing to download" : after < before ? `${formatSize(before - after)} saved` : "No file got smaller";
  const note = !finished ? formatSize(total) : done.length ? `${formatSize(before)} before, ${formatSize(after)} now` : "None of these files could be read";
  const has = items.length > 0;

  const dropZone = (
    <DropZone
      accept=".pdf,application/pdf"
      multiple
      onFiles={addFiles}
      disabled={busy}
      compact
      title={has ? "Add more PDFs" : "Choose PDFs"}
      hint={has ? undefined : "Up to 50 MB each."}
    />
  );

  return (
    <div className={pageClass(has)} {...dropAnywhere((files) => busy || addFiles(files))}>
      {!has && (
        <StartScreen art="compress" title="Compress PDF" text="Make PDFs smaller. Pictures are shrunk, text and links stay as they are.">
          {dropZone}
        </StartScreen>
      )}
      {has && (
        <Workspace>
          <PageDesk
            art="compress"
            title="Compress PDF"
            info={items.length === 1 ? <OpenInfo name={items[0].file.name}>{formatSize(total)}</OpenInfo> : `${items.length} PDFs, ${formatSize(total)}`}
            add={dropZone}
            tools={
              <Button tone="quiet" icon={Trash2} disabled={busy} onClick={() => remove(items)}>
                Clear all
              </Button>
            }
            controls={
              <>
                <Field label="Quality" note={preset?.note ?? "Your own setting."}>
                  <Segmented label="Quality" value={quality} options={PRESETS} disabled={busy} onChange={changeQuality} className="flex w-full" />
                </Field>
                <Field label={`Fine setting, ${Math.round(quality * 100)}%`}>
                  {(id) => (
                    <input
                      id={id}
                      type="range"
                      min="0"
                      max="1"
                      step="0.1"
                      value={quality}
                      disabled={busy}
                      aria-valuetext={`${Math.round(quality * 100)}%`}
                      onChange={(e) => changeQuality(Number(e.target.value))}
                      className="h-10 w-full cursor-pointer appearance-none bg-transparent disabled:cursor-not-allowed disabled:opacity-40"
                    />
                  )}
                </Field>
                {busy && <Progress value={progress} label="Compressing" />}
                <ActionBar inRail title={title} note={note}>
                  {finished ? (
                    done.length > 0 && (
                      <Button size="lg" icon="/images/ButtonUtils/download.svg" loading={saving} onClick={() => download(done)}>
                        {done.length > 1 ? "Download zip" : "Download"}
                      </Button>
                    )
                  ) : (
                    <Button size="lg" icon="/images/options/compress.svg" loading={busy} onClick={compress}>
                      {waiting.length > 1 && !busy ? `Compress ${waiting.length} PDFs` : "Compress"}
                    </Button>
                  )}
                </ActionBar>
              </>
            }
          >
            {viewed && <Preview key={viewed.id} item={viewed} onClose={() => setViewId(null)} />}
            <ul aria-label="PDFs">
              {items.map((item) => (
                <Row
                  key={item.id}
                  item={item}
                  large={items.length === 1}
                  busy={busy}
                  viewing={item.id === viewId}
                  onView={() => setViewId(item.id === viewId ? null : item.id)}
                  onDownload={() => download([item])}
                  onRemove={() => remove([item])}
                />
              ))}
            </ul>
          </PageDesk>
        </Workspace>
      )}
    </div>
  );
}
