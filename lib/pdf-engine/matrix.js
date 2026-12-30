// Affine matrices as PDF writes them: [a b c d e f], row vectors, so mul(A, B) applies A first.
export const IDENTITY = Object.freeze([1, 0, 0, 1, 0, 0]);

export const mul = (m, n) => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];

export const invert = (m) => {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det || !Number.isFinite(det)) return null;
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
};

export const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

export const isIdentity = (m) =>
  !m ||
  (Math.abs(m[0] - 1) < 1e-6 &&
    Math.abs(m[1]) < 1e-6 &&
    Math.abs(m[2]) < 1e-6 &&
    Math.abs(m[3] - 1) < 1e-6 &&
    Math.abs(m[4]) < 1e-4 &&
    Math.abs(m[5]) < 1e-4);

/** Scale a unit length by the average stretch of the matrix. */
export const meanScale = (m) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

/** Corners of the box [x0 y0 x1 y1] after the transform, in order around the shape. */
export const boxToQuad = (box, m = IDENTITY) => [
  apply(m, box[0], box[1]),
  apply(m, box[2], box[1]),
  apply(m, box[2], box[3]),
  apply(m, box[0], box[3]),
];

export const quadToBox = (quad) => {
  const xs = quad.map((p) => p[0]);
  const ys = quad.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

export const transformBox = (box, m) => quadToBox(boxToQuad(box, m));

export const unionBox = (a, b) =>
  !a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

export const intersectBox = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  return [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
};

export const boxIsEmpty = (b) => !b || b[2] < b[0] || b[3] < b[1];

/**
 * PDF user space to page view space: points, y down, origin at the top left of the page as displayed.
 * `rotate` is the total clockwise page rotation.
 */
export const viewMatrix = (box, rotate) => {
  const [x0, y0, x1, y1] = box;
  switch (((rotate % 360) + 360) % 360) {
    case 90:
      return [0, 1, 1, 0, -y0, -x0];
    case 180:
      return [-1, 0, 0, 1, x1, -y0];
    case 270:
      return [0, -1, -1, 0, y1, x1];
    default:
      return [1, 0, 0, -1, -x0, y1];
  }
};

export const viewSize = (box, rotate) => {
  const w = box[2] - box[0];
  const h = box[3] - box[1];
  return ((rotate % 180) + 180) % 180 === 90 ? [h, w] : [w, h];
};
