import { memo } from 'react';
import { faceName } from '@/lib/pdf-engine/layout';
import { mul } from '@/lib/pdf-engine/matrix';
import { dashArray, shapeParts, toSvgPath } from '@/lib/pdf-engine/shapes';
import { cssFace, layoutOf, useFace } from './faces';

const TextObject = ({ o }) => {
  useFace(faceName(o.family, o.bold, o.italic));
  const box = layoutOf(o);
  if (!box) return null;
  return (
    <>
      {o.fill && <rect width={o.w} height={o.h} fill={o.fill} />}
      {box.lines.map((line, i) => (
        <g key={i} fill={o.color}>
          <text x={line.x} y={line.y} fontSize={o.size} style={{ fontFamily: cssFace(o.family, o.bold, o.italic), fontKerning: 'none', fontVariantLigatures: 'none', whiteSpace: 'pre' }}>
            {line.text}
          </text>
          {o.underline && line.width > 0 && <rect x={line.x} y={line.y + o.size * 0.1} width={line.width} height={o.size * 0.06} />}
          {o.strike && line.width > 0 && <rect x={line.x} y={line.y - o.size * 0.3} width={line.width} height={o.size * 0.06} />}
        </g>
      ))}
    </>
  );
};

const ShapeObject = ({ o }) => {
  const dash = dashArray(o);
  const cap = o.kind === 'rect' && !o.radius ? 'butt' : 'round';
  return shapeParts(o).map((part, i) => {
    if (part.fill === 'stroke') return <path key={i} d={toSvgPath(part.path)} fill={o.stroke} />;
    return (
      <path
        key={i}
        d={toSvgPath(part.path)}
        fill={(part.fill && o.fill) || 'none'}
        stroke={(part.stroke && o.stroke) || 'none'}
        strokeWidth={o.sw}
        strokeLinecap={cap}
        strokeLinejoin={cap === 'butt' ? 'miter' : 'round'}
        strokeDasharray={o.stroke && dash ? dash.join(' ') : undefined}
      />
    );
  });
};

const AddedObject = memo(function AddedObject({ o, view, assets }) {
  return (
    <g transform={`matrix(${mul(o.m, view).join(' ')})`} opacity={o.opacity ?? 1}>
      {o.kind === 'text' ? (
        <TextObject o={o} />
      ) : o.kind === 'image' ? (
        <image href={assets.get(o.asset)?.url} width={o.w} height={o.h} preserveAspectRatio="none" />
      ) : (
        <ShapeObject o={o} />
      )}
    </g>
  );
});

/**
 * Draws added objects over a page. `view` maps PDF space to page points; the browser scales the rest.
 * Highlights sit in their own svg, because blending does not reach outside the svg it is in.
 */
export default function AddedLayer({ objects, view, size, assets, skip }) {
  const groups = [];
  for (const o of objects) {
    if (o.id === skip) continue;
    const last = groups[groups.length - 1];
    if (last && !o.blend && !last.blend) last.list.push(o);
    else groups.push({ blend: o.blend, list: [o] });
  }
  return groups.map((g) => (
    <svg
      key={g.list[0].id}
      viewBox={`0 0 ${size[0]} ${size[1]}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={g.blend ? { mixBlendMode: g.blend.toLowerCase() } : undefined}
      aria-hidden
    >
      {g.list.map((o) => (
        <AddedObject key={o.id} o={o} view={view} assets={assets} />
      ))}
    </svg>
  ));
}
