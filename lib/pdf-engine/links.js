// Link annotations: where they lead, which element they belong to, and how they follow edits.
import { PDFArray, PDFHexString } from 'pdf-lib';
import { apply, boxToQuad, intersectBox, isIdentity, mul, quadToBox } from './matrix';
import { N, get, getDict, getName, isArray, isDict, listOf, numbersOf, textOf } from './objects';

const MOST = 3000;

const isLink = (annot) => isDict(annot) && getName(annot, 'Subtype') === 'Link';

/**
 * `url` for an address on the web. `dead` for one that names a file without saying where it is, which
 * readers look for next to the PDF. Neither for a place in the document.
 */
const targetOf = (annot, doc) => {
  const action = getDict(annot, 'A');
  if (getName(action, 'S') !== 'URI') return {};
  const raw = (textOf(get(action, 'URI')) || '').trim();
  if (/^file:/i.test(raw)) return { dead: true };
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return { url: raw };
  if (/^www\./i.test(raw)) return { url: `https://${raw}`, mend: true };
  const base = textOf(get(getDict(doc.catalog, 'URI'), 'Base'));
  try {
    const { protocol, href } = new URL(raw, base);
    return protocol === 'file:' ? { dead: true } : { url: href };
  } catch {
    return { dead: true };
  }
};

const areaOf = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);

/** The links of a page, in the order of its annotations, each with the element it lies on. */
export const linksOf = (node, doc, elements) => {
  const links = listOf(get(node, 'Annots')).filter(isLink);
  const boxes = links.length > MOST ? [] : elements.filter((e) => !e.background && !e.para).map((e) => [e, quadToBox(e.quad)]);
  return links.map((annot) => {
    const [a = 0, b = 0, c = 0, d = 0] = numbersOf(get(annot, 'Rect'));
    const box = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
    let owner;
    let most = 0;
    for (const [el, other] of boxes) {
      const shared = areaOf(intersectBox(box, other));
      if (shared < 0.3 * Math.min(areaOf(box), areaOf(other))) continue;
      // Words count for more than the table cell or panel behind them.
      const weight = el.type === 'text' && shared > 0.5 * areaOf(box) ? shared * 10 : shared;
      if (weight > most) [owner, most] = [el.id, weight];
    }
    return { box, owner, ...targetOf(annot, doc) };
  });
};

const addressOf = (doc, url) => doc.context.obj({ Type: 'Action', S: 'URI', URI: PDFHexString.of([...url].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')) });

const rectOf = (doc, quad) => doc.context.obj(quadToBox(quad).map((v) => +v.toFixed(3)));

/** Rebuild the annotation list: `keep` gets each link and its number, and returns what replaces it. */
const rewrite = (node, doc, keep, more = []) => {
  const old = get(node, 'Annots');
  const next = PDFArray.withContext(doc.context);
  let n = 0;
  for (let i = 0; isArray(old) && i < old.size(); i++) {
    const annot = doc.context.lookup(old.get(i));
    if (isLink(annot)) keep(annot, n++, old.get(i)).forEach((a) => next.push(a));
    else next.push(old.get(i));
  }
  more.forEach((a) => next.push(doc.context.register(a)));
  if (next.size()) node.set(N('Annots'), next);
  else node.delete(N('Annots'));
};

const mend = (annot, doc, { url }) => annot.set(N('A'), addressOf(doc, new URL(url).href));

/** Remove links that lead nowhere from a page. */
export const dropDeadLinks = (node, doc) => {
  const targets = listOf(get(node, 'Annots')).filter(isLink).map((annot) => targetOf(annot, doc));
  if (!targets.some((t) => t.dead || t.mend)) return;
  rewrite(node, doc, (annot, n, own) => {
    if (targets[n].mend) mend(annot, doc, targets[n]);
    return targets[n].dead ? [] : [own];
  });
};

/** Characters from..to of the old text, found again in the new one, or null when they are gone. */
const findAgain = (before, after, from, to) => {
  const most = Math.min(before.length, after.length);
  let head = 0;
  while (head < most && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < most - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const end = before.length - tail;
  const by = after.length - before.length;
  if (from >= head && to <= end && (from > head || to < end)) {
    const at = after.indexOf(before.slice(from, to), head);
    return at < 0 ? null : [at, at + to - from];
  }
  const a = from <= head ? from : Math.max(head, from + by);
  const b = to >= end ? to + by : Math.max(head, Math.min(to, end + by));
  return b > a ? [a, b] : null;
};

/** Where the words under a link are now that the text around them has changed. */
const followText = async (el, edit, box, layout) => {
  const [was, now] = await Promise.all([layout(el, { runs: el.runs, align: el.align }), layout(el, edit.text)]);
  if (!was || !now) return [];
  const basis = mul(el.frame, el.toPage);
  const under = was.marks.filter(({ x, y, w }) => {
    const [cx, cy] = apply(basis, x + w / 2, y + el.size * 0.3);
    return cx > box[0] && cx < box[2] && cy > box[1] && cy < box[3];
  });
  if (!under.length) return [];
  const read = (runs) => runs.map((r) => r.t).join('');
  const last = under[under.length - 1];
  const found = findAgain(read(el.runs), read(edit.text.runs), under[0].at, last.at + last.n);
  if (!found) return [];
  const rows = new Map();
  for (const { at, x, y, w } of now.marks) {
    if (at < found[0] || at >= found[1]) continue;
    const row = rows.get(y) || [Infinity, -Infinity];
    rows.set(y, [Math.min(row[0], x), Math.max(row[1], x + w)]);
  }
  return [...rows].map(([y, [x0, x1]]) => boxToQuad([x0, y - el.size * 0.22, x1, y + el.size * 0.85], basis));
};

const movedQuad = (quad, m) => (m ? quad.map(([x, y]) => apply(m, x, y)) : quad);

/** Carry a page's links along with its edits, and add the ones that were set in the editor. */
export const followLinks = async ({ node, ref, doc, analysis, edits, boxes, layout }) => {
  const { elements = [], links = [] } = analysis || {};
  const items = edits.items || {};
  const byId = new Map(elements.map((e) => [e.id, e]));
  const paraOf = new Map(elements.flatMap((e) => (e.para ? e.lines.map((id) => [id, e]) : [])));

  const places = await Promise.all(
    links.map(async ({ box, owner, dead }) => {
      if (dead) return [];
      const para = paraOf.get(owner);
      const el = items[para?.id] ? para : byId.get(owner);
      const edit = items[el?.id];
      if (!edit) return null;
      if (edit.del || edit.link !== undefined) return [];
      if (!edit.text) return isIdentity(edit.m) ? null : [movedQuad(boxToQuad(box), edit.m)];
      return (await followText(el, edit, box, layout)).map((quad) => movedQuad(quad, edit.m));
    }),
  );

  const link = (url, quad) => doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: rectOf(doc, quad), Border: [0, 0, 0], F: 4, P: ref, A: addressOf(doc, url) });
  const added = [];
  for (const [id, edit] of Object.entries(items)) {
    const el = byId.get(edit.copy || id);
    if (edit.link && !edit.del && el) added.push(link(edit.link, movedQuad(boxes[id] || el.quad, edit.m)));
  }
  for (const o of edits.added || []) if (o.link) added.push(link(o.link, boxToQuad([0, 0, o.w, o.h], o.m)));

  rewrite(
    node,
    doc,
    (annot, n, own) => {
      if (links[n]?.mend) mend(annot, doc, links[n]);
      if (!places[n]) return [own];
      return places[n].map((quad) => {
        const copy = annot.clone(doc.context);
        copy.set(N('Rect'), rectOf(doc, quad));
        copy.delete(N('QuadPoints'));
        return doc.context.register(copy);
      });
    },
    added,
  );
};
