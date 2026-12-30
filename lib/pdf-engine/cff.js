// Reads the glyph names and built-in encoding of a CFF font program (FontFile3).
const STANDARD_STRINGS =
  '.notdef space exclam quotedbl numbersign dollar percent ampersand quoteright parenleft parenright asterisk plus comma hyphen period slash zero one two three four five six seven eight nine colon semicolon less equal greater question at A B C D E F G H I J K L M N O P Q R S T U V W X Y Z bracketleft backslash bracketright asciicircum underscore quoteleft a b c d e f g h i j k l m n o p q r s t u v w x y z braceleft bar braceright asciitilde exclamdown cent sterling fraction yen florin section currency quotesingle quotedblleft guillemotleft guilsinglleft guilsinglright fi fl endash dagger daggerdbl periodcentered paragraph bullet quotesinglbase quotedblbase quotedblright guillemotright ellipsis perthousand questiondown grave acute circumflex tilde macron breve dotaccent dieresis ring cedilla hungarumlaut ogonek caron emdash AE ordfeminine Lslash Oslash OE ordmasculine ae dotlessi lslash oslash oe germandbls onesuperior logicalnot mu trademark Eth onehalf plusminus Thorn onequarter divide brokenbar degree thorn threequarters twosuperior registered minus eth multiply threesuperior copyright Aacute Acircumflex Adieresis Agrave Aring Atilde Ccedilla Eacute Ecircumflex Edieresis Egrave Iacute Icircumflex Idieresis Igrave Ntilde Oacute Ocircumflex Odieresis Ograve Otilde Scaron Uacute Ucircumflex Udieresis Ugrave Yacute Ydieresis Zcaron aacute acircumflex adieresis agrave aring atilde ccedilla eacute ecircumflex edieresis egrave iacute icircumflex idieresis igrave ntilde oacute ocircumflex odieresis ograve otilde scaron uacute ucircumflex udieresis ugrave yacute ydieresis zcaron exclamsmall Hungarumlautsmall dollaroldstyle dollarsuperior ampersandsmall Acutesmall parenleftsuperior parenrightsuperior twodotenleader onedotenleader zerooldstyle oneoldstyle twooldstyle threeoldstyle fouroldstyle fiveoldstyle sixoldstyle sevenoldstyle eightoldstyle nineoldstyle commasuperior threequartersemdash periodsuperior questionsmall asuperior bsuperior centsuperior dsuperior esuperior isuperior lsuperior msuperior nsuperior osuperior rsuperior ssuperior tsuperior ff ffi ffl parenleftinferior parenrightinferior Circumflexsmall hyphensuperior Gravesmall Asmall Bsmall Csmall Dsmall Esmall Fsmall Gsmall Hsmall Ismall Jsmall Ksmall Lsmall Msmall Nsmall Osmall Psmall Qsmall Rsmall Ssmall Tsmall Usmall Vsmall Wsmall Xsmall Ysmall Zsmall colonmonetary onefitted rupiah Tildesmall exclamdownsmall centoldstyle Lslashsmall Scaronsmall Zcaronsmall Dieresissmall Brevesmall Caronsmall Dotaccentsmall Macronsmall figuredash hypheninferior Ogoneksmall Ringsmall Cedillasmall questiondownsmall oneeighth threeeighths fiveeighths seveneighths onethird twothirds zerosuperior foursuperior fivesuperior sixsuperior sevensuperior eightsuperior ninesuperior zeroinferior oneinferior twoinferior threeinferior fourinferior fiveinferior sixinferior seveninferior eightinferior nineinferior centinferior dollarinferior periodinferior commainferior Agravesmall Aacutesmall Acircumflexsmall Atildesmall Adieresissmall Aringsmall AEsmall Ccedillasmall Egravesmall Eacutesmall Ecircumflexsmall Edieresissmall Igravesmall Iacutesmall Icircumflexsmall Idieresissmall Ethsmall Ntildesmall Ogravesmall Oacutesmall Ocircumflexsmall Otildesmall Odieresissmall OEsmall Oslashsmall Ugravesmall Uacutesmall Ucircumflexsmall Udieresissmall Yacutesmall Thornsmall Ydieresissmall 001.000 001.001 001.002 001.003 Black Bold Book Light Medium Regular Roman Semibold'.split(' ');

const readIndex = (dv, at) => {
  const count = dv.getUint16(at);
  if (!count) return { items: [], end: at + 2 };
  const size = dv.getUint8(at + 2);
  const read = (i) => {
    let v = 0;
    for (let k = 0; k < size; k++) v = v * 256 + dv.getUint8(at + 3 + i * size + k);
    return v;
  };
  const base = at + 2 + (count + 1) * size;
  const items = [];
  for (let i = 0; i < count; i++) items.push([base + read(i), base + read(i + 1)]);
  return { items, end: base + read(count) };
};

const readDict = (dv, [start, end]) => {
  const out = {};
  let stack = [];
  for (let p = start; p < end; ) {
    const b = dv.getUint8(p++);
    if (b <= 21) {
      out[b === 12 ? 1200 + dv.getUint8(p++) : b] = stack;
      stack = [];
    } else if (b === 28) {
      stack.push(dv.getInt16(p));
      p += 2;
    } else if (b === 29) {
      stack.push(dv.getInt32(p));
      p += 4;
    } else if (b === 30) {
      while (p < end && (dv.getUint8(p++) & 15) !== 15);
      stack.push(0);
    } else if (b <= 246) stack.push(b - 139);
    else if (b <= 250) stack.push((b - 247) * 256 + dv.getUint8(p++) + 108);
    else if (b <= 254) stack.push(-(b - 251) * 256 - dv.getUint8(p++) - 108);
  }
  return out;
};

export class CffFont {
  constructor(bytes) {
    this.bytes = bytes;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint8(0) !== 1) throw new Error('Not a CFF font');
    const names = readIndex(dv, dv.getUint8(2));
    const tops = readIndex(dv, names.end);
    const strings = readIndex(dv, tops.end);
    const top = readDict(dv, tops.items[0]);
    this.cid = !!top[1230];
    this.numGlyphs = dv.getUint16(top[17][0]);
    const string = (sid) => {
      if (sid < STANDARD_STRINGS.length) return STANDARD_STRINGS[sid];
      const range = strings.items[sid - STANDARD_STRINGS.length];
      return range ? new TextDecoder('latin1').decode(bytes.subarray(...range)) : '';
    };

    /** Glyph id to string id, or to CID in a CID-keyed font. */
    const sids = [0];
    const charset = top[15]?.[0] ?? 0;
    if (charset <= 2) for (let i = 1; i < this.numGlyphs; i++) sids.push(i);
    else {
      const format = dv.getUint8(charset);
      let p = charset + 1;
      while (sids.length < this.numGlyphs) {
        const first = dv.getUint16(p);
        p += 2;
        let left = 0;
        if (format === 1) left = dv.getUint8(p++);
        else if (format === 2) {
          left = dv.getUint16(p);
          p += 2;
        }
        for (let i = 0; i <= left && sids.length < this.numGlyphs; i++) sids.push(first + i);
      }
    }
    this.byCid = this.cid ? new Map(sids.map((cid, gid) => [cid, gid])) : null;
    this.names = this.cid ? [] : sids.map(string);
    this.byName = new Map(this.names.map((name, gid) => [name, gid]));

    /** Character code to glyph name. null when the font uses StandardEncoding. */
    this.encoding = null;
    const encoding = top[16]?.[0] ?? 0;
    if (!this.cid && encoding > 1) {
      this.encoding = [];
      const format = dv.getUint8(encoding);
      const n = dv.getUint8(encoding + 1);
      let p = encoding + 2;
      let gid = 1;
      for (let i = 0; i < n; i++) {
        const code = dv.getUint8(p++);
        const left = format & 127 ? dv.getUint8(p++) : 0;
        for (let k = 0; k <= left; k++) this.encoding[code + k] = this.names[gid++];
      }
      if (format & 128) {
        const extra = dv.getUint8(p++);
        for (let i = 0; i < extra; i++, p += 3) this.encoding[dv.getUint8(p)] = string(dv.getUint16(p + 1));
      }
    }
  }
}
