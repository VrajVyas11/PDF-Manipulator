import { useRef } from 'react';
import { FolderOpen } from 'lucide-react';
import { Button, DropZone, useNotify } from '@/components/Core/Kit';
import { isPdfFile } from '@/lib/pdfFile';

const ACCEPT = '.pdf,application/pdf';

/** Hands the first of the chosen files to `onFile`, or says what is wrong with it. */
export const useTakePdf = (onFile) => {
  const notify = useNotify();
  return ([next]) => {
    if (!next) return;
    if (!isPdfFile(next)) notify.error(`“${next.name}” is not a PDF file.`);
    else if (!next.size) notify.error(`“${next.name}” is empty.`);
    else onFile(next);
  };
};

/** The way to another file while one is open. */
export const OpenAnother = ({ onFile }) => {
  const input = useRef(null);
  const take = useTakePdf(onFile);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        aria-label="Open another PDF"
        className="hidden"
        onChange={(e) => {
          take([...e.target.files]);
          e.target.value = '';
        }}
      />
      <Button tone="quiet" icon={FolderOpen} title="Marks you have not downloaded are lost." onClick={() => input.current.click()}>
        Open another PDF
      </Button>
    </>
  );
};

const FileUpload = ({ onFile }) => <DropZone compact accept={ACCEPT} onFiles={useTakePdf(onFile)} title="Choose a PDF" />;

export default FileUpload;
