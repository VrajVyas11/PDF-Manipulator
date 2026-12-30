import { useEffect, useRef, useState } from 'react';
import { Button, DropZone, Segmented } from '@/components/Core/Kit';
import { cn } from '@/lib/utils';
import { toSvgPath, shapeParts } from '@/lib/pdf-engine/shapes';
import { useEditor } from './store';
import { Dialog, field } from './ui';

const INKS = [
  ['#111827', 'Black ink'],
  ['#1d4ed8', 'Blue ink'],
  ['#b91c1c', 'Red ink'],
];
const HANDS = ['Pacifico, cursive', '"Segoe Script", "Bradley Hand", "Snell Roundhand", cursive', '"Brush Script MT", "Apple Chancery", cursive'];

const typedImage = async (text, font, color) => {
  await document.fonts.load(`96px ${font}`, text).catch(() => {});
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = `96px ${font}`;
  const m = ctx.measureText(text);
  const [l, r] = [Math.ceil(m.actualBoundingBoxLeft) + 8, Math.ceil(m.actualBoundingBoxRight) + 8];
  const [t, b] = [Math.ceil(m.actualBoundingBoxAscent) + 8, Math.ceil(m.actualBoundingBoxDescent) + 8];
  canvas.width = Math.max(1, l + r);
  canvas.height = Math.max(1, t + b);
  ctx.font = `96px ${font}`;
  ctx.fillStyle = color;
  ctx.fillText(text, l, t);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new File([blob], 'signature.png', { type: 'image/png' });
};

export default function SignatureDialog({ onClose }) {
  const editor = useEditor();
  const [mode, setMode] = useState('draw');
  const [color, setColor] = useState(INKS[0][0]);
  const [name, setName] = useState('');
  const [hand, setHand] = useState(0);
  const [strokes, setStrokes] = useState([]);
  const pad = useRef(null);
  const current = useRef(null);

  useEffect(() => {
    current.current = null;
  }, [mode]);

  const at = (e) => {
    const r = pad.current.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 400, ((e.clientY - r.top) / r.height) * 170];
  };
  const ink = (list) => ({ kind: 'ink', w: 400, h: 170, iw: 400, ih: 170, paths: list, stroke: color, sw: 3 });

  const place = async () => {
    if (mode === 'type') {
      onClose();
      const file = await typedImage(name.trim(), HANDS[hand], color);
      const { id, w, h } = await editor.readImage(file);
      const width = Math.min(200, w * 0.4);
      editor.placeCentre({ kind: 'image', asset: id, w: width, h: (width * h) / w });
      return;
    }
    const xs = strokes.flatMap((s) => s.filter((_, i) => !(i % 2)));
    const ys = strokes.flatMap((s) => s.filter((_, i) => i % 2));
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    const [w, h] = [Math.max(1, Math.max(...xs) - x), Math.max(1, Math.max(...ys) - y)];
    const f = Math.min(1, 180 / w);
    onClose();
    editor.placeCentre({ kind: 'ink', stroke: color, sw: 2, iw: w, ih: h, w: w * f, h: h * f, paths: strokes.map((s) => s.map((v, i) => +(v - (i % 2 ? y : x)).toFixed(2))) });
  };

  const attempt = () => place().catch((error) => editor.notify({ title: 'The signature was not added', description: error.message, variant: 'destructive' }));

  return (
    <Dialog title="Add a signature" onClose={onClose} className="sm:max-w-lg">
      <Segmented
        label="How to sign"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'draw', label: 'Draw' },
          { value: 'type', label: 'Type' },
          { value: 'image', label: 'Image' },
        ]}
        className="mb-4 flex"
      />
      {mode === 'draw' && (
        <svg
          ref={pad}
          viewBox="0 0 400 170"
          className="block w-full cursor-crosshair touch-none rounded-xl bg-white"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            current.current = at(e);
            setStrokes((s) => [...s, [...current.current]]);
          }}
          onPointerMove={(e) => {
            if (!current.current) return;
            const p = at(e);
            if (Math.hypot(p[0] - current.current[0], p[1] - current.current[1]) < 1.5) return;
            current.current = p;
            setStrokes((s) => [...s.slice(0, -1), [...s[s.length - 1], ...p]]);
          }}
          onPointerUp={() => (current.current = null)}
          onPointerCancel={() => (current.current = null)}
          role="img"
          aria-label="Signature pad"
        >
          <line x1="30" x2="370" y1="130" y2="130" stroke="#cbd5e1" />
          {!strokes.length && (
            <text x="200" y="152" textAnchor="middle" fontSize="13" fill="#64748b">
              Sign above the line
            </text>
          )}
          {shapeParts(ink(strokes)).map((p, i) => (
            <path key={i} d={toSvgPath(p.path)} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
      )}
      {mode === 'type' && (
        <>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" className={cn(field, 'h-11 w-full text-[15px]')} />
          <div className="mt-3 grid gap-3 p-1">
            {HANDS.map((font, i) => (
              <button key={font} type="button" aria-pressed={hand === i} onClick={() => setHand(i)} className={cn('h-16 truncate rounded-xl bg-white px-4 text-3xl transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-p1', hand === i ? 'outline outline-2 outline-offset-2 outline-p1' : 'opacity-60 hover:opacity-90')} style={{ fontFamily: font, color }}>
                {name || 'Your name'}
              </button>
            ))}
          </div>
        </>
      )}
      {mode === 'image' && (
        <DropZone
          accept="image/*"
          title="Choose a picture of your signature"
          hint="A PNG with a clear background looks best"
          onFiles={([file]) => {
            onClose();
            editor.addImage(file);
          }}
        />
      )}
      {mode !== 'image' && (
        <div className="mt-5 flex items-center gap-1">
          {INKS.map(([c, label]) => (
            <button
              key={c}
              type="button"
              aria-label={label}
              title={label}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className="flex size-10 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-p1"
            >
              <span className={cn('size-7 rounded-full shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.35)]', color === c && 'outline outline-2 outline-offset-2 outline-p1')} style={{ background: c }} />
            </button>
          ))}
          <span className="flex-1" />
          {mode === 'draw' && (
            <Button size="sm" tone="quiet" className="mr-1" disabled={!strokes.length} onClick={() => setStrokes([])}>
              Clear
            </Button>
          )}
          <Button size="sm" disabled={mode === 'draw' ? !strokes.length : !name.trim()} onClick={attempt}>
            Add to page
          </Button>
        </div>
      )}
    </Dialog>
  );
}
