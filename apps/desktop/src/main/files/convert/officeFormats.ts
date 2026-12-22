import fs from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
import { XMLParser } from "fast-xml-parser";
import PptxGenJS from "pptxgenjs";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const WordExtractor = require("word-extractor") as new () => {
  extract: (filePath: string) => Promise<{
    getHeaders: () => string;
    getBody: () => string;
    getFootnotes: () => string;
    getFooters: () => string;
  }>;
};
import { simpleParser } from "mailparser";
import MsgReader from "@kenjiuno/msgreader";
import type MDBReaderType from "mdb-reader";
import { importEsm } from "../../esmImport";
import { convertWithLibreOffice, findLibreOfficeBinary } from "./libreoffice";
import { decryptOfficeBufferIfNeeded } from "./passwordGuard";
import { inspectOoxmlFeatures } from "./ooxmlInspector";

export type ExtendedReadFormat =
  | "docm"
  | "dotx"
  | "doc"
  | "xlsm"
  | "xltx"
  | "xlsb"
  | "xls"
  | "ods"
  | "pptx"
  | "pptm"
  | "ppsx"
  | "ppt"
  | "odp"
  | "odt"
  | "rtf"
  | "html"
  | "tsv"
  | "xml"
  | "eml"
  | "msg"
  | "vsdx"
  | "mdb"
  | "accdb";

const EXTENDED_FORMAT_MAP: Record<string, ExtendedReadFormat> = {
  ".docm": "docm",
  ".dotx": "dotx",
  ".doc": "doc",
  ".xlsm": "xlsm",
  ".xltx": "xltx",
  ".xlsb": "xlsb",
  ".xls": "xls",
  ".ods": "ods",
  ".pptx": "pptx",
  ".pptm": "pptm",
  ".ppsx": "ppsx",
  ".ppt": "ppt",
  ".odp": "odp",
  ".odt": "odt",
  ".rtf": "rtf",
  ".html": "html",
  ".htm": "html",
  ".tsv": "tsv",
  ".xml": "xml",
  ".eml": "eml",
  ".msg": "msg",
  ".vsdx": "vsdx",
  ".mdb": "mdb",
  ".accdb": "accdb",
};

export function getExtendedReadFormat(filePath: string): ExtendedReadFormat | null {
  return EXTENDED_FORMAT_MAP[path.extname(filePath).toLowerCase()] ?? null;
}

export function getHonestGapMessage(ext: string): string | null {
  const lower = ext.toLowerCase();
  if (lower === ".one" || lower === ".onepkg") {
    return "Reading Microsoft OneNote (.one/.onepkg) directly is not supported yet (no reliable MIT-compatible Node parser is bundled). Export the page or notebook from OneNote as .pdf or .docx and SayDone can read and convert it.";
  }
  if (lower === ".pst" || lower === ".ost") {
    return "Reading Outlook mailbox archives (.pst/.ost) directly is not supported yet (no reliable MIT-compatible Node parser is bundled). Export individual emails as .msg or .eml and SayDone can read them with attachments.";
  }
  return null;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Strips HTML tags into clean readable plain text.
 */
export function htmlToPlainText(html: string): string {
  return decodeXmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<(br|hr)\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|tr|h[1-6]|blockquote|section|article)>/gi, "\n")
      .replace(/<(td|th)\b[^>]*>/gi, " | ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extracts readable plain text from RTF files without external tools.
 */
export function rtfToPlainText(rtf: string): string {
  let out = rtf
    // Remove header groups like fonttbl, colortbl, stylesheet, info
    .replace(/\{\\\*?[a-z]+[^}]*\}/gi, (m) =>
      /\{\\(?:\*\\)?(fonttbl|colortbl|stylesheet|info|pict|object|header|footer)/i.test(m) ? "" : m,
    )
    .replace(/\\par\b\s?/g, "\n")
    .replace(/\\line\b\s?/g, "\n")
    .replace(/\\tab\b\s?/g, "\t")
    // Unicode escapes \uN?
    .replace(/\\u(-?\d+)\??/g, (_m, code) => {
      const n = Number(code);
      return String.fromCharCode(n < 0 ? n + 65536 : n);
    })
    // Hex escapes \'hh (basic Win-1252 / UTF)
    .replace(/\\'([0-9a-fA-F]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    // Remove remaining control words
    .replace(/\\[a-z]+-?\d*\s?/gi, "")
    .replace(/[{}]/g, "");

  return out.replace(/\n{3,}/g, "\n\n").trim();
}

async function readPptxBuffer(buf: Buffer): Promise<{ text: string; slideCount: number; features: string[] }> {
  const zip = await JSZip.loadAsync(buf);
  const slidePaths = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/i.test(f))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] ?? "0", 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] ?? "0", 10);
      return na - nb;
    });

  if (slidePaths.length === 0) {
    throw new Error("Damaged or empty PowerPoint file: no slides found.");
  }

  const sections: string[] = [];
  for (let i = 0; i < slidePaths.length; i++) {
    const xml = await zip.file(slidePaths[i])!.async("string");
    const runs = Array.from(xml.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)).map((m) =>
      decodeXmlEntities(m[1]),
    );
    const slideNum = i + 1;
    let block = "=== Slide " + slideNum + " ===\n" + runs.join(" ").replace(/\s+/g, " ").trim();

    // Also include speaker notes if present
    const noteFile = zip.file("ppt/notesSlides/notesSlide" + slideNum + ".xml");
    if (noteFile) {
      const noteXml = await noteFile.async("string");
      const noteRuns = Array.from(noteXml.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)).map((m) =>
        decodeXmlEntities(m[1]),
      );
      const noteText = noteRuns.join(" ").replace(/\s+/g, " ").trim();
      if (noteText) block += "\n[Notes]: " + noteText;
    }
    sections.push(block);
  }

  const report = await inspectOoxmlFeatures(buf);
  return { text: sections.join("\n\n"), slideCount: slidePaths.length, features: report.features };
}

async function readOdfZipText(buf: Buffer, kind: "odt" | "odp"): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  const contentXml = zip.file("content.xml");
  if (!contentXml) {
    throw new Error("Damaged OpenDocument (" + kind + ") file: missing content.xml.");
  }
  const xml = await contentXml.async("string");
  return decodeXmlEntities(
    xml
      .replace(/<text:line-break\s*\/>/gi, "\n")
      .replace(/<text:tab\s*\/>/gi, "\t")
      .replace(/<\/(text:p|text:h|draw:page|table:table-row)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function readWorkbookViaSheetJs(
  buf: Buffer,
  requestedSheet?: string,
): { text: string; sheets: string[]; activeSheet: string } {
  const wb = XLSX.read(buf, { type: "buffer", cellFormula: true, cellDates: true });
  const sheets = wb.SheetNames;
  if (!sheets || sheets.length === 0) {
    throw new Error("Spreadsheet contains no worksheets.");
  }
  const targetNames = requestedSheet
    ? sheets.filter((s) => s.toLowerCase() === requestedSheet.toLowerCase())
    : sheets;
  if (targetNames.length === 0) {
    throw new Error('Worksheet "' + requestedSheet + '" not found. Available: ' + sheets.join(", "));
  }

  const blocks: string[] = [];
  for (const name of targetNames) {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<Array<unknown>>(ws, { header: 1, defval: "" });
    const lines: string[] = ["=== Sheet: " + name + " (rows: " + rows.length + ") ==="];
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      const vals = row.map((v, c) => {
        const ref = XLSX.utils.encode_cell({ r, c });
        const cell = ws[ref];
        const valStr = v === null || v === undefined ? "" : String(v);
        if (cell?.f) {
          return ref + "=" + valStr + " [=" + cell.f + "]";
        }
        return valStr !== "" ? ref + "=" + valStr : "";
      }).filter(Boolean);
      if (vals.length > 0) {
        lines.push("Row " + (r + 1) + ": " + vals.join(" | "));
      }
    }
    blocks.push(lines.join("\n"));
  }

  return { text: blocks.join("\n\n"), sheets, activeSheet: targetNames[0] };
}

export async function readExtendedDocument(
  resolvedPath: string,
  options?: {
    sheet?: string;
    password?: string;
    extractAttachmentsDir?: string;
    signal?: AbortSignal;
  },
): Promise<{
  format: ExtendedReadFormat;
  text: string;
  sheets?: string[];
  activeSheet?: string;
  slideCount?: number;
  attachments?: Array<{ filename: string; contentType?: string; size?: number; savedPath?: string }>;
  warnings?: string[];
}> {
  const format = getExtendedReadFormat(resolvedPath);
  if (!format) {
    throw new Error("Unsupported extended format: " + path.extname(resolvedPath));
  }

  const rawBuf = await fs.readFile(resolvedPath);
  const warnings: string[] = [];

  if (format === "docm" || format === "dotx") {
    const { buffer } = await decryptOfficeBufferIfNeeded(rawBuf, resolvedPath, options?.password);
    const report = await inspectOoxmlFeatures(buffer);
    if (report.hasMacros) warnings.push("Contains VBA macros (macros are never executed by SayDone).");
    const res = await mammoth.extractRawText({ buffer });
    return { format, text: res.value ?? "", ...(warnings.length ? { warnings } : {}) };
  }

  if (format === "doc") {
    const extractor = new WordExtractor();
    try {
      const doc = await extractor.extract(resolvedPath);
      const parts = [doc.getHeaders(), doc.getBody(), doc.getFootnotes(), doc.getFooters()]
        .map((s) => (s ?? "").trim())
        .filter(Boolean);
      return { format, text: parts.join("\n\n") };
    } catch (err) {
      throw new Error(
        "Could not read legacy .doc file " +
          path.basename(resolvedPath) +
          " (may be encrypted or damaged): " +
          (err instanceof Error ? err.message : String(err)),
      );
    }
  }

  if (format === "xlsm" || format === "xltx" || format === "xlsb" || format === "xls" || format === "ods") {
    const { buffer } =
      format === "xlsm" || format === "xltx" || format === "xlsb"
        ? await decryptOfficeBufferIfNeeded(rawBuf, resolvedPath, options?.password)
        : { buffer: rawBuf };

    if (format === "xlsm" || format === "xltx") {
      const report = await inspectOoxmlFeatures(buffer);
      if (report.hasMacros) warnings.push("Contains VBA macros (macros are never executed by SayDone).");
    }

    const res = readWorkbookViaSheetJs(buffer, options?.sheet);
    return { format, ...res, ...(warnings.length ? { warnings } : {}) };
  }

  if (format === "pptx" || format === "pptm" || format === "ppsx") {
    const { buffer } = await decryptOfficeBufferIfNeeded(rawBuf, resolvedPath, options?.password);
    const res = await readPptxBuffer(buffer);
    if (res.features.includes("macros (VBA)")) {
      warnings.push("Contains VBA macros (macros are never executed by SayDone).");
    }
    return {
      format,
      text: res.text,
      slideCount: res.slideCount,
      ...(warnings.length ? { warnings } : {}),
    };
  }

  if (format === "ppt") {
    if (!findLibreOfficeBinary()) {
      throw new Error(
        "Reading legacy binary .ppt files requires LibreOffice to be installed locally (no pure-JS MIT parser handles binary .ppt reliably). Install free LibreOffice or save the presentation as .pptx.",
      );
    }
    const tmpOut = path.join(path.dirname(resolvedPath), ".saydone-tmp-" + Date.now() + ".pptx");
    try {
      await convertWithLibreOffice({
        sourcePath: resolvedPath,
        targetFormat: "pptx",
        destinationPath: tmpOut,
        signal: options?.signal,
      });
      const pptxBuf = await fs.readFile(tmpOut);
      const res = await readPptxBuffer(pptxBuf);
      return { format, text: res.text, slideCount: res.slideCount };
    } finally {
      await fs.rm(tmpOut, { force: true }).catch(() => {});
    }
  }

  if (format === "odt" || format === "odp") {
    const text = await readOdfZipText(rawBuf, format);
    return { format, text };
  }

  if (format === "rtf") {
    return { format, text: rtfToPlainText(rawBuf.toString("latin1")) };
  }

  if (format === "html") {
    return { format, text: htmlToPlainText(rawBuf.toString("utf8")) };
  }

  if (format === "tsv") {
    const lines = rawBuf
      .toString("utf8")
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .filter((l) => l.length > 0);
    const formatted = lines.map((l, i) => "Row " + (i + 1) + ": " + l.split("\t").join(" | ")).join("\n");
    return { format, text: formatted };
  }

  if (format === "xml") {
    const raw = rawBuf.toString("utf8").replace(/^\uFEFF/, "");
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });
    const parsed = parser.parse(raw);
    return { format, text: JSON.stringify(parsed, null, 2) };
  }

  if (format === "eml") {
    const parsed = await simpleParser(rawBuf);
    const headerLines = [
      "From: " + (parsed.from?.text ?? ""),
      "To: " + (Array.isArray(parsed.to) ? parsed.to.map((t) => t.text).join(", ") : (parsed.to?.text ?? "")),
      "Date: " + (parsed.date ? parsed.date.toISOString() : ""),
      "Subject: " + (parsed.subject ?? ""),
    ];
    const body = parsed.text?.trim() || (typeof parsed.html === "string" ? htmlToPlainText(parsed.html) : "");
    const attachments: Array<{ filename: string; contentType?: string; size?: number; savedPath?: string }> = [];

    for (const att of parsed.attachments ?? []) {
      const fname = att.filename || "attachment-" + (attachments.length + 1);
      let savedPath: string | undefined;
      if (options?.extractAttachmentsDir) {
        await fs.mkdir(options.extractAttachmentsDir, { recursive: true });
        savedPath = path.join(options.extractAttachmentsDir, path.basename(fname));
        await fs.writeFile(savedPath, att.content);
      }
      attachments.push({
        filename: fname,
        contentType: att.contentType,
        size: att.size ?? att.content.length,
        ...(savedPath ? { savedPath } : {}),
      });
    }

    const attSummary =
      attachments.length > 0
        ? "\n\nAttachments (" +
          attachments.length +
          "): " +
          attachments.map((a) => a.filename + " (" + (a.size ?? 0) + " bytes)").join(", ")
        : "";
    return {
      format,
      text: headerLines.join("\n") + "\n\n" + body + attSummary,
      attachments,
    };
  }

  if (format === "msg") {
    const arrayBuf = rawBuf.buffer.slice(rawBuf.byteOffset, rawBuf.byteOffset + rawBuf.byteLength);
    const reader = new MsgReader(arrayBuf);
    const data = reader.getFileData();
    const headerLines = [
      "From: " + [data.senderName, data.senderEmail].filter(Boolean).join(" "),
      "To: " + (data.recipients ?? []).map((r) => [r.name, r.email].filter(Boolean).join(" ")).join(", "),
      "Subject: " + (data.subject ?? ""),
    ];
    const body = data.body || (data.bodyHtml ? htmlToPlainText(data.bodyHtml) : "");
    const attachments: Array<{ filename: string; size?: number; savedPath?: string }> = [];

    for (const att of data.attachments ?? []) {
      const fname = att.fileName || att.name || "attachment-" + (attachments.length + 1);
      let savedPath: string | undefined;
      let size = att.contentLength;
      if (options?.extractAttachmentsDir) {
        const content = reader.getAttachment(att);
        if (content?.content) {
          await fs.mkdir(options.extractAttachmentsDir, { recursive: true });
          savedPath = path.join(options.extractAttachmentsDir, path.basename(fname));
          await fs.writeFile(savedPath, Buffer.from(content.content));
          size = content.content.length;
        }
      }
      attachments.push({ filename: fname, size, ...(savedPath ? { savedPath } : {}) });
    }

    const attSummary =
      attachments.length > 0
        ? "\n\nAttachments (" + attachments.length + "): " + attachments.map((a) => a.filename).join(", ")
        : "";
    return { format, text: headerLines.join("\n") + "\n\n" + body + attSummary, attachments };
  }

  if (format === "vsdx") {
    const zip = await JSZip.loadAsync(rawBuf);
    const pageFiles = Object.keys(zip.files)
      .filter((f) => /^visio\/pages\/page\d+\.xml$/i.test(f))
      .sort();
    if (pageFiles.length === 0) {
      throw new Error("Damaged or empty Visio (.vsdx) file: no pages found.");
    }
    const blocks: string[] = [];
    for (let i = 0; i < pageFiles.length; i++) {
      const xml = await zip.file(pageFiles[i])!.async("string");
      const texts = Array.from(xml.matchAll(/<Text\b[^>]*>([\s\S]*?)<\/Text>/gi))
        .map((m) => decodeXmlEntities(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim())
        .filter(Boolean);
      blocks.push("=== Visio Page " + (i + 1) + " ===\n" + texts.join("\n"));
    }
    return { format, text: blocks.join("\n\n") };
  }

  if (format === "mdb" || format === "accdb") {
    try {
      const { default: MDBReader } = await importEsm<{ default: typeof MDBReaderType }>("mdb-reader");
      const reader = new MDBReader(rawBuf);
      const tables = reader.getTableNames();
      const blocks: string[] = [];
      for (const name of tables.slice(0, 20)) {
        const table = reader.getTable(name);
        const rows = table.getData({ rowLimit: 100 });
        blocks.push(
          "=== Table: " +
            name +
            " (showing " +
            rows.length +
            " row(s)) ===\n" +
            JSON.stringify(rows, null, 2),
        );
      }
      return { format, text: blocks.join("\n\n") || "(Database contains no user tables.)" };
    } catch (err) {
      throw new Error(
        "Could not read Access database " +
          path.basename(resolvedPath) +
          " (encrypted or unsupported Access version): " +
          (err instanceof Error ? err.message : String(err)),
      );
    }
  }

  throw new Error("Unhandled extended format: " + format);
}

export interface CreatePptxPayload {
  title?: string;
  slides?: Array<{
    title?: string;
    subtitle?: string;
    bullets?: string[];
    paragraphs?: string[];
    rows?: Array<Array<string | number>>;
  }>;
  paragraphs?: string[];
  content?: string;
}

/**
 * Creates a real PowerPoint (.pptx) presentation using PptxGenJS (MIT).
 */
export async function createPptxDocument(
  resolvedPath: string,
  payload: CreatePptxPayload,
): Promise<{ path: string; format: "pptx"; created: true; slideCount: number }> {
  const pres = new PptxGenJS();
  pres.layout = "LAYOUT_WIDE";

  const slidesInput =
    Array.isArray(payload.slides) && payload.slides.length > 0
      ? payload.slides
      : [
          {
            title: payload.title || "Presentation",
            paragraphs: Array.isArray(payload.paragraphs)
              ? payload.paragraphs
              : typeof payload.content === "string"
                ? payload.content.split(/\r?\n/).filter(Boolean)
                : [],
          },
        ];

  for (const s of slidesInput) {
    const slide = pres.addSlide();
    let y = 0.6;
    if (s.title) {
      slide.addText(s.title, {
        x: 0.6,
        y,
        w: 12.1,
        h: 0.8,
        fontSize: 26,
        bold: true,
        color: "111111",
      });
      y += 0.9;
    }
    if (s.subtitle) {
      slide.addText(s.subtitle, {
        x: 0.6,
        y,
        w: 12.1,
        h: 0.5,
        fontSize: 16,
        color: "555555",
      });
      y += 0.6;
    }
    if (Array.isArray(s.bullets) && s.bullets.length > 0) {
      slide.addText(
        s.bullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
        { x: 0.6, y, w: 12.1, h: 4.5, fontSize: 16, color: "222222", valign: "top" },
      );
      y += 2.5;
    }
    if (Array.isArray(s.paragraphs) && s.paragraphs.length > 0) {
      slide.addText(s.paragraphs.join("\n\n"), {
        x: 0.6,
        y,
        w: 12.1,
        h: 4.5,
        fontSize: 15,
        color: "222222",
        valign: "top",
      });
      y += 2.2;
    }
    if (Array.isArray(s.rows) && s.rows.length > 0) {
      slide.addTable(
        s.rows.map((r) => r.map((c) => ({ text: String(c) }))),
        { x: 0.6, y, w: 12.1, fontSize: 13 },
      );
    }
  }

  await fs.mkdir(path.dirname(resolvedPath), { recursive: true });
  await pres.writeFile({ fileName: resolvedPath });
  return { path: resolvedPath, format: "pptx", created: true, slideCount: slidesInput.length };
}

/**
 * Edits an existing .pptx / .pptm / .ppsx in place via JSZip so slide masters,
 * themes, charts, comments, and VBA macros (vbaProject.bin) are preserved.
 */
export async function editPptxInPlace(
  resolvedPath: string,
  payload: {
    mode: string;
    find?: string;
    replace?: string;
    replaceAll?: boolean;
    slideTitle?: string;
    content?: string;
    paragraphs?: string[];
  },
): Promise<{ path: string; format: string; edited: true; details: string }> {
  const ext = path.extname(resolvedPath).toLowerCase().slice(1);
  const buf = await fs.readFile(resolvedPath);
  const zip = await JSZip.loadAsync(buf);

  const slidePaths = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/i.test(f))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] ?? "0", 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] ?? "0", 10);
      return na - nb;
    });

  if (slidePaths.length === 0) {
    throw new Error("Cannot edit PowerPoint file: no slides found.");
  }

  if (payload.mode === "replace") {
    const findStr = payload.find ?? "";
    const replaceStr = payload.replace ?? "";
    if (!findStr) throw new Error("Missing 'find' text for PowerPoint replace.");

    const escapedFind = escapeXml(findStr);
    const escapedReplace = escapeXml(replaceStr);
    let replacements = 0;

    for (const sp of slidePaths) {
      let xml = await zip.file(sp)!.async("string");
      let changed = false;
      xml = xml.replace(/(<a:t(?:\s[^>]*)?>)([\s\S]*?)(<\/a:t>)/g, (full, open, inner, close) => {
        if (!inner.includes(escapedFind)) return full;
        if (!payload.replaceAll && replacements > 0) return full;
        changed = true;
        if (payload.replaceAll) {
          const parts = inner.split(escapedFind);
          replacements += parts.length - 1;
          return open + parts.join(escapedReplace) + close;
        }
        replacements += 1;
        const idx = inner.indexOf(escapedFind);
        return open + inner.slice(0, idx) + escapedReplace + inner.slice(idx + escapedFind.length) + close;
      });
      if (changed) zip.file(sp, xml);
    }

    if (replacements === 0) {
      throw new Error(
        'Refused PowerPoint replace: "' +
          findStr +
          '" was not found inside a single text run. Refusing to strip slide formatting.',
      );
    }

    const outBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    await fs.writeFile(resolvedPath, outBuf);
    return {
      path: resolvedPath,
      format: ext,
      edited: true,
      details:
        "Replaced " +
        replacements +
        " occurrence(s) in place while preserving themes, charts, comments, and macros.",
    };
  }

  if (payload.mode === "append" || payload.mode === "append_slide") {
    const title = payload.slideTitle || "New Slide";
    const bodyLines = Array.isArray(payload.paragraphs)
      ? payload.paragraphs
      : typeof payload.content === "string"
        ? payload.content.split(/\r?\n/)
        : [];
    const lastSlidePath = slidePaths[slidePaths.length - 1];
    const lastNum = parseInt(lastSlidePath.match(/slide(\d+)\.xml/i)?.[1] ?? "1", 10);
    const newNum = lastNum + 1;
    const newSlideRelPath = "slides/slide" + newNum + ".xml";
    const newSlideFullPath = "ppt/" + newSlideRelPath;

    const textBodyXml = [title, ...bodyLines]
      .filter(Boolean)
      .map(
        (line, idx) =>
          '<a:p><a:r><a:rPr lang="en-US" sz="' +
          (idx === 0 ? "2600" : "1600") +
          '"' +
          (idx === 0 ? ' b="1"' : "") +
          '/><a:t>' +
          escapeXml(line) +
          "</a:t></a:r></a:p>",
      )
      .join("");

    const newSlideXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
      "<p:cSld><p:spTree>" +
      '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
      '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' +
      '<p:sp><p:nvSpPr><p:cNvPr id="2" name="TextBox 1"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="457200" y="457200"/><a:ext cx="8229600" cy="5486400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
      "<p:txBody><a:bodyPr wrap=\"square\"/><a:lstStyle/>" +
      textBodyXml +
      "</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>";

    zip.file(newSlideFullPath, newSlideXml);

    // Clone slide rels from last slide (points to slideLayout)
    const lastRels = zip.file("ppt/slides/_rels/slide" + lastNum + ".xml.rels");
    if (lastRels) {
      zip.file("ppt/slides/_rels/slide" + newNum + ".xml.rels", await lastRels.async("string"));
    }

    // Register in ppt/_rels/presentation.xml.rels
    const presRelsFile = zip.file("ppt/_rels/presentation.xml.rels");
    const presFile = zip.file("ppt/presentation.xml");
    const ctFile = zip.file("[Content_Types].xml");
    if (!presRelsFile || !presFile || !ctFile) {
      throw new Error("Cannot append slide: unexpected PowerPoint package structure.");
    }

    let presRels = await presRelsFile.async("string");
    const rIds = Array.from(presRels.matchAll(/Id="rId(\d+)"/g)).map((m) => Number(m[1]));
    const nextRId = "rId" + ((rIds.length ? Math.max(...rIds) : 10) + 1);
    presRels = presRels.replace(
      "</Relationships>",
      '<Relationship Id="' +
        nextRId +
        '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="' +
        newSlideRelPath +
        '"/></Relationships>',
    );
    zip.file("ppt/_rels/presentation.xml.rels", presRels);

    let presXml = await presFile.async("string");
    const sldIds = Array.from(presXml.matchAll(/<p:sldId\s+id="(\d+)"/g)).map((m) => Number(m[1]));
    const nextSldId = (sldIds.length ? Math.max(...sldIds) : 256) + 1;
    presXml = presXml.replace(
      "</p:sldIdLst>",
      '<p:sldId id="' + nextSldId + '" r:id="' + nextRId + '"/></p:sldIdLst>',
    );
    zip.file("ppt/presentation.xml", presXml);

    let ctXml = await ctFile.async("string");
    ctXml = ctXml.replace(
      "</Types>",
      '<Override PartName="/' +
        newSlideFullPath +
        '" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>',
    );
    zip.file("[Content_Types].xml", ctXml);

    const outBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    await fs.writeFile(resolvedPath, outBuf);
    return {
      path: resolvedPath,
      format: ext,
      edited: true,
      details: "Appended slide #" + newNum + " while preserving existing slides, themes, charts, comments, and macros.",
    };
  }

  throw new Error(
    'Edit mode "' + payload.mode + '" is not supported for .' + ext + ' (supported: "replace", "append", "append_slide").',
  );
}
