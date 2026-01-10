import { NextResponse } from "next/server";
import puppeteer from "puppeteer";
import path from "path";
import fs from "fs";

export async function POST(req: Request) {
  try {
    console.log("Received request to generate PDF");

    const { html, width, height } = await req.json();

    if (!html) {
      console.error("No HTML content provided");
      return NextResponse.json({ error: "No HTML content provided" }, { status: 400 });
    }

    if (!width || !height) {
      console.error("Width and height not provided");
      return NextResponse.json({ error: "Width and height not provided" }, { status: 400 });
    }

    const pageWidth = `${width * 1.2}px`;
    const pageHeight = `${height * 1.21}px`;

    const uploadDir = "/tmp/uploads";

    try {
      if (!fs.existsSync(uploadDir)) {
        console.log("Creating uploads directory:", uploadDir);
        fs.mkdirSync(uploadDir, { recursive: true });
      }
    } catch (mkdirErr) {
      console.error("Error creating directory:", mkdirErr);
      return NextResponse.json({ error: "Failed to create directory", details: mkdirErr }, { status: 500 });
    }

    const pdfPath = path.join(uploadDir, "download.pdf");
    console.log("PDF will be saved at:", pdfPath);

    const browser = await puppeteer.launch({
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });

    console.log("Puppeteer launched successfully");

    const page = await browser.newPage();
    
    // Create complete HTML document with proper styling
    const fullHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <style>
            * {
              box-sizing: border-box;
              margin: 0;
              padding: 0;
            }
            body {
              font-family: Arial, Helvetica, sans-serif;
              font-size: 16px;
              line-height: 1.6;
              color: #000;
              background: #fff;
              padding: 20px;
            }
            /* Preserve text styling */
            b, strong { font-weight: bold; }
            i, em { font-style: italic; }
            u { text-decoration: underline; }
            s, strike, del { text-decoration: line-through; }
            /* Preserve alignment */
            [style*="text-align: left"] { text-align: left; }
            [style*="text-align: center"] { text-align: center; }
            [style*="text-align: right"] { text-align: right; }
            [style*="text-align: justify"] { text-align: justify; }
            /* Preserve colors */
            [style*="color:"] { /* Keep inline colors */ }
            [style*="background-color:"] { /* Keep inline background colors */ }
          </style>
        </head>
        <body>
          ${html}
        </body>
      </html>
    `;
    
    await page.setContent(fullHtml, { waitUntil: "networkidle0" });
    console.log("HTML content set in Puppeteer");

    await page.pdf({
      path: pdfPath,
      width: pageWidth,
      height: pageHeight,
      scale: 1,
      printBackground: true,
      preferCSSPageSize: false,
    });

    console.log("PDF generation complete");

    await browser.close();
    console.log("Puppeteer closed");

    if (!fs.existsSync(pdfPath)) {
      console.error("PDF generation failed: File does not exist");
      return NextResponse.json({ error: "PDF generation failed" }, { status: 500 });
    }

    console.log("Returning success response");
    return NextResponse.json({ success: true, url: `/api/downloadPdf/download.pdf` });

  } catch (error) {
    console.error("Error generating PDF:", error);
    return NextResponse.json({ error: "Failed to generate PDF", details: error }, { status: 500 });
  }
}
