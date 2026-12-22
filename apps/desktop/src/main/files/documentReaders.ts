import fs from "node:fs/promises";
import path from "node:path";
import mammoth from "mammoth";
import JSZip from "jszip";
import ExcelJS from "exceljs";
import { PDFParse } from "pdf-parse";
import { parseCsv } from "./csvUtils";
import { decryptOfficeBufferIfNeeded } from "./convert/passwordGuard";
import { IMAGE_EXTENSIONS } from "./convert/imageAndPdfOps";
import { runLocalOcr, type OcrResult } from "./convert/ocrEngine";
import { getExtendedReadFormat, getHonestGapMessage, readExtendedDocument, type ExtendedReadFormat } from "./convert/officeFormats";

export type SupportedReadFormat = "image" | "txt" | "md" | "csv" | "json" | "docx" | "xlsx" | "pdf" | ExtendedReadFormat;

export interface ReadDocumentOptions {
  offset?: number;
  maxChars?: number;
  sheet?: string;
  startPage?: number;
  endPage?: number;
  password?: string;
  extractAttachmentsDir?: string;
  signal?: AbortSignal;
  /** Languages of a scan or photo, such as "eng+rus". */
  languages?: string | string[];
  /** False: only text that is already there, without reading pictures. */
  readPictures?: boolean;
}

export interface ReadDocumentResult {
  path: string;
  name: string;
  format: SupportedReadFormat;
  totalChars: number;
  offset: number;
  returnedChars: number;
  hasMore: boolean;
  nextOffset: number | null;
  content: string;
  pageCount?: number;
  sheets?: string[];
  activeSheet?: string;
  slideCount?: number;
  attachments?: Array<{ filename: string; contentType?: string; size?: number; savedPath?: string }>;
  warnings?: string[];
  /** Set when the text was read from a picture, so letters and digits may be wrong. */
  readFromPicture?: { pages: number[]; confidence: number; languages: string; doubtful: string[] };
}

const MAX_READ_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
const DEFAULT_MAX_CHARS = 8000;
const HARD_MAX_CHARS = 24000;

const SUPPORTED_EXT_MAP: Record<string, SupportedReadFormat> = {
  ".txt": "txt",
  ".log": "txt",
  ".md": "md",
  ".markdown": "md",
  ".csv": "csv",
  ".json": "json",
  ".docx": "docx",
  ".xlsx": "xlsx",
  ".pdf": "pdf",
};

export function getSupportedReadFormat(filePath: string): SupportedReadFormat | null {
  const ext = path.extname(filePath).toLowerCase();
  return SUPPORTED_EXT_MAP[ext] ?? getExtendedReadFormat(filePath) ?? (IMAGE_EXTENSIONS.has(ext) ? "image" : null);
}

/**
 * OLE2 Compound File Binary magic bytes (D0 CF 11 E0 A1 B1 1A E1).
 * Password-protected OOXML (.docx / .xlsx) files are wrapped in an encrypted OLE2 container.
 */
export function isOle2EncryptedContainer(buf: Buffer): boolean {
  return (
    buf.length >= 8 &&
    buf[0] === 0xd0 &&
    buf[1] === 0xcf &&
    buf[2] === 0x11 &&
    buf[3] === 0xe0 &&
    buf[4] === 0xa1 &&
    buf[5] === 0xb1 &&
    buf[6] === 0x1a &&
    buf[7] === 0xe1
  );
}

function isZipHeader(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05);
}

function sliceChunk(
  fullText: string,
  offsetRaw?: number,
  maxCharsRaw?: number,
): { content: string; offset: number; returnedChars: number; totalChars: number; hasMore: boolean; nextOffset: number | null } {
  const totalChars = fullText.length;
  const offset = Math.max(0, Math.min(totalChars, Math.floor(Number(offsetRaw ?? 0) || 0)));
  const maxChars = Math.max(200, Math.min(HARD_MAX_CHARS, Math.floor(Number(maxCharsRaw ?? DEFAULT_MAX_CHARS) || DEFAULT_MAX_CHARS)));
  const content = fullText.slice(offset, offset + maxChars);
  const nextPos = offset + content.length;
  const hasMore = nextPos < totalChars;
  return {
    content,
    offset,
    returnedChars: content.length,
    totalChars,
    hasMore,
    nextOffset: hasMore ? nextPos : null,
  };
}

function formatExcelCellValue(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return String(val);
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (typeof val === "object") {
    if ("formula" in val) {
      const res = val.result !== undefined && val.result !== null ? String(val.result) : "";
      return res ? `${res} [=${val.formula}]` : `[=${val.formula}]`;
    }
    if ("sharedFormula" in val) {
      const res = val.result !== undefined && val.result !== null ? String(val.result) : "";
      return res || "[shared formula]";
    }
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text ?? "").join("");
    }
    if ("text" in val && typeof val.text === "string") {
      return val.text;
    }
    if ("error" in val) {
      return String(val.error);
    }
  }
  return String(val);
}

function colLetter(colNum: number): string {
  let n = colNum;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

async function readDocxFullText(buf: Buffer, filePath: string, password?: string): Promise<{ text: string; warnings: string[] }> {
  if (isOle2EncryptedContainer(buf)) {
    if (!password) {
      throw new Error(
        `Encrypted or password-protected DOCX file: ${path.basename(filePath)}. Supply the password for this file to open it (SayDone never cracks passwords).`,
      );
    }
    const dec = await decryptOfficeBufferIfNeeded(buf, filePath, password);
    buf = dec.buffer;
  }
  if (!isZipHeader(buf)) {
    throw new Error(
      `Damaged or invalid DOCX file: ${path.basename(filePath)} (not a valid OOXML archive).`,
    );
  }
  try {
    const zip = await JSZip.loadAsync(buf);
    if (!zip.file("word/document.xml")) {
      throw new Error(`Damaged DOCX file: ${path.basename(filePath)} is missing word/document.xml.`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("Damaged DOCX")) throw err;
    throw new Error(`Damaged or unreadable DOCX file: ${path.basename(filePath)}.`);
  }

  try {
    const res = await mammoth.extractRawText({ buffer: buf });
    const warnings = (res.messages ?? [])
      .filter((m) => m.type === "warning" || m.type === "error")
      .map((m) => m.message)
      .slice(0, 5);
    return { text: res.value ?? "", warnings };
  } catch (err) {
    throw new Error(
      `Could not read DOCX file ${path.basename(filePath)}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

async function readXlsxFullText(
  buf: Buffer,
  filePath: string,
  requestedSheet?: string,
  password?: string,
): Promise<{ text: string; sheets: string[]; activeSheet: string }> {
  if (isOle2EncryptedContainer(buf)) {
    if (!password) {
      throw new Error(
        `Encrypted or password-protected XLSX file: ${path.basename(filePath)}. Supply the password for this file to open it (SayDone never cracks passwords).`,
      );
    }
    const dec = await decryptOfficeBufferIfNeeded(buf, filePath, password);
    buf = dec.buffer;
  }
  if (!isZipHeader(buf)) {
    throw new Error(
      `Damaged or invalid XLSX file: ${path.basename(filePath)} (not a valid OOXML archive).`,
    );
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buf as unknown as ArrayBuffer);
  } catch (err) {
    throw new Error(
      `Damaged or unreadable XLSX file ${path.basename(filePath)}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const sheets = workbook.worksheets.map((ws) => ws.name);
  if (sheets.length === 0) {
    throw new Error(`XLSX file ${path.basename(filePath)} contains no worksheets.`);
  }

  const targetSheets = requestedSheet
    ? workbook.worksheets.filter((ws) => ws.name.toLowerCase() === requestedSheet.toLowerCase())
    : workbook.worksheets;

  if (targetSheets.length === 0) {
    throw new Error(
      `Worksheet "${requestedSheet}" not found in ${path.basename(filePath)}. Available sheets: ${sheets.join(", ")}`,
    );
  }

  const blocks: string[] = [];
  for (const ws of targetSheets) {
    const lines: string[] = [`=== Sheet: ${ws.name} (rows: ${ws.rowCount}, cols: ${ws.columnCount}) ===`];
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        const ref = `${colLetter(colNumber)}${rowNumber}`;
        const formatted = formatExcelCellValue(cell.value);
        if (formatted !== "") {
          cells.push(`${ref}=${formatted}`);
        }
      });
      if (cells.length > 0) {
        lines.push(`Row ${rowNumber}: ${cells.join(" | ")}`);
      }
    });
    blocks.push(lines.join("\n"));
  }

  return {
    text: blocks.join("\n\n"),
    sheets,
    activeSheet: targetSheets[0].name,
  };
}

async function readPdfFullText(
  buf: Buffer,
  filePath: string,
  startPage?: number,
  endPage?: number,
  password?: string,
): Promise<{ text: string; pageCount: number; pages: Array<{ num: number; text: string }> }> {
  if (buf.length < 5 || buf.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error(
      `Damaged or invalid PDF file: ${path.basename(filePath)} (missing %PDF- header).`,
    );
  }

  const parser = new PDFParse({ data: buf, ...(password ? { password } : {}) });
  try {
    const parseParams: Record<string, unknown> = {};
    if (typeof startPage === "number" && startPage >= 1) {
      parseParams.first = Math.floor(startPage);
    }
    if (typeof endPage === "number" && endPage >= 1) {
      parseParams.last = Math.floor(endPage);
    }

    const result = await parser.getText(Object.keys(parseParams).length > 0 ? parseParams : undefined);
    const pageCount = result.total ?? result.pages?.length ?? 0;
    const rawText = (result.text ?? "").trim();

    return { text: rawText, pageCount, pages: result.pages ?? [] };
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    const msg = err instanceof Error ? err.message : String(err);

    if (name === "PasswordException" || /password|encrypted/i.test(msg)) {
      throw new Error(
        `Encrypted or password-protected PDF: ${path.basename(filePath)}. Decrypt the PDF before reading.`,
      );
    }
    if (name === "InvalidPDFException" || name === "FormatError" || /invalid pdf|corrupt|damaged/i.test(msg)) {
      throw new Error(`Damaged or invalid PDF file: ${path.basename(filePath)} (${msg}).`);
    }
    throw new Error(`Could not read PDF file ${path.basename(filePath)}: ${msg}`);
  } finally {
    await parser.destroy().catch(() => {});
  }
}

const scansRead = new Map<string, Promise<OcrResult>>();

/** A long scan is asked for in parts; its pages are read only once. */
function readScan(file: string, changed: number, options?: ReadDocumentOptions, pages?: number[]): Promise<OcrResult> {
  const key = JSON.stringify([file, changed, options?.languages ?? "", pages ?? ""]);
  const known = scansRead.get(key);
  if (known) return known;
  const reading = runLocalOcr({ sourcePath: file, languages: options?.languages, pages, password: options?.password, signal: options?.signal });
  scansRead.set(key, reading);
  reading.catch(() => scansRead.delete(key));
  if (scansRead.size > 10) scansRead.delete(scansRead.keys().next().value!);
  return reading;
}

function pictureNotes(ocr: OcrResult): Pick<ReadDocumentResult, "readFromPicture" | "warnings"> {
  return {
    readFromPicture: { pages: ocr.pages.map((p) => p.page), confidence: ocr.confidence, languages: ocr.languages, doubtful: ocr.lowConfidenceWords },
    warnings: [
      "This text was read from a picture. Check sums, dates and account numbers against each other, and tell the user which ones are doubtful.",
      ...(ocr.lowConfidence ? [`Read badly (${ocr.confidence}%). If the document is in another language than ${ocr.languages}, read it again with the right languages; otherwise say that it is unclear, do not guess.`] : []),
    ],
  };
}

export async function readDocument(
  resolvedPath: string,
  options?: ReadDocumentOptions,
): Promise<ReadDocumentResult> {
  const format = getSupportedReadFormat(resolvedPath);
  if (!format) {
    const ext = path.extname(resolvedPath) || "(no extension)";
    const gap = getHonestGapMessage(ext);
    if (gap) throw new Error(gap);
    throw new Error(
      `Unsupported file format "${ext}" for reading. Supported formats: .txt, .md, .csv, .tsv, .json, .xml, .html, .rtf, .odt, .docx, .docm, .dotx, .doc, .xlsx, .xlsm, .xltx, .xlsb, .xls, .ods, .pptx, .pptm, .ppsx, .ppt, .odp, .pdf, .eml, .msg, .vsdx, .mdb, .accdb.`,
    );
  }

  const stat = await fs.stat(resolvedPath);
  if (!stat.isFile()) {
    throw new Error(`Path is not a file: ${resolvedPath}`);
  }
  if (stat.size > MAX_READ_FILE_BYTES) {
    throw new Error(
      `File ${path.basename(resolvedPath)} is too large (${Math.round(stat.size / (1024 * 1024))} MB; limit is 50 MB).`,
    );
  }

  const buf = await fs.readFile(resolvedPath);
  let fullText = "";
  let pageCount: number | undefined;
  let sheets: string[] | undefined;
  let activeSheet: string | undefined;
  let slideCount: number | undefined;
  let attachments: ReadDocumentResult["attachments"];
  let warnings: string[] | undefined;
  let readFromPicture: ReadDocumentResult["readFromPicture"];

  if (format === "txt" || format === "md") {
    // Reject obvious binary files disguised as .txt
    if (buf.subarray(0, 512).includes(0)) {
      throw new Error(`File ${path.basename(resolvedPath)} appears to contain binary data, not plain text.`);
    }
    fullText = buf.toString("utf8").replace(/^\uFEFF/, "");
  } else if (format === "json") {
    const raw = buf.toString("utf8").replace(/^\uFEFF/, "");
    try {
      const parsed = JSON.parse(raw);
      fullText = JSON.stringify(parsed, null, 2);
    } catch (err) {
      throw new Error(
        `Damaged or invalid JSON in ${path.basename(resolvedPath)}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  } else if (format === "csv") {
    const raw = buf.toString("utf8").replace(/^\uFEFF/, "");
    const rows = parseCsv(raw);
    fullText = rows
      .map((row, idx) => `Row ${idx + 1}: ${row.join(" | ")}`)
      .join("\n");
  } else if (format === "docx") {
    const doc = await readDocxFullText(buf, resolvedPath, options?.password);
    fullText = doc.text;
    if (doc.warnings.length > 0) warnings = doc.warnings;
  } else if (format === "xlsx") {
    const wb = await readXlsxFullText(buf, resolvedPath, options?.sheet, options?.password);
    fullText = wb.text;
    sheets = wb.sheets;
    activeSheet = wb.activeSheet;
  } else if (format === "pdf") {
    const pdf = await readPdfFullText(buf, resolvedPath, options?.startPage, options?.endPage, options?.password);
    fullText = pdf.text;
    pageCount = pdf.pageCount;
    // Pages without text of their own are scans, also when only some pages of the file are.
    const scans = pdf.pages.filter((p) => p.text.replace(/\s/g, "").length < 8).map((p) => p.num);
    if (scans.length && options?.readPictures !== false) {
      const ocr = await readScan(resolvedPath, stat.mtimeMs, options, scans);
      const read = new Map(ocr.pages.map((p) => [p.page, p.text]));
      const whole = pdf.pages.map((p) => ({ num: p.num, text: read.get(p.num) || p.text.trim() }));
      if (whole.some((p) => p.text)) {
        fullText = whole.map((p) => `--- Page ${p.num} ---\n${p.text}`).join("\n\n");
        ({ readFromPicture, warnings } = pictureNotes(ocr));
      }
    }
    if (!fullText.replace(/--\s*\d+\s+of\s+\d+\s*--/gi, "").trim() && pageCount > 0) {
      throw new Error(`Scanned or image-only PDF: no text could be found on the ${pageCount} page(s) of ${path.basename(resolvedPath)}. They look empty or too unclear to read.`);
    }
  } else if (format === "image") {
    if (options?.readPictures === false) throw new Error("Pictures are not read here.");
    const ocr = await readScan(resolvedPath, stat.mtimeMs, options);
    fullText = ocr.text;
    ({ readFromPicture, warnings } = pictureNotes(ocr));
  } else {
    const extRes = await readExtendedDocument(resolvedPath, {
      sheet: options?.sheet,
      password: options?.password,
      extractAttachmentsDir: options?.extractAttachmentsDir,
      signal: options?.signal,
    });
    fullText = extRes.text;
    sheets = extRes.sheets;
    activeSheet = extRes.activeSheet;
    slideCount = extRes.slideCount;
    attachments = extRes.attachments;
    if (extRes.warnings?.length) warnings = extRes.warnings;
  }

  const chunk = sliceChunk(fullText, options?.offset, options?.maxChars);
  return {
    path: resolvedPath,
    name: path.basename(resolvedPath),
    format,
    ...chunk,
    ...(pageCount !== undefined ? { pageCount } : {}),
    ...(sheets !== undefined ? { sheets, activeSheet } : {}),
    ...(slideCount !== undefined ? { slideCount } : {}),
    ...(attachments ? { attachments } : {}),
    ...(warnings ? { warnings } : {}),
    ...(readFromPicture ? { readFromPicture } : {}),
  };
}

/**
 * Extracts full searchable text for content search inside documents.
 * Returns null if unsupported or unreadable (never throws during directory scans).
 */
export async function extractSearchableText(resolvedPath: string): Promise<{ format: SupportedReadFormat; text: string } | null> {
  const format = getSupportedReadFormat(resolvedPath);
  if (!format) return null;
  try {
    const stat = await fs.stat(resolvedPath);
    if (!stat.isFile() || stat.size > 20 * 1024 * 1024) return null;
    const res = await readDocument(resolvedPath, { offset: 0, maxChars: HARD_MAX_CHARS, readPictures: false });
    // For content search, if document is longer than HARD_MAX_CHARS, read up to 200k chars
    let text = res.content;
    if (res.hasMore && res.nextOffset !== null) {
      let next: number | null = res.nextOffset;
      while (next !== null && text.length < 200000) {
        const more = await readDocument(resolvedPath, { offset: next, maxChars: HARD_MAX_CHARS, readPictures: false });
        text += more.content;
        next = more.nextOffset;
      }
    }
    return { format, text };
  } catch {
    return null;
  }
}
