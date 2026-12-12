import { chromium } from "playwright";
import { marked } from "marked";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const MD_PATH = path.join(REPO_ROOT, "REPORT.md");
const PDF_PATH = path.join(REPO_ROOT, "REPORT.pdf");
const DIAGRAM_PATH = path.join(REPO_ROOT, "docs", "architecture.png");

const md = fs.readFileSync(MD_PATH, "utf-8");

// inline the architecture diagram as a data URL so the PDF doesn't depend on
// a relative file link resolving correctly inside the headless page
const diagramB64 = fs.readFileSync(DIAGRAM_PATH).toString("base64");
const mdWithInlineImage = md.replace(
  "./docs/architecture.png",
  `data:image/png;base64,${diagramB64}`
);

marked.setOptions({ gfm: true, breaks: false });
const bodyHtml = marked.parse(mdWithInlineImage);

const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4; margin: 20mm 18mm 18mm 18mm; }
  * { box-sizing: border-box; }
  .page-break { page-break-before: always; break-before: page; height: 0; }
  html, body {
    margin: 0; padding: 0;
    color: #16161a;
    font-family: "Georgia", "Times New Roman", serif;
    font-size: 10.8pt;
    line-height: 1.55;
  }
  .doc { max-width: 100%; }
  h1 {
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    font-size: 19pt; font-weight: 700; margin: 0 0 2pt 0; letter-spacing: -0.01em;
  }
  h1 + p { margin-top: 0; color: #52514e; font-family: system-ui, -apple-system, sans-serif; font-size: 10pt; }
  h2 {
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    font-size: 13.5pt; font-weight: 700; color: #16161a;
    margin: 22pt 0 8pt 0; padding-bottom: 4pt;
    border-bottom: 1.5pt solid #2a78d6;
  }
  p { margin: 7pt 0; text-align: left; }
  strong { font-weight: 700; }
  em { font-style: italic; }
  ul, ol { margin: 6pt 0; padding-left: 18pt; }
  li { margin: 3pt 0; }
  li > ul, li > ol { margin: 3pt 0; }
  a { color: #1c5cab; text-decoration: none; }
  hr { border: none; border-top: 0.75pt solid #d8d6cf; margin: 14pt 0; }
  code {
    font-family: "Consolas", "SF Mono", Menlo, monospace;
    font-size: 9pt; background: #f1f0ea; padding: 1pt 3pt; border-radius: 3pt;
    color: #184f95;
  }
  pre code { display: block; padding: 8pt; overflow-x: auto; }
  blockquote {
    margin: 8pt 0; padding: 6pt 12pt; border-left: 2.5pt solid #2a78d6;
    background: #f7f8fb; color: #33322e; font-family: system-ui, sans-serif; font-size: 9.8pt;
  }
  blockquote p { margin: 3pt 0; }
  table {
    border-collapse: collapse; width: 100%; margin: 8pt 0;
    font-family: system-ui, -apple-system, sans-serif; font-size: 9.3pt;
  }
  th, td { border: 0.75pt solid #d8d6cf; padding: 5pt 7pt; text-align: left; vertical-align: top; }
  th { background: #eef1f6; font-weight: 700; }
  tr:nth-child(even) td { background: #fbfbf9; }
  img { max-width: 100%; height: auto; margin: 6pt 0; border: 0.75pt solid #e1e0d9; border-radius: 4pt; }
  .meta { font-family: system-ui, -apple-system, sans-serif; font-size: 9.5pt; color: #52514e; margin: 10pt 0 14pt 0; }
  .meta strong { color: #16161a; }
  h2 { break-inside: avoid; }
</style>
</head>
<body>
  <div class="doc">${bodyHtml}</div>
</body>
</html>`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "networkidle" });
await page.pdf({
  path: PDF_PATH,
  format: "A4",
  printBackground: true,
  margin: { top: "20mm", bottom: "18mm", left: "18mm", right: "18mm" },
  displayHeaderFooter: true,
  headerTemplate: "<div></div>",
  footerTemplate: `<div style="font-size:8pt; font-family: system-ui, sans-serif; color:#898781; width:100%; text-align:center; padding-top:2mm;">
    <span class="pageNumber"></span> / <span class="totalPages"></span>
  </div>`,
});
await browser.close();
console.log("Wrote", PDF_PATH);
