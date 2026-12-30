// Fonts for the page: the shipped faces, used both to measure and to draw.
import { useEffect, useState } from 'react';
import { faceName, faceUrl, layoutTextBox } from '@/lib/pdf-engine/layout';
import { TrueTypeFont } from '@/lib/pdf-engine/ttf';

const faces = new Map();

const generic = (family) =>
  family === 'LiberationSerif' ? '"Times New Roman", serif' : family === 'LiberationMono' ? '"Courier New", monospace' : 'system-ui, sans-serif';

export const loadFace = (face) => {
  if (!faces.has(face)) {
    const entry = { ttf: null };
    entry.promise = (async () => {
      const response = await fetch(faceUrl(face));
      if (!response.ok) throw new Error(`Font ${face} could not be loaded.`);
      const bytes = await response.arrayBuffer();
      const font = new FontFace(`pdfx-${face}`, bytes.slice(0));
      await font.load();
      document.fonts.add(font);
      entry.ttf = new TrueTypeFont(new Uint8Array(bytes));
      return entry.ttf;
    })();
    entry.promise.catch(() => faces.delete(face));
    faces.set(face, entry);
  }
  return faces.get(face).promise;
};

export const readyFace = (face) => faces.get(face)?.ttf || null;

export const cssFace = (family, bold, italic) => `"pdfx-${faceName(family, bold, italic)}", ${generic(family)}`;

export const useFace = (face) => {
  const [, update] = useState(0);
  useEffect(() => {
    if (!face || readyFace(face)) return undefined;
    let live = true;
    loadFace(face).then(
      () => live && update((n) => n + 1),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [face]);
  return face ? readyFace(face) : null;
};

export const layoutOf = (o) => {
  const face = faceName(o.family, o.bold, o.italic);
  const ttf = readyFace(face);
  return ttf && layoutTextBox(o, ttf, face);
};

/** Update the box of a text object after something that changes its layout. */
export const fitText = (o) => {
  const box = o.kind === 'text' && layoutOf(o);
  if (!box) return o;
  const w = o.auto ? box.width : o.w;
  return Math.abs(w - o.w) < 0.01 && Math.abs(box.height - o.h) < 0.01 ? o : { ...o, w, h: box.height };
};
