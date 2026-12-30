// Which fonts a document asks for, and how high their lines are.
import { attr, kid, kids, val } from './package';
import { FontBook } from '@/lib/domToPdf/fonts';

/** Natural line height of common fonts in em, as Word uses it. The fonts we ship in their place differ a little. */
const LINE = {
  calibri: 1.2207, 'calibri light': 1.2207, cambria: 1.1719, 'cambria math': 1.1719, arial: 1.1499, 'times new roman': 1.1499, 'courier new': 1.1328, georgia: 1.1362, verdana: 1.2153, tahoma: 1.207,
  'trebuchet ms': 1.1611, 'segoe ui': 1.3301, consolas: 1.1709, garamond: 1.125, 'book antiqua': 1.2471, 'palatino linotype': 1.3491, 'century gothic': 1.1773, 'comic sans ms': 1.3936, aptos: 1.2793, 'aptos display': 1.2793,
  helvetica: 1.1499, times: 1.1499, candara: 1.2207, corbel: 1.2207, constantia: 1.2207, 'arial narrow': 1.1475, 'franklin gothic book': 1.1333, 'gill sans mt': 1.1582, symbol: 1.2251, wingdings: 1.1094, simsun: 1.1406, 'microsoft yahei': 1.3198,
};

const readKey = (guid) => (guid || '').replace(/[{}-]/g, '').match(/../g)?.map((b) => parseInt(b, 16)).reverse();

export class DocumentFonts {
  constructor() {
    this.book = new FontBook();
    this.kinds = new Map();
    this.wanted = new Map();
    this.stacks = new Map();
    this.lines = new Map();
  }

  /** Read the font table and unlock the fonts stored in the document. */
  async read(pack) {
    const table = await pack.related('fontTable');
    if (!table?.root) return;
    const rels = await pack.rels(table.path);
    for (const f of kids(table.root)) {
      const name = attr(f, 'name');
      if (!name) continue;
      this.kinds.set(name.toLowerCase(), { kind: val(kid(f, 'family')), pitch: val(kid(f, 'pitch')), other: val(kid(f, 'altName')) });
      for (const [tag, bold, italic] of [['embedRegular', false, false], ['embedBold', true, false], ['embedItalic', false, true], ['embedBoldItalic', true, true]]) {
        const ref = kid(f, tag);
        const rel = ref && rels.get(attr(ref, 'id'));
        const bytes = rel && !rel.external && (await pack.bytes(rel.target));
        if (!bytes) continue;
        const key = readKey(attr(ref, 'fontKey'));
        if (key?.length === 16) for (let i = 0; i < 32; i++) bytes[i] ^= key[i % 16];
        await this.book.addFont(name, bytes, { bold, italic }).catch(() => null);
      }
    }
  }

  /** The CSS family for a run. `others` are fallbacks for East Asian and complex scripts. */
  family(name, others) {
    const key = [name, ...others].join('|');
    if (!this.stacks.has(key)) {
      const info = this.kinds.get(name.toLowerCase()) || {};
      const generic = info.kind === 'roman' ? 'serif' : info.kind === 'modern' || info.pitch === 'fixed' ? 'monospace' : info.kind === 'swiss' ? 'sans-serif' : null;
      const names = [name, info.other].filter(Boolean).map((n) => `"${n.replace(/"/g, '')}"`);
      const main = this.book.resolve([...names, generic].filter(Boolean).join(', '));
      const extra = others.filter((o) => o && o !== name).map((o) => `"${o.replace(/"/g, '')}"`);
      const parts = main.css.split(', ');
      const last = parts.pop();
      this.stacks.set(key, { family: main.family, css: [...new Set([...parts, ...extra, last])].join(', ') });
    }
    return this.stacks.get(key);
  }

  want(family, bold, italic) {
    this.wanted.set(`${family}|${bold}|${italic}`, { family, bold, italic });
  }

  load() {
    return this.book.load(this.wanted.values());
  }

  /** Natural line height of a font in em. */
  line(name, stack) {
    const key = name.toLowerCase();
    if (LINE[key]) return LINE[key];
    if (!this.lines.has(key)) {
      const probe = document.createElement('div');
      probe.style.cssText = `position:fixed;left:-9999px;top:0;font:100px/normal ${stack.css};white-space:nowrap`;
      probe.textContent = 'x';
      document.body.append(probe);
      this.lines.set(key, probe.getBoundingClientRect().height / 100 || 1.17);
      probe.remove();
    }
    return this.lines.get(key);
  }
}
