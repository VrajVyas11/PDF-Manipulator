"use client";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowDownUp, ArrowLeft, Eye, FilePlus2, ImagePlus, PenLine, Trash2 } from "lucide-react";
import Select from "@/components/Core/Kit/Select";
import { Button, DropZone, Field, IconButton, pageClass, PageHeader, StartScreen, useNotify, Workspace } from "@/components/Core/Kit";
import SortableGrid, { reorder } from "@/components/Core/Kit/SortableGrid";
import PageCard from "@/components/Core/Kit/PageCard";
import { ActionBar, Opened, PageDesk, PreviewPanel, dropAnywhere, pageGrid, usePageList, useResult } from "@/components/Core/PageTools";
import { warmUp } from "@/lib/loadError";
import { baseName, buildPdf, contentWidth, count, pageSize, saveFile } from "@/lib/pageFiles";

const loadWriter = () => import("@/components/Core/QuillEditor");
const QuillEditor = dynamic(loadWriter, {
  ssr: false,
  loading: () => <div className="h-96 animate-pulse rounded-2xl bg-[#090e24]" />,
});

const SIZES = {
  a4: { label: "A4", size: [595.28, 841.89] },
  "a4-wide": { label: "A4 landscape", size: [841.89, 595.28] },
  letter: { label: "Letter", size: [612, 792] },
  "letter-wide": { label: "Letter landscape", size: [792, 612] },
};

const Tile = memo(function Tile({ page, position, thumb, several, selected, dragging, onRemove }) {
  return (
    <PageCard
      thumb={thumb}
      alt={`Page ${position}`}
      badge={position}
      note={page.kind ?? (several ? `Page ${page.index + 1}, ${page.source.name}` : undefined)}
      selected={selected}
      dragging={dragging}
      actions={<IconButton icon={Trash2} size={16} tone="danger" label={`Remove page ${position}`} onClick={() => onRemove(page.id)} />}
    />
  );
});

export default function AddPages() {
  const notify = useNotify();
  useEffect(() => warmUp(() => import("@/lib/newPages"), () => import("@/lib/writtenPage"), loadWriter), []);
  const { pages, setPages, thumbs, reading, addFiles, insertPdf, clear } = usePageList();
  // Where new pages go: "start", "end" or the id of the page before them.
  const [place, setPlace] = useState("end");
  const [paper, setPaper] = useState("same");
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const pictures = useRef(null);
  const quill = useRef(null);
  const draft = useRef(null);
  const getPdf = useResult(pages, buildPdf);

  const has = pages.length > 0;
  const before = pages.findIndex(({ id }) => id === place);
  const where = place === "start" || (place !== "end" && before >= 0) ? place : "end";
  const neighbour = where === "start" ? 0 : where === "end" ? pages.length - 1 : before;
  const size = !has ? null : paper === "same" ? pageSize(pages[neighbour]) : SIZES[paper].size;
  const whereText = where === "start" ? "at the start" : where === "end" ? "at the end" : `after page ${before + 1}`;
  const sources = useMemo(() => [...new Set(pages.filter((page) => !page.kind).map(({ source }) => source))], [pages]);
  const several = sources.length > 1;

  const add = async (what, kind, make) => {
    setBusy(what);
    try {
      const bytes = await make();
      if (!bytes) return false;
      const added = await insertPdf(bytes, kind, { kind, after: where === "start" ? null : where === "end" ? undefined : where });
      if (where !== "end" && added.length) setPlace(added.at(-1).id);
      return added.length > 0;
    } catch (error) {
      console.error("Adding a page failed:", error);
      notify.error("The page could not be added.", { note: what === "text" ? "Your text is still here. Please try again." : "Please try again.", cause: error });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const addBlank = () => add("blank", "Blank page", async () => (await import("@/lib/newPages")).blankPage(size));

  const addPictures = (files) =>
    add("picture", files.length > 1 ? "Picture" : files[0].name, async () => {
      const { picturePages } = await import("@/lib/newPages");
      const { bytes, skipped } = await picturePages(files, size);
      if (skipped.length) notify.error(`${skipped.map((name) => `“${name}”`).join(", ")} could not be read as a picture.`, { note: "Use a JPG, PNG, WebP or GIF file." });
      return bytes;
    });

  const closeEditor = () => {
    draft.current = quill.current?.getContents() ?? null;
    setWriting(false);
  };

  const addWritten = async () => {
    const editor = quill.current;
    if (!editor.getText().trim() && !editor.root.querySelector("img, iframe")) {
      notify.error("The page is still empty.", { note: "Write something first, or go back and add a blank page." });
      return;
    }
    const done = await add("text", "Written page", async () => (await import("@/lib/writtenPage")).writtenToPdf(editor.root.innerHTML, size));
    if (!done) return;
    draft.current = null;
    setWriting(false);
  };

  const removePage = useMemo(() => (id) => setPages((all) => all.filter((page) => page.id !== id)), [setPages]);

  const startOver = () => {
    clear();
    setPreviewing(false);
    setPlace("end");
  };

  const download = async () => {
    setSaving(true);
    try {
      await saveFile(await getPdf(), `${baseName(sources[0]?.name ?? "document")}-edited.pdf`);
    } catch (error) {
      console.error("Saving failed:", error);
      notify.error("The PDF could not be saved.", { note: "Remove the page you added last and try again.", cause: error });
    } finally {
      setSaving(false);
    }
  };

  if (writing && has) {
    return (
      // A file dropped beside the editor must not replace the page and lose the text.
      <div className={pageClass(true)} {...dropAnywhere(() => {})}>
        <PageHeader
          title="Write a page"
          action={
            <>
              <Button size="lg" tone="quiet" icon={ArrowLeft} disabled={!!busy} onClick={closeEditor}>
                Back
              </Button>
              <Button size="lg" icon="/images/options/addpages.svg" loading={busy === "text"} onClick={addWritten} className="lg:min-w-[200px]">
                Add page
              </Button>
            </>
          }
        >{`It goes ${whereText}. Long text continues on more pages.`}</PageHeader>
        <Workspace>
          <QuillEditor placeholder="Write here" sheetWidth={contentWidth(size)} contents={draft.current} onReady={(editor) => (quill.current = editor)} />
        </Workspace>
      </div>
    );
  }

  const dropZone = (
    <DropZone
      multiple
      compact
      busy={reading}
      accept="application/pdf,.pdf"
      title={reading ? "Reading your files" : has ? "Add more PDFs" : "Choose a PDF"}
      onFiles={addFiles}
    />
  );

  return (
    <div className={pageClass(has)} {...dropAnywhere(addFiles)}>
      {!has && (
        <StartScreen art="addpages" title="Add pages to PDF" text="Put blank pages, written pages or pictures anywhere in your PDF.">
          {dropZone}
        </StartScreen>
      )}
      {has && (
        <Workspace>
          <PageDesk
            art="addpages"
            title="Add pages to PDF"
            info={<Opened sources={sources} total={pages.length} />}
            add={dropZone}
            tools={
              <>
                {pages.length > 1 && (
                  <Button tone="quiet" icon={ArrowDownUp} onClick={() => setPages((all) => [...all].reverse())}>
                    Reverse order
                  </Button>
                )}
                <Button tone="quiet" icon={Trash2} onClick={startOver}>
                  Clear all
                </Button>
              </>
            }
            controls={
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Where">
                    {(id) => (
                      <Select
                        id={id}
                        value={where}
                        onChange={setPlace}
                        options={[{ value: "start", label: "At the start" }, ...pages.map((page, i) => ({ value: page.id, label: `After page ${i + 1}` })), { value: "end", label: "At the end" }]}
                      />
                    )}
                  </Field>
                  <Field label="Page size">
                    {(id) => (
                      <Select
                        id={id}
                        value={paper}
                        onChange={setPaper}
                        options={[{ value: "same", label: `Like page ${neighbour + 1}` }, ...Object.entries(SIZES).map(([value, { label }]) => ({ value, label }))]}
                      />
                    )}
                  </Field>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Button stacked tone="quiet" icon={FilePlus2} loading={busy === "blank"} disabled={!!busy} onClick={addBlank}>
                    Blank page
                  </Button>
                  <Button stacked tone="quiet" icon={PenLine} disabled={!!busy} onClick={() => setWriting(true)}>
                    Write a page
                  </Button>
                  <Button stacked tone="quiet" icon={ImagePlus} loading={busy === "picture"} disabled={!!busy} onClick={() => pictures.current.click()}>
                    Pictures
                  </Button>
                  <input
                    ref={pictures}
                    type="file"
                    multiple
                    accept="image/*"
                    aria-label="Pictures to add"
                    className="hidden"
                    onChange={(e) => {
                      const files = [...e.target.files];
                      e.target.value = "";
                      if (files.length) addPictures(files);
                    }}
                  />
                </div>
                <ActionBar inRail title={count(pages.length, "page")} note={
                    <>
                      New pages go {whereText}
                      <span className="hidden lg:inline">. Click a page to add after it.</span>
                    </>
                  }>
                  <Button size="lg" tone="quiet" icon={Eye} onClick={() => setPreviewing((on) => !on)}>
                    Preview
                  </Button>
                  <Button size="lg" icon="/images/ButtonUtils/download.svg" loading={saving} onClick={download}>
                    Download
                  </Button>
                </ActionBar>
              </>
            }
          >
            {previewing && <PreviewPanel getBytes={getPdf} onClose={() => setPreviewing(false)} />}
            <SortableGrid
              items={pages}
              onMove={(from, to) => setPages((all) => reorder(all, from, to))}
              onPress={(page) => setPlace(where === page.id ? "end" : page.id)}
              className={pageGrid(pages.length)}
            >
              {(page, i, { dragging }) => (
                <Tile page={page} position={i + 1} thumb={thumbs[page.id]} several={several} selected={where === page.id} dragging={dragging} onRemove={removePage} />
              )}
            </SortableGrid>
          </PageDesk>
        </Workspace>
      )}
    </div>
  );
}
