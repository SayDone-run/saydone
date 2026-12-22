import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  LineRuleType,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import JSZip from "jszip";
import ExcelJS from "exceljs";
import type PDFKitDocument from "pdfkit";
import { importEsm } from "../esmImport";

export async function loadPdfKit(): Promise<typeof PDFKitDocument> {
  const mod = await importEsm<{ default: typeof PDFKitDocument }>("pdfkit");
  return mod.default;
}
import { parseCsv, serializeCsv } from "./csvUtils";
import { isOle2EncryptedContainer } from "./documentReaders";
import { createPptxDocument, editPptxInPlace, type CreatePptxPayload } from "./convert/officeFormats";

export interface CreateDocumentPayload {
  path: string;
  content?: string;
  title?: string;
  paragraphs?: string[];
  headings?: Array<{ text: string; level?: 1 | 2 | 3 }>;
  rows?: Array<Array<string | number | boolean | null>>;
  headers?: string[];
  sheetName?: string;
  cells?: Array<{ cell: string; value?: string | number | boolean | null; formula?: string }>;
  overwrite?: boolean;
  /** Set by the app from the saved company, never by the model. */
  logoPath?: string;
}

export interface EditDocumentPayload {
  path: string;
  mode: "append" | "replace" | "overwrite" | "set_cells" | "append_rows" | "add_sheet" | "update_cell";
  content?: string;
  paragraphs?: string[];
  find?: string;
  replace?: string;
  replaceAll?: boolean;
  sheet?: string;
  sheetName?: string;
  cells?: Array<{ sheet?: string; cell: string; value?: string | number | boolean | null; formula?: string }>;
  rows?: Array<Array<string | number | boolean | null>>;
  row?: number;
  column?: number;
  value?: string | number | boolean | null;
}

const UNICODE_FONT_CANDIDATES = [
  // Linux
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
  "/usr/share/fonts/truetype/sand-box/google/Noto Sans/NotoSans-VariableFont_wdth,wght.ttf",
  "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
  "/usr/share/fonts/TTF/DejaVuSans.ttf",
  // macOS
  "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
  "/System/Library/Fonts/Supplemental/Arial.ttf",
  "/Library/Fonts/Arial.ttf",
  // Windows
  "C:\\Windows\\Fonts\\arial.ttf",
  "C:\\Windows\\Fonts\\segoeui.ttf",
];

function findUnicodeTtfFont(): string | null {
  for (const candidate of UNICODE_FONT_CANDIDATES) {
    try {
      if (fsSync.existsSync(candidate)) return candidate;
    } catch {
      // continue
    }
  }
  return null;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colLettersToNum(letters: string): number {
  let num = 0;
  for (const ch of letters.toUpperCase()) {
    num = num * 26 + (ch.charCodeAt(0) - 64);
  }
  return num;
}

/**
 * Works out plain Excel formulas (+ - * / with cells, brackets, SUM, AVERAGE, MIN, MAX, COUNT), so the
 * result stored next to the formula is right before Excel ever opens the file. Other cells that hold
 * formulas are worked out on the way. Anything it does not know, or a circle, gives undefined.
 */
function tryComputeSimpleFormulaResult(ws: ExcelJS.Worksheet, formula: string, open: string[] = []): number | undefined {
  const tokens = formula.replace(/^\s*=/, "").match(/\d+(?:\.\d+)?(?![\d.A-Z])|\$?[A-Z]{1,3}\$?\d+|[A-Z]+|[-+*/():,]|\S/gi) ?? [];
  let at = 0;
  const fail = (): never => {
    throw new Error("unknown formula");
  };
  const isRef = (t?: string) => /^\$?[A-Z]{1,3}\$?\d+$/i.test(t ?? "");
  const place = (t: string) => {
    const m = /^([A-Z]+)(\d+)$/i.exec(t.replace(/\$/g, ""))!;
    return { c: colLettersToNum(m[1]), r: Number(m[2]) };
  };
  /** The number in a cell; null for a text or an empty cell. */
  const read = (r: number, c: number): number | null => {
    const cell = ws.getCell(r, c);
    const v = cell.value;
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    const inner = typeof v === "string" && v.startsWith("=") ? v : cell.formula;
    if (inner) {
      if (open.includes(cell.address) || open.length > 200) return fail();
      return tryComputeSimpleFormulaResult(ws, inner, [...open, cell.address]) ?? fail();
    }
    return typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
  };
  const args = (): number[] => {
    const nums: number[] = [];
    if (tokens[at++] !== "(") fail();
    do {
      if (isRef(tokens[at]) && tokens[at + 1] === ":" && isRef(tokens[at + 2])) {
        const [a, b] = [place(tokens[at]), place(tokens[at + 2])];
        at += 3;
        if (Math.abs(a.r - b.r) > 20_000) fail();
        for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r); r++) {
          for (let c = Math.min(a.c, b.c); c <= Math.max(a.c, b.c); c++) {
            const n = read(r, c);
            if (n !== null) nums.push(n);
          }
        }
      } else nums.push(sum());
    } while (tokens[at++] === ",");
    if (tokens[at - 1] !== ")") fail();
    return nums;
  };
  const one = (): number => {
    const t = tokens[at++] ?? fail();
    if (t === "-") return -one();
    if (t === "+") return one();
    if (t === "(") {
      const n = sum();
      return tokens[at++] === ")" ? n : fail();
    }
    if (/^\d/.test(t)) return Number(t);
    if (isRef(t)) {
      const { r, c } = place(t);
      return read(r, c) ?? (ws.getCell(r, c).value === null ? 0 : fail());
    }
    const nums = tokens[at] === "(" ? args() : fail();
    const total = nums.reduce((a, b) => a + b, 0);
    switch (t.toUpperCase()) {
      case "SUM": return total;
      case "COUNT": return nums.length;
      case "AVG":
      case "AVERAGE": return nums.length ? total / nums.length : 0;
      case "MIN": return nums.length ? Math.min(...nums) : 0;
      case "MAX": return nums.length ? Math.max(...nums) : 0;
      default: return fail();
    }
  };
  const product = (): number => {
    let n = one();
    while (tokens[at] === "*" || tokens[at] === "/") n = tokens[at++] === "*" ? n * one() : n / one();
    return n;
  };
  function sum(): number {
    let n = product();
    while (tokens[at] === "+" || tokens[at] === "-") n = tokens[at++] === "+" ? n + product() : n - product();
    return n;
  }
  try {
    const n = sum();
    return at === tokens.length && Number.isFinite(n) ? Math.round(n * 1e10) / 1e10 : undefined;
  } catch {
    return undefined;
  }
}

/** "=SUM(B2:B4)", given as text. */
const FORMULA_TEXT = /^=\s*[A-Z0-9(+-][A-Z0-9\s(),:.$*/+-]*$/i;

/** Turns **bold** marks into bold text. */
function boldRuns(line: string, bold = false, color?: string): TextRun[] {
  return line.split(/\*\*(.+?)\*\*/).flatMap((text, i) => (text ? [new TextRun({ text, bold: bold || i % 2 === 1, ...(color ? { color } : {}) })] : []));
}

const INK = "1F2937";
const ACCENT = "1F3A6E";
const RULE = { style: BorderStyle.SINGLE, size: 6, color: "D5DAE3" };
const NO_RULE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

/** Numbers and sums of money ("1,200", "40 EUR", "€ 480"): they stand on the right of a column. */
const isAmount = (v: unknown) => /\d/.test(String(v)) && /^[\s\d.,%+\-−€$£₽₴]*(?:[A-Z]{3}|euros?|hours?|h)?[\s\d.,€$£₽₴]*$/i.test(String(v ?? "").replace(/\*\*/g, ""));
/** The closing row of an invoice or a budget. */
const isTotalRow = (cells: unknown[]) => /^\W*(grand total|total|sum|итого|всего|разом|усього|gesamt|summe|suma|totale)(?!\p{L})/iu.test(String(cells.find((c) => String(c ?? "").trim()) ?? ""));

function wordTable(rows: unknown[][], header: boolean): Table {
  const columns = Math.max(...rows.map((r) => r.length));
  const body = header ? rows.slice(1) : rows;
  const right = Array.from({ length: columns }, (_, c) => {
    const filled = body.map((r) => r[c]).filter((v) => String(v ?? "").trim());
    return c > 0 && filled.length > 0 && filled.every(isAmount);
  });
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { top: NO_RULE, left: NO_RULE, right: NO_RULE, bottom: RULE, insideHorizontal: RULE, insideVertical: NO_RULE },
    rows: rows.map((cells, i) => {
      const head = header && i === 0;
      const total = !head && i === rows.length - 1 && isTotalRow(cells);
      return new TableRow({
        tableHeader: head,
        cantSplit: true,
        children: Array.from({ length: columns }, (_, c) => {
          const text = String(cells[c] ?? "");
          return new TableCell({
            margins: { top: 110, bottom: 110, left: 150, right: 150 },
            ...(head || total ? { shading: { type: ShadingType.CLEAR, color: "auto", fill: head ? ACCENT : "EEF2F9" } } : {}),
            children: [
              new Paragraph({
                alignment: right[c] ? AlignmentType.RIGHT : AlignmentType.LEFT,
                spacing: { before: 0, after: 0 },
                children: boldRuns(text, head || total, head ? "FFFFFF" : undefined),
              }),
            ],
          });
        }),
      });
    }),
  });
}

const DOC_STYLES = {
  default: {
    document: { run: { font: "Calibri", size: 22, color: INK }, paragraph: { spacing: { line: 288, lineRule: LineRuleType.AUTO, after: 120 } } },
    heading1: { run: { font: "Calibri", size: 44, bold: true, color: ACCENT }, paragraph: { spacing: { before: 0, after: 200, line: 240, lineRule: LineRuleType.AUTO } } },
    heading2: { run: { font: "Calibri", size: 28, bold: true, color: ACCENT }, paragraph: { spacing: { before: 280, after: 100, line: 240, lineRule: LineRuleType.AUTO }, keepNext: true } },
    heading3: { run: { font: "Calibri", size: 24, bold: true, color: INK }, paragraph: { spacing: { before: 200, after: 80, line: 240, lineRule: LineRuleType.AUTO }, keepNext: true } },
  },
};

/** The logo with the size it takes on the page. A picture that cannot be read never stops a document. */
async function readLogo(file: string | undefined, maxWidth: number, maxHeight: number): Promise<{ data: Buffer; width: number; height: number } | null> {
  if (!file) return null;
  try {
    const data = await fs.readFile(file);
    // The app saves logos as PNG: width and height stand at fixed places.
    const w = data.readUInt32BE(16);
    const h = data.readUInt32BE(20);
    const k = Math.min(maxWidth / w, maxHeight / h, 1);
    return { data, width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
  } catch {
    return null;
  }
}

async function createDocxFile(resolvedPath: string, payload: CreateDocumentPayload): Promise<void> {
  const children: Array<Paragraph | Table> = [];
  const logo = await readLogo(payload.logoPath, 170, 68);
  if (logo) {
    children.push(
      new Paragraph({
        spacing: { after: 240 },
        children: [new ImageRun({ type: "png", data: logo.data, transformation: { width: logo.width, height: logo.height } })],
      }),
    );
  }

  if (payload.title) {
    children.push(
      new Paragraph({
        text: payload.title,
        heading: HeadingLevel.HEADING_1,
      }),
    );
  }

  if (Array.isArray(payload.headings)) {
    for (const h of payload.headings) {
      const level =
        h.level === 2
          ? HeadingLevel.HEADING_2
          : h.level === 3
            ? HeadingLevel.HEADING_3
            : HeadingLevel.HEADING_1;
      children.push(new Paragraph({ text: h.text, heading: level }));
    }
  }

  const paras = Array.isArray(payload.paragraphs)
    ? payload.paragraphs
    : typeof payload.content === "string"
      ? payload.content.split(/\r?\n/)
      : [];

  const lines = paras.flatMap((p) => p.split(/\r?\n/));
  // Models often repeat the title as the first line of the text.
  const plain = (t: string) => t.replace(/^#+\s*|\*\*/g, "").trim().toLowerCase();
  if (payload.title && lines[0] !== undefined && plain(lines[0]) === plain(payload.title)) lines.shift();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]*-[\s:|-]*\|\s*$/.test(lines[i + 1] ?? "")) {
      let end = i + 2;
      while (end < lines.length && /^\s*\|.*\|\s*$/.test(lines[end])) end++;
      children.push(wordTable(tableFromText(lines.slice(i, end).join("\n")), true), new Paragraph({ text: "" }));
      i = end - 1;
      continue;
    }
    // The gaps between paragraphs come from the style, so empty lines are not needed.
    if (!line.trim()) continue;
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    const bullet = heading ? null : /^\s*[-*•]\s+(.+)$/.exec(line);
    children.push(
      new Paragraph({
        children: boldRuns(heading?.[2] ?? bullet?.[1] ?? line),
        ...(bullet ? { bullet: { level: 0 }, spacing: { after: 60 } } : {}),
        ...(heading ? { heading: [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3][heading[1].length - 1] } : {}),
      }),
    );
  }

  if (Array.isArray(payload.rows) && payload.rows.length > 0) {
    const allRows = payload.headers ? [payload.headers, ...payload.rows] : payload.rows;
    children.push(wordTable(allRows, Boolean(payload.headers)));
  }

  if (children.length === 0) {
    children.push(new Paragraph(""));
  }

  const doc = new Document({
    styles: DOC_STYLES,
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1300, bottom: 1300, left: 1300, right: 1300 } } }, children }],
  });

  const buffer = await Packer.toBuffer(doc);
  await fs.writeFile(resolvedPath, buffer);
}

/** Text given for a spreadsheet becomes its table, so nothing the user asked for is lost. */
function tableFromText(text: string): Array<Array<string | number>> {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !/^\s*\|?[\s:|-]+\|?\s*$/.test(l));
  if (lines.length > 0 && lines.every((l) => l.trim().startsWith("|"))) {
    return lines.map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => asCell(c.trim())));
  }
  const delimiter = ["\t", ";", ","].find((d) => lines[0]?.includes(d)) ?? ",";
  return parseCsv(lines.join("\n"), delimiter).map((row) => row.map((c) => asCell(c.trim())));
}

function asCell(text: string): string | number {
  return /^-?(?:0|[1-9]\d{0,14})(?:\.\d+)?$/.test(text) ? Number(text) : text;
}

async function createXlsxFile(resolvedPath: string, payload: CreateDocumentPayload): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(payload.sheetName || "Sheet1");

  if (Array.isArray(payload.headers) && payload.headers.length > 0) {
    const headerRow = ws.addRow(payload.headers);
    headerRow.font = { bold: true };
  }

  // Some models put {"cell":"A2","value":5} objects into rows instead of plain values.
  const asRef = (item: unknown): { cell: string; value?: string | number | boolean | null } | null => {
    try {
      const o = typeof item === "string" && item.trim().startsWith("{") ? JSON.parse(item) : item;
      return o && typeof o === "object" && /^[A-Z]{1,3}[1-9]\d*$/i.test(String(o.cell)) ? o : null;
    } catch {
      return null;
    }
  };
  for (const row of Array.isArray(payload.rows) ? payload.rows : []) {
    const items: unknown[] = Array.isArray(row) ? row : [row];
    const refs = items.map(asRef);
    if (items.length > 0 && refs.every(Boolean)) {
      for (const ref of refs) ws.getCell(ref!.cell).value = typeof ref!.value === "string" ? asCell(ref!.value) : (ref!.value ?? null);
    } else {
      ws.addRow(row);
    }
  }

  const text = payload.content ?? payload.paragraphs?.join("\n") ?? "";
  if (ws.rowCount <= (payload.headers?.length ? 1 : 0) && text.trim()) {
    const table = tableFromText(text);
    if (ws.rowCount === 1 && String(table[0]) === String(payload.headers)) table.shift();
    table.forEach((row) => ws.addRow(row));
    if (!payload.headers?.length && table.length > 1) ws.getRow(1).font = { bold: true };
  }

  if (Array.isArray(payload.cells)) {
    for (const c of payload.cells) {
      const target = ws.getCell(c.cell);
      if (c.formula) {
        const cleanFormula = c.formula.replace(/^=/, "");
        const computed = tryComputeSimpleFormulaResult(ws, cleanFormula);
        target.value = computed !== undefined ? { formula: cleanFormula, result: computed } : { formula: cleanFormula };
      } else {
        target.value = c.value ?? null;
      }
    }
  }

  // A formula given as text ("=SUM(B2:B4)") must count, not stand there as text.
  ws.eachRow((row) =>
    row.eachCell((cell) => {
      if (typeof cell.value !== "string" || !FORMULA_TEXT.test(cell.value)) return;
      const formula = cell.value.slice(1).trim();
      cell.value = { formula };
    }),
  );

  completeTotals(ws);
  // Last, when every formula is in its final form.
  ws.eachRow((row) =>
    row.eachCell((cell) => {
      if (!cell.formula) return;
      const result = tryComputeSimpleFormulaResult(ws, cell.formula);
      if (result !== undefined) cell.value = { formula: cell.formula, result };
    }),
  );
  styleSheet(ws);
  await wb.xlsx.writeFile(resolvedPath);
}

/**
 * A model that forgets the header row writes SUM(B1:B3) under four rows, and the total misses the last amount.
 * The closing total of a new table takes in every plain number down to the row above it, and never itself.
 */
function completeTotals(ws: ExcelJS.Worksheet): void {
  const n = ws.rowCount;
  const row = ws.getRow(n);
  if (n < 3 || !isTotalRow(Array.isArray(row.values) ? row.values.slice(1) : [])) return;
  /** A formula such as =C5-D5 is an amount of its own row; one that reaches other rows is a subtotal. */
  const sameRow = (v: ExcelJS.CellValue, r: number) =>
    v !== null && typeof v === "object" && "formula" in v && ((v.formula ?? "").match(/[A-Z]+\$?\d+/gi) ?? []).every((ref) => ref.endsWith(String(r)) && /[A-Z$]$/i.test(ref.slice(0, -String(r).length)));
  row.eachCell((cell) => {
    const m = /^SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/i.exec(cell.formula ?? "");
    if (!m || colLettersToNum(m[1]) !== Number(cell.col) || colLettersToNum(m[3]) !== Number(cell.col)) return;
    const [from, to] = [Number(m[2]), Number(m[4])];
    const missed = Array.from({ length: Math.max(0, n - 1 - to) }, (_, i) => ws.getCell(to + 1 + i, Number(cell.col)).value);
    if (from >= n || to === n - 1 || !missed.every((v, i) => typeof v === "number" || sameRow(v, to + 1 + i))) return;
    cell.value = { formula: `SUM(${m[1]}${from}:${m[3]}${n - 1})` };
  });
}

/** A new cell without a look of its own takes the number format and the look of the table it joins. */
function matchNeighbours(cell: ExcelJS.Cell): void {
  const [r, c] = [Number(cell.row), Number(cell.col)];
  if (r < 3 || cell.value === null || cell.numFmt || Object.keys(cell.font ?? {}).length > 0 || cell.fill) return;
  const above = cell.worksheet.getCell(r - 1, c);
  if (above.value === null) return;
  cell.style = structuredClone(above.style);
  const row = cell.worksheet.getRow(r);
  if (!row.height && cell.worksheet.getRow(r - 1).height) row.height = cell.worksheet.getRow(r - 1).height;
  if (!isTotalRow(Array.isArray(row.values) ? row.values.slice(1) : [])) return;
  cell.font = { ...cell.font, bold: true };
  let label = 1;
  while (label < c && row.getCell(label).value === null) label++;
  const fill = row.getCell(label).fill;
  if (label < c && fill) cell.fill = structuredClone(fill);
}

/** Header colour, column widths, right-aligned numbers and a marked total, as a person would do it. */
function styleSheet(ws: ExcelJS.Worksheet): void {
  const last = ws.rowCount;
  if (last < 2) return;
  const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
  const first = ws.getRow(1);
  const header = first.font?.bold === true || (first.actualCellCount > 1 && Array.isArray(first.values) && first.values.every((v) => v === undefined || (typeof v === "string" && !/^\d/.test(v))));
  ws.eachRow((row, n) => {
    const head = header && n === 1;
    const total = n === last && isTotalRow(Array.isArray(row.values) ? row.values.slice(1) : []);
    row.height = head ? 24 : 20;
    row.eachCell({ includeEmpty: false }, (cell) => {
      const v = cell.value;
      const isNumber = typeof v === "number" || (v !== null && typeof v === "object" && "formula" in v);
      cell.font = { name: "Calibri", size: 11, bold: head || total, color: { argb: head ? "FFFFFFFF" : `FF${INK}` } };
      cell.alignment = { vertical: "middle", horizontal: isNumber ? "right" : undefined, indent: isNumber ? 0 : 1 };
      cell.border = { bottom: { style: "thin", color: { argb: "FFD5DAE3" } } };
      if (head) cell.fill = fill(`FF${ACCENT}`);
      else if (total) cell.fill = fill("FFEEF2F9");
    });
  });
  for (let c = 1; c <= ws.columnCount; c++) {
    const column = ws.getColumn(c);
    let longest = 0;
    let numbers = false;
    column.eachCell((cell) => {
      longest = Math.max(longest, String(cell.text ?? "").length);
      if (Number(cell.row) > 1 && cell.alignment?.horizontal === "right") numbers = true;
    });
    column.width = Math.min(48, Math.max(12, longest + 6));
    const values: number[] = [];
    column.eachCell((cell) => {
      const n = typeof cell.value === "number" ? cell.value : cell.formula ? cell.result : undefined;
      if (typeof n === "number") values.push(n);
    });
    // One format for the whole column: no "500." and no column that mixes 12.5 with 12.50.
    const share = header && /%|margin|маржа|рентаб/i.test(ws.getCell(1, c).text) && values.every((n) => Math.abs(n) <= 1);
    const format = share ? "0.0%" : values.every(Number.isInteger) ? "#,##0" : "#,##0.00";
    column.eachCell((cell) => {
      if ((typeof cell.value === "number" || cell.formula) && !cell.numFmt) cell.numFmt = format;
    });
    if (numbers && header) ws.getCell(1, c).alignment = { vertical: "middle", horizontal: "right" };
  }
  if (header) ws.views = [{ state: "frozen", ySplit: 1 }];
}

async function createSimplePdfFile(resolvedPath: string, payload: CreateDocumentPayload): Promise<{ unicodeFontUsed: boolean }> {
  const fontPath = findUnicodeTtfFont();
  const textBlocks = [
    ...(payload.title ? [payload.title] : []),
    ...(Array.isArray(payload.paragraphs)
      ? payload.paragraphs
      : typeof payload.content === "string"
        ? payload.content.split(/\r?\n/)
        : []),
  ];
  const combined = textBlocks.join("\n");
  const hasNonLatin1 = /[^\u0000-\u00FF]/.test(combined);

  if (hasNonLatin1 && !fontPath) {
    throw new Error(
      "Cannot create PDF with non-Latin characters (e.g., Cyrillic): no Unicode TTF system font was found on this machine.",
    );
  }

  const PDFDocument = await loadPdfKit();
  const logo = await readLogo(payload.logoPath, 130, 52);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 54 });
    const stream = fsSync.createWriteStream(resolvedPath);

    stream.on("finish", () => resolve({ unicodeFontUsed: Boolean(fontPath) }));
    stream.on("error", reject);
    doc.on("error", reject);

    doc.pipe(stream);
    if (fontPath) {
      doc.font(fontPath);
    }
    if (logo) {
      doc.image(logo.data, 54, 54, { width: logo.width });
      doc.y = 54 + logo.height + 22;
      doc.x = 54;
    }

    if (payload.title) {
      doc.fontSize(18).text(payload.title, { paragraphGap: 10 });
    }

    doc.fontSize(11);
    const paras = Array.isArray(payload.paragraphs)
      ? payload.paragraphs
      : typeof payload.content === "string"
        ? payload.content.split(/\r?\n/)
        : [];

    for (const para of paras) {
      doc.text(para, { paragraphGap: 6 });
    }

    doc.end();
  });
}

export async function createDocument(
  resolvedPath: string,
  payload: CreateDocumentPayload,
): Promise<{ path: string; format: string; created: true; details?: string }> {
  const ext = path.extname(resolvedPath).toLowerCase();
  await fs.mkdir(path.dirname(resolvedPath), { recursive: true });

  if (ext === ".txt" || ext === ".md" || ext === ".markdown") {
    const body =
      typeof payload.content === "string"
        ? payload.content
        : [
            ...(payload.title ? [ext === ".txt" ? payload.title : `# ${payload.title}`, ""] : []),
            ...(payload.paragraphs ?? []),
          ].join("\n");
    await fs.writeFile(resolvedPath, body, "utf8");
    return { path: resolvedPath, format: ext.slice(1), created: true };
  }

  if (ext === ".csv") {
    let csvText: string;
    if (Array.isArray(payload.rows) || Array.isArray(payload.headers)) {
      const allRows = [
        ...(payload.headers ? [payload.headers] : []),
        ...(payload.rows ?? []),
      ];
      csvText = serializeCsv(allRows);
    } else {
      csvText = payload.content ?? "";
    }
    await fs.writeFile(resolvedPath, csvText, "utf8");
    return { path: resolvedPath, format: "csv", created: true };
  }

  if (ext === ".docx") {
    await createDocxFile(resolvedPath, payload);
    return { path: resolvedPath, format: "docx", created: true };
  }

  if (ext === ".xlsx") {
    await createXlsxFile(resolvedPath, payload);
    return { path: resolvedPath, format: "xlsx", created: true };
  }

  if (ext === ".pptx") {
    const res = await createPptxDocument(resolvedPath, payload as unknown as CreatePptxPayload);
    return { path: res.path, format: "pptx", created: true, details: "Created PowerPoint with " + res.slideCount + " slide(s)." };
  }

  if (ext === ".pdf") {
    const { unicodeFontUsed } = await createSimplePdfFile(resolvedPath, payload);
    return {
      path: resolvedPath,
      format: "pdf",
      created: true,
      details: unicodeFontUsed ? "Simple PDF created with embedded Unicode font." : "Simple PDF created.",
    };
  }

  throw new Error(
    `Creating "${ext || "(no extension)"}" files is not supported. Supported formats for creation: .txt, .md, .csv, .docx, .xlsx, .pdf.`,
  );
}

/**
 * In-place DOCX editing via JSZip + word/document.xml so existing styles,
 * headers, footers, tables, and run formatting are preserved.
 */
async function editDocxInPlace(
  resolvedPath: string,
  payload: EditDocumentPayload,
): Promise<{ edited: true; details: string }> {
  const buf = await fs.readFile(resolvedPath);
  if (isOle2EncryptedContainer(buf)) {
    throw new Error("Cannot edit encrypted or password-protected DOCX file.");
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buf);
  } catch {
    throw new Error("Cannot edit DOCX file: archive is damaged or not a valid .docx file.");
  }

  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    throw new Error("Cannot edit DOCX file: missing word/document.xml.");
  }
  let xml = await docXmlFile.async("string");

  if (payload.mode === "append") {
    const lines = Array.isArray(payload.paragraphs)
      ? payload.paragraphs
      : typeof payload.content === "string"
        ? payload.content.split(/\r?\n/)
        : [];
    if (lines.length === 0) {
      throw new Error("Nothing to append: provide 'content' or 'paragraphs'.");
    }

    const insertedXml = lines
      .map(
        (line) =>
          `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`,
      )
      .join("");

    const sectIdx = xml.lastIndexOf("<w:sectPr");
    const bodyCloseIdx = xml.lastIndexOf("</w:body>");
    if (bodyCloseIdx < 0) {
      throw new Error("Cannot edit DOCX file safely: unexpected word/document.xml structure (no </w:body>).");
    }

    const insertAt = sectIdx >= 0 && sectIdx < bodyCloseIdx ? sectIdx : bodyCloseIdx;
    xml = xml.slice(0, insertAt) + insertedXml + xml.slice(insertAt);
    zip.file("word/document.xml", xml);
    const outBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    await fs.writeFile(resolvedPath, outBuf);
    return {
      edited: true,
      details: `Appended ${lines.length} paragraph(s) while preserving existing DOCX formatting, styles, headers, and tables.`,
    };
  }

  if (payload.mode === "replace") {
    const findStr = payload.find ?? "";
    const replaceStr = payload.replace ?? "";
    if (!findStr) {
      throw new Error("Missing 'find' text for DOCX replace.");
    }

    const escapedFind = escapeXml(findStr);
    const escapedReplace = escapeXml(replaceStr);
    let replacements = 0;

    // Replace only inside <w:t ...>...</w:t> elements so XML structure and <w:rPr> formatting stay intact
    xml = xml.replace(/(<w:t(?:\s[^>]*)?>)([\s\S]*?)(<\/w:t>)/g, (full, open, inner, close) => {
      if (!inner.includes(escapedFind)) return full;
      if (!payload.replaceAll && replacements > 0) return full;
      if (payload.replaceAll) {
        const parts = inner.split(escapedFind);
        replacements += parts.length - 1;
        return open + parts.join(escapedReplace) + close;
      }
      replacements += 1;
      const idx = inner.indexOf(escapedFind);
      return open + inner.slice(0, idx) + escapedReplace + inner.slice(idx + escapedFind.length) + close;
    });

    if (replacements === 0) {
      throw new Error(
        `Refused DOCX replace: "${findStr}" was not found inside a single formatted text run. It may be absent or split across multiple styled XML runs; refusing to strip formatting to force a replacement.`,
      );
    }

    zip.file("word/document.xml", xml);
    const outBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    await fs.writeFile(resolvedPath, outBuf);
    return {
      edited: true,
      details: `Replaced ${replacements} occurrence(s) in place while preserving existing DOCX formatting.`,
    };
  }

  throw new Error(
    `Edit mode "${payload.mode}" is not supported for .docx files (supported: "append", "replace"). Refusing to rewrite the document to avoid losing formatting.`,
  );
}

/**
 * In-place XLSX editing via ExcelJS so existing sheets, styles, and formulas are preserved.
 */
async function editXlsxInPlace(
  resolvedPath: string,
  payload: EditDocumentPayload,
): Promise<{ edited: true; details: string }> {
  const buf = await fs.readFile(resolvedPath);
  if (isOle2EncryptedContainer(buf)) {
    throw new Error("Cannot edit encrypted or password-protected XLSX file.");
  }

  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch (err) {
    throw new Error(
      `Cannot edit XLSX file (damaged or invalid workbook): ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (payload.mode === "add_sheet") {
    const name = (payload.sheetName || payload.sheet || "").trim();
    if (!name) throw new Error("Missing 'sheetName' for add_sheet.");
    if (wb.getWorksheet(name)) {
      throw new Error(`Worksheet "${name}" already exists.`);
    }
    const ws = wb.addWorksheet(name);
    if (Array.isArray(payload.rows)) {
      for (const r of payload.rows) ws.addRow(r);
    }
    await wb.xlsx.writeFile(resolvedPath);
    return { edited: true, details: `Added worksheet "${name}" while preserving existing sheets and formulas.` };
  }

  const getTargetSheet = (name?: string): ExcelJS.Worksheet => {
    const ws = name ? wb.getWorksheet(name) : wb.worksheets[0];
    if (!ws) {
      throw new Error(
        name
          ? `Worksheet "${name}" not found. Available: ${wb.worksheets.map((s) => s.name).join(", ")}`
          : "Workbook has no worksheets.",
      );
    }
    return ws;
  };

  if (payload.mode === "set_cells") {
    const cells = payload.cells;
    if (!Array.isArray(cells) || cells.length === 0) {
      throw new Error("Missing 'cells' array for XLSX set_cells.");
    }
    const touched: ExcelJS.Cell[] = [];
    for (const item of cells) {
      const ws = getTargetSheet(item.sheet ?? payload.sheet);
      const cell = ws.getCell(item.cell);
      if (item.formula) {
        const cleanFormula = item.formula.replace(/^=/, "");
        const computed = tryComputeSimpleFormulaResult(ws, cleanFormula);
        cell.value =
          computed !== undefined
            ? { formula: cleanFormula, result: computed }
            : { formula: cleanFormula };
      } else {
        cell.value = item.value ?? null;
      }
      touched.push(cell);
    }
    touched.forEach(matchNeighbours);
    await wb.xlsx.writeFile(resolvedPath);
    return {
      edited: true,
      details: `Updated ${cells.length} cell(s) while preserving existing sheets, styles, and formulas.`,
    };
  }

  if (payload.mode === "append_rows") {
    if (!Array.isArray(payload.rows) || payload.rows.length === 0) {
      throw new Error("Missing 'rows' array for XLSX append_rows.");
    }
    const ws = getTargetSheet(payload.sheet);
    const added = payload.rows.map((row) => ws.addRow(row));
    for (const row of added) {
      row.eachCell((cell) => {
        // A formula given as text must count here too.
        if (typeof cell.value === "string" && FORMULA_TEXT.test(cell.value)) {
          const formula = cell.value.slice(1).trim();
          const result = tryComputeSimpleFormulaResult(ws, formula);
          cell.value = result !== undefined ? { formula, result } : { formula };
        }
        matchNeighbours(cell);
      });
    }
    await wb.xlsx.writeFile(resolvedPath);
    return {
      edited: true,
      details: `Appended ${payload.rows.length} row(s) to "${ws.name}" while preserving existing formatting and formulas.`,
    };
  }

  throw new Error(
    `Edit mode "${payload.mode}" is not supported for .xlsx files (supported: "set_cells", "append_rows", "add_sheet"). Refusing to overwrite to avoid losing formulas or formatting.`,
  );
}

export async function editDocument(
  resolvedPath: string,
  payload: EditDocumentPayload,
): Promise<{ path: string; format: string; edited: true; details: string }> {
  const ext = path.extname(resolvedPath).toLowerCase();

  if (ext === ".pdf") {
    throw new Error(
      "Editing existing PDF files in place is not supported because it can break layout and embedded fonts. Read the PDF and create a new .pdf or .docx file instead.",
    );
  }

  if (ext === ".txt" || ext === ".md" || ext === ".markdown") {
    const existing = await fs.readFile(resolvedPath, "utf8");
    if (payload.mode === "append") {
      const addition = payload.content ?? (payload.paragraphs ?? []).join("\n");
      const sep = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
      await fs.writeFile(resolvedPath, existing + sep + addition, "utf8");
      return { path: resolvedPath, format: ext.slice(1), edited: true, details: "Appended text." };
    }
    if (payload.mode === "replace") {
      const findStr = payload.find ?? "";
      if (!findStr) throw new Error("Missing 'find' string for replace.");
      if (!existing.includes(findStr)) {
        throw new Error(`Text "${findStr}" was not found in ${path.basename(resolvedPath)}.`);
      }
      const next = payload.replaceAll
        ? existing.split(findStr).join(payload.replace ?? "")
        : existing.replace(findStr, payload.replace ?? "");
      await fs.writeFile(resolvedPath, next, "utf8");
      return { path: resolvedPath, format: ext.slice(1), edited: true, details: "Replaced text." };
    }
    if (payload.mode === "overwrite") {
      await fs.writeFile(resolvedPath, payload.content ?? "", "utf8");
      return { path: resolvedPath, format: ext.slice(1), edited: true, details: "Overwrote file." };
    }
    throw new Error(`Edit mode "${payload.mode}" is not supported for ${ext} files (supported: "append", "replace", "overwrite").`);
  }

  if (ext === ".csv") {
    const existing = await fs.readFile(resolvedPath, "utf8");
    const rows = parseCsv(existing);
    if (payload.mode === "append_rows") {
      if (!Array.isArray(payload.rows) || payload.rows.length === 0) {
        throw new Error("Missing 'rows' for CSV append_rows.");
      }
      const nextRows = [...rows, ...payload.rows];
      await fs.writeFile(resolvedPath, serializeCsv(nextRows), "utf8");
      return { path: resolvedPath, format: "csv", edited: true, details: `Appended ${payload.rows.length} CSV row(s).` };
    }
    if (payload.mode === "update_cell") {
      const rIdx = Number(payload.row ?? 0) - 1;
      const cIdx = Number(payload.column ?? 0) - 1;
      if (rIdx < 0 || cIdx < 0) throw new Error("CSV update_cell requires 1-based 'row' and 'column'.");
      while (rows.length <= rIdx) rows.push([]);
      while (rows[rIdx].length <= cIdx) rows[rIdx].push("");
      rows[rIdx][cIdx] = payload.value === null || payload.value === undefined ? "" : String(payload.value);
      await fs.writeFile(resolvedPath, serializeCsv(rows), "utf8");
      return { path: resolvedPath, format: "csv", edited: true, details: `Updated CSV cell (${rIdx + 1}, ${cIdx + 1}).` };
    }
    if (payload.mode === "overwrite") {
      const text = Array.isArray(payload.rows) ? serializeCsv(payload.rows) : (payload.content ?? "");
      await fs.writeFile(resolvedPath, text, "utf8");
      return { path: resolvedPath, format: "csv", edited: true, details: "Overwrote CSV file." };
    }
    throw new Error(`Edit mode "${payload.mode}" is not supported for .csv files (supported: "append_rows", "update_cell", "overwrite").`);
  }

  if (ext === ".docx" || ext === ".docm" || ext === ".dotx") {
    const res = await editDocxInPlace(resolvedPath, payload);
    return { path: resolvedPath, format: ext.slice(1), ...res };
  }

  if (ext === ".xlsx" || ext === ".xlsm" || ext === ".xltx") {
    const res = await editXlsxInPlace(resolvedPath, payload);
    return { path: resolvedPath, format: ext.slice(1), ...res };
  }

  if (ext === ".pptx" || ext === ".pptm" || ext === ".ppsx") {
    return editPptxInPlace(resolvedPath, payload as unknown as Parameters<typeof editPptxInPlace>[1]);
  }

  throw new Error(
    `Editing "${ext || "(no extension)"}" files is not supported. Supported formats for editing: .txt, .md, .csv, .docx, .xlsx.`,
  );
}
