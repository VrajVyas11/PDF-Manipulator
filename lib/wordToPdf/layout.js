// The part of the layout that needs measuring: tabs, list labels and turned text.
import { css, h, len } from './dom';

const collectText = (range) => range.toString().replace(/\u200b/g, '');

/** What follows a tab on its line, up to the next tab. */
const following = (box, tabs, k) => {
  const range = document.createRange();
  range.setStartAfter(tabs[k].el);
  const stop = [...box.querySelectorAll('br')].find((br) => tabs[k].el.compareDocumentPosition(br) & 4);
  const next = tabs[k + 1]?.el;
  if (stop && (!next || stop.compareDocumentPosition(next) & 4)) range.setEndBefore(stop);
  else if (next) range.setEndBefore(next);
  else range.setEndAfter(box.lastChild);
  return range;
};

const LEADERS = { dot: '.', middleDot: '·', hyphen: '-', underscore: '_', heavy: '_' };

/** Set the width of every tab in `boxes`. All paragraphs are measured together, one tab after the other. */
const placeTabs = (boxes, defaultTab) => {
  for (const box of boxes) {
    box.style.whiteSpace = 'pre';
    if (box.style.textAlign && box.style.textAlign !== 'justify') box.tabInfo.align = box.style.textAlign;
    box.style.textAlign = 'start';
    for (const t of box.tabInfo.tabs) {
      t.el.style.width = '1px';
      t.el.replaceChildren();
    }
    if (box.tabInfo.isFree) box.style.marginInlineEnd = len(box.tabInfo.right);
  }
  for (const box of boxes) {
    const { tabs, stops } = box.tabInfo;
    const aligned = stops.some((s) => /^(right|end|center|decimal|num)$/.test(s.type)) || tabs.some((t) => t.align);
    tabs.forEach((t, k) => {
      t.after = 0;
      t.whole = 0;
      if (!aligned) return;
      const range = following(box, tabs, k);
      t.after = range.getBoundingClientRect().width;
      t.whole = t.after;
      if (!stops.some((s) => s.type === 'decimal')) return;
      const at = collectText(range).search(/[.,](?=\d*\D*$)/);
      if (at < 0) return;
      const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      let seen = 0;
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!range.intersectsNode(node)) continue;
        const text = node.data.replace(/\u200b/g, '');
        if (seen + text.length > at) {
          const before = document.createRange();
          before.setStart(range.startContainer, range.startOffset);
          before.setEnd(node, Math.min(node.length, node.data.indexOf(text) + at - seen));
          t.whole = before.getBoundingClientRect().width;
          break;
        }
        seen += text.length;
      }
    });
  }
  // A line may reach past the right margin when a tab stop is set there.
  for (const box of boxes) {
    const { stops, left, right, isFree } = box.tabInfo;
    if (!isFree || !box.style.marginInlineEnd) continue;
    const end = left + box.getBoundingClientRect().width;
    const far = Math.max(0, ...stops.filter((s) => /^(right|end|center|decimal)$/.test(s.type)).map((s) => s.at));
    if (far <= end + 1 || box.querySelector('br') || left + box.scrollWidth > far) continue;
    box.style.marginInlineEnd = len(right - (far - end) - 1);
  }
  for (const box of boxes) box.style.whiteSpace = '';
  const rounds = Math.max(0, ...boxes.map((b) => b.tabInfo.tabs.length));
  for (let k = 0; k < rounds; k++) {
    const widths = [];
    for (const box of boxes) {
      const { tabs, stops, left, first, rtl } = box.tabInfo;
      const tab = tabs[k];
      if (!tab) continue;
      const frame = box.getBoundingClientRect();
      const place = tab.el.getBoundingClientRect();
      const at = rtl ? frame.right + left - place.right : place.left - frame.left + left;
      const end = left + frame.width;
      let stop;
      if (tab.align) stop = { at: tab.align === 'right' ? end : tab.align === 'center' ? end / 2 : at, type: tab.align };
      else {
        const own = stops.find((s) => s.at > at + 0.5);
        const hangs = first < 0 && at < left - 0.5 && (!own || own.at > left);
        stop = hangs ? { at: left, type: 'left' } : own || { at: (Math.floor((at + 0.5) / defaultTab) + 1) * defaultTab, type: 'left' };
      }
      let width = stop.at - at;
      if (/^(right|end)$/.test(stop.type)) width = Math.min(stop.at, end - 0.2) - at - tab.after;
      else if (stop.type === 'center') width -= tab.after / 2;
      else if (stop.type === 'decimal') width -= tab.whole;
      widths.push([tab, Math.max(1, width), stop.leader]);
    }
    for (const [tab, width, leader] of widths) {
      tab.el.style.width = len(width);
      tab.leader = leader;
      tab.width = width;
    }
  }
  const signs = new Map();
  for (const box of boxes) {
    const { tabs, align } = box.tabInfo;
    box.style.textAlign = align || (box.isJustified ? 'justify' : '');
    for (const tab of tabs) {
      const sign = LEADERS[tab.leader];
      if (sign) {
        const { fontFamily, fontSize, fontWeight } = tab.el.style;
        const key = `${fontWeight} ${fontSize} ${fontFamily}|${sign}`;
        if (!signs.has(key)) {
          const g = document.createElement('canvas').getContext('2d');
          [g.font] = key.split('|');
          signs.set(key, g.measureText(sign.repeat(50)).width / 50);
        }
        tab.el.append(h('span', null, sign.repeat(Math.max(0, Math.floor((tab.width - 1) / signs.get(key))))));
      }
      if (tab.line) {
        const thick = Math.max(0.8, tab.size * 0.06);
        tab.el.style.position = 'relative';
        tab.el.append(h('span', { position: 'absolute', left: '0', width: len(tab.width), top: len(tab.size * 0.08), height: len(thick), background: tab.line.startsWith('#') ? tab.line : css('000000') }));
      }
    }
  }
};

/** Bring everything under `root` that was built into its final place. */
export const arrange = (root, defaultTab) => {
  const labels = [...root.querySelectorAll('[data-label]')].map((el) => [el, el.getBoundingClientRect().width]);
  for (const [el, width] of labels) el.style.marginInlineStart = len(el.dataset.label === 'center' ? -width / 2 : -width);

  const boxes = [...root.querySelectorAll('div')].filter((el) => el.tabInfo);
  for (const box of boxes) box.isJustified ??= box.style.textAlign === 'justify';
  if (boxes.length) placeTabs(boxes, defaultTab);

  const turned = [...root.querySelectorAll('[data-turn]')].map((el) => [el, el.offsetWidth, el.offsetHeight]);
  for (const [el, w, hh] of turned) {
    const back = el.dataset.turn === '-90';
    const frame = h('div', { position: 'relative', width: len(hh), height: len(w) });
    el.replaceWith(frame);
    frame.append(el);
    Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: len(w), transformOrigin: '0 0', transform: back ? `translate(0,${len(w)}) rotate(-90deg)` : `translate(${len(hh)},0) rotate(90deg)` });
    delete el.dataset.turn;
  }
};
