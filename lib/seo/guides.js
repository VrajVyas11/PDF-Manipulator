// The text of the tool pages and the home page: titles, descriptions, steps and questions.
// Every sentence describes what the code does. Change it here when a tool changes.

import { JOB_GUIDES } from "./jobs";

export const GUIDES = {
  ...JOB_GUIDES,

  "merge-pdf": {
    title: "Merge PDF files free, without uploading",
    description: "Combine PDF files into one and put the pages in the order you want. Free, without sign up or watermark, and your files stay on your device.",
    heading: "How to merge PDF files",
    steps: [
      { title: "Choose your PDFs", text: "Press “Choose PDFs” and pick as many files as you like, or drop them on the page. “Add more PDFs” brings in others later." },
      { title: "Put them in order", text: "Drag pages to where they belong. To move whole documents, switch “Arrange by” from “Pages” to “Files”." },
      { title: "Check and download", text: "Press “Preview” to read the result, then “Download” to save it as one PDF." },
    ],
    features: [
      { title: "Combine PDF files by page or by file", text: "Mix single pages from different documents, or keep each file together and move it as a block." },
      { title: "Turn and remove pages", text: "Every page has a button to turn it and one to remove it, so a sideways scan or an empty page does not end up in the result." },
      { title: "See which page came from where", text: "Pages carry a coloured dot for their file, with the file name and the old page number below." },
      { title: "Reverse or regroup in one press", text: "“Reverse order” helps when a stack was scanned back to front. “Sort by file” puts mixed pages back with their own document." },
      { title: "Pages keep their quality", text: "Pages are copied as they are. Text stays text, and pictures are not compressed again." },
    ],
    faq: [
      { q: "Can I merge PDF files without uploading them?", a: "Yes. Your browser reads the files and writes the new PDF itself. Contracts, statements and other private papers are not sent to a server to be joined." },
      { q: "How do I combine PDF files on my phone?", a: "Open this page in your phone’s browser and press “Choose PDFs”. To move a page, press and hold it for a moment, then drag it." },
      { q: "Is there a limit on the number or size of files?", a: "The tool sets no limit. Very large files need a lot of memory, so an older phone may struggle where a computer does not." },
      { q: "Can I merge a password-protected PDF?", a: "No. The tool tells you which file is protected. Save a copy without the password first, then add that copy." },
      { q: "Are bookmarks and form fields kept?", a: "Links to web addresses are kept, but the bookmark list is not copied, and some links from one page to another may stop working. Form fields may no longer be fillable in the merged file, so fill in a form before you merge it." },
    ],
    related: ["split-pdf", "compress-pdf", "add-pages-to-pdf"],
  },

  "split-pdf": {
    title: "Split PDF and extract pages, free",
    description: "Take the pages you need out of a PDF, or cut it into several files. Free, without sign up, and the document never leaves your device.",
    heading: "How to split a PDF",
    steps: [
      { title: "Open the file", text: "Press “Choose a PDF” or drop the file on the page. You see every page as a small picture." },
      { title: "Pick the pages", text: "Click the pages you want, or type them under “Pages”, for example 1-5, 7, 10-12. Then choose how to split: “One file”, “File per range”, “File per page” or “Every few pages”." },
      { title: "Save the result", text: "Press “Preview” to check, then “Download”. One PDF is saved as it is, and several come together in a zip file." },
    ],
    features: [
      { title: "Extract pages into one PDF", text: "“One file” puts all chosen pages in a single new document and leaves the rest out." },
      { title: "One file for each range", text: "Type 1-3, 4-10 and choose “File per range” to get two PDFs, one for each part." },
      { title: "Split every page or every few pages", text: "“File per page” makes a PDF of each page. “Every few pages” cuts the document into parts of the length you type." },
      { title: "Reorder pages on the way", text: "Drag pages, or type the numbers in the order you want them. Typing 5, 1-3 puts page 5 first." },
      { title: "Clear file names", text: "When you save several parts, the name of each one says which pages it holds." },
    ],
    faq: [
      { q: "How do I save only one page of a PDF?", a: "Open the PDF, click the page and press “Download” with “One file” selected. You get a new PDF with that page alone." },
      { q: "Does splitting change my original PDF?", a: "No. The tool writes new files and leaves the original as it was." },
      { q: "Who can see the PDF I split?", a: "Only you. The pages are read and copied inside this browser tab, so the pages you leave out are not sent anywhere either." },
      { q: "Can I delete pages from a PDF with this tool?", a: "Yes. Press “Select all”, click the pages you want to drop, and download the rest as one file." },
      { q: "Why does the tool refuse my file?", a: "It may be protected with a password or damaged. A protected PDF has to be saved without its password first. If the file does not open in a PDF reader either, look for another copy." },
      { q: "Do links and bookmarks still work after splitting?", a: "Links to web addresses stay. The bookmark list is not copied, a link to a page you left out has nowhere to go, and form fields may stop working." },
    ],
    related: ["merge-pdf", "extract-images-from-pdf", "compress-pdf"],
  },

  "edit-pdf": {
    title: "Edit PDF text and sign PDFs, free online",
    description: "Edit text in a PDF, change pictures, add a signature, highlight and redact. Free in your browser, without an account or a watermark.",
    heading: "How to edit a PDF",
    steps: [
      { title: "Choose the right half", text: "“PDF Editor” changes the text, pictures, links and pages themselves. “PDF Annotator” puts highlights, drawings and text on top. Then press “Choose a PDF”." },
      { title: "Make your changes", text: "In the editor, click text to select it and click again to type. In the annotator, pick a tool such as “Mark text” or “Draw” and use it on the page." },
      { title: "Download the new PDF", text: "Press “Download”. The changes are saved in a new file, and your original stays as it was." },
    ],
    features: [
      { title: "Edit the text that is already there", text: "Retype a line or a whole paragraph and change its font, size, colour or alignment. “Find and replace” changes a word all through the document." },
      { title: "Sign a PDF", text: "Press “Sign” in the editor, then draw your signature, type your name or choose a picture. Drag it into place on the page." },
      { title: "Work with pictures and shapes", text: "Add, replace, move and resize pictures. Draw rectangles, ellipses, lines and arrows, or draw by hand." },
      { title: "Arrange the pages", text: "Open “Pages” in the editor to move, turn, copy or delete pages, or to add a blank one." },
      { title: "Highlight and mark up", text: "The annotator can highlight, underline and strike through text, and add text, shapes and images." },
      { title: "Redact private text", text: "“Redact” in the annotator takes the text you mark out of the PDF, which a black box drawn on top would not do." },
    ],
    faq: [
      { q: "Can I edit the text of a scanned PDF?", a: "No. A scan is a picture of a page, so there are no letters to retype. You can cover a part of it with “Cover” and add new text on top." },
      { q: "Will new text look the same as the old text?", a: "Usually close to it. The editor uses the font inside the PDF when it holds the letters you type, and a similar one when it does not. Some fonts do not say which letters they draw. That text can be moved or deleted, but not retyped." },
      { q: "Is the signature a certified digital signature?", a: "No. It is a picture of your signature on the page, like signing on paper. If someone asks for a certificate-based digital signature, you need a different service." },
      { q: "How do I remove confidential text for good?", a: "Use “Redact” in the PDF Annotator: mark the text or an area, select the mark and press “Redact”. Text, pictures and pages that you delete in the PDF Editor are also left out of the saved file. “Cover” is different: it only hides what is under it." },
      { q: "Can I open a PDF that has a password?", a: "The PDF Editor asks for the password and opens the file. The PDF you download from it has no password. The PDF Annotator cannot open protected files." },
      { q: "Where is my document kept while I edit?", a: "In your browser. The editor also stores unfinished work there, so you can press “Continue editing” after closing the tab. It keeps one document at a time. On a shared computer, press “Discard” when you are done. Files with a password and files over 80 MB are not stored, and the annotator stores nothing." },
    ],
    related: ["add-pages-to-pdf", "merge-pdf", "word-to-pdf"],
  },

  "image-to-pdf": {
    title: "JPG to PDF: turn images into a PDF, free",
    description: "Turn JPG, PNG and other pictures into one PDF. Choose the order, page size and margins. Free, no watermark, and your photos are not uploaded.",
    heading: "How to turn JPG and other images into a PDF",
    steps: [
      { title: "Choose your pictures", text: "Press “Choose pictures” and pick one or more, or drop them on the page." },
      { title: "Set the order and the page", text: "Drag the pictures into order and turn any that lie on their side. Choose the page size and margins." },
      { title: "Create and download", text: "Press “Create PDF”, look at the result, then press “Download”." },
    ],
    features: [
      { title: "JPG, PNG, WebP and more", text: "It also takes GIF, BMP and AVIF, and HEIC photos in browsers that can read them. You can mix kinds in one PDF." },
      { title: "Pages that fit the picture", text: "“Fit image” makes each page the size of its picture, without white edges. Choose A4 or Letter if you want to print." },
      { title: "Margins and direction", text: "Pick no margin, a small one or a large one. On A4 and Letter, “Auto” turns the page to suit each picture." },
      { title: "One PDF or one for each picture", text: "Under “Save as”, keep all pictures together or make a separate PDF of each. Separate files come in a zip." },
      { title: "JPG photos keep their quality", text: "A JPG goes into the PDF without being compressed again, and photos from a phone stand the right way up." },
    ],
    faq: [
      { q: "How do I turn several JPG files into one PDF?", a: "Choose them all at once, drag them into order and keep “One PDF” selected under “Save as”. Each picture gets its own page." },
      { q: "Can I make a PDF from photos on my phone?", a: "Yes. Open this page on the phone, press “Choose pictures” and pick them from your photos. Press and hold a picture to drag it to another place." },
      { q: "Why does my iPhone photo not open?", a: "iPhones often save photos as HEIC, and many browsers cannot read that. Open this page in Safari, or save the photo as JPEG and add that." },
      { q: "Are my photos uploaded to make the PDF?", a: "No. Your browser reads each photo from your device and builds the PDF there. Family pictures, receipts and ID scans stay with you." },
      { q: "Can I search or copy the text in the PDF?", a: "No. The pages are pictures, and the tool does not read the words in them." },
      { q: "The PDF is too large to send. What can I do?", a: "The pictures keep their full size, so many photos make a large file. Put the PDF through Compress PDF to make it smaller." },
    ],
    related: ["compress-pdf", "extract-images-from-pdf", "add-pages-to-pdf"],
  },

  "compress-pdf": {
    title: "Compress PDF: reduce PDF size for free",
    description: "Reduce the size of a PDF for email or a web form. Compare before and after, then download. Free, no sign up, and nothing is uploaded.",
    heading: "How to compress a PDF",
    steps: [
      { title: "Choose your PDFs", text: "Press “Choose PDFs” and pick one or more files of up to 50 MB each." },
      { title: "Set the quality", text: "“Balanced” is chosen for you. Take “Smaller” for email or “Best” to keep pictures sharp, or move the fine setting yourself." },
      { title: "Compress and compare", text: "Press “Compress”. You see the size before and after, and can open a preview before you press “Download”." },
    ],
    features: [
      { title: "Shrinks the pictures, keeps the text", text: "Pictures take up most of the space in many PDFs, so those are made smaller. Text and links normally stay as they are." },
      { title: "Three presets and a slider", text: "Start with a preset. If the file is still too big, or the pictures look too soft, change the fine setting and compress again." },
      { title: "Several PDFs in one go", text: "Add a group of files and compress them together. They download as one zip, or one at a time." },
      { title: "Never a larger file", text: "If a PDF cannot be made smaller, the tool says so and gives you the original back." },
    ],
    faq: [
      { q: "How can I reduce PDF size for email?", a: "Choose “Smaller” and press “Compress”. If the result is still over the limit of your mail service, split the PDF and send it in parts." },
      { q: "Can I choose an exact size, such as 1 MB?", a: "No. The result depends on what is in the PDF. Lower the fine setting step by step until the new size is small enough." },
      { q: "Why did my PDF hardly get smaller?", a: "It probably holds mostly text, or its pictures were compressed before. There is little left to save in such a file." },
      { q: "Will I lose quality?", a: "Pictures lose some detail, more so at a low setting. In some heavy files the tool turns whole pages into pictures, because that at least halves the size. It tells you when it did, since text can then no longer be selected. Choose a higher quality to avoid it." },
      { q: "What if my PDF is larger than 50 MB?", a: "Split it into parts with Split PDF, compress each part, and join them again with Merge PDF." },
      { q: "Is it safe to compress a private PDF here?", a: "The file is made smaller by your own device, not by a server, so nobody else receives a copy. A PDF that needs a password to open has to be saved without it first." },
    ],
    related: ["split-pdf", "merge-pdf", "image-to-pdf"],
  },

  "add-pages-to-pdf": {
    title: "Add pages to a PDF: blank, text or images",
    description: "Insert blank pages, pages you write yourself or pictures anywhere in a PDF, and reorder the pages. Free, no account and no watermark.",
    heading: "How to add pages to a PDF",
    steps: [
      { title: "Open your PDF", text: "Press “Choose a PDF” or drop the file on the page. All of its pages appear." },
      { title: "Say where, then add", text: "Under “Where”, choose the start, the end or after a certain page. Then press “Blank page”, “Write a page” or “Pictures”." },
      { title: "Check and save", text: "Drag pages if the order is not right yet. Press “Preview” to look it over and “Download” to save." },
    ],
    features: [
      { title: "Insert a blank page", text: "Useful for notes, or to make a chapter start on the right side when you print on both sides." },
      { title: "Write a page", text: "Type a page with headings, lists, colours, links and pictures. Long text runs on to more pages, and it stays real text in the PDF." },
      { title: "Add pictures as pages", text: "Each picture gets a page of its own and is made as large as fits." },
      { title: "A matching page size", text: "New pages take the size of the page beside them. You can also choose A4 or Letter, upright or landscape." },
      { title: "Reorder and remove pages", text: "Drag pages into another order, reverse them all, or remove those you do not need." },
    ],
    faq: [
      { q: "How do I insert a blank page in the middle of a PDF?", a: "Click the page it should follow, or choose “After page” with its number under “Where”. Then press “Blank page”." },
      { q: "Can I add pages from another PDF?", a: "Yes. Press “Add more PDFs”. Those pages go to the end, and you can drag them to where you want them." },
      { q: "Can I change the text of the pages that are already there?", a: "Not with this tool. It adds, moves and removes whole pages. Use Edit PDF to change the words on a page." },
      { q: "Can I change a written page after I add it?", a: "No. Once added it is a finished page. Remove it and write a new one, so read your text before you press “Add page”." },
      { q: "Does my document go online when I add a page?", a: "No. The new pages are made in your browser and joined to your PDF there. What you write is not sent either." },
      { q: "What happens to bookmarks and forms in my PDF?", a: "The saved file has no bookmark list, and form fields may stop working. Protected files cannot be opened until the password is removed." },
    ],
    related: ["merge-pdf", "edit-pdf", "split-pdf"],
  },

  "extract-images-from-pdf": {
    title: "Extract images from a PDF, free online",
    description: "Save images from a PDF as separate files, one by one or all at once. Finds photos and drawings. Free, no sign up, and no file is uploaded.",
    heading: "How to save images from a PDF",
    steps: [
      { title: "Open the PDF", text: "Press “Choose a PDF” or drop the file on the page. The tool starts looking for pictures by itself." },
      { title: "Pick the pictures", text: "Click a picture to see it large. Use the circle in its corner to select it, or leave all unselected to save every picture." },
      { title: "Choose a format and save", text: "Under “Save as”, keep “Original” or choose PNG or JPEG. Then press “Download” or “Download all”." },
    ],
    features: [
      { title: "Photos as they are stored", text: "Pictures come out of the file itself, not from a screenshot. An ordinary JPEG photo is saved without any change." },
      { title: "Drawings and charts too", text: "Diagrams, charts and logos made of lines are not stored as pictures. The tool looks for them on the page and saves them as sharp PNG files." },
      { title: "One picture or all of them", text: "Save a single picture, a selection or everything. Several pictures come in one zip file." },
      { title: "No doubles, less clutter", text: "A logo that repeats on every page appears once. Nearly invisible pictures such as shadows are hidden, and you can show them." },
      { title: "Page number and size shown", text: "Under each picture you see its page, its format, its width and height, and its file size." },
    ],
    faq: [
      { q: "How do I get a photo out of a PDF in full quality?", a: "Keep “Original” selected under “Save as”. You get the photo at the size stored in the PDF. If it was made smaller when the PDF was created, that detail is gone." },
      { q: "What do I get from a scanned PDF?", a: "Usually one picture for each page, because a scan stores the whole page as a picture. The tool does not cut separate photos out of it." },
      { q: "Why is a drawing missing or cut differently than I expected?", a: "Photos are listed in the file, but drawings have to be recognised on the page. That works for most charts and diagrams, not for every layout." },
      { q: "Can I take images from a protected PDF?", a: "Not if it needs a password to open. Save a copy without the password and use that." },
      { q: "Is the PDF sent to a server to find the images?", a: "No. The search runs in your browser, and the pictures go straight from there to your downloads." },
      { q: "May I use the pictures I extract?", a: "Taking a picture out of a PDF does not change who owns it. Ask the owner before you publish someone else’s work." },
    ],
    related: ["image-to-pdf", "split-pdf", "edit-pdf"],
  },

  "word-to-pdf": {
    title: "Word to PDF: convert DOCX to PDF free",
    description: "Convert DOCX to PDF with tables, pictures and page numbers in place. Free, without sign up or watermark, and your document is not uploaded.",
    heading: "How to convert Word to PDF",
    steps: [
      { title: "Choose your Word files", text: "Press “Choose Word files” and pick one or more .docx files. They are converted straight away." },
      { title: "Look at the result", text: "The PDF opens beside the settings. Change the page size, orientation or margins if you need to, and the tool converts it again." },
      { title: "Download the PDF", text: "Press “Download”. Several documents come together in a zip file." },
    ],
    features: [
      { title: "Keeps the layout", text: "Tables, pictures, columns, headers, footers, footnotes and page numbers are laid out as the document asks." },
      { title: "Text stays text", text: "You can select, copy and search the words in the PDF. Links work, and headings become bookmarks." },
      { title: "Several documents together", text: "Add a group of files and convert them one after another. Each document becomes its own PDF." },
      { title: "Page settings without Word", text: "Switch to A4 or Letter, turn the page or change the margins. “Add page numbers” numbers the pages that have none." },
      { title: "Tells you what is missing", text: "If a picture or a drawing could not be shown, a message above the preview says so." },
    ],
    faq: [
      { q: "Can I convert DOCX to PDF without Microsoft Word?", a: "Yes. The tool reads the .docx file itself, so Word does not have to be installed. It works on a phone too." },
      { q: "Why does my .doc file not work?", a: "The .doc format is from before Word 2007 and is built in another way. Open the file in Word or another word processor, save it as .docx, and convert that." },
      { q: "Will the PDF look exactly like my document?", a: "Often very close, but not always the same. Common fonts such as Calibri and Arial are replaced by free ones with the same letter widths. A less common font may be swapped for a similar one, which can move a line or a page break. Read the preview before you send the file." },
      { q: "What happens to comments and tracked changes?", a: "Comments are left out. Tracked changes appear as if you had accepted them, so added text is shown and deleted text is not." },
      { q: "Is it private enough for a CV or a contract?", a: "The document is opened and converted in your browser, so no copy of it reaches a server. Close the tab and the tool keeps nothing." },
      { q: "Which Word files can I not convert?", a: "Files with a password, old .doc files and damaged files. Pictures in the old Windows formats EMF and WMF may be missing from the PDF." },
    ],
    related: ["edit-pdf", "merge-pdf", "compress-pdf"],
  },
};

export const HOME = {
  title: "PDF Manipulator: free PDF tools, no upload, no sign up",
  description: "Edit, sign, merge, split, compress and convert PDF files in your browser. Free, without an account or a watermark. Your files are not uploaded.",
  heading: "Free PDF tools that keep your files on your device",
  features: [
    { title: "Your files stay with you", text: "Most of what people do with PDFs is private: contracts, bills, school papers. Here your own browser does the work, so the file is not sent to a server." },
    { title: "Free, without an account", text: "Open a tool and choose a file. There is no sign up and no payment." },
    { title: "No watermark", text: "The tools do not put a logo or a line of text on your pages." },
    { title: "See it before you save it", text: "Look at the pages before you download. Your original file is never changed." },
    { title: "On a phone, tablet or computer", text: "The tools run in the browser, so there is no app to install. On a touch screen, press and hold a page to drag it." },
    { title: "Eight tools in one place", text: "Edit, merge, split, compress and add pages to PDFs, turn images or Word files into PDFs, and save the images inside a PDF." },
  ],
  faq: [
    { q: "Can I edit PDF files without uploading them?", a: "Yes, with every tool on this site. The website sends your browser the program, and the program then opens your file on your own device." },
    { q: "Is PDF Manipulator free?", a: "Yes. All eight tools are free, there is no paid version, and you do not need to give an email address." },
    { q: "Do the tools add a watermark?", a: "No. The PDF you download holds your pages and the changes you made, with no mark of ours on them." },
    { q: "Can I use it on my phone?", a: "Yes, in the phone’s own browser. Small screens get the same tools in a different layout. Very large files work better on a computer, because they need more memory." },
    { q: "Does it work without an internet connection?", a: "Do not count on it. Your files stay on your device, but the pages, fonts and parts of the tools load from the web when you need them." },
    { q: "Is there a limit on file size?", a: "Compress PDF takes files of up to 50 MB each. Word to PDF turns away extremely large documents. The other tools set no fixed limit, so it depends on the memory of your device." },
    { q: "Does the site count its visitors?", a: "It counts visits to its pages and how often a tool saves a file. It never sees your files, their names or what is in them. The Privacy page lists everything." },
    { q: "Can it read text in scanned documents?", a: "No. A scanned page is a picture, and the tools do not recognise the words in it. You can still merge, split, compress, sign or draw on a scan." },
  ],
};
