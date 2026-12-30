// The text of the pages for one job each. Every page opens a tool that is set up for that job.
// Every sentence describes what the code does. Change it here when a tool changes.

export const JOB_GUIDES = {
  "sign-pdf": {
    title: "Sign PDF free: draw or type your signature",
    description: "Put your signature on a PDF: draw it, type it or use a picture. Free, without an account or a watermark, and the document stays on your device.",
    heading: "How to sign a PDF",
    steps: [
      { title: "Open the document", text: "Press “Choose a PDF”. The window for your signature opens together with the file." },
      { title: "Make your signature", text: "Draw it with the mouse or a finger, type your name in a handwriting font, or choose a picture of it. Pick black, blue or red ink." },
      { title: "Place it and download", text: "Drag the signature to the line, pull a corner to change its size, and press “Download”." },
    ],
    features: [
      { title: "Draw, type or add a picture", text: "Use what suits you. A PNG picture with a clear background looks best on the page." },
      { title: "Sign on your phone", text: "Draw with your finger on the screen. There is no app to install and nothing to print or scan." },
      { title: "Fill in the rest too", text: "Add the date, a name or a tick with “Text”, and correct a typing mistake before you sign." },
      { title: "Sign in more than one place", text: "Press “Sign” again for another signature, or duplicate the first one with Ctrl+D." },
      { title: "Contracts stay private", text: "Your browser opens the document and puts the signature in. Neither of them is sent to a server." },
    ],
    faq: [
      { q: "Is a signature made here legally valid?", a: "It is a picture of your signature on the page. Many everyday agreements accept that, but rules differ by country and by document. If you are asked for a certificate-based or qualified signature, you need a service that offers those." },
      { q: "Can I ask someone else to sign?", a: "Not from here, because the tool does not send documents. Download the signed PDF and send it yourself. The other person can open it here and add a signature too." },
      { q: "Is my signature stored?", a: "Only in your own browser, as part of the document you are working on, so that you can continue later. Press “Discard” on the start screen to remove it." },
      { q: "Can I sign a PDF with a password?", a: "Yes. The editor asks for the password. The PDF you download has none, so protect it again if you need to." },
      { q: "Can I sign a scanned document?", a: "Yes. The signature goes on top of the page, so it makes no difference whether the page is text or a scan." },
    ],
    related: ["edit-pdf", "annotate-pdf", "merge-pdf"],
  },

  "annotate-pdf": {
    title: "Annotate PDF: highlight, draw and write",
    description: "Highlight and underline text in a PDF, draw on it, and add text, shapes and pictures. Free in your browser, with no account and no upload.",
    heading: "How to annotate a PDF",
    steps: [
      { title: "Open the PDF", text: "Press “Choose a PDF” or drop the file on the page." },
      { title: "Pick a tool and mark", text: "“Mark text” highlights, underlines or strikes through the words you select. “Draw”, “Shapes” and “Lines” work anywhere on the page." },
      { title: "Download it", text: "Press “Download”. You get a new PDF with your marks, and the original stays as it was." },
    ],
    features: [
      { title: "Highlight text", text: "Select the words and they are marked. Underline, strikethrough and a wavy line work the same way." },
      { title: "Draw by hand", text: "Use the pencil or the highlighter with a mouse, a pen or a finger." },
      { title: "Shapes, lines and arrows", text: "Point at a detail with an arrow, or put a circle, a rectangle or a polygon around it." },
      { title: "Colours and line width", text: "The Styles panel sets the colour, the opacity, and the width and style of lines." },
      { title: "Save a part of a page", text: "Draw a frame around a chart or a paragraph and save it as an image." },
    ],
    faq: [
      { q: "Can other programs show my marks?", a: "Yes. They are saved as ordinary PDF annotations, which PDF readers can show." },
      { q: "Can I change a mark later?", a: "Yes. Select it to move it, change its style or delete it." },
      { q: "Is my work kept when I close the tab?", a: "No. The annotator stores nothing, so download the PDF before you leave." },
      { q: "Can I highlight a scanned PDF?", a: "“Mark text” needs real text, and a scan is a picture. Use the highlighter under “Draw” instead." },
      { q: "Can I change the text of the PDF as well?", a: "Not in the annotator. Edit PDF changes the words themselves." },
    ],
    related: ["edit-pdf", "redact-pdf", "sign-pdf"],
  },

  "redact-pdf": {
    title: "Redact PDF: remove private text for good",
    description: "Take names, numbers and other private text out of a PDF instead of only covering it. Free in your browser, and the file is not uploaded.",
    heading: "How to redact a PDF",
    steps: [
      { title: "Open the PDF", text: "Press “Choose a PDF”. The file is opened by your own browser." },
      { title: "Mark what has to go", text: "Open “Redact” and choose “Redact text” to select words, or “Redact an area” to draw a frame." },
      { title: "Redact and download", text: "Select each mark and press “Redact” to take the text out. Then press “Download”, and check the new file before you share it." },
    ],
    features: [
      { title: "Removed, not covered", text: "Text under a black box can often still be selected and copied. Here the marked text is taken out of the file." },
      { title: "Words or whole areas", text: "Mark a single number in a sentence, or draw a frame around an address block." },
      { title: "Look first, then remove", text: "Marks only show what will go. Nothing is taken out until you press “Redact”." },
      { title: "The private file stays private", text: "A document that needs redacting should not be uploaded first. This one stays on your device." },
    ],
    faq: [
      { q: "Why is a black box not enough?", a: "A box is drawn on top, and the text below it stays in the file. Anyone can select it, copy it or find it with a search." },
      { q: "What is not removed?", a: "Drawings made of lines stay in the file. The file name and details such as the author are not changed either. Look through the finished file before you send it." },
      { q: "Does it work on a scan?", a: "A scan is one large picture. Try “Redact an area”, then open the downloaded file and make sure the part is gone." },
      { q: "Can I undo it?", a: "The original PDF on your device is never changed, so you can always start again from it. Keep it somewhere safe." },
      { q: "Can it find all names or numbers for me?", a: "No. You mark each place yourself. The search in the side panel helps you find them." },
    ],
    related: ["edit-pdf", "delete-pdf-pages", "annotate-pdf"],
  },

  "organize-pdf": {
    title: "Organize PDF: put pages in order, free",
    description: "Drag PDF pages into a new order, turn them, remove them and add pages from other files. Free, without sign up, and nothing is uploaded.",
    heading: "How to rearrange PDF pages",
    steps: [
      { title: "Open the PDF", text: "Press “Choose a PDF” or drop the file on the page. Every page appears as a small picture." },
      { title: "Drag the pages", text: "Move each page to its new place. The buttons on a page turn it or remove it." },
      { title: "Check and download", text: "Press “Preview” to read through the result, then “Download”." },
    ],
    features: [
      { title: "See every page", text: "You move pictures of the real pages, so you do not need to know the page numbers." },
      { title: "Reverse the order", text: "One press turns the order around, which helps when a stack was scanned back to front." },
      { title: "Bring in other PDFs", text: "“Add more PDFs” puts pages of other files into the same document." },
      { title: "Pages keep their quality", text: "Pages are copied as they are. Text stays text, and pictures are not compressed again." },
    ],
    faq: [
      { q: "How do I move a page on a phone?", a: "Press and hold the page for a moment, then drag it." },
      { q: "Does this change my original file?", a: "No. You download a new PDF, and the original stays as it was." },
      { q: "Can I add a blank page?", a: "Use Add Pages for that. It puts blank pages, written pages or pictures anywhere in a PDF." },
      { q: "Are bookmarks and forms kept?", a: "The bookmark list is not copied, and form fields may no longer be fillable. Fill in a form before you rearrange it." },
      { q: "Can I open a protected PDF?", a: "No. Save a copy without the password first, then open that copy." },
    ],
    related: ["merge-pdf", "delete-pdf-pages", "rotate-pdf"],
  },

  "rotate-pdf": {
    title: "Rotate PDF pages and save them, free",
    description: "Turn one page or all pages of a PDF and save the result for good. Free, no sign up or watermark, and the file never leaves your device.",
    heading: "How to rotate a PDF",
    steps: [
      { title: "Open the PDF", text: "Press “Choose a PDF” or drop the file on the page." },
      { title: "Turn the pages", text: "Press the turn button on a page, or “Turn all” for the whole document. Each press is a quarter turn to the right." },
      { title: "Download the PDF", text: "Press “Download”. The pages now open the right way up." },
    ],
    features: [
      { title: "One page or all of them", text: "Turn only the page that lies on its side, or all pages together." },
      { title: "It stays that way", text: "Turning the view in a PDF reader is often forgotten when you close the file. Here the turn is saved in the new PDF." },
      { title: "Several files at once", text: "Add more PDFs and turn their pages too. They are saved together as one PDF." },
      { title: "No loss of quality", text: "Only the direction of the page changes. Text and pictures are not converted." },
    ],
    faq: [
      { q: "How do I turn a page to the left?", a: "Press the turn button three times. Two presses turn the page upside down." },
      { q: "Can I straighten a page that is slightly crooked?", a: "No. Pages turn in quarter steps only." },
      { q: "Can I rotate a scanned PDF?", a: "Yes. It makes no difference whether the pages are scans or text." },
      { q: "Is my PDF uploaded?", a: "No. Your browser turns the pages and writes the new file itself." },
      { q: "Can I open a protected PDF?", a: "No. Save a copy without the password first, then open that copy." },
    ],
    related: ["organize-pdf", "delete-pdf-pages", "merge-pdf"],
  },

  "delete-pdf-pages": {
    title: "Delete pages from a PDF, free online",
    description: "Remove the pages you do not need from a PDF and download the rest. Free, without sign up or watermark, and your file is not uploaded.",
    heading: "How to delete pages from a PDF",
    steps: [
      { title: "Open the PDF", text: "Press “Choose a PDF” or drop the file on the page. You see all of its pages." },
      { title: "Remove pages", text: "Press the bin on each page you do not want. The others move up." },
      { title: "Download the rest", text: "Press “Preview” to check, then “Download” to save the new PDF." },
    ],
    features: [
      { title: "Look before you delete", text: "The pages are shown as pictures, so an empty page or an advert is easy to spot." },
      { title: "Really gone", text: "Deleted pages are not copied into the new file. They are not only hidden." },
      { title: "Tidy up at the same time", text: "Drag the pages that stay into another order, or turn one that lies on its side." },
      { title: "Your original is safe", text: "The tool writes a new file. If you remove a page too many, open the original again." },
    ],
    faq: [
      { q: "How do I keep only a few pages of a long PDF?", a: "Split PDF is quicker for that. Type the pages you want, such as 3-5, and save them as one file." },
      { q: "Does the file get smaller?", a: "Usually, since the content of the deleted pages is left out. Compress PDF can make it smaller still." },
      { q: "Can I get a deleted page back?", a: "Yes, from your original file, which is not changed. The new PDF does not hold the page any more." },
      { q: "Can I delete pages on my phone?", a: "Yes. Open this page in your phone’s browser. There is no app to install." },
      { q: "Can I open a protected PDF?", a: "No. Save a copy without the password first, then open that copy." },
    ],
    related: ["split-pdf", "organize-pdf", "compress-pdf"],
  },
};
