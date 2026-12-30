import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignJustify,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  Bold,
  BringToFront,
  Check,
  ChevronDown,
  Copy,
  Droplet,
  ExternalLink,
  ImageUp,
  Italic,
  Layers,
  Link2,
  Minus,
  PaintBucket,
  Pencil,
  Pilcrow,
  RotateCcw,
  SendToBack,
  Strikethrough,
  TextCursorInput,
  Trash2,
  Underline,
} from 'lucide-react';
import { Button, Segmented } from '@/components/Core/Kit';
import { FAMILIES } from '@/lib/pdf-engine/layout';
import { cn } from '@/lib/utils';
import { useEditor, useEditorState } from './store';
import { ColorButton, Divider, IconButton, MenuItem, NumberField, Popover, Strip, chooseFile, field, keepFocus } from './ui';

const hintFor = (tool, scanned, press) =>
  ({
    hand: 'Drag to move around the document.',
    text: `${press} the page to add text, or ${press.toLowerCase()} existing text to edit it.`,
    rect: 'Drag on the page to draw a rectangle.',
    ellipse: 'Drag on the page to draw an ellipse.',
    line: 'Drag on the page to draw a line.',
    arrow: 'Drag on the page to draw an arrow.',
    draw: 'Draw on the page.',
    highlight: 'Drag over text to highlight it.',
    whiteout: 'Drag to cover something. Covered text stays in the file, so delete it to remove it for good.',
  })[tool] ||
  (scanned
    ? 'This page is a scanned picture, so its text cannot be edited. You can add text, cover parts and draw on it.'
    : `${press} anything to select it, then drag to move it. ${press} text again to edit it.`);

const FontPicker = ({ value, original, onChange }) => {
  const label = value ? FAMILIES.find((f) => f.id === value)?.label : original || 'Mixed fonts';
  return (
    <Popover
      className="w-64"
      button={({ toggle, open }) => (
        <button
          type="button"
          title={`Font: ${label}`}
          aria-label={`Font: ${label}`}
          aria-expanded={open}
          onPointerDown={keepFocus}
          onClick={toggle}
          className={cn(field, 'flex w-40 shrink-0 items-center justify-between gap-2 font-medium [@media(pointer:coarse)]:text-sm focus-visible:border-p1')}
        >
          <span className="truncate">{label}</span>
          <ChevronDown size={16} strokeWidth={2.2} aria-hidden className={cn('shrink-0 text-p5/70 transition-transform', open && 'rotate-180')} />
        </button>
      )}
    >
      {(close) =>
        [...(original ? [{ id: null, label: original, note: 'From this PDF' }] : []), ...FAMILIES].map((f) => (
          <MenuItem
            key={f.id || 'own'}
            aria-current={(value || null) === f.id || undefined}
            onClick={() => {
              onChange(f.id || undefined);
              close();
            }}
            className="gap-2"
          >
            <span className="w-5 shrink-0 text-p1">{(value || null) === f.id && <Check size={16} strokeWidth={2.6} aria-hidden />}</span>
            <span className="min-w-0 flex-1 truncate" style={{ fontFamily: f.css }}>
              {f.label}
            </span>
            {f.note && <span className="shrink-0 text-[13px] text-p5/60">{f.note}</span>}
          </MenuItem>
        ))
      }
    </Popover>
  );
};

const Opacity = ({ value, onChange }) => (
  <Popover
    className="w-60 p-4"
    button={({ toggle, open }) => (
      <IconButton icon={Droplet} label="Opacity" onClick={toggle} aria-expanded={open}>
        <span className="font-medium tabular-nums">{Math.round(value * 100)}%</span>
      </IconButton>
    )}
  >
    {() => (
      <label className="block text-[13px] font-medium text-p5">
        <span className="flex justify-between">
          Opacity <span className="tabular-nums text-p4">{Math.round(value * 100)}%</span>
        </span>
        <input type="range" min={5} max={100} value={Math.round(value * 100)} onChange={(e) => onChange(+e.target.value / 100)} className="mt-3 block h-6 w-full cursor-pointer appearance-none bg-transparent" />
      </label>
    )}
  </Popover>
);

/** A full address for what was typed, or null when it cannot be a link. */
const linkFrom = (typed) => {
  const text = typed.trim();
  if (/^[^\s@/:]+@[^\s@/]+\.[^\s@/]+$/.test(text)) return `mailto:${text}`;
  if (/^\+?[\d\s().-]{6,}$/.test(text)) return `tel:${text.replace(/[^\d+]/g, '')}`;
  try {
    const url = new URL(/^(https?|mailto|tel):/i.test(text) ? text : `https://${text}`);
    const web = url.protocol.startsWith('http');
    return !web || /^(localhost|.+\..+)$/.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
};

function LinkForm({ href, close }) {
  const editor = useEditor();
  const [text, setText] = useState(href);
  const [wrong, setWrong] = useState(false);
  const input = useRef(null);
  useEffect(() => input.current.focus({ preventScroll: true }), []);
  const url = linkFrom(text);
  const save = (value) => {
    editor.setLink(value);
    close();
  };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (url) save(url);
        else setWrong(true);
      }}
    >
      <label className="block text-[13px] font-medium text-p5">
        Link to
        <input
          ref={input}
          type="url"
          inputMode="url"
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          aria-label="Link address"
          aria-invalid={wrong}
          placeholder="example.com"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setWrong(false);
          }}
          className={cn(field, 'mt-1.5 h-10 w-full font-normal', wrong && 'border-rose-400/70')}
        />
      </label>
      {wrong && (
        <p role="alert" className="mt-1.5 text-[13px] leading-snug text-rose-300">
          Enter a web address, an email address or a phone number.
        </p>
      )}
      <div className="mt-3 flex items-center gap-1.5">
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" title="Open in new tab" aria-label="Open in new tab" className="flex size-10 items-center justify-center rounded-xl text-p5/80 transition-colors hover:bg-[#121b45] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-p1">
            <ExternalLink size={18} strokeWidth={2.2} aria-hidden />
          </a>
        )}
        <span className="flex-1" />
        {href && (
          <Button size="sm" tone="danger" onClick={() => save('')}>
            Remove
          </Button>
        )}
        <Button size="sm" type="submit" disabled={!text.trim()}>
          Apply
        </Button>
      </div>
    </form>
  );
}

const LinkButton = ({ href }) => (
  <Popover
    className="w-80 p-4"
    button={({ toggle, open }) => <IconButton icon={Link2} label={href ? `Link: ${href}` : 'Add a link'} active={!!href} onClick={toggle} aria-expanded={open} />}
  >
    {(close) => <LinkForm href={href} close={close} />}
  </Popover>
);

const TextControls = ({ style, original, locked, onChange }) => {
  const toggle = (key) => () => onChange({ [key]: !style[key] });
  const aligns = [
    ['left', AlignLeft, 'Align left'],
    ['center', AlignCenter, 'Align centre'],
    ['right', AlignRight, 'Align right'],
    ...(original !== undefined ? [['justify', AlignJustify, 'Justify']] : []),
  ];
  const Current = aligns.find(([k]) => k === style.align)?.[1] || AlignLeft;
  return (
    <>
      {!locked && (
        <>
          <FontPicker value={style.family} original={original} onChange={(family) => onChange({ family })} />
          <NumberField label="Font size" value={style.size} min={1} max={500} onChange={(size) => onChange({ size })} />
          <IconButton icon={Bold} label="Bold (Ctrl+B)" active={style.bold} onClick={toggle('bold')} />
          <IconButton icon={Italic} label="Italic (Ctrl+I)" active={style.italic} onClick={toggle('italic')} />
          <IconButton icon={Underline} label="Underline (Ctrl+U)" active={style.underline} onClick={toggle('underline')} />
          <IconButton icon={Strikethrough} label="Strikethrough" active={style.strike} onClick={toggle('strike')} />
        </>
      )}
      <ColorButton label="Text colour" value={style.color} onChange={(color) => onChange({ color })} />
      {!locked && (
        <Popover button={({ toggle: show, open }) => <IconButton icon={Current} label="Alignment" onClick={show} aria-expanded={open} />}>
          {(close) => (
            <div className="flex gap-0.5">
              {aligns.map(([key, Icon, label]) => (
                <IconButton
                  key={key}
                  icon={Icon}
                  label={label}
                  active={style.align === key}
                  onClick={() => {
                    onChange({ align: key });
                    close();
                  }}
                />
              ))}
            </div>
          )}
        </Popover>
      )}
    </>
  );
};

const ShapeControls = ({ o, onChange }) => (
  <>
    {o.kind !== 'line' && o.kind !== 'ink' && <ColorButton label="Fill" icon={PaintBucket} value={o.fill} none onChange={(fill) => onChange({ fill })} />}
    {!o.blend && (
      <>
        <ColorButton label={o.kind === 'line' || o.kind === 'ink' ? 'Colour' : 'Outline'} icon={Pencil} value={o.stroke} none={o.kind !== 'line' && o.kind !== 'ink'} onChange={(stroke) => onChange({ stroke, ...(stroke && !o.sw && { sw: 2 }) })} />
        {o.stroke && <NumberField label="Line width" name="Width" value={o.sw} min={0.25} max={60} step={0.5} onChange={(sw) => onChange({ sw })} />}
        {o.stroke && o.kind !== 'ink' && (
          <Popover className="w-48" button={({ toggle, open }) => <IconButton icon={Minus} label="Line style" onClick={toggle} aria-expanded={open} />}>
            {(close) =>
              [
                [null, 'Solid', '0'],
                ['dash', 'Dashed', '7 5'],
                ['dot', 'Dotted', '1 5'],
              ].map(([dash, label, pattern]) => (
                <MenuItem
                  key={label}
                  aria-current={(o.dash || null) === dash || undefined}
                  onClick={() => {
                    onChange({ dash });
                    close();
                  }}
                  className={cn((o.dash || null) === dash && 'bg-[#17235a] text-white')}
                >
                  <svg width="48" height="4" aria-hidden>
                    <line x1="2" x2="46" y1="2" y2="2" stroke="currentColor" strokeWidth="2.5" strokeLinecap={dash === 'dot' ? 'round' : 'butt'} strokeDasharray={pattern} />
                  </svg>
                  {label}
                </MenuItem>
              ))
            }
          </Popover>
        )}
      </>
    )}
    {o.kind === 'rect' && !o.blend && o.radius !== undefined && <NumberField label="Corner radius" name="Corners" value={o.radius} min={0} max={200} step={2} onChange={(radius) => onChange({ radius })} />}
  </>
);

const ALIGN = [
  ['left', AlignStartVertical, 'Left edges'],
  ['center', AlignCenterVertical, 'Centres, across'],
  ['right', AlignEndVertical, 'Right edges'],
  ['top', AlignStartHorizontal, 'Top edges'],
  ['middle', AlignCenterHorizontal, 'Centres, down'],
  ['bottom', AlignEndHorizontal, 'Bottom edges'],
];

const Arrange = ({ many }) => {
  const editor = useEditor();
  return (
    <Popover
      className="p-3"
      button={({ toggle, open }) => (
        <IconButton icon={Layers} label="Arrange" onClick={toggle} aria-expanded={open}>
          <ChevronDown size={14} strokeWidth={2.4} aria-hidden className={cn('-ml-0.5 transition-transform', open && 'rotate-180')} />
        </IconButton>
      )}
    >
      {(close) => (
        <>
          <p className="mb-1.5 px-1 text-[13px] font-medium text-p5">{many ? 'Line up with each other' : 'Line up with the page'}</p>
          <div className="grid grid-cols-6 gap-0.5">
            {ALIGN.map(([how, Icon, label]) => (
              <IconButton key={how} icon={Icon} label={label} onClick={() => editor.align(how)} />
            ))}
          </div>
          <div className="mt-2 border-t border-[rgba(122,146,236,0.2)] pt-2">
            {[
              ['front', BringToFront, 'Bring to front'],
              ['back', SendToBack, 'Send to back'],
            ].map(([where, icon, label]) => (
              <MenuItem
                key={where}
                icon={icon}
                onClick={() => {
                  editor.arrange(where);
                  close();
                }}
              >
                {label}
              </MenuItem>
            ))}
          </div>
        </>
      )}
    </Popover>
  );
};

/** Whether a click on text picks a paragraph or a line. */
const ClickPicks = ({ press, className }) => {
  const editor = useEditor();
  const blocks = useEditorState((s) => s.blocks);
  return (
    <div className={cn('flex shrink-0 items-center gap-2.5', className)} title="Choose what is selected when you click text">
      <span className="text-[13px] text-p5/70">{press} selects</span>
      <Segmented
        label={`${press} selects`}
        value={blocks}
        onChange={(next) => {
          editor.clear();
          editor.set({ blocks: next });
        }}
        options={[
          { value: true, label: 'Paragraph', icon: Pilcrow },
          { value: false, label: 'Line', icon: Minus },
        ]}
        className="flex-nowrap gap-1 [&_[aria-checked=true]]:shadow-none [&_[aria-checked=true]]:brightness-100 [&_button]:min-h-8 [&_button]:px-4 [@media(pointer:coarse)]:[&_button]:min-h-10"
      />
    </div>
  );
};

function SelectionControls({ objects, narrow }) {
  const editor = useEditor();
  const editing = useEditorState((s) => !!s.editing);
  useEditorState((s) => s.caret);
  const [first] = objects;
  const texts = objects.every((o) => o.type === 'text');
  const images = objects.length === 1 && first.type === 'image';
  const shapes = objects.every((o) => o.added && o.type !== 'text' && o.type !== 'image');
  const graphics = objects.every((o) => o.type === 'graphic');
  const originals = objects.filter((o) => o.el);
  const edited = originals.some((o) => Object.keys(o.edit).some((k) => k !== 'copy'));
  const locked = texts && objects.some((o) => o.el && !o.el.editable);
  const opacity = first.added ? first.added.opacity ?? 1 : first.edit.opacity ?? 1;
  const merge = (name) => `${name}:${editor.state.sel.ids}`;
  const both = (patch, name) => editor.change(objects, { original: (e) => ({ ...e, ...patch }), added: (o) => ({ ...o, ...patch }) }, merge(name));
  const style = texts && editor.textStyle(first);
  const crowded = texts && !!editor.room();
  const link = editor.linkOf();

  const look = (
    <>
      {texts && <TextControls style={style} original={first.el ? style.fontName : undefined} locked={locked} onChange={(patch) => editor.formatText(patch)} />}
      {texts && objects.length === 1 && first.added && (
        <>
          <NumberField label="Line spacing" name="Spacing" value={first.added.lead} min={0.6} max={5} step={0.1} onChange={(lead) => editor.formatText({ lead })} />
          <ColorButton label="Background" icon={PaintBucket} value={first.added.fill} none onChange={(fill) => editor.formatText({ fill })} />
        </>
      )}
      {shapes && objects.length === 1 && (
        <ShapeControls
          o={first.added}
          onChange={(patch) => {
            editor.change(objects, { added: (o) => ({ ...o, ...patch }) }, merge(`shape:${Object.keys(patch)}`));
            if (!first.added.blend && first.type !== 'ink') editor.setStyle('shape', patch);
          }}
        />
      )}
      {graphics && first.el.fills && <ColorButton label="Fill" icon={PaintBucket} value={first.edit.fill || first.el.fill} onChange={(fill) => both({ fill }, 'fill')} />}
      {graphics && first.el.strokes && <ColorButton label="Outline" icon={Pencil} value={first.edit.stroke || first.el.stroke} onChange={(stroke) => both({ stroke }, 'stroke')} />}
      {link !== null && <LinkButton href={link} />}
      {!editing && <Opacity value={opacity} onChange={(v) => both({ opacity: v }, 'opacity')} />}
    </>
  );
  const main = (
    <>
      {crowded && (
        <Button size="sm" tone="quiet" icon={ArrowDownToLine} onPointerDown={keepFocus} onClick={() => editor.makeRoom()} title="This text now covers what is below it. Move the content below down.">
          Make room
        </Button>
      )}
      {images && (
        <IconButton icon={ImageUp} label="Replace image" onClick={() => chooseFile('image/*', (f) => editor.replaceImage(f))}>
          Replace
        </IconButton>
      )}
      {!editing && texts && objects.length === 1 && !locked && (
        <IconButton icon={TextCursorInput} label="Edit text (Enter)" onClick={() => editor.edit(editor.state.sel.page, first.id)}>
          Edit
        </IconButton>
      )}
    </>
  );
  const copy = <IconButton icon={Copy} label="Duplicate (Ctrl+D)" onClick={() => editor.duplicate()} />;
  const remove = <IconButton icon={Trash2} tone="danger" label="Delete (Del)" onClick={() => editor.remove()} />;
  const place = (
    <>
      <Arrange many={objects.length > 1} />
      {edited && <IconButton icon={RotateCcw} label="Restore the original" onClick={() => editor.reset()} />}
    </>
  );

  // On a phone the row scrolls, so what is needed most comes first.
  if (narrow) {
    return (
      <>
        {editing && (
          <Button size="sm" tone="quiet" icon={Check} onClick={() => editor.finish()}>
            Done
          </Button>
        )}
        {main}
        {!editing && (
          <>
            {copy}
            {remove}
            <Divider />
          </>
        )}
        {look}
        {!editing && place}
      </>
    );
  }
  return (
    <>
      {main}
      {(crowded || images || (!editing && texts && !locked)) && <Divider />}
      {look}
      {!editing && (
        <>
          <Divider />
          {place}
          {copy}
          {remove}
        </>
      )}
    </>
  );
}

export default function PropertyBar({ narrow, className }) {
  const editor = useEditor();
  const { tool, style, sel, editing, scanned, texts } = useEditorState((s) => {
    const src = s.pages[s.current]?.src;
    const elements = src === null || src === undefined ? null : s.info[src]?.elements;
    const some = !!elements?.some((e) => e.type === 'text');
    return {
      tool: s.tool,
      style: s.style,
      sel: s.sel,
      editing: !!s.editing,
      texts: some,
      scanned: !!elements && !some && elements.some((e) => e.background && e.type === 'image'),
    };
  });
  useEditorState((s) => s.pages);
  useEditorState((s) => s.info);
  useEditorState((s) => s.boxes);
  const objects = editor.selected();
  const picked = tool === 'select' && objects.length > 0;
  const [learned, setLearned] = useState(false);
  useEffect(() => {
    if (picked) setLearned(true);
  }, [picked]);

  let body;
  if (picked) body = <SelectionControls key={sel.ids.join()} objects={objects} narrow={narrow} />;
  else if (tool === 'text') body = <TextControls style={style.text} onChange={(patch) => editor.setStyle('text', patch)} />;
  else if (['rect', 'ellipse', 'line', 'arrow'].includes(tool)) {
    const kind = tool === 'arrow' ? 'line' : tool;
    body = <ShapeControls o={{ ...style.shape, kind }} onChange={(patch) => editor.setStyle('shape', patch)} />;
  } else if (tool === 'draw') body = <ShapeControls o={{ ...style.draw, kind: 'ink' }} onChange={(patch) => editor.setStyle('draw', patch)} />;
  else if (tool === 'highlight') body = <ColorButton label="Highlight colour" value={style.highlight.fill} onChange={(fill) => editor.setStyle('highlight', { fill })} />;

  // On a phone the page needs the space more than a hint that has done its job.
  if (narrow && !body && tool === 'select' && learned) return null;

  const press = narrow ? 'Tap' : 'Click';
  const hint = !picked && hintFor(tool, scanned, press);
  const picks = tool === 'select' && texts && !editing;

  return (
    <div role="toolbar" aria-label="Properties" className={cn('flex items-center gap-3', className)}>
      <Strip className="min-w-0 flex-1 self-stretch px-2">
        {body}
        {hint && <p className={cn('px-2 text-[13px] leading-snug text-p5/75', body ? 'shrink-0 whitespace-nowrap' : 'min-w-0')}>{hint}</p>}
        {/* Below 1280 px the controls of a selection need the whole row, so this moves behind them. */}
        {picks && objects.some((o) => o.el && o.type === 'text') && <ClickPicks press={press} className="ml-3 xl:hidden" />}
      </Strip>
      {!narrow && picks && <ClickPicks press={press} className={cn(picked && 'max-xl:hidden')} />}
    </div>
  );
}
