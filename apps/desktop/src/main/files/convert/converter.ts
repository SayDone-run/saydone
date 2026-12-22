import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import * as XLSX from "xlsx";
import mammoth from "mammoth";
import { XMLBuilder, XMLParser } from "fast-xml-parser";
import { readDocument } from "../documentReaders";
import { createDocument } from "../documentWriters";
import { convertImageFile, IMAGE_EXTENSIONS, imagesToPdf, pdfToImages } from "./imageAndPdfOps";
import { convertWithLibreOffice, findLibreOfficeBinary } from "./libreoffice";
import { htmlToPlainText, readExtendedDocument } from "./officeFormats";
import { inspectOoxmlFeatures } from "./ooxmlInspector";
import { decryptOfficeBufferIfNeeded } from "./passwordGuard";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { marked } = require("marked") as { marked: { parse: (md: string) => string } };

const DOC_EXTS = new Set([".docx", ".docm", ".dotx", ".doc", ".odt", ".rtf", ".txt", ".md", ".markdown", ".html", ".htm", ".pdf"]);
const SHEET_EXTS = new Set([".xlsx", ".xlsm", ".xlsb", ".xltx", ".xls", ".ods", ".csv", ".tsv", ".json", ".xml"]);
const PRES_EXTS = new Set([".pptx", ".pptm", ".ppsx", ".ppt", ".odp"]);

export interface ConvertFileOptions {
  sourcePath: string;
  destinationPath: string;
  sheet?: string;
  quality?: number;
  password?: string;
  signal?: AbortSignal;
  platform?: NodeJS.Platform;
}

export interface ConvertFileResult {
  converted: true;
  source: string;
  destination: string;
  fromFormat: string;
  toFormat: string;
  engine: string;
  originalBytes: number;
  resultBytes: number;
  losses: string[];
  outputs?: string[];
}

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error("Aborted");
    err.name = "AbortError";
    throw err;
  }
}

function htmlToSimpleMarkdown(html: string): string {
  return html
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "# $1\n\n")
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "## $1\n\n")
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "### $1\n\n")
    .replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**")
    .replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "- $1\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function wrapHtmlDocument(bodyHtml: string, title: string): string {
  return (
    '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n<title>' +
    title.replace(/</g, "&lt;") +
    "</title>\n</head>\n<body>\n" +
    bodyHtml +
    "\n</body>\n</html>\n"
  );
}

/**
 * Loads any tabular/data file (.xlsx, .xlsm, .xlsb, .xltx, .xls, .ods, .csv, .tsv, .json, .xml)
 * into a SheetJS Workbook without requiring LibreOffice.
 */
async function loadTabularToWorkbook(
  sourcePath: string,
  srcExt: string,
  password?: string,
): Promise<{ wb: XLSX.WorkBook; hadMacros: boolean }> {
  const rawBuf = await fs.readFile(sourcePath);
  let hadMacros = false;

  if (srcExt === ".json") {
    const parsed = JSON.parse(rawBuf.toString("utf8").replace(/^\uFEFF/, ""));
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
    return { wb, hadMacros: false };
  }

  if (srcExt === ".xml") {
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });
    const parsed = parser.parse(rawBuf.toString("utf8").replace(/^\uFEFF/, ""));
    // Find first array of row objects inside XML, or wrap root
    const findRows = (obj: unknown): Array<Record<string, unknown>> => {
      if (Array.isArray(obj) && obj.length > 0 && typeof obj[0] === "object" && obj[0] !== null) {
        return obj as Array<Record<string, unknown>>;
      }
      if (obj && typeof obj === "object") {
        for (const v of Object.values(obj as Record<string, unknown>)) {
          const found = findRows(v);
          if (found.length > 0) return found;
        }
      }
      return [];
    };
    const foundRows = findRows(parsed);
    const ws = XLSX.utils.json_to_sheet(foundRows.length > 0 ? foundRows : [parsed]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
    return { wb, hadMacros: false };
  }

  if (srcExt === ".tsv") {
    const text = rawBuf.toString("utf8").replace(/^\uFEFF/, "");
    const aoa = text
      .split(/\r?\n/)
      .filter((l) => l.length > 0)
      .map((l) => l.split("\t"));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
    return { wb, hadMacros: false };
  }

  let buf: Buffer = rawBuf;
  if (srcExt === ".xlsx" || srcExt === ".xlsm" || srcExt === ".xltx" || srcExt === ".xlsb") {
    const dec = await decryptOfficeBufferIfNeeded(rawBuf, sourcePath, password);
    buf = dec.buffer;
    const report = await inspectOoxmlFeatures(buf);
    hadMacros = report.hasMacros;
  }

  const wb = XLSX.read(buf, { type: "buffer", cellFormula: true, cellDates: true });
  return { wb, hadMacros };
}

async function convertTabular(
  options: ConvertFileOptions,
  srcExt: string,
  dstExt: string,
  originalBytes: number,
): Promise<ConvertFileResult> {
  checkAborted(options.signal);
  const losses: string[] = [];

  if (dstExt === ".pdf") {
    await convertWithLibreOffice({
      sourcePath: options.sourcePath,
      targetFormat: "pdf",
      destinationPath: options.destinationPath,
      signal: options.signal,
      platform: options.platform,
    });
    const outStat = await fs.stat(options.destinationPath);
    losses.push("PDF output is static; spreadsheet formulas are rendered as values.");
    return {
      converted: true,
      source: options.sourcePath,
      destination: options.destinationPath,
      fromFormat: srcExt.slice(1),
      toFormat: "pdf",
      engine: "libreoffice-headless",
      originalBytes,
      resultBytes: outStat.size,
      losses,
    };
  }

  const { wb, hadMacros } = await loadTabularToWorkbook(options.sourcePath, srcExt, options.password);
  if (hadMacros && dstExt !== ".xlsm") {
    losses.push("VBA macros from the source workbook are not included in " + dstExt + " output (macros are never executed).");
  }

  const sheetName =
    options.sheet && wb.SheetNames.includes(options.sheet)
      ? options.sheet
      : wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];

  await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });

  if (dstExt === ".xlsx" || dstExt === ".ods" || dstExt === ".xls") {
    const bookType = dstExt === ".ods" ? "ods" : dstExt === ".xls" ? "biff8" : "xlsx";
    const outBuf = XLSX.write(wb, { type: "buffer", bookType }) as Buffer;
    await fs.writeFile(options.destinationPath, outBuf);
    if (srcExt === ".xls" || srcExt === ".ods" || dstExt === ".xls" || dstExt === ".ods") {
      losses.push("Cell data and formulas are preserved; complex charts or advanced formatting may simplify.");
    }
    return {
      converted: true,
      source: options.sourcePath,
      destination: options.destinationPath,
      fromFormat: srcExt.slice(1),
      toFormat: dstExt.slice(1),
      engine: "sheetjs",
      originalBytes,
      resultBytes: outBuf.length,
      losses,
    };
  }

  if (wb.SheetNames.length > 1) {
    losses.push('Only worksheet "' + sheetName + '" was exported (' + wb.SheetNames.length + " sheets in source).");
  }
  losses.push(dstExt.slice(1).toUpperCase() + " stores values only; formulas and cell styling are not preserved.");

  if (dstExt === ".csv" || dstExt === ".tsv") {
    const text = XLSX.utils.sheet_to_csv(ws, { FS: dstExt === ".tsv" ? "\t" : "," });
    await fs.writeFile(options.destinationPath, text, "utf8");
    const stat = await fs.stat(options.destinationPath);
    return {
      converted: true,
      source: options.sourcePath,
      destination: options.destinationPath,
      fromFormat: srcExt.slice(1),
      toFormat: dstExt.slice(1),
      engine: "sheetjs",
      originalBytes,
      resultBytes: stat.size,
      losses,
    };
  }

  if (dstExt === ".json") {
    const rows = XLSX.utils.sheet_to_json(ws, { defval: null });
    const outText = JSON.stringify(rows, null, 2) + "\n";
    await fs.writeFile(options.destinationPath, outText, "utf8");
    const stat = await fs.stat(options.destinationPath);
    return {
      converted: true,
      source: options.sourcePath,
      destination: options.destinationPath,
      fromFormat: srcExt.slice(1),
      toFormat: "json",
      engine: "sheetjs",
      originalBytes,
      resultBytes: stat.size,
      losses,
    };
  }

  if (dstExt === ".xml") {
    const rows = XLSX.utils.sheet_to_json(ws, { defval: "" });
    const builder = new XMLBuilder({ format: true, ignoreAttributes: false });
    const xmlStr = '<?xml version="1.0" encoding="UTF-8"?>\n' + builder.build({ workbook: { sheet: sheetName, row: rows } });
    await fs.writeFile(options.destinationPath, xmlStr, "utf8");
    const stat = await fs.stat(options.destinationPath);
    return {
      converted: true,
      source: options.sourcePath,
      destination: options.destinationPath,
      fromFormat: srcExt.slice(1),
      toFormat: "xml",
      engine: "fast-xml-parser",
      originalBytes,
      resultBytes: stat.size,
      losses,
    };
  }

  throw new Error(
    "Cannot convert " +
      srcExt +
      " to " +
      dstExt +
      ". Supported targets for spreadsheets/data: .xlsx, .xls, .ods, .csv, .tsv, .json, .xml, .pdf.",
  );
}

async function convertPresentation(
  options: ConvertFileOptions,
  srcExt: string,
  dstExt: string,
  originalBytes: number,
): Promise<ConvertFileResult> {
  checkAborted(options.signal);
  const losses: string[] = [];

  if (dstExt === ".txt" && (srcExt === ".pptx" || srcExt === ".pptm" || srcExt === ".ppsx" || srcExt === ".odp")) {
    const res = await readExtendedDocument(options.sourcePath, { password: options.password, signal: options.signal });
    await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
    await fs.writeFile(options.destinationPath, res.text, "utf8");
    const stat = await fs.stat(options.destinationPath);
    losses.push("Plain text export extracts slide text and notes only; layout and visuals are omitted.");
    return {
      converted: true,
      source: options.sourcePath,
      destination: options.destinationPath,
      fromFormat: srcExt.slice(1),
      toFormat: "txt",
      engine: "ooxml-text",
      originalBytes,
      resultBytes: stat.size,
      losses,
    };
  }

  if (dstExt === ".pdf" || dstExt === ".pptx") {
    await convertWithLibreOffice({
      sourcePath: options.sourcePath,
      targetFormat: dstExt.slice(1),
      destinationPath: options.destinationPath,
      signal: options.signal,
      platform: options.platform,
    });
    const stat = await fs.stat(options.destinationPath);
    if (srcExt === ".pptm") {
      losses.push("VBA macros are not included in " + dstExt + " output.");
    }
    return {
      converted: true,
      source: options.sourcePath,
      destination: options.destinationPath,
      fromFormat: srcExt.slice(1),
      toFormat: dstExt.slice(1),
      engine: "libreoffice-headless",
      originalBytes,
      resultBytes: stat.size,
      losses,
    };
  }

  if (dstExt === ".png" || dstExt === ".jpg" || dstExt === ".jpeg" || dstExt === ".webp") {
    const tmpPdf = path.join(os.tmpdir(), "saydone-pres-" + Date.now() + ".pdf");
    try {
      await convertWithLibreOffice({
        sourcePath: options.sourcePath,
        targetFormat: "pdf",
        destinationPath: tmpPdf,
        signal: options.signal,
        platform: options.platform,
      });
      const outDir = path.dirname(options.destinationPath);
      const rendered = await pdfToImages({
        sourcePath: tmpPdf,
        outputDir: outDir,
        format: dstExt === ".jpeg" ? "jpg" : (dstExt.slice(1) as "png" | "jpg" | "webp"),
        signal: options.signal,
      });
      const firstStat = rendered.files[0] ? await fs.stat(rendered.files[0]) : { size: 0 };
      losses.push("Slides were rendered to static images (animations and speaker notes are not included).");
      return {
        converted: true,
        source: options.sourcePath,
        destination: rendered.files[0] ?? options.destinationPath,
        outputs: rendered.files,
        fromFormat: srcExt.slice(1),
        toFormat: dstExt.slice(1),
        engine: "libreoffice+pdfjs",
        originalBytes,
        resultBytes: firstStat.size,
        losses,
      };
    } finally {
      await fs.rm(tmpPdf, { force: true }).catch(() => {});
    }
  }

  throw new Error(
    "Cannot convert presentation " +
      srcExt +
      " to " +
      dstExt +
      ". Supported targets for presentations (.pptx/.pptm/.ppsx/.ppt/.odp): .pdf, .png, .jpg, .webp, .pptx, .txt.",
  );
}

async function convertDocumentFormat(
  options: ConvertFileOptions,
  srcExt: string,
  dstExt: string,
  originalBytes: number,
): Promise<ConvertFileResult> {
  checkAborted(options.signal);
  const losses: string[] = [];

  if (srcExt === ".docm" && dstExt !== ".docm") {
    losses.push("VBA macros from the .docm source are not included in " + dstExt + " output (macros are never executed).");
  }

  // PDF -> images
  if (srcExt === ".pdf" && (dstExt === ".png" || dstExt === ".jpg" || dstExt === ".jpeg" || dstExt === ".webp")) {
    const rendered = await pdfToImages({
      sourcePath: options.sourcePath,
      outputDir: path.dirname(options.destinationPath),
      format: dstExt === ".jpeg" ? "jpg" : (dstExt.slice(1) as "png" | "jpg" | "webp"),
      password: options.password,
      signal: options.signal,
    });
    const firstStat = rendered.files[0] ? await fs.stat(rendered.files[0]) : { size: 0 };
    return {
      converted: true,
      source: options.sourcePath,
      destination: rendered.files[0] ?? options.destinationPath,
      outputs: rendered.files,
      fromFormat: "pdf",
      toFormat: dstExt.slice(1),
      engine: "pdfjs+sharp",
      originalBytes,
      resultBytes: firstStat.size,
      losses: ["Pages were rasterized to static images."],
    };
  }

  // PDF -> txt / md / html / docx
  if (srcExt === ".pdf") {
    const readRes = await readDocument(options.sourcePath, { offset: 0, maxChars: 200000, password: options.password } as Parameters<typeof readDocument>[1]);
    const text = readRes.content;
    losses.push("Converting PDF to " + dstExt.slice(1).toUpperCase() + " extracts selectable text only; complex multi-column layout, exact fonts, and images may be lost.");

    await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
    if (dstExt === ".txt" || dstExt === ".md" || dstExt === ".markdown") {
      await fs.writeFile(options.destinationPath, text, "utf8");
    } else if (dstExt === ".html" || dstExt === ".htm") {
      const paras = text.split(/\n{2,}/).map((p) => "<p>" + p.replace(/</g, "&lt;").replace(/\n/g, "<br>") + "</p>").join("\n");
      await fs.writeFile(options.destinationPath, wrapHtmlDocument(paras, path.basename(options.sourcePath)), "utf8");
    } else if (dstExt === ".docx") {
      await createDocument(options.destinationPath, {
        path: options.destinationPath,
        paragraphs: text.split(/\r?\n/),
      });
    } else {
      throw new Error(
        "Cannot convert .pdf to " + dstExt + ". Supported targets from .pdf: .txt, .md, .html, .docx, .png, .jpg, .webp.",
      );
    }
    const stat = await fs.stat(options.destinationPath);
    return {
      converted: true,
      source: options.sourcePath,
      destination: options.destinationPath,
      fromFormat: "pdf",
      toFormat: dstExt.slice(1),
      engine: "pdf-parse",
      originalBytes,
      resultBytes: stat.size,
      losses,
    };
  }

  // Direct pure-JS conversions: md <-> html <-> txt
  if ((srcExt === ".md" || srcExt === ".markdown") && (dstExt === ".html" || dstExt === ".htm")) {
    const md = await fs.readFile(options.sourcePath, "utf8");
    const html = wrapHtmlDocument(marked.parse(md), path.basename(options.sourcePath, srcExt));
    await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
    await fs.writeFile(options.destinationPath, html, "utf8");
    const stat = await fs.stat(options.destinationPath);
    return { converted: true, source: options.sourcePath, destination: options.destinationPath, fromFormat: "md", toFormat: "html", engine: "marked", originalBytes, resultBytes: stat.size, losses };
  }

  if ((srcExt === ".html" || srcExt === ".htm") && (dstExt === ".md" || dstExt === ".markdown" || dstExt === ".txt")) {
    const html = await fs.readFile(options.sourcePath, "utf8");
    const out = dstExt === ".txt" ? htmlToPlainText(html) : htmlToSimpleMarkdown(html);
    await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
    await fs.writeFile(options.destinationPath, out, "utf8");
    const stat = await fs.stat(options.destinationPath);
    losses.push("CSS styling and scripts are not preserved in " + dstExt.slice(1).toUpperCase() + ".");
    return { converted: true, source: options.sourcePath, destination: options.destinationPath, fromFormat: "html", toFormat: dstExt.slice(1), engine: "html-text", originalBytes, resultBytes: stat.size, losses };
  }

  // Direct mammoth conversion: docx/docm/dotx -> html / md / txt
  if ((srcExt === ".docx" || srcExt === ".docm" || srcExt === ".dotx") && (dstExt === ".html" || dstExt === ".htm" || dstExt === ".md" || dstExt === ".markdown" || dstExt === ".txt")) {
    const rawBuf = await fs.readFile(options.sourcePath);
    const { buffer } = await decryptOfficeBufferIfNeeded(rawBuf, options.sourcePath, options.password);
    await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
    if (dstExt === ".txt") {
      const res = await mammoth.extractRawText({ buffer });
      await fs.writeFile(options.destinationPath, res.value, "utf8");
      losses.push("Plain text drops Word formatting, tables layout, and images.");
    } else {
      const res = await mammoth.convertToHtml({ buffer });
      const out = dstExt === ".md" || dstExt === ".markdown" ? htmlToSimpleMarkdown(res.value) : wrapHtmlDocument(res.value, path.basename(options.sourcePath, srcExt));
      await fs.writeFile(options.destinationPath, out, "utf8");
      losses.push("Semantic text and headings are kept; complex Word page layout and margins may differ.");
    }
    const stat = await fs.stat(options.destinationPath);
    return { converted: true, source: options.sourcePath, destination: options.destinationPath, fromFormat: srcExt.slice(1), toFormat: dstExt.slice(1), engine: "mammoth", originalBytes, resultBytes: stat.size, losses };
  }

  // txt / md -> docx / pdf (bundled without LibreOffice)
  if ((srcExt === ".txt" || srcExt === ".md" || srcExt === ".markdown") && (dstExt === ".docx" || dstExt === ".pdf")) {
    const content = await fs.readFile(options.sourcePath, "utf8");
    await createDocument(options.destinationPath, { path: options.destinationPath, content });
    const stat = await fs.stat(options.destinationPath);
    return { converted: true, source: options.sourcePath, destination: options.destinationPath, fromFormat: srcExt.slice(1), toFormat: dstExt.slice(1), engine: dstExt === ".docx" ? "docx" : "pdfkit", originalBytes, resultBytes: stat.size, losses };
  }

  // High-fidelity Office / ODT / RTF / HTML conversions via LibreOffice headless when installed
  const loTargets = new Set([".pdf", ".docx", ".odt", ".rtf", ".html", ".htm", ".txt"]);
  if (loTargets.has(dstExt) && findLibreOfficeBinary(options.platform)) {
    await convertWithLibreOffice({
      sourcePath: options.sourcePath,
      targetFormat: dstExt === ".htm" ? "html" : dstExt.slice(1),
      destinationPath: options.destinationPath,
      signal: options.signal,
      platform: options.platform,
    });
    const stat = await fs.stat(options.destinationPath);
    return {
      converted: true,
      source: options.sourcePath,
      destination: options.destinationPath,
      fromFormat: srcExt.slice(1),
      toFormat: dstExt.slice(1),
      engine: "libreoffice-headless",
      originalBytes,
      resultBytes: stat.size,
      losses,
    };
  }

  // Fallback without LibreOffice: extract text from doc/odt/rtf/html and write txt/md/docx/pdf with explicit layout-loss note
  if ((srcExt === ".doc" || srcExt === ".odt" || srcExt === ".rtf" || srcExt === ".html" || srcExt === ".htm") && (dstExt === ".txt" || dstExt === ".md" || dstExt === ".docx" || dstExt === ".pdf")) {
    const readRes = await readExtendedDocument(options.sourcePath, { password: options.password, signal: options.signal });
    await createDocument(options.destinationPath, { path: options.destinationPath, content: readRes.text });
    const stat = await fs.stat(options.destinationPath);
    losses.push("LibreOffice is not installed, so SayDone used its built-in text extractor; text is preserved but original page layout and styling were simplified.");
    return {
      converted: true,
      source: options.sourcePath,
      destination: options.destinationPath,
      fromFormat: srcExt.slice(1),
      toFormat: dstExt.slice(1),
      engine: "bundled-text-fallback",
      originalBytes,
      resultBytes: stat.size,
      losses,
    };
  }

  throw new Error(
    "Cannot convert " +
      srcExt +
      " to " +
      dstExt +
      (findLibreOfficeBinary(options.platform)
        ? ". Supported document targets: .pdf, .docx, .odt, .rtf, .html, .md, .txt."
        : " without LibreOffice installed. Install free LibreOffice for full Office/ODT/RTF/PDF conversion, or convert to .txt/.md/.docx/.pdf."),
  );
}

/**
 * Universal file converter routing across documents, spreadsheets/data, presentations, and images.
 */
export async function convertFile(options: ConvertFileOptions): Promise<ConvertFileResult> {
  checkAborted(options.signal);
  const srcStat = await fs.stat(options.sourcePath);
  if (!srcStat.isFile()) {
    throw new Error("Source path is not a file: " + options.sourcePath);
  }
  if (path.resolve(options.sourcePath) === path.resolve(options.destinationPath)) {
    throw new Error("Destination path must be a new file different from the source path.");
  }

  const srcExt = path.extname(options.sourcePath).toLowerCase();
  const dstExt = path.extname(options.destinationPath).toLowerCase();

  // Image -> Image or Image -> PDF
  if (IMAGE_EXTENSIONS.has(srcExt)) {
    if (dstExt === ".pdf") {
      const res = await imagesToPdf({
        imagePaths: [options.sourcePath],
        destinationPath: options.destinationPath,
        signal: options.signal,
      });
      return {
        converted: true,
        source: options.sourcePath,
        destination: options.destinationPath,
        fromFormat: srcExt.slice(1),
        toFormat: "pdf",
        engine: "pdf-lib+sharp",
        originalBytes: srcStat.size,
        resultBytes: res.resultBytes,
        losses: [],
      };
    }
    if (IMAGE_EXTENSIONS.has(dstExt)) {
      const res = await convertImageFile(options.sourcePath, options.destinationPath, {
        quality: options.quality,
        signal: options.signal,
      });
      return {
        converted: true,
        source: options.sourcePath,
        destination: options.destinationPath,
        fromFormat: srcExt.slice(1),
        toFormat: dstExt.slice(1),
        engine: dstExt === ".bmp" || srcExt === ".bmp" ? "sharp+bmp-js" : "sharp",
        originalBytes: res.originalBytes,
        resultBytes: res.resultBytes,
        losses: res.losses,
      };
    }
    throw new Error(
      "Cannot convert image " +
        srcExt +
        " to " +
        dstExt +
        ". Supported targets for images: .png, .jpg, .webp, .tiff, .bmp, .gif, .avif, .heic, .pdf (or use fs_ocr to extract text from a scan/photo).",
    );
  }

  // Spreadsheets & Data
  if (SHEET_EXTS.has(srcExt)) {
    return convertTabular(options, srcExt, dstExt, srcStat.size);
  }

  // Presentations
  if (PRES_EXTS.has(srcExt)) {
    return convertPresentation(options, srcExt, dstExt, srcStat.size);
  }

  // Documents
  if (DOC_EXTS.has(srcExt)) {
    return convertDocumentFormat(options, srcExt, dstExt, srcStat.size);
  }

  throw new Error(
    'Conversion from "' +
      (srcExt || "(no extension)") +
      '" to "' +
      (dstExt || "(no extension)") +
      '" is not supported. Supported families: documents (docx/doc/odt/rtf/txt/md/html/pdf), spreadsheets/data (xlsx/xls/ods/csv/tsv/json/xml), presentations (pptx/ppt/odp -> pdf/images), images (png/jpg/webp/tiff/bmp/gif/svg/heic/avif -> images/pdf).',
  );
}
