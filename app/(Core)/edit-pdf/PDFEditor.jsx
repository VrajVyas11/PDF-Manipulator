"use client"
import { useCallback, useEffect, useState } from 'react';
import dynamic from "next/dynamic";
import { Highlighter, Loader2, PenLine } from 'lucide-react';
import { DropZone, ModeButtons, OpenInfo, pageClass, PageHeader, Segmented, StartScreen } from '@/components/Core/Kit';
import { warmUp } from '@/lib/loadError';
import FileUpload, { OpenAnother } from "../../../components/Core/PDFEditor/PDFAnnotatorComponents/FileUpload.jsx";
import { loadSession } from "../../../components/Core/PDFEditor/Studio/session.js";

const loadStudio = () => import("../../../components/Core/PDFEditor/Studio/index.jsx");
const loadAnnotator = () => import("../../../components/Core/PDFEditor/PDFAnnotator.jsx");
const PDFAnnotator = dynamic(loadAnnotator, {
  ssr: false,
  loading: () => (
    <div role="status" className="flex flex-1 items-center justify-center gap-3 text-p5">
      <Loader2 size={22} aria-hidden className="motion-safe:animate-spin text-p1" />
      <p className="text-sm">Opening the PDF</p>
    </div>
  )
});

/** The editor's button is there at once. The editor itself loads at the first sign of use, or when there is unfinished work to offer. */
function EditorStart({ sign }) {
  const [Studio, setStudio] = useState(null);
  const [file, setFile] = useState(null);
  const [failed, setFailed] = useState(null);
  // While the file window is open, the button that waits for its answer has to stay.
  const [asked, setAsked] = useState(false);
  const load = useCallback(() => loadStudio().then((module) => setStudio(() => module.default)), []);
  const taken = useCallback(() => {
    setFile(null);
    setAsked(false);
  }, []);
  useEffect(() => {
    loadSession().then((session) => session && load()).catch(() => {});
    return warmUp(load);
  }, [load]);

  if (failed) throw failed;
  if (Studio && (file || !asked)) return <Studio file={file} onTaken={taken} sign={sign} />;
  return (
    <div className="contents" onClickCapture={() => setAsked(true)}>
      <DropZone
        compact
        accept="application/pdf,.pdf"
        title="Choose a PDF"
        hint={sign ? undefined : "Scanned text cannot be retyped."}
        fileName={file && `Opening ${file.name}`}
        busy={!!file}
        onFiles={([next]) => {
          setFile(next);
          load().catch(setFailed);
        }}
      />
    </div>
  );
}

const MODES = {
  editor: { label: 'PDF Editor', icon: PenLine, description: 'Change the text, pictures, links and pages of the PDF itself.' },
  annotator: { label: 'PDF Annotator', icon: Highlighter, description: 'Add highlights, ink, shapes, notes and stamps on top of your pages.' },
};

const OPTIONS = Object.entries(MODES).map(([value, { label, icon }]) => ({ value, label, icon }));
/** `job` turns it into a page for one job: { mode, title, text, sign }. `sign` opens the signature window with the file. */
function PDFEditor({ job }) {
  const [mode, setMode] = useState(job?.mode ?? 'editor');
  const [source, setSource] = useState(null); // The PDF in the annotator: { file, url }
  useEffect(() => {
    if (mode === 'annotator') loadAnnotator().catch(() => {});
  }, [mode]);
  useEffect(() => () => source && URL.revokeObjectURL(source.url), [source]);
  const { label, description } = job ? { label: job.title, description: job.text } : MODES[mode];
  const openFile = (file) => setSource({ file, url: URL.createObjectURL(file) });

  const changeMode = (next) => {
    if (next === mode) return;
    setMode(next);
    setSource(null);
  };
  const modes = (
    <ModeButtons
      className={'lg:gap-2.5 [&>button]:lg:min-h-12 [&>button]:lg:gap-2 [&>button]:lg:px-2 [&>button]:lg:text-[13px]'}
      label="Tool"
      value={mode}
      options={OPTIONS}
      onChange={changeMode}
    />
  );

  return (
    <div className={pageClass(source)}>
      {source ? (
        <>
          <PageHeader
            title={label}
            action={
              <>
                <OpenAnother onFile={openFile} />
                {!job && modes}
              </>
            }
          >
            <OpenInfo name={source.file.name} />
          </PageHeader>
          <PDFAnnotator source={source} onFile={openFile} onClose={() => setSource(null)} />
        </>
      ) : (
        <StartScreen
          art="edit"
          prefix={job ? undefined : 'Edit PDF'}
          title={label}
          text={description}
          action={!job && <Segmented label="Tool" value={mode} options={OPTIONS} onChange={changeMode} />}
        >
          {mode === 'editor' ? <EditorStart sign={job?.sign} /> : <FileUpload onFile={openFile} />}
        </StartScreen>
      )}
    </div>
  );
}

export default PDFEditor;
