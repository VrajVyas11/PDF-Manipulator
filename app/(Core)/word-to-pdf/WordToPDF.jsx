"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Download, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, DropZone, Field, FRAME, IconButton, OpenInfo, pageClass, StartScreen, Progress, Segmented, Toggle, useNotify, useObjectUrl, Workspace } from "@/components/Core/Kit";
import { ActionBar, PageDesk, dropAnywhere } from "@/components/Core/PageTools";
import { isLoadError, warmUp } from "@/lib/loadError";
import { describePdfError, formatSize } from "@/lib/pdfFile";
import { count, saveFile, saveFiles, warmFiles } from "@/lib/pageFiles";
import { warmReader } from "@/lib/pdfjs";

const loadViewer = () => import("@/components/Core/PDFViewer");
const PDFViewer = dynamic(loadViewer, { ssr: false });

const PAPERS = [
  { value: "document", label: "Original" },
  { value: "a4", label: "A4" },
  { value: "letter", label: "Letter" },
];
const ORIENTATIONS = [
  { value: "document", label: "Original" },
  { value: "portrait", label: "Portrait" },
  { value: "landscape", label: "Landscape" },
];
const MARGINS = [
  { value: "document", label: "Original" },
  { value: "narrow", label: "Narrow" },
  { value: "normal", label: "Normal" },
  { value: "wide", label: "Wide" },
];
// Three choices beside each other in the narrow panel.
const CHOICES = "flex w-full [&_button]:px-1.5";
const DEFAULTS = { paper: "document", orientation: "document", margins: "document", pageNumbers: false };

const ACCEPT = ".docx,.docm,.dotx,.dotm";
const isWord = (file) => /\.(docx?|docm|dotx|dotm)$/i.test(file.name);
const pdfName = (file) => file.name.replace(/\.[^.]+$/, "") + ".pdf";

const SIZES = [["A4", 595, 842], ["Letter", 612, 792], ["Legal", 612, 1008], ["A3", 842, 1191], ["A5", 420, 595]];
const paperName = ([w, h]) => {
  const [short, long] = [Math.min(w, h), Math.max(w, h)];
  const known = SIZES.find(([, a, b]) => Math.abs(a - short) < 4 && Math.abs(b - long) < 4);
  const name = known ? known[0] : `${Math.round((w / 72) * 25.4)} × ${Math.round((h / 72) * 25.4)} mm`;
  return known && w > h ? `${name} landscape` : name;
};
const describe = ({ pageCount, size, blob }) => `${count(pageCount, "page")}, ${paperName(size)}, ${formatSize(blob.size)}`;

/** Converts the documents one after the other, again when `options` change. */
function useConversions(options) {
  const [docs, setDocs] = useState([]);
  const isRunning = useRef(false);
  const nextId = useRef(0);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    setDocs((list) => list.map((doc) => (doc.error ? doc : { ...doc, wanted: options, progress: undefined })));
  }, [options]);

  useEffect(() => {
    const doc = docs.find((d) => d.wanted);
    if (!doc || isRunning.current) return;
    isRunning.current = true;
    const { wanted } = doc;
    const patch = (change) => setDocs((list) => list.map((d) => (d.id === doc.id ? { ...d, ...change, wanted: d.wanted === wanted && !("progress" in change) ? null : d.wanted } : d)));
    (async () => {
      patch({ progress: 0 });
      const { wordToPdf, WordFileError } = await import("@/lib/wordToPdf");
      try {
        const bytes = new Uint8Array(await doc.file.arrayBuffer());
        const { bytes: pdf, ...facts } = await wordToPdf(bytes, wanted, (progress) => patch({ progress }));
        patch({ result: { ...facts, blob: new Blob([pdf], { type: "application/pdf" }) }, error: null });
      } catch (error) {
        const isKnown = error instanceof WordFileError;
        if (!isKnown) console.error("Error converting a Word document:", error);
        patch({ result: null, error: isKnown ? error.message : isLoadError(error) ? describePdfError(error) : "This document could not be converted. Open it in Word, save it again as .docx, and try once more." });
      }
    })()
      .catch((error) => {
        console.error("The converter could not be loaded:", error);
        patch({ result: null, error: isLoadError(error) ? describePdfError(error) : "The converter could not be loaded. Check your connection, then add the file again." });
      })
      .finally(() => {
        isRunning.current = false;
        setTurn((n) => n + 1);
      });
  }, [docs, turn]);

  return {
    docs,
    add: (files) => {
      const added = files.map((file) => ({ id: nextId.current++, file, wanted: options, result: null, error: null }));
      setDocs((list) => [...list, ...added]);
      return added;
    },
    remove: (id) => setDocs((list) => list.filter((d) => d.id !== id)),
  };
}

const statusOf = ({ wanted, progress, error, result }) => {
  if (wanted) return progress === undefined ? "Waiting" : `Converting, ${Math.round(progress * 100)}%`;
  return error ? "Could not be converted" : describe(result);
};

function DocumentRow({ doc, active, onShow, onDownload, onRemove }) {
  const { file, wanted, result, error } = doc;
  return (
    <li className={cn("flex items-center gap-1 rounded-xl pr-1.5 transition-colors", active ? "bg-[#121b45] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.6)]" : "hover:bg-[#090e24]")}>
      <button type="button" aria-pressed={active} onClick={onShow} className="min-w-0 flex-1 rounded-xl px-3.5 py-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-p1">
        <span className="block truncate text-sm font-medium leading-snug text-white" title={file.name}>
          {file.name}
        </span>
        <span className={cn("mt-0.5 block truncate text-[13px] leading-snug tabular-nums", error ? "text-rose-300" : "text-p5/75")}>{statusOf(doc)}</span>
      </button>
      {result && !wanted && <IconButton icon={Download} label={`Download ${pdfName(file)}`} onClick={onDownload} />}
      <IconButton icon={X} label={`Remove ${file.name}`} onClick={onRemove} />
    </li>
  );
}

function Preview({ doc }) {
  const { wanted, result, error, progress } = doc;
  const url = useObjectUrl(result?.blob);
  return (
    <section className="flex min-w-0 flex-col gap-4 lg:h-full">
      {result?.warnings.length > 0 && !wanted && (
        <ul className="space-y-1 text-sm leading-relaxed text-amber-200">
          {result.warnings.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="max-w-[60ch] text-pretty text-[15px] leading-relaxed text-rose-200">
          {error}
        </p>
      )}
      {url && (
        <div className="min-h-0 flex-1 lg:[&>*]:h-full lg:[&>*]:max-h-none lg:[&>*]:min-h-0">
          <PDFViewer file={url} />
        </div>
      )}
      {!url && !error && (
        <div className={cn("flex h-[min(640px,70vh)] items-center justify-center rounded-2xl p-6", FRAME)}>
          <div className="w-full max-w-xs">
            <Progress value={progress} label="Converting" />
          </div>
        </div>
      )}
    </section>
  );
}

export default function WordToPDF() {
  const notify = useNotify();
  useEffect(() => warmUp(warmFiles, warmReader, () => import("@/lib/wordToPdf"), loadViewer), []);
  const [options, setOptions] = useState(DEFAULTS);
  const { docs, add, remove } = useConversions(options);
  const [shownId, setShownId] = useState(null);
  const [saving, setSaving] = useState(false);
  const preview = useRef(null);
  const list = useRef(null);

  const set = (patch) => setOptions({ ...options, ...patch });
  const ready = docs.filter((d) => d.result && !d.wanted);
  const isBusy = docs.some((d) => d.wanted);
  const shown = docs.find((d) => d.id === shownId) || docs.find((d) => d.result) || docs[0];

  // Keeps the open document's row in sight in a long list, without moving the page.
  useEffect(() => {
    const row = list.current?.querySelector("[aria-pressed=true]")?.parentElement.getBoundingClientRect();
    if (!row) return;
    const box = list.current.getBoundingClientRect();
    list.current.scrollTop += Math.min(0, row.top - box.top) + Math.max(0, row.bottom - box.bottom);
  }, [shown?.id]);

  const addFiles = (files) => {
    const wrong = files.filter((file) => !isWord(file));
    const added = add(files.filter(isWord));
    if (added.length) setShownId(added[0].id);
    if (wrong.length === 1) notify.error(`“${wrong[0].name}” is not a Word document.`, { note: "Choose a file that ends in .docx." });
    else if (wrong.length) notify.error(`${wrong.length} files are not Word documents and were left out.`, { note: wrong.map((f) => f.name).join(", ") });
  };

  const show = (id) => {
    setShownId(id);
    preview.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const download = async (list) => {
    setSaving(true);
    try {
      if (list.length === 1) await saveFile(list[0].result.blob, pdfName(list[0].file));
      else {
        const used = new Set();
        const unique = (name) => {
          let free = name;
          for (let n = 2; used.has(free); n++) free = name.replace(/\.pdf$/, ` (${n}).pdf`);
          used.add(free);
          return free;
        };
        await saveFiles(list.map(({ file, result }) => ({ name: unique(pdfName(file)), bytes: result.blob })), "word-documents.zip");
      }
    } catch (error) {
      console.error("Download failed:", error);
      notify.error("The download did not work. Try again.", { cause: error });
    } finally {
      setSaving(false);
    }
  };

  const several = docs.length > 1;
  const pages = ready.reduce((sum, d) => sum + d.result.pageCount, 0);
  const title = isBusy ? "Converting" : ready.length ? (several ? `${ready.length} of ${docs.length} ready` : "Your PDF is ready") : "Nothing to download";
  const dropZone = (
    <DropZone
      accept={ACCEPT}
      multiple
      onFiles={addFiles}
      compact
      title={shown ? "Add Word files" : "Choose Word files"}
      hint={shown ? undefined : "One or more .docx files."}
    />
  );

  return (
    <div className={pageClass(shown)} {...dropAnywhere(addFiles)}>
      {!shown && (
        <StartScreen art="word" title="Word to PDF" text="Your fonts, tables, pictures and page numbers stay where they are.">
          {dropZone}
        </StartScreen>
      )}
      {shown && (
        <Workspace>
          <PageDesk
            art="word"
            title="Word to PDF"
            info={several ? count(docs.length, "document") : <OpenInfo name={shown.file.name}>{shown.error ? null : statusOf(shown)}</OpenInfo>}
            add={dropZone}
            tools={
              <Button tone="quiet" icon={Trash2} onClick={() => docs.forEach((doc) => remove(doc.id))}>
                {several ? "Clear all" : "Remove"}
              </Button>
            }
            controls={
              <>
                <Field label="Page size">
                  <Segmented label="Page size" value={options.paper} options={PAPERS} onChange={(paper) => set({ paper })} className={CHOICES} />
                </Field>
                <Field label="Orientation">
                  <Segmented label="Orientation" value={options.orientation} options={ORIENTATIONS} onChange={(orientation) => set({ orientation })} className={CHOICES} />
                </Field>
                <Field label="Margins">
                  <Segmented label="Margins" value={options.margins} options={MARGINS} onChange={(margins) => set({ margins })} className={cn(CHOICES, "gap-1.5")} />
                </Field>
                <Toggle label="Add page numbers" note="Skips pages that have one" checked={options.pageNumbers} onChange={(pageNumbers) => set({ pageNumbers })} />
                <ActionBar inRail title={title} note={!isBusy && ready.length ? `${count(pages, "page")}, ${formatSize(ready.reduce((sum, d) => sum + d.result.blob.size, 0))}` : undefined}>
                  <Button size="lg" icon="/images/ButtonUtils/download.svg" loading={saving} disabled={isBusy || !ready.length} onClick={() => download(ready)}>
                    {ready.length > 1 ? `Download ${ready.length} PDFs` : "Download"}
                  </Button>
                </ActionBar>
              </>
            }
          >
            {several && (
              <ul ref={list} aria-label="Documents" className="mb-2 max-h-[398px] space-y-0.5 overflow-y-auto">
                {docs.map((doc) => (
                  <DocumentRow key={doc.id} doc={doc} active={doc === shown} onShow={() => show(doc.id)} onDownload={() => download([doc])} onRemove={() => remove(doc.id)} />
                ))}
              </ul>
            )}
            <div ref={preview} className="min-w-0 scroll-mt-20 lg:min-h-[320px] lg:flex-1">
              <Preview key={shown.id} doc={shown} />
            </div>
          </PageDesk>
        </Workspace>
      )}
    </div>
  );
}
