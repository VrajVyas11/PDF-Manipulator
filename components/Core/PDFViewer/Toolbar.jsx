import { useEffect, useRef, useState } from "react";
import {
  CaseSensitive,
  ChevronDown,
  ChevronUp,
  Download,
  EllipsisVertical,
  Maximize,
  Minimize,
  Minus,
  MoveHorizontal,
  PanelLeft,
  Plus,
  Printer,
  RectangleVertical,
  RotateCw,
  Search,
  WholeWord,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { IconButton as KitIconButton, inputClass } from "@/components/Core/Kit";

const LIT = "g4 bg-transparent text-white shadow-[inset_0_1px_0_rgba(196,203,245,0.35)]";
const IconButton = ({ active, ...rest }) => <KitIconButton active={active} className={cn("hover:bg-[#121b45]", active && LIT)} {...rest} />;

const smallInput = cn(inputClass, "min-h-10 px-3");

function PageBox({ current, total, onGo }) {
  const [draft, setDraft] = useState(null);
  const submit = () => {
    const page = parseInt(draft, 10);
    setDraft(null);
    if (page) onGo(Math.min(total, Math.max(1, page)) - 1);
  };
  return (
    <form
      className="flex items-center gap-2 whitespace-nowrap text-sm tabular-nums text-p5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <input
        aria-label={`Page number, 1 to ${total}`}
        inputMode="numeric"
        className={cn(smallInput, "w-auto px-1 text-center")}
        style={{ width: `${Math.max(3, String(total).length) + 2}ch` }}
        value={draft ?? current + 1}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
        onBlur={() => draft !== null && submit()}
      />
      <span>of {total}</span>
    </form>
  );
}

/** Runs `onEscape` while `on`, before a dialog around the viewer gets the key and closes. */
function useEscape(on, onEscape) {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useEffect(() => {
    if (!on) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      latest.current();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [on]);
}

/** The actions that do not fit on a narrow toolbar. */
function Menu({ items }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (!root.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  useEscape(open, () => setOpen(false));
  return (
    <div ref={root} className="relative">
      <IconButton icon={EllipsisVertical} label="More" aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div className="absolute right-0 top-full z-10 mt-1.5 w-52 rounded-2xl bg-[#090e24] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.3)] p-1.5">
          {items.map(({ icon: Icon, label, active, disabled, onClick, keepOpen }) => (
            <button
              key={label}
              type="button"
              disabled={disabled}
              onClick={() => {
                onClick();
                if (!keepOpen) setOpen(false);
              }}
              className={cn(
                "flex min-h-10 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-sm tracking-normal text-p5 transition-colors hover:bg-[#121b45] hover:text-white focus-visible:bg-[#121b45] focus-visible:outline-none disabled:opacity-40",
                active && "g4 text-white shadow-[inset_0_1px_0_rgba(196,203,245,0.35)]",
              )}
            >
              <Icon size={16} strokeWidth={2.2} aria-hidden />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FindBar({ find, onClose }) {
  const { query, setQuery, options, setOptions, busy, hasText, total, position, step } = find;
  const input = useRef(null);
  useEffect(() => input.current.focus(), []);
  useEscape(true, onClose);
  const flip = (name) => setOptions({ ...options, [name]: !options[name] });
  let status = "";
  if (total) status = `${position + 1} of ${total}`;
  else if (busy) status = "Searching";
  else if (query.trim()) status = hasText ? "No matches" : "No text in this PDF";
  return (
    <div className="flex flex-wrap items-center gap-2 px-3 pb-2.5 sm:px-4">
      <div className="relative min-w-[200px] flex-1">
        <input
          ref={input}
          aria-label="Find in this PDF"
          placeholder="Find text"
          className={cn(smallInput, "pr-36")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") step(e.shiftKey ? -1 : 1);
          }}
        />
        <span role="status" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm tabular-nums text-p5/80">
          {status}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <IconButton icon={CaseSensitive} label="Match case" active={options.matchCase} onClick={() => flip("matchCase")} />
        <IconButton icon={WholeWord} label="Whole words" active={options.wholeWords} onClick={() => flip("wholeWords")} />
        <IconButton icon={ChevronUp} label="Previous match" disabled={!total} onClick={() => step(-1)} />
        <IconButton icon={ChevronDown} label="Next match" disabled={!total} onClick={() => step(1)} />
        <IconButton icon={X} label="Close find" onClick={onClose} />
      </div>
    </div>
  );
}

export default function Toolbar({ width, current, total, onGo, scale, fit, onZoom, onFit, thumbs, onThumbs, finding, onFinding, find, onRotate, onPrint, printing, onDownload, fullScreen, onFullScreen }) {
  const percent = `${Math.round(scale * 100)}%`;
  const zoomOut = { icon: Minus, label: "Zoom out", onClick: () => onZoom(-1), keepOpen: true };
  const zoomIn = { icon: Plus, label: "Zoom in", onClick: () => onZoom(1), keepOpen: true };
  const rest = [
    { icon: MoveHorizontal, label: "Fit width", active: fit === "width", onClick: () => onFit("width") },
    { icon: RectangleVertical, label: "Fit page", active: fit === "page", onClick: () => onFit("page") },
    { icon: RotateCw, label: "Rotate", onClick: onRotate },
    { icon: Printer, label: "Print", disabled: printing, onClick: onPrint },
    { icon: Download, label: "Download", onClick: onDownload },
    onFullScreen && { icon: fullScreen ? Minimize : Maximize, label: fullScreen ? "Exit full screen" : "Full screen", onClick: onFullScreen },
  ].filter(Boolean);
  const roomy = width >= 720;
  const zoomShown = width >= 440;
  const button = ({ icon, label, active, disabled, onClick }) => <IconButton key={label} icon={icon} label={label} active={active} disabled={disabled} onClick={onClick} />;

  return (
    <div className="relative z-20 select-none bg-[#070b1c]" role="toolbar" aria-label="PDF preview">
      <div className="flex items-center justify-between gap-2 px-3 py-2 sm:px-4">
        <div className="flex items-center gap-1.5">
          <IconButton icon={PanelLeft} label="Page thumbnails" active={thumbs} onClick={onThumbs} />
          <IconButton icon={Search} label="Find text" active={finding} onClick={onFinding} />
        </div>
        <PageBox current={current} total={total} onGo={onGo} />
        <div className="flex items-center gap-1.5">
          {zoomShown && (
            <>
              {button(zoomOut)}
              <span className="w-12 text-center text-sm tabular-nums text-p5" aria-label={`Zoom ${percent}`}>
                {percent}
              </span>
              {button(zoomIn)}
            </>
          )}
          {roomy ? rest.map(button) : <Menu items={zoomShown ? rest : [zoomIn, zoomOut, ...rest]} />}
        </div>
      </div>
      {finding && <FindBar find={find} onClose={onFinding} />}
    </div>
  );
}
