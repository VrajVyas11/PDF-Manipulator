"use client";
import { useEffect, useRef } from "react";
import { Quill } from "react-quill-new";
import BlotFormatter from "@enzedonline/quill-blot-formatter2";
import "react-quill-new/dist/quill.snow.css";
import "@enzedonline/quill-blot-formatter2/dist/css/quill-blot-formatter2.css";

// The families lib/domToPdf can embed. The first one is what plain text uses.
const FONTS = ["Arial", "Times New Roman", "Courier New", "Calibri"];
const SIZES = ["8pt", "10pt", "12pt", "14pt", "18pt", "24pt", "36pt", "48pt"];
const COLOURS = ["#000000", "#5f6675", "#ffffff", "#d92d20", "#e8730c", "#f5c400", "#1f9d55", "#0e9fb0", "#1d5fe0", "#7a3ff0", "#d6249f", "#7a4a21"];

const BUTTON_TITLES = {
  bold: "Bold",
  italic: "Italic",
  underline: "Underline",
  strike: "Strikethrough",
  "script: super": "Superscript",
  "script: sub": "Subscript",
  blockquote: "Quote",
  "code-block": "Code",
  "list: ordered": "Numbered list",
  "list: bullet": "Bulleted list",
  "indent: -1": "Less indent",
  "indent: +1": "More indent",
  link: "Link",
  image: "Picture",
  video: "Video link",
  clean: "Remove formatting",
};
const PICKER_TITLES = { "ql-font": "Font", "ql-size": "Text size", "ql-header": "Heading", "ql-color": "Text colour", "ql-background": "Highlight", "ql-align": "Alignment" };

const TOOLBAR = [
  [{ font: [false, ...FONTS.slice(1)] }, { size: SIZES.map((size) => (size === "12pt" ? false : size)) }, { header: [1, 2, 3, false] }],
  ["bold", "italic", "underline", "strike", { color: COLOURS }, { background: [false, ...COLOURS.slice(1)] }],
  [{ align: [] }, { list: "ordered" }, { list: "bullet" }, { indent: "-1" }, { indent: "+1" }],
  ["link", "image", "video", "blockquote", "code-block", { script: "super" }, { script: "sub" }],
  ["clean"],
];

const Font = Quill.import("attributors/style/font");
Font.whitelist = FONTS;
const Size = Quill.import("attributors/style/size");
Size.whitelist = SIZES;
Quill.register({ "formats/font": Font, "formats/size": Size, "modules/blotFormatter": BlotFormatter }, true);

/**
 * A page to write on, `sheetWidth` CSS pixels wide between its margins. `onReady(quill)` hands over the
 * editor, and null when it closes. `contents` is what it starts with, from quill.getContents().
 */
export default function QuillEditor({ contents, onReady, placeholder, sheetWidth }) {
  const host = useRef(null);
  const start = useRef({ contents, onReady, placeholder });

  useEffect(() => {
    const root = host.current;
    const { contents: first, onReady: ready, placeholder: hint } = start.current;
    const quill = new Quill(root.appendChild(document.createElement("div")), {
      theme: "snow",
      placeholder: hint,
      modules: {
        toolbar: TOOLBAR,
        blotFormatter: { image: { allowAltTitleEdit: false }, tooltip: { containTooltipPosition: true } },
      },
    });
    for (const button of root.querySelectorAll(".ql-toolbar button")) {
      const title = BUTTON_TITLES[button.getAttribute("aria-label")];
      if (!title) continue;
      button.title = title;
      button.setAttribute("aria-label", title);
    }
    for (const [name, title] of Object.entries(PICKER_TITLES)) root.querySelector(`.ql-picker.${name}`).title = title;
    if (first) quill.setContents(first);
    ready(quill);
    quill.focus();
    return () => {
      ready(null);
      // destroy() fails unless its toolbar is in the overlay, and hide() takes it out.
      const formatter = quill.getModule("blotFormatter");
      formatter.hide();
      formatter.overlay.append(formatter.toolbar.element);
      formatter.destroy();
      root.replaceChildren();
    };
  }, []);

  return <div ref={host} className="page-editor" style={{ "--sheet-width": `${sheetWidth}px` }} />;
}
