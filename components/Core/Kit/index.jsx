"use client";
// The shared look of every tool page. Pages compose these instead of styling their own controls.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { Check, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { LOAD_ERROR, isLoadError, loadErrorNote } from "@/lib/loadError";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import Art from "./Art";
import styles from "./StartScreen.module.css";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-p1";

/** The unlit version of the gradient button: the same blue, almost black. */
const QUIET = "bg-[#090e24] text-p5 shadow-[inset_0_0_0_1px_rgba(122,146,236,0.3)] hover:bg-[#121b45] hover:shadow-[inset_0_0_0_1px_rgba(122,146,236,0.6)]";
export const FRAME = "bg-[#04060f] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.24)]";

const SIZES = {
  lg: "min-h-12 gap-3 rounded-[14px] px-5 text-sm",
  md: "min-h-11 gap-2.5 rounded-xl px-4 text-sm",
  sm: "min-h-9 gap-2 rounded-[10px] px-3 text-[13px] [@media(pointer:coarse)]:min-h-10",
};

const Glyph = ({ icon, px }) => {
  if (typeof icon === "string") return <Image src={icon} alt="" width={px} height={px} className="shrink-0 brightness-200" />;
  const Icon = icon;
  return <Icon size={Math.round(px * 0.8)} strokeWidth={2.4} aria-hidden className="shrink-0 text-white" />;
};

/**
 * The gradient button of the product.
 * `icon` is a path in /public or a lucide icon. `stacked` puts it above the text. `tone`: "primary" | "quiet" | "danger".
 */
export function Button({ icon, size = "md", tone = "primary", stacked, loading, disabled, className, children, ...rest }) {
  const px = size === "lg" ? 22 : size === "md" ? 20 : 17;
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={cn(
        "group relative inline-flex shrink-0 items-center justify-center overflow-hidden whitespace-nowrap font-semibold text-p5 transition-opacity disabled:cursor-not-allowed disabled:opacity-50",
        SIZES[size],
        tone === "primary" && "g4 text-p4 shadow-[inset_0_1px_0_rgba(196,203,245,0.22),0_6px_18px_rgba(3,5,14,0.5)] before:g7",
        tone === "quiet" && cn(QUIET, "hover:text-white"),
        tone === "danger" && "bg-rose-500/10 text-rose-200 hover:bg-rose-500/20",
        tone === "primary" && "before:absolute before:inset-0 before:opacity-0 before:transition-opacity before:duration-500 before:content-[''] group-hover:before:opacity-100 hover:before:opacity-100",
        stacked && "min-h-[68px] gap-2 px-1.5 text-[12.5px]",
        FOCUS,
        className,
      )}
      {...rest}
    >
      {tone === "primary" && size === "lg" && (
        <>
          <Notch className="-left-px" />
          <Notch className="-right-px rotate-180" />
        </>
      )}
      <span className={cn("relative flex items-center justify-center gap-[inherit]", stacked && "flex-col")}>
        {loading ? <Loader2 size={Math.round(px * 0.8)} aria-hidden className="shrink-0 animate-spin text-p1" /> : icon && <Glyph icon={icon} px={px} />}
        {children}
      </span>
    </button>
  );
}

/** Square button with an icon only. `label` is read out and shown on hover. */
export function IconButton({ icon: Icon, label, active, size = 18, tone, className, children, ...rest }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : !!active}
      className={cn(
        "flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 text-sm text-p5/80 transition-colors duration-200 hover:bg-p5/[0.12] hover:text-white disabled:pointer-events-none disabled:opacity-35",
        active && "bg-white/[0.13] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]",
        tone === "danger" && "text-rose-300 hover:bg-rose-500/20 hover:text-rose-100",
        FOCUS,
        className,
      )}
      {...rest}
    >
      {Icon && <Icon size={size} strokeWidth={2.2} aria-hidden />}
      {children}
    </button>
  );
}

// The free space at the sides of every page.
const GUTTER = "mx-auto w-full max-w-[1680px] px-5 sm:px-8 xl:px-10";
/** For the root of a tool page with a file open: on a computer everything fits in the window, and only long lists scroll. */
const OPEN_PAGE = "lg:h-[calc(100dvh-4rem)] lg:min-h-[460px]";
/** For the root of a tool page without a file: all of the screen beside the menu, over the padding of the layout. */
const START_PAGE = "-mb-6 -mt-5 min-h-[calc(100svh-3.5rem)] sm:-mt-8 lg:-my-8 lg:min-h-[max(100dvh,480px)]";
export const pageClass = (open) => cn("flex w-full flex-col", open ? cn(styles.open, OPEN_PAGE) : START_PAGE);

const Notch = ({ className }) => (
  <svg width="8" height="22" viewBox="0 0 8 22" aria-hidden className={cn("absolute", className)}>
    <path fillRule="evenodd" clipRule="evenodd" d="M2.5 0H0.5V4V18V22H2.5V16.25L7.63991 11.7526C8.09524 11.3542 8.09524 10.6458 7.63991 10.2474L2.5 5.75V0Z" fill="#2EF2FF" />
  </svg>
);

/** The open file and a few words about it. A long name is cut, the words are not. */
export const OpenInfo = ({ name, children }) => (
  <span className="flex min-w-0">
    <span className="truncate" title={name}>
      {name}
    </span>
    {children && <span className="shrink-0">, {children}</span>}
  </span>
);

/** Title of a page with a file open, and one line about the file. */
export const OpenTitle = ({ title, children }) => (
  <div className="min-w-0">
    <h1 className="font-display text-[30px] font-semibold leading-[1.1] tracking-[-0.045em] text-white">{title}</h1>
    <p className="mt-1.5 text-sm leading-relaxed text-p5">{children}</p>
  </div>
);

/** One low row above the work: the title at the left, `action` at the right. */
export const PageHeader = ({ title, children, action }) => (
  <header className={cn(GUTTER, "flex shrink-0 flex-col gap-4 lg:flex-row lg:items-center lg:justify-between lg:gap-8")}>
    <OpenTitle title={title}>{children}</OpenTitle>
    <div className="flex shrink-0 flex-wrap gap-2.5 max-sm:[&>*]:grow">{action}</div>
  </header>
);

/** Two or more large buttons, one of them lit: the halves of a tool. `options`: [{ value, label, icon }]. */
export function ModeButtons({ label, value, options, onChange, className }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid w-full max-w-[460px] auto-cols-fr grid-flow-col gap-3 sm:w-auto sm:max-w-none sm:gap-4", className)}>
      {options.map(({ value: v, label: text, icon: Icon }) => {
        const on = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(v)}
            className={cn(
              "g4 relative flex min-h-[52px] items-center justify-center gap-2.5 overflow-hidden whitespace-nowrap rounded-[14px] px-3 text-[13px] font-semibold transition-[filter,box-shadow,color] duration-200 before:absolute before:inset-0 before:opacity-0 before:transition-opacity before:duration-500 before:content-[''] before:g7 sm:gap-3 sm:px-7 sm:text-sm",
              on
                ? "text-white shadow-[inset_0_1px_0_rgba(196,203,245,0.35),0_0_18px_rgba(64,120,255,0.5)] brightness-[1.4]"
                : "text-p5 shadow-[inset_0_1px_0_rgba(196,203,245,0.2)] hover:text-white hover:before:opacity-100",
              FOCUS,
            )}
          >
            {on && <Notch className="-left-px" />}
            {on && <Notch className="-right-px rotate-180" />}
            <Icon size={19} strokeWidth={2.2} aria-hidden className="relative shrink-0 max-[379px]:hidden" />
            <span className="relative">{text}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The body of a tool page with a file open. */
export const Workspace = ({ className, children }) => (
  <div className={cn(GUTTER, "flex flex-col gap-4 pb-6 md:gap-5 md:pb-0 lg:min-h-0 lg:flex-1 lg:pt-5", className)}>{children}</div>
);

/** The controls beside the work, in the frame of the start screen, with its drawing on top. */
export function ControlFrame({ art, children }) {
  return (
    <div className="relative lg:h-full">
      {CORNERS.map((place) => (
        <span key={place} aria-hidden className={cn("pointer-events-none absolute z-10 size-4 border-white/40", place)} />
      ))}
      <div className="flex flex-col gap-4 px-4 py-4 scroll-hide lg:h-full lg:gap-[clamp(10px,calc(3dvh-9px),20px)] lg:overflow-y-auto lg:px-5 lg:py-5 lg:[&>*:not(:first-child)]:shrink-0">
        {art && <Art name={art} className="mx-auto my-1 h-[72px] w-[82%] shrink-0 lg:h-auto lg:max-h-[132px] lg:min-h-0 lg:flex-[1_1_0px]" />}
        {children}
      </div>
    </div>
  );
}

const hasFiles = (event) => event.dataTransfer?.types?.includes("Files");

const CORNERS = ["left-0 top-0 border-l-2 border-t-2", "right-0 top-0 border-r-2 border-t-2", "bottom-0 left-0 border-b-2 border-l-2", "bottom-0 right-0 border-b-2 border-r-2"];

// The start screen takes drops and clicks on its drawing for the DropZone inside it.
const Stage = createContext(null);

/**
 * A tool before a file is open: its drawing, its name and one button.
 * All of the screen takes drops, and a click beside the button opens the file window. `art` is a name of Art.jsx.
 */
export function StartScreen({ art, prefix, title, text, action, children }) {
  const zone = useRef(null);
  const depth = useRef(0);
  const [over, setOver] = useState(false);
  // Events of a dialog or the editor, which open over the page, also arrive here.
  const ours = (event) => hasFiles(event) && event.currentTarget.contains(event.target);
  return (
    <section
      data-over={over || undefined}
      onDragEnter={(e) => {
        if (!ours(e)) return;
        depth.current += 1;
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!ours(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setOver(false);
      }}
      onDragOver={(e) => ours(e) && e.preventDefault()}
      onDrop={(e) => {
        if (!ours(e)) return;
        depth.current = 0;
        setOver(false);
        e.preventDefault();
        e.stopPropagation();
        zone.current?.take(e.dataTransfer.files);
      }}
      className={cn(styles.stage, "group/art")}
    >
      <div aria-hidden data-scene onClick={() => zone.current?.open()} className={styles.scene} />
      <Art name={art} id={`start-${art}`} className={cn(styles.picture, "pointer-events-none shrink-0")} />
      <h1 className={cn(styles.title, "pointer-events-none font-display font-bold text-white")}>
        {prefix && <span className="sr-only">{prefix}: </span>}
        {title}
      </h1>
      <p className={cn(styles.text, "pointer-events-none text-p4/90")}>{text}</p>
      <div className={styles.controls}>
        <Stage.Provider value={zone}>
          {action}
          {children}
        </Stage.Provider>
      </div>
    </section>
  );
}

const DropHint = ({ title, children, className }) => (
  <span className={cn("block max-w-[60ch] text-balance text-[13px] leading-relaxed text-p5/80", className)}>
    <span className="[@media(pointer:coarse)]:hidden">Or drop {/ an? /.test(title) ? "it" : "them"} here. </span>
    {children}
  </span>
);

/**
 * Choose or drop files. `onFiles` gets an array.
 * `compact` is the button alone, for the start screen and the panel beside the work. Without it there is a framed area around it.
 */
export function DropZone({ accept, multiple, onFiles, title, hint, fileName, compact, busy, disabled }) {
  const input = useRef(null);
  const depth = useRef(0);
  const [over, setOver] = useState(false);
  const stage = useContext(Stage);
  const off = busy || disabled;
  const take = (list) => {
    const files = [...list];
    if (files.length && !off) onFiles(multiple ? files : files.slice(0, 1));
  };
  const onStage = compact && stage;
  useEffect(() => {
    if (!onStage) return undefined;
    onStage.current = { take, open: () => off || input.current?.click() };
    return () => {
      onStage.current = null;
    };
  });
  const drop = onStage
    ? {}
    : {
        onDragEnter: (e) => {
          if (!hasFiles(e)) return;
          depth.current += 1;
          setOver(true);
        },
        onDragLeave: () => {
          depth.current = Math.max(0, depth.current - 1);
          if (!depth.current) setOver(false);
        },
        onDragOver: (e) => hasFiles(e) && e.preventDefault(),
        onDrop: (e) => {
          depth.current = 0;
          setOver(false);
          if (!hasFiles(e)) return;
          e.preventDefault();
          e.stopPropagation();
          take(e.dataTransfer.files);
        },
      };
  return (
    <div className={cn(onStage && "contents")}>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        aria-label={title}
        onChange={(e) => {
          take(e.target.files);
          // The same file can be chosen again.
          e.target.value = "";
        }}
      />
      <button
        type="button"
        disabled={off}
        onClick={() => input.current.click()}
        {...drop}
        data-over={over || undefined}
        className={cn(
          "group/drop relative flex w-full items-center justify-center text-center tracking-normal text-p5 transition-colors duration-200 disabled:cursor-not-allowed",
          onStage && styles.target,
          compact ? "rounded-[14px] disabled:opacity-70" : "min-h-60 flex-col gap-3 px-4 py-9",
          compact && over && "shadow-[0_0_0_2px_#2ef2ff]",
          FOCUS,
        )}
      >
        {!compact && CORNERS.map((place) => <span key={place} aria-hidden className={cn("absolute size-5 transition-colors duration-200", place, over ? "border-p1" : "border-white/30 group-hover/drop:border-white/70")} />)}
        <span
          role="status"
          className={cn(
            "g4 relative inline-flex min-h-12 max-w-full items-center justify-center gap-3 overflow-hidden rounded-[14px] px-6 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(196,203,245,0.3)] before:absolute before:inset-0 before:opacity-0 before:transition-opacity before:duration-500 before:content-[''] before:g7 group-hover/drop:before:opacity-100",
            compact && "w-full",
            onStage && styles.choose,
          )}
        >
          <Notch className="-left-px" />
          <Notch className="-right-px rotate-180" />
          {busy ? <Loader2 className="relative shrink-0 animate-spin text-p1" size={22} aria-hidden /> : <Image src="/images/ButtonUtils/add.svg" alt="" width={20} height={20} className="relative shrink-0 brightness-150" />}
          <span className="relative min-w-0 truncate">
            <span className={cn(onStage && !off && "group-data-[over]/art:hidden")}>{fileName || title}</span>
            {onStage && !off && <span className="hidden group-data-[over]/art:inline">Release to open</span>}
          </span>
        </span>
        {hint && !compact && <DropHint title={title}>{hint}</DropHint>}
      </button>
      {(hint || onStage) && compact && (
        <DropHint title={title} className={cn(onStage && styles.hint)}>
          {hint}
        </DropHint>
      )}
    </div>
  );
}

/** One choice out of a few. `options`: [{ value, label, icon? }]. */
export function Segmented({ label, value, options, onChange, disabled, className }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex max-w-full flex-wrap gap-2", className)}>
      {options.map(({ value: v, label: text, icon: Icon }) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={v === value}
          disabled={disabled}
          onClick={() => onChange(v)}
          className={cn(
            "relative flex min-h-10 flex-1 items-center justify-center gap-2 overflow-hidden whitespace-nowrap rounded-[11px] px-1.5 text-[12.5px] font-semibold transition-[background-color,box-shadow,color,filter] duration-200 disabled:cursor-not-allowed disabled:opacity-40",
            v === value ? "g4 text-white brightness-125 shadow-[inset_0_1px_0_rgba(196,203,245,0.35),0_0_12px_rgba(64,120,255,0.35)]" : QUIET,
            FOCUS,
          )}
        >
          {v === value && <Notch className="-left-px h-3 w-[5px]" />}
          {v === value && <Notch className="-right-px h-3 w-[5px] rotate-180" />}
          {Icon && <Icon size={16} aria-hidden />}
          {text}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, note, checked, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn("flex min-h-11 w-full items-center justify-between gap-4 rounded-xl py-1.5 text-left", FOCUS)}
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-p4">{label}</span>
        {note && <span className="block text-[13px] leading-snug text-p5/75">{note}</span>}
      </span>
      <span className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200", checked ? "bg-[#3556d6]" : "bg-[#1b2450]")}>
        <span className={cn("absolute left-0.5 top-0.5 size-5 rounded-full bg-p4 transition-transform duration-200", checked && "translate-x-5")} />
      </span>
    </button>
  );
}

export const inputClass = cn(
  "min-h-11 w-full min-w-0 rounded-xl border border-[#2b3768] bg-[#04060f] px-3.5 text-base md:text-sm text-p4 outline-none transition-colors placeholder:text-p5/50 focus:border-p1/70 disabled:opacity-50",
);

/** A labelled control. `children` gets the id: {(id) => <input id={id} className={inputClass} />}. */
export function Field({ label, note, error, children }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-p5">
        {label}
      </label>
      {typeof children === "function" ? children(id) : children}
      {(error || note) && <p className={cn("mt-1.5 text-[13px] leading-snug", error ? "text-rose-300" : "text-p5/70")}>{error || note}</p>}
    </div>
  );
}

/** `value` from 0 to 1, or nothing when the length is unknown. */
export function Progress({ value, label }) {
  const known = typeof value === "number";
  return (
    <div role="status" aria-live="polite">
      <div className="mb-2 flex justify-between text-sm text-p5">
        <span>{label}</span>
        {known && <span className="tabular-nums">{Math.round(value * 100)}%</span>}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-black/45">
        <div className={cn("h-full rounded-full bg-gradient-to-r from-[#2f6df6] to-p1 transition-[width] duration-200", !known && "w-1/3 animate-pulse")} style={known ? { width: `${value * 100}%` } : undefined} />
      </div>
    </div>
  );
}

const ICONS = { success: [Check, "text-emerald-400"], error: [X, "text-rose-400"], info: [Check, "text-p1"] };

/** Toasts in the product's style: notify.success(title, { note, action: { label, onClick } }), notify.error(title).
 * With the error as `cause`, code that could not be loaded gets its own message and a button to reload. */
export function useNotify() {
  const { toast } = useToast();
  const show = useCallback(
    (kind, title, { note, action } = {}) => {
      const [Icon, colour] = ICONS[kind];
      toast({
        variant: kind === "error" ? "destructive" : "default",
        title: (
          <span className="flex items-start gap-3 text-left">
            <Icon size={20} strokeWidth={2.6} aria-hidden className={cn("mt-0.5 shrink-0", colour)} />
            <span className="min-w-0">
              <span className="block break-words text-[15px] font-semibold leading-snug text-p4">{title}</span>
              {note && <span className="mt-0.5 block break-words text-sm font-normal leading-snug text-p5/80">{note}</span>}
            </span>
          </span>
        ),
        action: action && (
          <ToastAction altText={action.label} onClick={action.onClick} className="g4 min-h-10 rounded-xl border-0 px-4 text-sm font-semibold text-p5 hover:text-white">
            {action.label}
          </ToastAction>
        ),
        className: cn(
          "flex w-full max-w-[560px] items-center justify-between gap-3 rounded-2xl border bg-[#070b1c] p-4 pr-9 shadow-[0_12px_40px_rgba(0,0,0,0.7)]",
          kind === "error" ? "border-rose-500/40" : "border-[#7a92ec]/40",
        ),
      });
    },
    [toast],
  );
  const api = useRef(null);
  api.current ||= {
    success: (title, options) => show("success", title, options),
    error: (title, { cause, ...options } = {}) =>
      isLoadError(cause)
        ? show("error", LOAD_ERROR, { note: loadErrorNote(), action: { label: "Reload", onClick: () => window.location.reload() } })
        : show("error", title, options),
    info: (title, options) => show("info", title, options),
  };
  return api.current;
}

/** An object URL for a blob, freed when it changes or the page closes. */
export function useObjectUrl(blob) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return undefined;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}
