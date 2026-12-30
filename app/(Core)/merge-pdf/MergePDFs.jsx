"use client";
import { memo, useEffect, useMemo, useState } from "react";
import { ArrowDownUp, Eye, Files, RotateCw, Trash2 } from "lucide-react";
import { Button, DropZone, IconButton, pageClass, StartScreen, Segmented, useNotify, Workspace } from "@/components/Core/Kit";
import SortableGrid, { reorder } from "@/components/Core/Kit/SortableGrid";
import PageCard from "@/components/Core/Kit/PageCard";
import { ActionBar, Opened, PageDesk, PreviewPanel, dropAnywhere, pageGrid, usePageList, useResult } from "@/components/Core/PageTools";
import { baseName, buildPdf, count, saveFile, turnThumb } from "@/lib/pageFiles";

const VIEWS = [
  { value: "pages", label: "Pages" },
  { value: "files", label: "Files" },
];
const COLOURS = ["#FFB86B", "#8FD46B", "#FF7A90", "#B9A5FF", "#F2D94E", "#FF9BE0"];

const colourOf = (source) => COLOURS[source.id % COLOURS.length];

const Dot = ({ source }) => <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: colourOf(source) }} />;

const sourcesOf = (pages) => [...new Map(pages.map(({ source }) => [source.id, source])).values()];

const groupByFile = (pages) => sourcesOf(pages).flatMap((source) => pages.filter((page) => page.source === source));

const isGrouped = (pages) => {
  const next = groupByFile(pages);
  return pages.every((page, i) => page === next[i]);
};

/** The thumbnail as it looks after turning the page. */
function useTurned(thumb, angle) {
  const [turned, setTurned] = useState(null);
  useEffect(() => {
    if (!thumb || !angle) return undefined;
    let active = true;
    let url;
    turnThumb(thumb, angle)
      .catch(() => null)
      .then((made) => {
        url = made;
        if (active) setTurned({ thumb, angle, url });
        else URL.revokeObjectURL(url);
      });
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [thumb, angle]);
  if (!thumb || !angle) return thumb;
  return turned?.thumb === thumb && turned.angle === angle ? turned.url : undefined;
}

const Tile = memo(function Tile({ page, thumb, badge, title, note, marked, dragging, name, onTurn, onRemove }) {
  const picture = useTurned(thumb, page.rotation);
  return (
    <PageCard
      thumb={picture}
      alt={name}
      dragging={dragging}
      badge={
        marked ? (
          <span className="inline-flex items-center gap-1.5">
            <Dot source={page.source} />
            {badge}
          </span>
        ) : (
          badge
        )
      }
      title={title}
      note={note}
      actions={
        <>
          <IconButton icon={RotateCw} size={16} label={`Turn ${name}`} onClick={() => onTurn(page)} />
          <IconButton icon={Trash2} size={16} tone="danger" label={`Remove ${name}`} onClick={() => onRemove(page)} />
        </>
      }
    />
  );
});

/** `job` turns it into a page for one job on the pages of a PDF: { title, text, art, ending, turnAll }. */
export default function MergePdfs({ job }) {
  const notify = useNotify();
  const { pages, setPages, thumbs, reading, addFiles, clear } = usePageList();
  const [view, setView] = useState("pages");
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const getPdf = useResult(pages, buildPdf);

  const sources = useMemo(() => sourcesOf(pages), [pages]);
  const several = sources.length > 1;
  const byFile = several && view === "files";
  const files = useMemo(() => sources.map((source) => ({ id: `file-${source.id}`, source, pages: pages.filter((page) => page.source === source) })), [sources, pages]);

  const actions = useMemo(() => {
    const turn = (match) => setPages((all) => all.map((page) => (match(page) ? { ...page, rotation: ((page.rotation ?? 0) + 90) % 360 } : page)));
    const remove = (match) => setPages((all) => all.filter((page) => !match(page)));
    return {
      turnAll: () => turn(() => true),
      turnPage: ({ id }) => turn((page) => page.id === id),
      removePage: ({ id }) => remove((page) => page.id === id),
      turnFile: ({ source }) => turn((page) => page.source === source),
      removeFile: ({ source }) => remove((page) => page.source === source),
    };
  }, [setPages]);

  const move = (from, to) => setPages((all) => (byFile ? reorder(files, from, to).flatMap((file) => file.pages) : reorder(all, from, to)));

  const startOver = () => {
    clear();
    setPreviewing(false);
    setView("pages");
  };

  const download = async () => {
    setSaving(true);
    try {
      await saveFile(await getPdf(), job ? `${baseName(sources[0].name)}-${job.ending}.pdf` : "merged.pdf");
    } catch (error) {
      console.error("Merge failed:", error);
      notify.error(job ? "The PDF could not be saved." : "The files could not be merged.", { note: job ? "The file may be damaged. Open it again and try once more." : "One of them may be damaged. Remove the file you added last and try again.", cause: error });
    } finally {
      setSaving(false);
    }
  };

  const has = pages.length > 0;
  const { art = "merge", title = "Merge PDF" } = job ?? {};
  const dropZone = (
    <DropZone
      multiple
      compact
      busy={reading}
      accept="application/pdf,.pdf"
      title={reading ? "Reading your files" : has ? "Add more PDFs" : job ? "Choose a PDF" : "Choose PDFs"}
      hint={has || job ? undefined : "Choose as many as you like."}
      onFiles={addFiles}
    />
  );

  return (
    <div className={pageClass(has)} {...dropAnywhere(addFiles)}>
      {!has && (
        <StartScreen art={art} title={title} text={job?.text ?? "Join several PDFs into one, in the order you want."}>
          {dropZone}
        </StartScreen>
      )}
      {has && (
        <Workspace>
          <PageDesk
            art={art}
            title={title}
            info={<Opened sources={sources} total={pages.length} />}
            add={dropZone}
            tools={
              <>
                {!byFile && several && !isGrouped(pages) && (
                  <Button tone="quiet" icon={Files} onClick={() => setPages(groupByFile)}>
                    Sort by file
                  </Button>
                )}
                {job?.turnAll && (
                  <Button tone="quiet" icon={RotateCw} onClick={actions.turnAll}>
                    Turn all
                  </Button>
                )}
                {pages.length > 1 && !job?.turnAll && (
                  <Button tone="quiet" icon={ArrowDownUp} onClick={() => setPages((all) => (byFile ? [...sourcesOf(all)].reverse().flatMap((source) => all.filter((page) => page.source === source)) : [...all].reverse()))}>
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
                {several && (
                  <Segmented
                    label="Arrange by"
                    value={view}
                    onChange={(next) => {
                      setView(next);
                      if (next === "files") setPages(groupByFile);
                    }}
                    options={VIEWS}
                    className="flex w-full"
                  />
                )}
                {several && (
                  <ul aria-label="Files in this PDF" className="flex max-h-60 flex-col gap-2 overflow-y-auto text-sm">
                    {files.map(({ id, source, pages: own }) => (
                      <li key={id} className="flex items-center gap-2.5">
                        <Dot source={source} />
                        <span className="min-w-0 flex-1 truncate text-p4" title={source.name}>
                          {source.name}
                        </span>
                        <span className="shrink-0 text-[13px] tabular-nums text-p5/75">{count(own.length, "page")}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <ActionBar inRail title={`One PDF with ${count(pages.length, "page")}`} note={several || job ? undefined : "Add another PDF to join them"}>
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
            {byFile ? (
              <SortableGrid items={files} onMove={move} label="Files" className={pageGrid(files.length)}>
                {({ source, pages: own }, i, { dragging }) => (
                  <Tile
                    page={own[0]}
                    thumb={thumbs[own[0].id]}
                    badge={i + 1}
                    title={source.name}
                    note={count(own.length, "page")}
                    marked
                    name={source.name}
                    dragging={dragging}
                    onTurn={actions.turnFile}
                    onRemove={actions.removeFile}
                  />
                )}
              </SortableGrid>
            ) : (
              <SortableGrid items={pages} onMove={move} className={pageGrid(pages.length)}>
                {(page, i, { dragging }) => (
                  <Tile
                    page={page}
                    thumb={thumbs[page.id]}
                    badge={i + 1}
                    note={several ? `Page ${page.index + 1}, ${page.source.name}` : undefined}
                    marked={several}
                    name={`page ${page.index + 1} of ${page.source.name}`}
                    dragging={dragging}
                    onTurn={actions.turnPage}
                    onRemove={actions.removePage}
                  />
                )}
              </SortableGrid>
            )}
          </PageDesk>
        </Workspace>
      )}
    </div>
  );
}
