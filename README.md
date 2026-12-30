<div align="center">

<img src="./public/images/UI_Nav/logo.svg" alt="" width="96" height="96">

# PDF Manipulator

**Edit, sign, annotate, merge, split, compress and convert PDF files in your browser.**<br>
Free, without an account or a watermark. Your files are not uploaded.

[![Open the app](https://img.shields.io/badge/Open_the_app-pdfmanipulator.vercel.app-2563eb?style=for-the-badge&logo=vercel&logoColor=white)](https://pdfmanipulator.vercel.app)
<br>
[![Koyeb](https://img.shields.io/badge/Koyeb-older_version-16a34a?style=for-the-badge&logo=koyeb&logoColor=white)](https://adjacent-filia-vrajvyas-6f3d840f.koyeb.app/)
[![Render](https://img.shields.io/badge/Render-older_version-ea580c?style=for-the-badge&logo=render&logoColor=white)](https://pdf-manipulator-gdqt.onrender.com/)

</div>

![Typing a new headline and a new price into a PDF with the PDF Editor](./livedemoimages/editor.webp)

# Contents

- [The tools](#the-tools)
  - [PDF Editor](#pdf-editor) · [PDF Annotator](#pdf-annotator)
  - [Merge PDF](#merge-pdf) · [Split PDF](#split-pdf) · [Image to PDF](#image-to-pdf)
  - [Compress PDF](#compress-pdf) · [Add Pages](#add-pages) · [Extract Images](#extract-images) · [Word to PDF](#word-to-pdf)
- [What all tools share](#what-all-tools-share)
- [On a phone](#on-a-phone)
- [Known limits](#known-limits)
- [How it is built](#how-it-is-built)
- [Run it yourself](#run-it-yourself)
- [Contributing](#contributing)
- [Author](#author)
- [License and credits](#license-and-credits)

# The tools

![The home page with the eight tools](./livedemoimages/home.webp)

| Tool | What it does | Address |
| --- | --- | --- |
| [**PDF Editor**](#pdf-editor) | Changes the text, pictures, links and pages of a PDF, and adds your signature | `/edit-pdf` |
| [**PDF Annotator**](#pdf-annotator) | Highlights, draws, comments and redacts | `/edit-pdf` |
| [Merge PDF](#merge-pdf) | Joins several PDFs into one, page by page or file by file | `/merge-pdf` |
| [Split PDF](#split-pdf) | Takes pages out, or cuts a PDF into several files | `/split-pdf` |
| [Image to PDF](#image-to-pdf) | Turns pictures into one PDF or several | `/image-to-pdf` |
| [Compress PDF](#compress-pdf) | Makes PDFs smaller | `/compress-pdf` |
| [Add Pages](#add-pages) | Puts blank pages, written pages or pictures into a PDF | `/add-pages-to-pdf` |
| [Extract Images](#extract-images) | Saves the photos and drawings of a PDF as images | `/extract-images-from-pdf` |
| [Word to PDF](#word-to-pdf) | Converts `.docx` files to PDF | `/word-to-pdf` |

<br>

<h2 id="pdf-editor"><picture><source media="(prefers-color-scheme: light)" srcset="./livedemoimages/titles/pdf-editor-light.webp"><img src="./livedemoimages/titles/pdf-editor-dark.webp" alt="PDF Editor" height="84"></picture></h2>

Open a PDF and change what is in it: the words, the pictures, the pages. This is the biggest tool here, with an engine written for this project.

- **Text:** click a line or a paragraph and retype it. Change the font, size, colour, alignment, bold, italic, underline and strikethrough. The editor uses the font inside the PDF when it holds the letters you type.
- **Pictures:** add, replace, move, resize, turn or delete them, and set how see-through they are.
- **Drawing:** draw by hand, highlight, cover an area, or add rectangles, ellipses, lines and arrows.
- **Links:** add, change or remove them.
- **Pages:** move, turn, copy, delete or add blank ones in the panel on the left.
- Undo and redo every change. Unfinished work is kept in the browser, so you can go on after closing the tab. It keeps one document at a time, and none that has a password or is over 80 MB.
- Text, pictures and pages that you delete are left out of the saved file, not only hidden.

![A picture selected in the PDF Editor](./livedemoimages/editor-picture.webp)

**Find and replace** goes through the whole document.

![Find and replace in the PDF Editor](./livedemoimages/find-and-replace.webp)

**Sign** by drawing, typing your name or choosing a picture of your signature.

![A typed signature in three handwritings](./livedemoimages/sign.webp)

<br>

<h2 id="pdf-annotator"><picture><source media="(prefers-color-scheme: light)" srcset="./livedemoimages/titles/pdf-annotator-light.webp"><img src="./livedemoimages/titles/pdf-annotator-dark.webp" alt="PDF Annotator" height="84"></picture></h2>

Put marks and comments on top of a PDF, or take private text out of it. It is on the same page as the editor: switch at the top.

![A report with highlights, a circle, an arrow and a comment in the PDF Annotator](./livedemoimages/annotator.webp)

- Highlight, underline, strike through or mark text with a wavy line.
- Draw by hand, and add shapes, lines, arrows, text and pictures.
- **Redact** takes text out of the PDF: mark it, select the mark and press **Redact**. A black box drawn on top would leave it there. Drawings made of lines are not removed.
- Save an area of a page as an image.
- Search, print, turn the view, or show two pages side by side.

<br>

<h2 id="merge-pdf"><picture><source media="(prefers-color-scheme: light)" srcset="./livedemoimages/titles/merge-light.webp"><img src="./livedemoimages/titles/merge-dark.webp" alt="Merge PDF" height="84"></picture></h2>

![Merge PDF with the pages of two files](./livedemoimages/merge.webp)

- Drag single pages into any order, or switch to **Files** and move whole documents.
- Turn or remove any page.
- A coloured dot, the file name and the old page number show where each page came from.
- Reverse the order, or sort mixed pages back into their files.
- Pages are copied as they are, so text stays text and pictures are not compressed again.

**Preview** opens the finished PDF before you save it. It has page thumbnails, text search, zoom, rotation, printing and a full screen view.

![The preview of a merged PDF](./livedemoimages/merge-preview.webp)

<br>

<h2 id="split-pdf"><picture><source media="(prefers-color-scheme: light)" srcset="./livedemoimages/titles/split-light.webp"><img src="./livedemoimages/titles/split-dark.webp" alt="Split PDF" height="84"></picture></h2>

![Split PDF with two page ranges](./livedemoimages/split.webp)

- Click the pages you want, or type them: `1-5, 7, 10-12`.
- Save **one file**, a **file per range**, a **file per page**, or a file for **every few pages**.
- Put the pages in a new order by dragging or typing. `5, 1-3` puts page 5 first.
- Several files come together in a zip, and each name says which pages it holds.

<br>

<h2 id="image-to-pdf"><picture><source media="(prefers-color-scheme: light)" srcset="./livedemoimages/titles/image-light.webp"><img src="./livedemoimages/titles/image-dark.webp" alt="Image to PDF" height="84"></picture></h2>

![Three pictures ready to become a PDF](./livedemoimages/image-to-pdf.webp)

- Takes JPG, PNG, WebP, GIF, BMP and AVIF, and HEIC in browsers that can read it.
- Drag the pictures into order and turn any that lie on their side.
- Choose pages that fit the picture, A4 or Letter, with no, small or large margins.
- Save one PDF, or one for each picture in a zip.
- JPG photos go in without being compressed again.

<br>

<h2 id="compress-pdf"><picture><source media="(prefers-color-scheme: light)" srcset="./livedemoimages/titles/compress-light.webp"><img src="./livedemoimages/titles/compress-dark.webp" alt="Compress PDF" height="84"></picture></h2>

![Two PDFs with their size before and after](./livedemoimages/compress.webp)

- Pick **Smaller**, **Balanced** or **Best**, or move the fine setting.
- Compress several PDFs in one go, up to 50 MB each.
- See the size before and after, and open a preview before you save.
- Pictures are made smaller. Text and links normally stay as they are. Some heavy files are turned into pictures of their pages, and the tool tells you when it did that.
- You never get a larger file: if nothing can be saved, the tool says so and returns the original.

<br>

<h2 id="add-pages"><picture><source media="(prefers-color-scheme: light)" srcset="./livedemoimages/titles/add-light.webp"><img src="./livedemoimages/titles/add-dark.webp" alt="Add Pages" height="84"></picture></h2>

![A blank page added at the end of a PDF](./livedemoimages/add-pages.webp)

- Add blank pages or pictures at the start, at the end or after any page.
- Add pages from other PDFs. They go to the end, and you can drag them from there.
- New pages take the size of the page beside them. A4 and Letter are there too.
- Drag, reverse or remove pages.

**Write a page** with headings, fonts, colours, lists, links and pictures. Long text runs on to more pages and stays real text in the PDF.

![Writing a new page](./livedemoimages/write-a-page.webp)

<br>

<h2 id="extract-images"><picture><source media="(prefers-color-scheme: light)" srcset="./livedemoimages/titles/extract-light.webp"><img src="./livedemoimages/titles/extract-dark.webp" alt="Extract Images" height="84"></picture></h2>

![Four pictures found in a PDF](./livedemoimages/extract-images.webp)

- Finds photos, and also drawings and charts made of lines.
- Photos come out at the size stored in the PDF, not as a screenshot.
- Save one, a selection or all, as they are, as PNG or as JPEG.
- A logo that repeats on every page is listed once.

<br>

<h2 id="word-to-pdf"><picture><source media="(prefers-color-scheme: light)" srcset="./livedemoimages/titles/word-light.webp"><img src="./livedemoimages/titles/word-dark.webp" alt="Word to PDF" height="84"></picture></h2>

![A Word document converted to PDF](./livedemoimages/word-to-pdf.webp)

- Tables, pictures, columns, headers, footers, footnotes and page numbers are laid out as the document asks.
- Words in the PDF can be selected, copied and searched. Links work, and headings become bookmarks.
- Change the page size, orientation or margins, or add page numbers, without Word.
- Convert several documents at once.
- A message tells you if a picture or a drawing could not be shown.

<br>

# What all tools share

- **Private:** your browser opens the file and writes the new one. The file is not sent to a server. The site counts visits, and the [Privacy page](https://pdfmanipulator.vercel.app/privacy) says how.
- **Free:** no account, no payment and no watermark.
- **Nothing is overwritten:** every tool saves a new file.
- **Drag and drop:** drop a file anywhere on the start screen.

![The start screen of Compress PDF](./livedemoimages/start-screen.webp)

Below each start screen there is a short guide with the steps, the features and common questions.

![The guide below Split PDF](./livedemoimages/how-it-works.webp)

# On a phone

All tools work on small screens. Press and hold a page for a moment to drag it.

![The home page, Split PDF, Merge PDF and the PDF Editor on a phone](./livedemoimages/phone.webp)

# Known limits

- Scanned pages are pictures. The tools do not recognise the words in them, so that text cannot be retyped.
- A signature is a picture on the page, not a certificate-based digital signature.
- Only the PDF Editor opens files that need a password.
- Merging, splitting and adding pages do not keep the bookmark list. Form fields and some links between pages may stop working.
- Word to PDF reads `.docx`, `.docm`, `.dotx` and `.dotm`, not the older `.doc`. Less common fonts may be replaced by similar ones.
- Very large files need a lot of memory, so they work better on a computer than on a phone.

# How it is built

| Part | Made with |
| --- | --- |
| App | [Next.js 15](https://nextjs.org), [React 18](https://react.dev), [Tailwind CSS 3](https://tailwindcss.com), [Radix UI](https://www.radix-ui.com), [Lucide](https://lucide.dev) icons |
| Reading and showing PDFs | [PDF.js](https://mozilla.github.io/pdf.js/), and [PDFium](https://pdfium.googlesource.com/pdfium/) as WebAssembly in a web worker |
| Writing PDFs | [pdf-lib](https://pdf-lib.js.org) |
| PDF Editor | Its own engine in `lib/pdf-engine`, on top of pdf-lib and PDFium |
| PDF Annotator | [EmbedPDF](https://www.embedpdf.com) |
| Word to PDF | Its own converter in `lib/wordToPdf` |
| Writing a page | [React Quill New](https://github.com/VaguelySerious/react-quill) with Quill Blot Formatter |

```text
app/(Core)/<tool>/     one folder for each tool: the page and the tool itself
app/                   home page, layout, sitemap, robots, manifest
components/Core/       the parts the tools are made of
components/Seo/        the guide below each tool
lib/pdf-engine/        the engine of the PDF Editor
lib/wordToPdf/         the Word converter
lib/                   shared code for reading, writing and saving files
lib/seo/               titles, descriptions and guide texts
public/                fonts, icons and share pictures
```

# Run it yourself

You need [Node.js](https://nodejs.org) 22.13 or newer.

```bash
git clone https://github.com/VrajVyas11/PDF-Manipulator.git
cd PDF-Manipulator
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

For the finished version:

```bash
npm run build
npm start
```

Or with Docker:

```bash
docker compose up --build
```

## Settings

The app runs without any settings. Three environment variables help when you put it online. They are read during the build, so with Docker put them in a `.env` file before you build.

| Variable | What it is for |
| --- | --- |
| `SITE_URL` | The address of your copy. Search engines, the sitemap and shared links use it. The default is `https://pdfmanipulator.vercel.app`. |
| `GOOGLE_SITE_VERIFICATION` | The code from Google Search Console that proves the site is yours. |
| `GOOGLE_ANALYTICS_ID` | The measurement ID of Google Analytics, such as `G-ABC123`. Without it nothing of Google is loaded. |

## Put it on Vercel

Import the repository on [Vercel](https://vercel.com/new) and press **Deploy**. Vercel recognises Next.js by itself. Set `SITE_URL` to your own address. Switch on Web Analytics and Speed Insights in the project to see visits and loading times.

# Contributing

1. Fork the repository and clone your fork.
2. Make a branch: `git checkout -b my-change`
3. Make the change, then check it with `npm run lint` and `npm run build`.
4. Push the branch and open a pull request to `main`.

# Author

Built by [Vraj Vyas](https://vrajvyasportfolio.vercel.app), full stack software developer. See more projects on the [portfolio](https://vrajvyasportfolio.vercel.app) or connect on [LinkedIn](https://www.linkedin.com/in/vraj-vyas-983249297).

# License and credits

This project is for learning purposes and is released under the MIT License. See [`Licence`](./Licence).

The fonts in `public/fonts` and `app/fonts` have their own licences, stored beside them:

- [Liberation](https://github.com/liberationfonts/liberation-fonts), [Carlito](https://fonts.google.com/specimen/Carlito), [Gelasio](https://fonts.google.com/specimen/Gelasio), [Pacifico](https://fonts.google.com/specimen/Pacifico), [Sora](https://fonts.google.com/specimen/Sora) and [Exo 2](https://fonts.google.com/specimen/Exo+2): SIL Open Font License
- [Caladea](https://fonts.google.com/specimen/Caladea): Apache License 2.0

The files in `public/pdfjs` come from [PDF.js](https://github.com/mozilla/pdf.js), Apache License 2.0. Their folders hold the licences of the parts from other projects.
