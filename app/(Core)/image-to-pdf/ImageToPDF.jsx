"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowDownUp, Eye, RotateCw, Trash2 } from "lucide-react";
import { Button, DropZone, Field, pageClass, StartScreen, Progress, Segmented, useNotify, useObjectUrl, Workspace } from "@/components/Core/Kit";
import SortableGrid, { reorder } from "@/components/Core/Kit/SortableGrid";
import PreviewDialog from "@/components/Core/Kit/PreviewDialog";
import { ActionBar, PageDesk, dropAnywhere } from "@/components/Core/PageTools";
import { Caption, CornerButton } from "@/components/Core/Pictures";
import { cn } from "@/lib/utils";
import { pageFor } from "@/lib/imagePage";
import { formatSize } from "@/lib/pdfFile";
import { warmUp } from "@/lib/loadError";
import { count, saveFile, saveFiles, turnThumb, warmFiles } from "@/lib/pageFiles";
import { warmReader } from "@/lib/pdfjs";

const loadViewer = () => import("@/components/Core/PDFViewer");
const PDFViewer = dynamic(loadViewer, { ssr: false });

const ACCEPT = "image/*,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif,.heic,.heif";
const THUMB_SIDE = 720;
const PAPERS = [
  { value: "fit", label: "Fit image" },
  { value: "a4", label: "A4" },
  { value: "letter", label: "Letter" },
];
const DIRECTIONS = [
  { value: "auto", label: "Auto" },
  { value: "portrait", label: "Portrait" },
  { value: "landscape", label: "Landscape" },
];
const MARGINS = [
  { value: "none", label: "None" },
  { value: "small", label: "Small" },
  { value: "large", label: "Large" },
];
const OUTPUTS = [
  { value: false, label: "One PDF" },
  { value: true, label: "One per picture" },
];

const isHeic = (file) => /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
const isImage = (file) => file.size > 0 && (file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|avif|hei[cf])$/i.test(file.name));

/** A small copy for the card. Fails when the browser cannot read the picture. */
async function makeThumb(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, THUMB_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const { width, height } = bitmap;
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return { thumb: URL.createObjectURL(blob), width, height };
}

const tallness = ({ size }) => size[1] / size[0];

const MOST_IN_VIEW = 8;
/** Columns, and the widest a tile can be so that all `total` of them fit in the window: 170 px of it are not for the list, and each tile has 56 px of text. */
const fitTiles = (total, slot) => {
  const rows = total < 4 || (total === 4 && slot > 1.1) ? 1 : 2;
  return { "--columns": Math.ceil(total / rows), "--tile": `max(6rem, calc((100dvh - ${170 + rows * 56 + (rows - 1) * 32}px) / ${(rows * slot).toFixed(3)}))` };
};

/** The page as it will be in the PDF. `slot` is the height of the space for it, as a part of the width. */
function Sheet({ image, page, slot, children }) {
  if (!page) return <div className="relative aspect-[4/3] w-full animate-pulse rounded-[4px] bg-[#070b1c]">{children}</div>;
  const part = (side, i) => `${((side * page.scale) / page.size[i]) * 100}%`;
  return (
    <div className="flex items-end justify-center" style={{ aspectRatio: 1 / slot }}>
      <div className="relative flex items-center justify-center overflow-hidden rounded-[4px] bg-white" style={{ aspectRatio: 1 / tallness(page), width: `${Math.min(1, slot / tallness(page)) * 100}%` }}>
        {/* The picture must never become a browser drag: it would be taken for a file being uploaded. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image.thumb} alt={image.file.name} draggable={false} className="pointer-events-none max-w-none" style={{ width: part(image.width, 0), height: part(image.height, 1) }} />
        {children}
      </div>
    </div>
  );
}

function Result({ blob, onClose }) {
  const url = useObjectUrl(blob);
  return (
    <PreviewDialog title="Your PDF" note={formatSize(blob.size)} onClose={onClose}>
      {url && <PDFViewer file={url} />}
    </PreviewDialog>
  );
}

export default function ImageToPDF() {
  const notify = useNotify();
  useEffect(() => warmUp(warmFiles, warmReader, () => import("@/lib/imagesToPdf"), loadViewer), []);
  const [images, setImages] = useState([]);
  const [options, setOptions] = useState({ paper: "fit", direction: "auto", margin: "none", separate: false });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const nextId = useRef(0);
  const latest = useRef(images);
  latest.current = images;
  const [viewing, setViewing] = useState(false);

  useEffect(
    () => () => {
      latest.current.forEach(({ thumb }) => thumb && URL.revokeObjectURL(thumb));
      latest.current = null;
    },
    [],
  );

  // Any change makes the last PDF out of date.
  const change = (update) => {
    setImages(update);
    setResult(null);
  };
  const set = (patch) => {
    setOptions({ ...options, ...patch });
    setResult(null);
  };

  const addFiles = async (files) => {
    const accepted = files.filter(isImage);
    const problems = files.filter((file) => !isImage(file)).map((file) => `“${file.name}” is not a picture.`);
    const added = accepted.map((file) => ({ id: `image-${nextId.current++}`, file, rotation: 0 }));
    if (added.length) change((list) => [...list, ...added]);

    for (const { id, file } of added) {
      try {
        const made = await makeThumb(file);
        if (!latest.current) {
          URL.revokeObjectURL(made.thumb);
          return;
        }
        setImages((list) => list.map((image) => (image.id === id ? { ...image, ...made } : image)));
      } catch {
        problems.push(
          isHeic(file)
            ? `This browser cannot read the HEIC photo “${file.name}”. Use Safari, or save it as JPEG and add that.`
            : `“${file.name}” could not be read. It may be damaged. Save it as JPEG or PNG and add it again.`,
        );
        setImages((list) => list.filter((image) => image.id !== id));
      }
    }
    if (problems.length === 1) notify.error(problems[0]);
    else if (problems.length) notify.error(`${problems.length} files were left out.`, { note: problems.join(" ") });
  };

  const rotate = async (image) => {
    const thumb = await turnThumb(image.thumb, 90);
    URL.revokeObjectURL(image.thumb);
    change((list) => list.map((item) => (item.id === image.id ? { ...item, thumb, rotation: (item.rotation + 90) % 360, width: item.height, height: item.width } : item)));
  };

  const remove = (gone) => {
    gone.forEach(({ thumb }) => thumb && URL.revokeObjectURL(thumb));
    change((list) => list.filter((image) => !gone.includes(image)));
  };

  const loading = images.some((image) => !image.thumb);
  const pages = images.map(({ width, height }) => (width ? pageFor(width, height, options) : null));
  const heights = pages.filter(Boolean).map(tallness);
  const tallest = Math.max(...heights);
  // Upright and wide pages side by side look right when their longer sides match.
  const slot = !heights.length ? 1 : heights.every((height) => height >= 1) ? Math.min(1.42, tallest) : Math.min(1, tallest);

  const few = images.length <= MOST_IN_VIEW;

  const create = async () => {
    setBusy(true);
    setProgress(0);
    setResult(null);
    try {
      const { imagesToPdf } = await import("@/lib/imagesToPdf");
      const { files, skipped } = await imagesToPdf(images, { ...options, separate: options.separate && images.length > 1 }, setProgress);
      if (files.length) {
        setResult({ files });
        setViewing(files.length === 1);
      }
      if (skipped.length) notify.error(`${count(skipped.length, "picture")} could not be used and ${skipped.length === 1 ? "was" : "were"} left out.`, { note: skipped.join(", ") });
    } catch (error) {
      console.error("Error converting images:", error);
      notify.error("The PDF could not be made.", { note: "The pictures may be too large for this device. Try fewer at a time.", cause: error });
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    setSaving(true);
    try {
      const { files } = result;
      if (files.length === 1) await saveFile(files[0].blob, files[0].name);
      else await saveFiles(files.map(({ name, blob }, i) => ({ name: `${i + 1}-${name}`, bytes: blob })), "images.zip");
    } catch (error) {
      console.error("Download failed:", error);
      notify.error("The download did not work. Try again.", { cause: error });
    } finally {
      setSaving(false);
    }
  };

  const one = result?.files.length === 1;
  const sizeOf = (list) => formatSize(list.reduce((sum, { size }) => sum + size, 0));
  const has = images.length > 0;
  const dropZone = (
    <DropZone
      accept={ACCEPT}
      multiple
      onFiles={addFiles}
      disabled={busy}
      compact
      title={has ? "Add more pictures" : "Choose pictures"}
      hint={has ? undefined : "JPEG, PNG, WebP and more."}
    />
  );

  return (
    <div className={pageClass(has)} {...dropAnywhere((files) => busy || addFiles(files))}>
      {!has && (
        <StartScreen art="image" title="Image to PDF" text="Turn pictures into a PDF, in the order and page size you choose.">
          {dropZone}
        </StartScreen>
      )}
      {has && (
        <Workspace>
          <PageDesk
            art="image"
            title="Image to PDF"
            info={`${count(images.length, "picture")}, ${sizeOf(images.map(({ file }) => file))}${images.length > 1 ? ". Drag to reorder" : ""}`}
            add={dropZone}
            tools={
              <>
                {images.length > 1 && (
                  <Button tone="quiet" icon={ArrowDownUp} disabled={busy} onClick={() => change((list) => [...list].reverse())}>
                    Reverse order
                  </Button>
                )}
                <Button tone="quiet" icon={Trash2} disabled={busy} onClick={() => remove(images)}>
                  Clear all
                </Button>
              </>
            }
            controls={
              <>
                <Field label="Page size">
                  <Segmented label="Page size" value={options.paper} options={PAPERS} disabled={busy} onChange={(paper) => set({ paper })} className="flex w-full" />
                </Field>
                {options.paper !== "fit" && (
                  <Field label="Orientation">
                    <Segmented label="Orientation" value={options.direction} options={DIRECTIONS} disabled={busy} onChange={(direction) => set({ direction })} className="flex w-full" />
                  </Field>
                )}
                <Field label="Margins">
                  <Segmented label="Margins" value={options.margin} options={MARGINS} disabled={busy} onChange={(margin) => set({ margin })} className="flex w-full" />
                </Field>
                {images.length > 1 && (
                  <Field label="Save as">
                    <Segmented label="Save as" value={options.separate} options={OUTPUTS} disabled={busy} onChange={(separate) => set({ separate })} className="flex w-full" />
                  </Field>
                )}
                {busy && <Progress value={progress} label="Making the PDF" />}
                {result ? (
                  <ActionBar inRail title={one ? "Your PDF is ready" : `${result.files.length} PDFs are ready`} note={sizeOf(result.files.map(({ blob }) => blob))}>
                    {one && (
                      <Button size="lg" tone="quiet" icon={Eye} onClick={() => setViewing(true)}>
                        Preview
                      </Button>
                    )}
                    <Button size="lg" icon="/images/ButtonUtils/download.svg" loading={saving} onClick={download}>
                      {one ? "Download" : "Download zip"}
                    </Button>
                  </ActionBar>
                ) : (
                  <ActionBar inRail title={options.separate && images.length > 1 ? `${images.length} PDFs with 1 page each` : `One PDF with ${count(images.length, "page")}`}>
                    <Button size="lg" icon="/images/options/ImageToPDF.svg" loading={busy} disabled={loading} onClick={create}>
                      Create PDF
                    </Button>
                  </ActionBar>
                )}
              </>
            }
          >
            {result && one && viewing && <Result blob={result.files[0].blob} onClose={() => setViewing(false)} />}
            <SortableGrid
              label="Pictures"
              items={images}
              disabled={busy}
              onMove={(from, to) => change((list) => reorder(list, from, to))}
              style={few ? fitTiles(images.length, slot) : undefined}
              className={cn(
                "gap-x-4 md:gap-x-6 md:gap-y-8",
                images.length === 1 ? "grid-cols-1 sm:grid-cols-1" : images.length < 5 ? "sm:grid-cols-2" : "sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]",
                few && "lg:justify-center lg:grid-cols-[repeat(var(--columns),minmax(0,var(--tile)))]",
              )}
            >
              {(image, index) => (
                <div className="group/tile">
                  <Sheet image={image} page={pages[index]} slot={slot}>
                    <div className="absolute right-0.5 top-0.5 flex">
                      <CornerButton icon={RotateCw} label={`Rotate ${image.file.name}`} disabled={busy || !image.thumb} onClick={() => rotate(image)} />
                      <CornerButton icon={Trash2} label={`Remove ${image.file.name}`} disabled={busy} onClick={() => remove([image])} />
                    </div>
                  </Sheet>
                  <Caption number={index + 1} title={image.file.name} note={image.width ? `${image.width} × ${image.height}, ${formatSize(image.file.size)}` : "Reading"} />
                </div>
              )}
            </SortableGrid>
          </PageDesk>
        </Workspace>
      )}
    </div>
  );
}
