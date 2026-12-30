// Turns what was written in the Quill editor into PDF pages with real text.
import { domToPdf } from "./domToPdf";
import { contentWidth, marginFor } from "./pageFiles";

const NUMBERS = ["decimal", "lower-alpha", "lower-roman"];

// Quill keeps every list in one flat <ol> and draws the bullets with CSS. Only real lists reach the PDF.
function nestList(flat) {
  const roots = [];
  const open = [];
  for (const item of [...flat.children]) {
    const level = Number(item.className.match(/ql-indent-(\d)/)?.[1] ?? 0);
    const tag = item.dataset.list === "ordered" ? "ol" : "ul";
    open.length = Math.min(open.length, level + 1);
    if (open[level] && open[level].localName !== tag) open.length = level;
    while (open.length <= level) {
      const depth = open.length;
      const list = document.createElement(tag);
      const style = tag === "ol" ? NUMBERS[depth % 3] : "disc";
      Object.assign(list.style, { listStyleType: style, margin: "0", padding: "0 0 0 2em" });
      if (depth) (open[depth - 1].lastElementChild ?? open[depth - 1].appendChild(document.createElement("li"))).append(list);
      else roots.push(list);
      open.push(list);
    }
    item.querySelector(".ql-ui")?.remove();
    item.className = item.className.replace(/ql-indent-\d/, "");
    Object.assign(item.style, { listStyleType: "inherit", padding: "0" });
    open[level].append(item);
  }
  flat.replaceWith(...roots);
}

export async function writtenToPdf(html, size) {
  const [width, height] = size;
  const margin = marginFor(size);
  const host = document.createElement("div");
  host.className = "ql-snow";
  Object.assign(host.style, { position: "absolute", left: "-20000px", top: "0", width: `${contentWidth(size)}px` });
  const sheet = document.createElement("div");
  sheet.className = "ql-editor";
  sheet.innerHTML = html;
  Object.assign(sheet.style, { height: "auto", minHeight: "0", maxWidth: "none", maxHeight: "none", padding: "0", margin: "0", overflow: "visible" });
  sheet.querySelectorAll("ol").forEach(nestList);
  // A video cannot play on paper, so its address is printed as a link.
  for (const video of sheet.querySelectorAll("iframe")) {
    const line = document.createElement("p");
    const link = line.appendChild(document.createElement("a"));
    link.href = link.textContent = video.src;
    video.replaceWith(line);
  }
  host.append(sheet);
  document.body.append(host);
  try {
    const { bytes } = await domToPdf(sheet, { width, height, margin: { top: margin, right: margin, bottom: margin, left: margin } });
    return bytes;
  } finally {
    host.remove();
  }
}
