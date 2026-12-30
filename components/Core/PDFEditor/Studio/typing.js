// What a key press does to runs of styled text and to the lines they are laid out in. No DOM here.
import { joinRuns } from './model';

const SOFT_HYPHEN = '\u00ad';

/** Characters a..b, keeping their styles. */
export const sliceRuns = (runs, a, b) => {
  const out = [];
  let at = 0;
  for (const run of runs) {
    const t = run.t.slice(Math.max(0, a - at), Math.max(0, b - at));
    if (t) out.push({ ...run, t });
    at += run.t.length;
  }
  return out;
};

/** Replace a..b. New text looks like what it replaces, or like the character before it. */
export const replaceText = (runs, a, b, text, fallback = { s: 0 }) => {
  const length = runs.reduce((n, r) => n + r.t.length, 0);
  const from = b > a ? a : Math.max(0, a - 1);
  const [style] = sliceRuns(runs, from, from + 1);
  return joinRuns([...sliceRuns(runs, 0, a), { ...(style || runs[0] || fallback), t: text }, ...sliceRuns(runs, b, length)]);
};

/** The one stretch that differs between two texts, as [from, to, replacement]. `caret` is where the change ended. */
export const difference = (before, after, caret = after.length) => {
  let tail = 0;
  const most = Math.min(before.length, after.length);
  while (tail < Math.min(most, after.length - caret) && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  let head = 0;
  while (head < most - tail && before[head] === after[head]) head++;
  while (tail < most - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return head === before.length && head === after.length ? null : [head, before.length - tail, after.slice(head, after.length - tail)];
};

/** Lines after a..b was replaced, good enough to show until the engine has worked out the real ones. */
export const editLines = (lines, a, b, text) => {
  const at = (offset) => lines.reduce((found, l, i) => (l.from <= offset ? i : found), 0);
  const [first, last] = [at(a), at(b)];
  const by = text.length - (b - a);
  const joined = { ...lines[first], to: lines[last].to + by, hyphen: lines[last].hyphen, stale: true };
  const parts = [];
  let from = joined.from;
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) {
    parts.push({ ...joined, from, to: a + i + 1, hyphen: false });
    from = a + i + 1;
  }
  parts.push({ ...joined, from });
  return [...lines.slice(0, first), ...parts, ...lines.slice(last + 1).map((l) => ({ ...l, from: l.from + by, to: l.to + by }))];
};

const lastGrapheme = (text) => {
  const near = text.slice(-40);
  if (typeof Intl === 'undefined' || !Intl.Segmenter) return Array.from(near).pop()?.length || 0;
  let length = 0;
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(near)) length = segment.length;
  return length;
};

const firstGrapheme = (text) => {
  const near = text.slice(0, 40);
  if (typeof Intl === 'undefined' || !Intl.Segmenter) return Array.from(near)[0]?.length || 0;
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(near)) return segment.length;
  return 0;
};

/** What a delete key removes when nothing is marked. `type` is the browser's name for the key press. */
export const deletion = (type, text, at, lines) => {
  const back = /Backward/.test(type);
  if (/Word/.test(type)) {
    const near = back ? /(?:[\p{L}\p{N}\p{M}\u00ad'\u2019]+|[^\s\p{L}\p{N}]+)?\s*$/u.exec(text.slice(0, at)) : /^\s*(?:[\p{L}\p{N}\p{M}\u00ad'\u2019]+|[^\s\p{L}\p{N}]+)?/u.exec(text.slice(at));
    const n = near[0].length;
    return back ? [at - n, at] : [at, at + n];
  }
  if (/SoftLine/.test(type)) {
    const line = lines.find((l) => l.from <= at && at <= l.to) || { from: 0, to: text.length };
    if (back && at > line.from) return [line.from, at];
    if (!back && at < line.to) return [at, line.to - (text[line.to - 1] === '\n' ? 1 : 0)];
  }
  if (/HardLine|EntireSoftLine/.test(type)) {
    const from = text.lastIndexOf('\n', at - 1) + 1;
    const end = text.indexOf('\n', at);
    if (back && at > from) return [from, at];
    if (!back && end !== at) return [at, end < 0 ? text.length : end];
  }
  // A soft hyphen cannot be seen, so it goes together with the letter next to it.
  if (back) {
    let end = at;
    while (text[end - 1] === SOFT_HYPHEN) end--;
    return [end - lastGrapheme(text.slice(0, end)), at];
  }
  let start = at;
  while (text[start] === SOFT_HYPHEN) start++;
  return [at, start + firstGrapheme(text.slice(start))];
};
