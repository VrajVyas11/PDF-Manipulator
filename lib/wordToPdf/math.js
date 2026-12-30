// Equations: lays out Office math with ordinary boxes.
import { kid, kids, val } from './package';
import { css, h, len, svg } from './dom';

const FUNCTION = /^(sin|cos|tan|cot|sec|csc|sinh|cosh|tanh|log|ln|lim|max|min|exp|det|arg|gcd)$/;
const TALL = /^(f|rad|nary|m|eqArr|d|limLow|limUpp|func)$/;

/** A sign stretched to the height of its neighbour. */
const stretched = (d, width, box, colour) => {
  const node = svg('svg', { viewBox: box, preserveAspectRatio: 'none' }, svg('path', { d, fill: 'none', stroke: css(colour), 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' }));
  node.style.cssText = `width:${width}em;height:100%;position:absolute;top:0;overflow:visible`;
  return node;
};

const FENCES = { '(': 'M9 0Q1 10 9 20', ')': 'M1 0Q9 10 1 20', '[': 'M9 0H3V20H9', ']': 'M1 0H7V20H1', '{': 'M9 0Q5 0 5 4V7Q5 10 1 10Q5 10 5 13V16Q5 20 9 20', '}': 'M1 0Q5 0 5 4V7Q5 10 9 10Q5 10 5 13V16Q5 20 1 20', '|': 'M5 0V20', '‖': 'M3 0V20M7 0V20', '⌊': 'M3 0V20H9', '⌋': 'M7 0V20H1', '⌈': 'M9 0H3V20', '⌉': 'M1 0H7V20', '〈': 'M9 0L2 10L9 20', '〉': 'M1 0L8 10L1 20', '⟨': 'M9 0L2 10L9 20', '⟩': 'M1 0L8 10L1 20' };

export const equation = (el, size, fonts, colour) => {
  const { css: family, family: known } = fonts.family('Cambria Math', []);
  fonts.want(known, false, false);
  fonts.want(known, false, true);
  const span = (style, ...children) => h('span', style, ...children);
  const text = (s, upright) =>
    (s.match(/[\p{L}]+|[^\p{L}]+/gu) || []).map((part) => {
      const italic = !upright && /\p{L}/u.test(part) && !FUNCTION.test(part);
      const signs = /\p{L}/u.test(part) ? part : part.replace(/-/g, '−').replace(/\s*([=<>≤≥≠≈±×÷∓→⇒])\s*/g, '\u2005$1\u2005').replace(/([+−])(?=.|$)/g, '\u2009$1\u2009');
      return span({ 'font-style': italic ? 'italic' : 'normal' }, signs);
    });
  const row = (node) => kids(node).flatMap(build);
  const stack = (style, ...parts) => span({ display: 'inline-block', 'vertical-align': 'middle', 'text-align': 'center', ...style }, ...parts.map(([own, ...content]) => span({ display: 'block', ...own }, ...content)));
  const small = { 'font-size': '0.7em' };
  const on = (pr, name) => !!kid(pr, name) && !/^(0|off|false)$/.test(val(kid(pr, name)) ?? '1');

  const isLine = el.localName !== 'oMathPara' && el.parentNode?.localName !== 'oMathPara';

  function build(node) {
    const pr = kids(node).find((c) => /Pr$/.test(c.localName));
    const part = (name) => row(kid(node, name));
    switch (node.localName) {
      case 'r': {
        const style = val(kid(kid(node, 'rPr'), 'sty'));
        return text(kids(node).filter((c) => c.localName === 't').map((t) => t.textContent).join(''), style === 'p' || !!kid(kid(node, 'rPr'), 'nor'));
      }
      case 'f': {
        const plain = val(kid(pr, 'type')) === 'noBar';
        // Inside a line of text Word sets fractions in the size of an index.
        return [stack({ margin: '0 0.12em', 'font-size': isLine && !node.parentNode.closest('*|f') ? '0.72em' : null }, [{ padding: '0 0.15em 0.1em' }, ...part('num')], [{ padding: '0.1em 0.15em 0', 'border-top': plain ? null : `${len(Math.max(0.8, size * 0.05))} solid ${css(colour)}` }, ...part('den')])];
      }
      case 'sSup':
        return [...part('e'), span({ ...small, position: 'relative', top: '-0.6em' }, ...part('sup'))];
      case 'sSub':
        return [...part('e'), span({ ...small, position: 'relative', top: '0.3em' }, ...part('sub'))];
      case 'sSubSup':
      case 'sPre': {
        const both = stack({ ...small, 'text-align': 'left' }, [{}, ...part('sup')], [{}, ...part('sub')]);
        return node.localName === 'sPre' ? [both, ...part('e')] : [...part('e'), both];
      }
      case 'rad': {
        const degree = on(pr, 'degHide') ? [] : part('deg');
        const sign = stretched('M0 12L3 10L6 20L10 0', 0.55, '0 0 10 20', colour);
        sign.style.left = '0';
        return [
          degree.length ? span({ 'font-size': '0.55em', position: 'relative', top: '-0.8em', 'margin-right': '-0.4em' }, ...degree) : null,
          span({ display: 'inline-block', position: 'relative', 'vertical-align': 'middle', 'padding-left': '0.55em', margin: '0 0.08em' }, sign, span({ display: 'block', 'border-top': `1px solid ${css(colour)}`, padding: '0.08em 0.08em 0' }, ...part('e'))),
        ];
      }
      case 'nary': {
        const sign = val(kid(pr, 'chr')) || '∫';
        const beside = val(kid(pr, 'limLoc')) === 'subSup' || (sign === '∫' && val(kid(pr, 'limLoc')) !== 'undOvr');
        const big = span({ 'font-size': '1.5em', 'line-height': '1.1' }, sign);
        const [sub, sup] = [on(pr, 'subHide') ? [] : part('sub'), on(pr, 'supHide') ? [] : part('sup')];
        const limits = beside ? [span({ 'vertical-align': 'middle' }, big), stack({ ...small, 'text-align': 'left' }, [{ 'padding-bottom': '0.6em' }, ...sup], [{}, ...sub])] : [stack({}, [{ ...small }, ...sup], [{}, big], [{ ...small }, ...sub])];
        return [...limits, '\u2009', ...part('e')];
      }
      case 'd': {
        const [open, close, between] = [val(kid(pr, 'begChr')) ?? '(', val(kid(pr, 'endChr')) ?? ')', val(kid(pr, 'sepChr')) ?? '|'];
        const parts = kids(node).filter((c) => c.localName === 'e').flatMap((e, i) => [...(i ? text(between, true) : []), ...row(e)]);
        const isTall = [...node.getElementsByTagName('*')].some((c) => TALL.test(c.localName) && c !== node && c.prefix === node.prefix);
        if (!isTall) return [...text(open, true), ...parts, ...text(close, true)];
        const fence = (sign, side) => {
          if (!FENCES[sign]) return null;
          const s = stretched(FENCES[sign], 0.35, '0 0 10 20', colour);
          s.style[side] = '0';
          return s;
        };
        return [span({ display: 'inline-block', position: 'relative', 'vertical-align': 'middle', padding: '0 0.4em' }, fence(open, 'left'), fence(close, 'right'), ...parts)];
      }
      case 'm':
      case 'eqArr': {
        const rows = node.localName === 'm' ? kids(node).filter((c) => c.localName === 'mr').map((r) => kids(r).filter((c) => c.localName === 'e')) : kids(node).filter((c) => c.localName === 'e').map((e) => [e]);
        return [span({ display: 'inline-table', 'vertical-align': 'middle' }, ...rows.map((r) => span({ display: 'table-row' }, ...r.map((e) => span({ display: 'table-cell', padding: '0.1em 0.35em', 'text-align': node.localName === 'm' ? 'center' : 'left' }, ...row(e))))))];
      }
      case 'func':
        return [...part('fName'), '\u2009', ...part('e')];
      case 'limLow':
        return [stack({}, [{}, ...part('e')], [{ ...small }, ...part('lim')])];
      case 'limUpp':
      case 'groupChr':
        return [stack({}, [{ ...small }, ...(node.localName === 'limUpp' ? part('lim') : text(val(kid(pr, 'chr')) || '⏟', true))], [{}, ...part('e')])];
      case 'acc': {
        const sign = val(kid(pr, 'chr')) || '\u0302';
        return [span({ position: 'relative' }, ...part('e'), span({ position: 'absolute', left: '0', right: '0', top: '-0.35em', 'text-align': 'center' }, { '\u0302': '^', '\u0304': '¯', '\u0303': '~', '\u20d7': '→', '\u0307': '˙', '\u0308': '¨' }[sign] || sign))];
      }
      case 'bar':
        return [span({ 'text-decoration': val(kid(pr, 'pos')) === 'bot' ? 'underline' : 'overline' }, ...part('e'))];
      case 'e':
      case 'oMath':
      case 'box':
      case 'borderBox':
      case 'phant':
        return row(node);
      case 'oMathPara':
        return row(node);
      default:
        return [];
    }
  }
  const parts = build(el);
  const look = { 'font-family': family, 'font-size': len(size), 'line-height': '1.17', color: css(colour), 'white-space': 'pre', 'text-indent': '0' };
  return el.localName === 'oMathPara' ? h('span', { ...look, display: 'block', 'text-align': 'center' }, ...parts) : h('span', { ...look, display: 'inline-block' }, ...parts);
};
