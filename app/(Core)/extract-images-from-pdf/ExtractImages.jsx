"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, CheckCheck, ChevronLeft, ChevronRight, Circle, Download, SquareDashed, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, DropZone, Field, IconButton, OpenInfo, pageClass, StartScreen, Progress, Segmented, useNotify, useObjectUrl, Workspace } from "@/components/Core/Kit";
import { ActionBar, PageDesk, dropAnywhere } from "@/components/Core/PageTools";
import { Caption, CornerButton } from "@/components/Core/Pictures";
import { describePdfError, formatSize, isPdfFile } from "@/lib/pdfFile";
import { warmUp } from "@/lib/loadError";
import { warmEngine } from "@/lib/pdf-engine/client";
import { baseName, count, saveFile, saveFiles, warmFiles } from "@/lib/pageFiles";
import { warmReader } from "@/lib/pdfjs";

const FORMATS = [
  { value: "original", label: "Original" },
  { value: "png", label: "PNG" },
  { value: "jpg", label: "JPEG" },
];
// Transparent pictures need something behind them to be seen.
const CHECKERS = "[background:repeating-conic-gradient(#d6d6da_0_25%,#ffffff_0_50%)_0_0/16px_16px]";

const byPlace = (a, b) => (a.page ?? Infinity) - (b.page ?? Infinity) || a.kind.localeCompare(b.kind) || a.order - b.order;
const kindName = (extension) => (extension === "jpg" ? "JPEG" : "PNG");
const describe = ({ kind, page, width, height, extension, blob }) =>
  [kind === "photo" ? "Photo" : "Drawing", page && `page ${page}`, `${width} × ${height}`, kindName(extension), formatSize(blob.size)].filter(Boolean).join(", ");

// Pictures keep their shape and share the width of a row. `--h` is the height a row aims for.
function Tile({ image, title, selected, onSelect, onOpen, onDownload }) {
  const { width, height, extension, blob, thumbUrl } = image;
  const natural = width / height;
  // Very small pictures still need room for the buttons.
  const widest = Math.max(140, width * 1.5);
  const shape = Math.min(widest < 260 ? 1.6 : 8, Math.max(0.5, natural));
  return (
    <li
      className="group/tile min-w-[min(120px,100%)]"
      style={{ flex: `${shape} 1 min(calc(var(--h) * ${shape}), ${widest}px)`, maxWidth: `min(100%, calc(var(--h) * ${shape * 1.25}), ${widest}px)` }}
    >
      <div className={cn("relative flex items-center justify-center overflow-hidden rounded-[4px] bg-[#070b1c]", selected && "outline outline-2 outline-offset-4 outline-p1")} style={{ aspectRatio: shape }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbUrl} alt={title} draggable={false} className={CHECKERS} style={{ aspectRatio: natural, [natural > shape ? "width" : "height"]: "100%" }} />
        <button
          type="button"
          aria-label={`View ${title}`}
          onClick={onOpen}
          className="absolute inset-0 cursor-zoom-in outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-p1"
        />
        <CornerButton icon={selected ? Check : Circle} label={`Select ${title}`} active={selected} onClick={onSelect} className="absolute left-0.5 top-0.5" />
        <CornerButton icon={Download} label={`Download ${title}`} onClick={onDownload} className="absolute right-0.5 top-0.5" />
      </div>
      <Caption title={`${title}, ${kindName(extension)}`} note={`${width} × ${height}, ${formatSize(blob.size)}`} />
    </li>
  );
}

function Preview({ image, title, position, onStep, onClose, onDownload }) {
  const url = useObjectUrl(image.blob);
  return (
    <Dialog.Root open onOpenChange={(open) => open || onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/95" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-[81] flex flex-col font-text text-p4 outline-none"
          onKeyDown={(e) => {
            const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
            if (step) onStep(step);
          }}
        >
          <div className="flex items-center gap-3 p-3 md:px-6 md:py-4">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="truncate font-display text-lg font-semibold tracking-[-0.015em] text-white">{title}</Dialog.Title>
              <p className="truncate text-[13px] text-p5/80">{describe(image)}</p>
            </div>
            <Button size="sm" icon={Download} onClick={onDownload}>
              Download
            </Button>
            <IconButton icon={X} label="Close" onClick={onClose} />
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center px-3 md:px-6" onClick={(e) => e.target === e.currentTarget && onClose()}>
            {url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={title} className={cn("max-h-full max-w-full rounded-[4px] object-contain", CHECKERS)} />
            )}
          </div>
          <div className="flex items-center justify-center gap-4 p-3 md:p-4">
            <IconButton icon={ChevronLeft} label="Previous picture" disabled={position.at === 0} onClick={() => onStep(-1)} />
            <span className="min-w-20 text-center text-sm tabular-nums text-p5">
              {position.at + 1} of {position.of}
            </span>
            <IconButton icon={ChevronRight} label="Next picture" disabled={position.at === position.of - 1} onClick={() => onStep(1)} />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default function ExtractImages() {
  const notify = useNotify();
  useEffect(() => warmUp(warmFiles, warmReader, warmEngine, () => import("@/lib/pdfImages")), []);
  const [file, setFile] = useState(null);
  const [images, setImages] = useState([]);
  const [status, setStatus] = useState("idle");
  const [progress, setProgress] = useState(0);
  const [filter, setFilter] = useState("all");
  const [format, setFormat] = useState("original");
  const [selected, setSelected] = useState(new Set());
  const [showFaint, setShowFaint] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [saving, setSaving] = useState(false);
  const run = useRef(0);
  const urls = useRef([]);

  const forget = () => {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current = [];
  };
  useEffect(
    () => () => {
      run.current++;
      forget();
    },
    [],
  );

  const start = async ([next]) => {
    if (!isPdfFile(next)) return notify.error(`“${next.name}” is not a PDF file.`);
    if (!next.size) return notify.error(`“${next.name}” is empty.`);
    const id = ++run.current;
    const live = () => run.current === id;
    forget();
    setFile(next);
    setImages([]);
    setSelected(new Set());
    setFilter("all");
    setShowFaint(false);
    setProgress(0);
    setStatus("busy");
    try {
      const { extractImages } = await import("@/lib/pdfImages");
      let made = 0;
      const { failed } = await extractImages(
        next,
        (image) => {
          if (!live()) return;
          const thumbUrl = URL.createObjectURL(image.thumb);
          urls.current.push(thumbUrl);
          const entry = { ...image, id: made++, thumbUrl };
          setImages((list) => [...list, entry].sort(byPlace));
        },
        (part) => live() && setProgress(part),
        () => !live(),
      );
      if (!live()) return undefined;
      setStatus("done");
      if (failed) notify.error(`${count(failed, "damaged picture")} in this PDF could not be read.`);
    } catch (error) {
      if (!live()) return undefined;
      console.error("Error extracting images:", error);
      setFile(null);
      setImages([]);
      setStatus("idle");
      notify.error(describePdfError(error) ?? `“${next.name}” could not be read. It may be damaged. Open it in a PDF reader to check, then try again.`, { cause: error });
    }
    return undefined;
  };

  const stop = () => {
    run.current++;
    setStatus("stopped");
  };

  const close = () => {
    run.current++;
    forget();
    setFile(null);
    setImages([]);
    setSelected(new Set());
    setOpenId(null);
    setStatus("idle");
  };

  const faint = images.filter((image) => image.faint).length;
  const found = useMemo(() => images.filter((image) => showFaint || !image.faint), [images, showFaint]);
  const shown = useMemo(() => found.filter((image) => filter === "all" || image.kind === filter), [found, filter]);
  const names = useMemo(() => new Map(images.map((image, i) => [image.id, `Picture ${i + 1}`])), [images]);
  const titleOf = (image) => (image.page ? `Page ${image.page}` : names.get(image.id));
  const photos = found.filter((image) => image.kind === "photo").length;
  const drawings = found.length - photos;
  const chosen = shown.filter((image) => selected.has(image.id));
  const busy = status === "busy";
  const openAt = shown.findIndex((image) => image.id === openId);

  const download = async (list) => {
    setSaving(true);
    try {
      const { convertImage } = await import("@/lib/pdfImages");
      const base = baseName(file.name);
      const files = [];
      for (const image of list) {
        const { blob, extension } = await convertImage(image, format);
        const number = found.indexOf(image) + 1;
        files.push({ name: `${base}-${image.page ? `page-${image.page}-` : ""}${image.kind}-${number}.${extension}`, bytes: blob });
      }
      if (files.length === 1) await saveFile(files[0].bytes, files[0].name, files[0].bytes.type);
      else await saveFiles(files, `${base}-pictures.zip`);
    } catch (error) {
      console.error("Download failed:", error);
      notify.error("The download did not work. Try again with fewer pictures.", { cause: error });
    } finally {
      setSaving(false);
    }
  };

  const toggle = (id) =>
    setSelected((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const dropZone = (
    <DropZone
      accept=".pdf,application/pdf"
      onFiles={start}
      disabled={busy}
      compact
      title={file ? "Choose another PDF" : "Choose a PDF"}
    />
  );
  const faintSwitch = (
    <Button size="sm" tone="quiet" onClick={() => setShowFaint(!showFaint)}>
      {showFaint ? "Hide" : "Show"}
    </Button>
  );

  return (
    <div className={pageClass(file)} {...dropAnywhere((files) => busy || start(files))}>
      {!file && (
        <StartScreen art="extract" title="Extract images" text="Save the photos and drawings inside a PDF as separate pictures.">
          {dropZone}
        </StartScreen>
      )}
      {file && (
        <Workspace>
          <PageDesk
            art="extract"
            title="Extract images"
            info={<OpenInfo name={file.name}>{status === "stopped" ? "stopped early" : formatSize(file.size)}</OpenInfo>}
            add={dropZone}
            tools={
              <>
                {shown.length > 1 && !busy && (
                  <Button tone="quiet" icon={chosen.length ? SquareDashed : CheckCheck} onClick={() => setSelected(chosen.length ? new Set() : new Set(shown.map((image) => image.id)))}>
                    {chosen.length ? "Clear selection" : "Select all"}
                  </Button>
                )}
                <Button tone="quiet" icon={Trash2} onClick={close}>
                  Clear all
                </Button>
              </>
            }
            controls={
              <>
                {busy && (
                  <>
                    <Progress value={progress} label="Looking for pictures" />
                    <Button tone="quiet" onClick={stop}>
                      Stop
                    </Button>
                  </>
                )}
                {photos > 0 && drawings > 0 && (
                  <Field label="Show">
                    <Segmented
                      label="Kind of picture"
                      value={filter}
                      onChange={setFilter}
                      className="flex w-full"
                      options={[
                        { value: "all", label: "All" },
                        { value: "photo", label: "Photos" },
                        { value: "drawing", label: "Drawings" },
                      ]}
                    />
                  </Field>
                )}
                {found.length > 0 && (
                  <Field label="Save as">
                    <Segmented label="Save as" value={format} onChange={setFormat} options={FORMATS} className="flex w-full" />
                  </Field>
                )}
                {faint > 0 && !busy && (
                  <div className="flex items-center justify-between gap-4 text-[13px] leading-relaxed text-p5/80">
                    <span>{showFaint ? "Nearly invisible pictures are shown too." : `${count(faint, "nearly invisible picture")} ${faint === 1 ? "is" : "are"} hidden, such as shadows and plain strips.`}</span>
                    {faintSwitch}
                  </div>
                )}
                {!busy && found.length > 0 && (
                  <ActionBar
                    inRail
                    title={chosen.length ? `${chosen.length} of ${shown.length} selected` : count(shown.length, "picture")}
                    note={formatSize((chosen.length ? chosen : shown).reduce((sum, image) => sum + image.blob.size, 0))}
                  >
                    <Button size="lg" icon="/images/ButtonUtils/download.svg" loading={saving} onClick={() => download(chosen.length ? chosen : shown)}>
                      {chosen.length || shown.length === 1 ? "Download" : "Download all"}
                    </Button>
                  </ActionBar>
                )}
              </>
            }
          >
            {!busy && !found.length ? (
              <p className="py-20 text-center font-display text-lg font-semibold tracking-[-0.015em] text-white" role="status">
                {status === "stopped" ? "Stopped before any pictures were found" : faint ? "This PDF only holds pictures that are nearly invisible" : "There are no pictures in this PDF"}
              </p>
            ) : found.length ? (
              <ul aria-label="Pictures" className={cn("flex flex-wrap items-end gap-x-4 gap-y-6 md:gap-x-5 md:gap-y-8", shown.length < 4 ? "justify-center [--h:220px] lg:[--h:clamp(120px,21dvh,240px)]" : "[--h:130px] sm:[--h:170px]")}>
                {shown.map((image) => (
                  <Tile
                    key={image.id}
                    image={image}
                    title={titleOf(image)}
                    selected={selected.has(image.id)}
                    onSelect={() => toggle(image.id)}
                    onOpen={() => setOpenId(image.id)}
                    onDownload={() => download([image])}
                  />
                ))}
              </ul>
            ) : (
              <div aria-hidden className="flex gap-5">
                <div className="h-44 w-40 animate-pulse rounded-[4px] bg-[#070b1c]" />
                <div className="h-44 flex-1 animate-pulse rounded-[4px] bg-[#070b1c]" />
              </div>
            )}
          </PageDesk>
        </Workspace>
      )}
      {openAt >= 0 && (
        <Preview
          image={shown[openAt]}
          title={titleOf(shown[openAt])}
          position={{ at: openAt, of: shown.length }}
          onStep={(step) => setOpenId(shown[openAt + step]?.id ?? openId)}
          onClose={() => setOpenId(null)}
          onDownload={() => download([shown[openAt]])}
        />
      )}
    </div>
  );
}
