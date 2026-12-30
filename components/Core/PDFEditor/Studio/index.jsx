'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock } from 'lucide-react';
import { Button, DropZone, Field, inputClass, useNotify } from '@/components/Core/Kit';
import { isLoadError } from '@/lib/loadError';
import { EditorEngine } from '@/lib/pdf-engine/client';
import { describePdfError } from '@/lib/pdfFile';
import { Editor } from './editor';
import { canKeep, clearSession, loadSession, saveFile, saveState } from './session';
import { EditorContext } from './store';
import { Dialog } from './ui';
import Workspace from './Workspace';

const ago = (time) => {
  const minutes = Math.round((Date.now() - time) / 60000);
  const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (minutes < 60) return format.format(-minutes, 'minute');
  if (minutes < 1440) return format.format(-Math.round(minutes / 60), 'hour');
  return format.format(-Math.round(minutes / 1440), 'day');
};

function PasswordPrompt({ name, wrong, busy, onSubmit, onClose }) {
  const [password, setPassword] = useState('');
  return (
    <Dialog title="This PDF is locked" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(password);
        }}
      >
        <p className="mb-4 text-sm leading-relaxed text-p5">
          Enter the password for <span className="break-all font-medium text-p4">{name}</span>. It stays on this device. The file you download will have no password.
        </p>
        <Field label="Password" error={wrong && 'That password did not open the file. Check it and try again.'}>
          {(id) => <input id={id} type="password" autoComplete="off" aria-invalid={wrong} value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />}
        </Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button tone="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" icon={Lock} loading={busy} disabled={!password}>
            Open
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** `file` is a PDF chosen before this code was loaded. `onTaken` is called when it is being opened. `sign` starts with the signature window. */
export default function PDFStudio({ file, onTaken, sign }) {
  const toast = useNotify();
  const notify = useCallback(({ title, description, variant }) => toast[variant === 'destructive' ? 'error' : 'info'](title, { note: description }), [toast]);
  const engine = useRef(null);
  const [editor, setEditor] = useState(null);
  const [opening, setOpening] = useState(null);
  const [locked, setLocked] = useState(null);
  const [error, setError] = useState(null);
  const [recent, setRecent] = useState(null);
  const live = useRef(null);
  live.current = editor;

  const getEngine = () => {
    if (!engine.current || engine.current.closed) engine.current = new EditorEngine();
    return engine.current;
  };

  useEffect(() => {
    // Load the engine while the user is still choosing a file.
    const timer = setTimeout(getEngine, 300);
    loadSession().then((session) => session && setRecent(session));
    return () => {
      clearTimeout(timer);
      live.current?.dispose();
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);

  const start = useCallback(
    async ({ name, bytes, password, session }) => {
      setError(null);
      setOpening(name);
      try {
        const core = live.current ? new EditorEngine() : getEngine();
        const { sizes } = await core.open(bytes, password);
        const pages = session?.state.pages;
        const next = new Editor(core, { name, sizes, pages, notify });
        if (session) for (const { id, bytes: data, mime } of session.state.assets) await next.addAsset(data, mime, id);
        // A restored document has changes that were never downloaded.
        if (session) next.state.saved = null;
        if (!session) next.file = { id: `${Date.now()}`, name, bytes, password: !!password };
        else next.file = session.file;
        live.current?.dispose();
        engine.current = core;
        setLocked(null);
        setEditor(next);
        if (!session && canKeep(next.file)) {
          clearSession();
          setRecent(null);
        }
      } catch (problem) {
        if (problem.password) setLocked({ name, bytes, wrong: password !== undefined, session });
        else setError(isLoadError(problem) ? describePdfError(problem) : `${name}: ${problem.message}`);
      } finally {
        setOpening(null);
      }
    },
    [notify],
  );

  const openFile = useCallback(
    async (file) => {
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
      if (!head.includes('%PDF')) {
        setError(`${file.name} is not a PDF.${/\.docx?$/i.test(file.name) ? ' Use Word to PDF first, then edit the result.' : ' Choose a PDF file.'}`);
        return;
      }
      await start({ name: file.name, bytes });
    },
    [start],
  );

  const early = useRef(file);
  useEffect(() => {
    if (!early.current) return;
    openFile(early.current);
    early.current = null;
    onTaken();
  }, [openFile, onTaken]);

  // Save after changes settle. The file itself is written once, at the first change.
  useEffect(() => {
    if (!editor) return undefined;
    let timer = 0;
    let seen = editor.state.pages;
    let stored = !!editor.state.pages && editor.state.saved === null;
    const save = async () => {
      if (!stored) {
        await saveFile(editor.file);
        stored = true;
      }
      await saveState({ file: editor.file.id, ...editor.snapshot() });
    };
    const stop = editor.subscribe(() => {
      if (editor.state.pages === seen || !canKeep(editor.file)) return;
      seen = editor.state.pages;
      clearTimeout(timer);
      timer = setTimeout(save, 1200);
    });
    const warn = (e) => {
      if (!editor.changed && !editor.state.editing) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      stop();
      clearTimeout(timer);
      window.removeEventListener('beforeunload', warn);
    };
  }, [editor]);

  // The editor fills the window. Keep the page behind it still, and stop phones zooming into inputs.
  useEffect(() => {
    if (!editor) return undefined;
    const { overflow } = document.documentElement.style;
    const meta = document.querySelector('meta[name="viewport"]');
    const before = meta?.content;
    document.documentElement.style.overflow = 'hidden';
    if (meta) meta.content = 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover';
    return () => {
      document.documentElement.style.overflow = overflow;
      if (meta) meta.content = before;
    };
  }, [editor]);

  const close = useCallback(async () => {
    const old = live.current;
    // A document that is not kept leaves the one that is kept alone.
    if (old && canKeep(old.file)) {
      if (old.changed) {
        await saveFile(old.file);
        await saveState({ file: old.file.id, ...old.snapshot() });
      } else await clearSession();
    }
    setEditor(null);
    old?.dispose();
    engine.current = null;
    setRecent(await loadSession());
    getEngine();
  }, []);

  const replaceFile = useCallback(
    (file) => {
      if (live.current?.changed) notify({ title: 'Close this document first', description: 'It has changes you have not downloaded.' });
      else openFile(file);
    },
    [openFile, notify],
  );

  return (
    <>
      <DropZone
        compact
        accept="application/pdf,.pdf"
        title="Choose a PDF"
        hint="Scanned text cannot be retyped."
        fileName={opening && `Opening ${opening}`}
        busy={!!opening}
        onFiles={([file]) => openFile(file)}
      />
      {error && (
        <p role="alert" className="break-words rounded-xl bg-rose-500/10 px-3 py-2 text-sm leading-snug text-rose-200">
          {error}
        </p>
      )}
      {recent && !opening && (
        <section className="flex flex-col gap-2 border-t border-white/15 pt-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-semibold text-white" title={recent.file.name}>
              {recent.file.name}
            </h2>
            <p className="text-[13px] text-p5">Not downloaded, edited {ago(recent.state.at)}</p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              tone="quiet"
              onClick={async () => {
                await clearSession();
                setRecent(null);
              }}
            >
              Discard
            </Button>
            <Button className="grow" onClick={() => start({ name: recent.file.name, bytes: recent.file.bytes, session: recent })}>
              Continue editing
            </Button>
          </div>
        </section>
      )}
      {locked && <PasswordPrompt key={String(locked.wrong)} name={locked.name} wrong={locked.wrong} busy={!!opening} onClose={() => setLocked(null)} onSubmit={(password) => start({ ...locked, password })} />}
      {editor &&
        createPortal(
          <EditorContext.Provider value={editor}>
            <Workspace onClose={close} onReplaceFile={replaceFile} sign={sign} />
          </EditorContext.Provider>,
          document.body,
        )}
    </>
  );
}
