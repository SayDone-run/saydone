import {
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFTextField,
  rgb,
  type PDFFont,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { PNG } from "pngjs";
import { containsArabic, loadUnicodeFontBytes, shapeTextForPdf } from "./unicodeFont";

const execFileAsync = promisify(execFile);

export type PdfFieldType = "text" | "checkbox" | "radio" | "dropdown" | "date" | "signature";

export interface PdfRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DetectedPdfField {
  name: string;
  type: PdfFieldType;
  page: number; // 1-based
  rect?: PdfRect;
  options?: string[];
  maxLength?: number;
  isComb?: boolean;
  combCells?: number;
  readOnly?: boolean;
  required?: boolean;
  currentValue?: string | boolean;
  isSignatureOrDeclaration: boolean;
  source: "acroform" | "flat_box" | "flat_line" | "flat_comb";
}

export interface PdfFormInspection {
  sourcePath: string;
  pageCount: number;
  kind: "fillable_acroform" | "xfa_unsupported" | "flat_or_scanned";
  hasXfa: boolean;
  hasDigitalSignature: boolean;
  warnings: string[];
  fields: DetectedPdfField[];
}

export interface FlatFieldPlacement {
  name: string;
  page: number; // 1-based
  rect: PdfRect;
  value: string;
  align?: "left" | "center" | "right";
  combCells?: number;
  fontSize?: number;
}

const DECLARATION_FIELD_RE =
  /(?:sign|signature|attest|perjury|declar|certif|consent|agree|terms|подпис|декларац|соглас|подтвержд|توقيع)/iu;

const DATE_FIELD_RE = /(?:date|dob|birth|дата|تاريخ)/iu;

export function isDeclarationOrSignatureField(name: string, type: PdfFieldType): boolean {
  if (type === "signature") return true;
  return DECLARATION_FIELD_RE.test(name);
}

function detectDigitalSignatureRaw(bytes: Uint8Array): boolean {
  const sample = Buffer.from(bytes).toString("latin1");
  return /\/ByteRange\s*\[/.test(sample) || /\/FT\s*\/Sig\b/.test(sample);
}

function getFieldPageAndRect(
  pdfDoc: PDFDocument,
  field: { acroField: { getWidgets: () => Array<{ getRectangle: () => PdfRect; P?: () => unknown }> } },
): { page: number; rect?: PdfRect } {
  const widgets = field.acroField.getWidgets();
  if (widgets.length === 0) return { page: 1 };
  const w = widgets[0];
  const rect = w.getRectangle();
  const pages = pdfDoc.getPages();
  let pageNum = 1;
  try {
    const pRef = typeof w.P === "function" ? w.P() : undefined;
    if (pRef) {
      const idx = pages.findIndex((p) => p.ref === pRef);
      if (idx >= 0) pageNum = idx + 1;
    }
  } catch {
    // default to page 1
  }
  return { page: pageNum, rect };
}

// ---------- Flat / Scanned PDF Box, Line & Comb Detector (via pdftoppm + pngjs) ----------

async function renderPdfPagesToPng(pdfPath: string, dpi = 150): Promise<{ dir: string; files: string[] } | null> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sd-pdf-render-"));
  const prefix = path.join(tmpDir, "page");
  try {
    await execFileAsync("pdftoppm", ["-png", "-r", String(dpi), pdfPath, prefix], { timeout: 30000 });
    const entries = (await fs.readdir(tmpDir))
      .filter((f) => f.endsWith(".png"))
      .sort();
    return { dir: tmpDir, files: entries.map((f) => path.join(tmpDir, f)) };
  } catch {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    return null;
  }
}

function isDarkPixel(png: PNG, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return false;
  const idx = (y * png.width + x) * 4;
  const lum = 0.299 * png.data[idx] + 0.587 * png.data[idx + 1] + 0.114 * png.data[idx + 2];
  return lum < 175;
}

/**
 * Detects horizontal underline blanks, rectangular input boxes, and comb-cell rows
 * from a rendered PNG of a flat/scanned PDF page.
 */
function detectFlatFieldsInPng(
  png: PNG,
  pageNumber: number,
  pageWidthPt: number,
  pageHeightPt: number,
): DetectedPdfField[] {
  const scaleX = pageWidthPt / png.width;
  const scaleY = pageHeightPt / png.height;
  const detected: DetectedPdfField[] = [];

  // 1. Scan for horizontal dark segments (>= 60px wide, thin <= 4px tall)
  const hLines: Array<{ y: number; x1: number; x2: number }> = [];
  for (let y = 10; y < png.height - 10; y++) {
    let runStart = -1;
    for (let x = 0; x <= png.width; x++) {
      const dark = x < png.width && isDarkPixel(png, x, y);
      if (dark && runStart === -1) {
        runStart = x;
      } else if (!dark && runStart !== -1) {
        const len = x - runStart;
        if (len >= 55) {
          // Merge with immediately adjacent y row if same x span
          const prev = hLines.find(
            (l) => Math.abs(l.y - y) <= 3 && Math.abs(l.x1 - runStart) <= 4 && Math.abs(l.x2 - (x - 1)) <= 4,
          );
          if (!prev) {
            hLines.push({ y, x1: runStart, x2: x - 1 });
          }
        }
        runStart = -1;
      }
    }
  }

  // 2. Pair parallel horizontal lines with matching x1/x2 and vertical borders -> rectangular boxes / comb rows
  const usedLineIdx = new Set<number>();
  let boxSeq = 1;
  let combSeq = 1;
  let lineSeq = 1;

  for (let i = 0; i < hLines.length; i++) {
    if (usedLineIdx.has(i)) continue;
    const top = hLines[i];
    for (let j = i + 1; j < hLines.length; j++) {
      if (usedLineIdx.has(j)) continue;
      const bot = hLines[j];
      const hPx = bot.y - top.y;
      if (hPx < 16 || hPx > 90) continue;
      if (Math.abs(top.x1 - bot.x1) > 5 || Math.abs(top.x2 - bot.x2) > 5) continue;

      // Verify left and right vertical edges exist
      let leftDark = 0;
      let rightDark = 0;
      for (let yy = top.y; yy <= bot.y; yy++) {
        if (isDarkPixel(png, top.x1, yy) || isDarkPixel(png, top.x1 + 1, yy)) leftDark++;
        if (isDarkPixel(png, top.x2, yy) || isDarkPixel(png, top.x2 - 1, yy)) rightDark++;
      }
      if (leftDark < hPx * 0.7 || rightDark < hPx * 0.7) continue;

      // Check for internal vertical dividers -> comb cells!
      const dividers: number[] = [];
      for (let x = top.x1 + 10; x < top.x2 - 10; x++) {
        let vDark = 0;
        for (let yy = top.y + 2; yy <= bot.y - 2; yy++) {
          if (isDarkPixel(png, x, yy)) vDark++;
        }
        if (vDark >= (hPx - 4) * 0.75) {
          if (dividers.length === 0 || x - dividers[dividers.length - 1] > 6) {
            dividers.push(x);
          }
        }
      }

      // Check interior is mostly empty (blank field, not filled paragraph box)
      let interiorDark = 0;
      let interiorTotal = 0;
      for (let yy = top.y + 4; yy < bot.y - 4; yy += 2) {
        for (let xx = top.x1 + 4; xx < top.x2 - 4; xx += 2) {
          interiorTotal++;
          if (isDarkPixel(png, xx, yy)) interiorDark++;
        }
      }
      const density = interiorTotal > 0 ? interiorDark / interiorTotal : 1;
      const isComb = dividers.length >= 2;
      if (!isComb && density > 0.08) continue;

      usedLineIdx.add(i);
      usedLineIdx.add(j);

      const pdfX = top.x1 * scaleX;
      const pdfW = (top.x2 - top.x1) * scaleX;
      const pdfH = hPx * scaleY;
      const pdfY = pageHeightPt - bot.y * scaleY;

      if (isComb) {
        const cellCount = dividers.length + 1;
        detected.push({
          name: `page${pageNumber}_comb_${combSeq++}`,
          type: "text",
          page: pageNumber,
          rect: { x: pdfX, y: pdfY, width: pdfW, height: pdfH },
          isComb: true,
          combCells: cellCount,
          maxLength: cellCount,
          isSignatureOrDeclaration: false,
          source: "flat_comb",
        });
      } else {
        detected.push({
          name: `page${pageNumber}_box_${boxSeq++}`,
          type: "text",
          page: pageNumber,
          rect: { x: pdfX, y: pdfY, width: pdfW, height: pdfH },
          isSignatureOrDeclaration: false,
          source: "flat_box",
        });
      }
      break;
    }
  }

  // 3. Remaining unpaired horizontal lines with empty space directly above -> underline blanks
  for (let i = 0; i < hLines.length; i++) {
    if (usedLineIdx.has(i)) continue;
    const line = hLines[i];
    const widthPx = line.x2 - line.x1;
    if (widthPx < 75 || widthPx > png.width * 0.85) continue;
    // Check 18px strip directly above line is mostly blank
    let darkAbove = 0;
    let totalAbove = 0;
    const topY = Math.max(0, line.y - 20);
    for (let yy = topY; yy < line.y - 3; yy += 2) {
      for (let xx = line.x1 + 4; xx < line.x2 - 4; xx += 3) {
        totalAbove++;
        if (isDarkPixel(png, xx, yy)) darkAbove++;
      }
    }
    if (totalAbove > 0 && darkAbove / totalAbove < 0.03) {
      const pdfX = line.x1 * scaleX;
      const pdfW = widthPx * scaleX;
      const pdfH = 16;
      const pdfY = pageHeightPt - line.y * scaleY + 1;
      detected.push({
        name: `page${pageNumber}_line_${lineSeq++}`,
        type: "text",
        page: pageNumber,
        rect: { x: pdfX, y: pdfY, width: pdfW, height: pdfH },
        isSignatureOrDeclaration: false,
        source: "flat_line",
      });
    }
  }

  return detected;
}

export async function inspectPdfForm(filePath: string): Promise<PdfFormInspection> {
  const bytes = new Uint8Array(await fs.readFile(filePath));
  const hasDigitalSignature = detectDigitalSignatureRaw(bytes);
  const warnings: string[] = [];

  if (hasDigitalSignature) {
    warnings.push(
      "WARNING: This PDF contains an existing digital signature. Editing or filling this document will invalidate/break the existing digital signature.",
    );
  }

  const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pageCount = pdfDoc.getPageCount();
  // Detect XFA BEFORE calling pdfDoc.getForm() (pdf-lib strips XFA when getForm() runs!)
  let hasXfa = false;
  try {
    const acroFormRef = pdfDoc.catalog.get(PDFName.of("AcroForm"));
    const acroDict = acroFormRef ? pdfDoc.context.lookup(acroFormRef) : undefined;
    if (acroDict instanceof PDFDict) {
      hasXfa = acroDict.has(PDFName.of("XFA"));
    }
  } catch {
    hasXfa = false;
  }
  const form = pdfDoc.getForm();
  if (!hasXfa) {
    try {
      hasXfa = form.hasXFA();
    } catch {
      // ignore
    }
  }

  const acroFields = form.getFields();
  if (hasXfa && acroFields.length === 0) {
    warnings.push(
      "UNSUPPORTED XFA FORM: This PDF uses Adobe XFA dynamic forms with no static AcroForm fields, which cannot be reliably filled without risking layout distortion. Please obtain a standard AcroForm or flat PDF version of the form.",
    );
    return {
      sourcePath: filePath,
      pageCount,
      kind: "xfa_unsupported",
      hasXfa: true,
      hasDigitalSignature,
      warnings,
      fields: [],
    };
  }
  if (hasXfa && acroFields.length > 0) {
    warnings.push(
      "NOTE: This PDF is a hybrid XFA + AcroForm document. SayDone fills its standard AcroForm fields and saves a clean standard AcroForm copy.",
    );
  }
  if (acroFields.length > 0) {
    const fields: DetectedPdfField[] = [];
    for (const f of acroFields) {
      const name = f.getName();
      const { page, rect } = getFieldPageAndRect(pdfDoc, f as unknown as Parameters<typeof getFieldPageAndRect>[1]);
      let type: PdfFieldType = "text";
      let options: string[] | undefined;
      let maxLength: number | undefined;
      let isComb = false;
      let currentValue: string | boolean | undefined;

      if (f instanceof PDFTextField) {
        type = DATE_FIELD_RE.test(name) ? "date" : "text";
        maxLength = f.getMaxLength();
        isComb = f.isCombed();
        currentValue = f.getText() ?? "";
      } else if (f instanceof PDFCheckBox) {
        type = "checkbox";
        currentValue = f.isChecked();
      } else if (f instanceof PDFRadioGroup) {
        type = "radio";
        options = f.getOptions();
        currentValue = f.getSelected() ?? "";
      } else if (f instanceof PDFDropdown) {
        type = "dropdown";
        options = f.getOptions();
        currentValue = f.getSelected().join(", ");
      } else if (f instanceof PDFOptionList) {
        type = "dropdown";
        options = f.getOptions();
        currentValue = f.getSelected().join(", ");
      } else {
        // Check if /FT is /Sig
        const ft = f.acroField.dict.lookup(PDFName.of("FT"));
        if (ft && ft.toString() === "/Sig") {
          type = "signature";
        }
      }

      fields.push({
        name,
        type,
        page,
        rect,
        options,
        maxLength,
        isComb,
        combCells: isComb && maxLength ? maxLength : undefined,
        readOnly: f.isReadOnly(),
        required: f.isRequired(),
        currentValue,
        isSignatureOrDeclaration: isDeclarationOrSignatureField(name, type),
        source: "acroform",
      });
    }

    return {
      sourcePath: filePath,
      pageCount,
      kind: "fillable_acroform",
      hasXfa: false,
      hasDigitalSignature,
      warnings,
      fields,
    };
  }

  // No AcroForm fields -> flat or scanned PDF; run visual box/line/comb detection
  const flatFields: DetectedPdfField[] = [];
  const rendered = await renderPdfPagesToPng(filePath, 150);
  if (rendered) {
    try {
      const pages = pdfDoc.getPages();
      for (let idx = 0; idx < Math.min(rendered.files.length, pages.length, 10); idx++) {
        const buf = await fs.readFile(rendered.files[idx]);
        const png = PNG.sync.read(buf);
        const { width, height } = pages[idx].getSize();
        flatFields.push(...detectFlatFieldsInPng(png, idx + 1, width, height));
      }
    } finally {
      await fs.rm(rendered.dir, { recursive: true, force: true }).catch(() => {});
    }
  } else {
    warnings.push("Flat/scanned PDF detected, but pdftoppm is unavailable for automatic box/line detection; explicit coordinates can still be supplied.");
  }

  return {
    sourcePath: filePath,
    pageCount,
    kind: "flat_or_scanned",
    hasXfa: false,
    hasDigitalSignature,
    warnings,
    fields: flatFields,
  };
}

function fitFontSize(font: PDFFont, text: string, maxWidth: number, maxHeight: number, preferredSize = 11): number {
  let size = Math.min(preferredSize, Math.max(6, maxHeight * 0.72));
  const minSize = 6;
  while (size > minSize) {
    const w = font.widthOfTextAtSize(text, size);
    if (w <= maxWidth) break;
    size -= 0.5;
  }
  return Math.max(minSize, size);
}

export async function fillPdfForm(input: {
  sourcePath: string;
  outputPath: string;
  values: Record<string, string | boolean>;
  flatPlacements?: FlatFieldPlacement[];
  explicitDeclarationConfirmed?: boolean;
}): Promise<{
  outputPath: string;
  filledFields: string[];
  skippedFields: Array<{ name: string; reason: string }>;
  warnings: string[];
  filledRects: Array<{ page: number; rect: PdfRect }>;
}> {
  const inspection = await inspectPdfForm(input.sourcePath);
  if (inspection.kind === "xfa_unsupported") {
    throw new Error(inspection.warnings.find((w) => w.includes("XFA")) ?? "Unsupported XFA PDF form.");
  }

  const bytes = new Uint8Array(await fs.readFile(input.sourcePath));
  const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  pdfDoc.registerFontkit(fontkit);
  const { bytes: fontBytes } = await loadUnicodeFontBytes();
  const unicodeFont = await pdfDoc.embedFont(fontBytes, { subset: true });

  const filledFields: string[] = [];
  const skippedFields: Array<{ name: string; reason: string }> = [];
  const warnings = [...inspection.warnings];
  const filledRects: Array<{ page: number; rect: PdfRect }> = [];

  if (inspection.kind === "fillable_acroform") {
    const form = pdfDoc.getForm();
    const fieldMap = new Map(inspection.fields.map((f) => [f.name, f]));

    for (const [name, rawVal] of Object.entries(input.values)) {
      const meta = fieldMap.get(name);
      if (!meta) {
        skippedFields.push({ name, reason: "Field not found in PDF AcroForm" });
        continue;
      }
      if (meta.readOnly) {
        skippedFields.push({ name, reason: "Field is read-only" });
        continue;
      }
      if (meta.isSignatureOrDeclaration && !input.explicitDeclarationConfirmed) {
        skippedFields.push({
          name,
          reason: "Blocked: signature or legal declaration field requires explicit user decision (explicitDeclarationConfirmed=true)",
        });
        continue;
      }

      const f = form.getField(name);
      if (f instanceof PDFTextField) {
        const strVal = String(rawVal ?? "");
        const shaped = shapeTextForPdf(strVal);
        if (meta.rect) {
          const fitted = fitFontSize(
            unicodeFont,
            shaped,
            Math.max(10, meta.rect.width - 4),
            Math.max(10, meta.rect.height - 2),
          );
          f.setFontSize(fitted);
          filledRects.push({ page: meta.page, rect: meta.rect });
        }
        f.setText(shaped);
        f.updateAppearances(unicodeFont);
        filledFields.push(name);
      } else if (f instanceof PDFCheckBox) {
        const checked = rawVal === true || String(rawVal).toLowerCase() === "true" || String(rawVal).toLowerCase() === "yes" || String(rawVal) === "1";
        if (checked) f.check();
        else f.uncheck();
        if (meta.rect) filledRects.push({ page: meta.page, rect: meta.rect });
        filledFields.push(name);
      } else if (f instanceof PDFRadioGroup) {
        const choice = String(rawVal);
        const opts = f.getOptions();
        if (!opts.includes(choice)) {
          skippedFields.push({ name, reason: `Option '${choice}' not in radio options: ${opts.join(", ")}` });
          continue;
        }
        f.select(choice);
        if (meta.rect) filledRects.push({ page: meta.page, rect: meta.rect });
        filledFields.push(name);
      } else if (f instanceof PDFDropdown) {
        const choice = String(rawVal);
        const opts = f.getOptions();
        if (opts.length > 0 && !opts.includes(choice)) {
          skippedFields.push({ name, reason: `Option '${choice}' not in dropdown options: ${opts.join(", ")}` });
          continue;
        }
        f.select(choice);
        f.updateAppearances(unicodeFont);
        if (meta.rect) filledRects.push({ page: meta.page, rect: meta.rect });
        filledFields.push(name);
      } else {
        skippedFields.push({ name, reason: `Unsupported field type: ${meta.type}` });
      }
    }
  } else {
    // Flat / scanned PDF: draw text precisely inside detected or explicitly supplied rects
    const pages = pdfDoc.getPages();
    const fieldByName = new Map(inspection.fields.map((f) => [f.name, f]));
    const placements: FlatFieldPlacement[] = [...(input.flatPlacements ?? [])];

    for (const [name, rawVal] of Object.entries(input.values)) {
      const meta = fieldByName.get(name);
      if (!meta || !meta.rect) {
        if (!placements.some((p) => p.name === name)) {
          skippedFields.push({ name, reason: "Flat field name not found in detected boxes/lines" });
        }
        continue;
      }
      if (meta.isSignatureOrDeclaration && !input.explicitDeclarationConfirmed) {
        skippedFields.push({ name, reason: "Blocked: signature or legal declaration field" });
        continue;
      }
      placements.push({
        name,
        page: meta.page,
        rect: meta.rect,
        value: String(rawVal ?? ""),
        combCells: meta.combCells,
      });
    }

    for (const pl of placements) {
      const page = pages[pl.page - 1];
      if (!page) {
        skippedFields.push({ name: pl.name, reason: `Page ${pl.page} out of range` });
        continue;
      }
      const padX = 2.5;
      const innerW = Math.max(6, pl.rect.width - padX * 2);
      const innerH = Math.max(8, pl.rect.height - 2);

      if (pl.combCells && pl.combCells >= 2) {
        const chars = Array.from(pl.value).slice(0, pl.combCells);
        const cellW = pl.rect.width / pl.combCells;
        const size = Math.min(pl.fontSize ?? 11, Math.max(6, Math.min(innerH * 0.72, cellW * 0.75)));
        const baselineY = pl.rect.y + Math.max(2, (pl.rect.height - size * 0.75) / 2);
        for (let i = 0; i < chars.length; i++) {
          const ch = shapeTextForPdf(chars[i]);
          const chW = unicodeFont.widthOfTextAtSize(ch, size);
          const cx = pl.rect.x + i * cellW + (cellW - chW) / 2;
          page.drawText(ch, { x: cx, y: baselineY, size, font: unicodeFont, color: rgb(0.05, 0.05, 0.12) });
        }
      } else {
        const isRtl = containsArabic(pl.value);
        const shaped = shapeTextForPdf(pl.value);
        const size = fitFontSize(unicodeFont, shaped, innerW, innerH, pl.fontSize ?? 11);
        const textW = unicodeFont.widthOfTextAtSize(shaped, size);
        const align = pl.align ?? (isRtl ? "right" : "left");
        let x = pl.rect.x + padX;
        if (align === "center") x = pl.rect.x + (pl.rect.width - textW) / 2;
        else if (align === "right") x = pl.rect.x + pl.rect.width - padX - textW;
        const baselineY = pl.rect.y + Math.max(2, (pl.rect.height - size * 0.75) / 2);
        page.drawText(shaped, { x, y: baselineY, size, font: unicodeFont, color: rgb(0.05, 0.05, 0.12) });
      }
      filledRects.push({ page: pl.page, rect: pl.rect });
      filledFields.push(pl.name);
    }
  }

  const outBytes = await pdfDoc.save();
  await fs.mkdir(path.dirname(input.outputPath), { recursive: true });
  await fs.writeFile(input.outputPath, outBytes);

  return {
    outputPath: input.outputPath,
    filledFields,
    skippedFields,
    warnings,
    filledRects,
  };
}

/**
 * Renders before and after PDFs and pixel-compares every pixel OUTSIDE the filled field rects.
 * Guarantees page content outside the fields remained unchanged.
 */
export async function comparePdfOutsideFields(input: {
  beforePdfPath: string;
  afterPdfPath: string;
  filledRects: Array<{ page: number; rect: PdfRect }>;
  dpi?: number;
  saveImagesDir?: string;
}): Promise<{
  ok: boolean;
  pagesCompared: number;
  changedPixelsOutsideFields: number;
  totalPixelsOutsideFields: number;
  outsideChangePercent: number;
  beforeImages: string[];
  afterImages: string[];
}> {
  const dpi = input.dpi ?? 150;
  const beforeDoc = await PDFDocument.load(await fs.readFile(input.beforePdfPath), { ignoreEncryption: true });
  const beforeRender = await renderPdfPagesToPng(input.beforePdfPath, dpi);
  const afterRender = await renderPdfPagesToPng(input.afterPdfPath, dpi);
  if (!beforeRender || !afterRender) {
    throw new Error("pdftoppm is required for pixel-by-pixel before/after verification");
  }

  const beforeImages: string[] = [];
  const afterImages: string[] = [];
  let changedOutside = 0;
  let totalOutside = 0;

  try {
    const pages = beforeDoc.getPages();
    const count = Math.min(beforeRender.files.length, afterRender.files.length, pages.length);

    if (input.saveImagesDir) {
      await fs.mkdir(input.saveImagesDir, { recursive: true });
    }

    for (let idx = 0; idx < count; idx++) {
      const bPng = PNG.sync.read(await fs.readFile(beforeRender.files[idx]));
      const aPng = PNG.sync.read(await fs.readFile(afterRender.files[idx]));
      if (input.saveImagesDir) {
        const bOut = path.join(input.saveImagesDir, `page${idx + 1}_before.png`);
        const aOut = path.join(input.saveImagesDir, `page${idx + 1}_after.png`);
        await fs.copyFile(beforeRender.files[idx], bOut);
        await fs.copyFile(afterRender.files[idx], aOut);
        beforeImages.push(bOut);
        afterImages.push(aOut);
      }

      const { width: ptW, height: ptH } = pages[idx].getSize();
      const pxPerPtX = bPng.width / ptW;
      const pxPerPtY = bPng.height / ptH;
      const marginPx = 4;

      const masks = input.filledRects
        .filter((r) => r.page === idx + 1)
        .map((r) => ({
          x1: Math.floor(r.rect.x * pxPerPtX) - marginPx,
          x2: Math.ceil((r.rect.x + r.rect.width) * pxPerPtX) + marginPx,
          y1: Math.floor((ptH - (r.rect.y + r.rect.height)) * pxPerPtY) - marginPx,
          y2: Math.ceil((ptH - r.rect.y) * pxPerPtY) + marginPx,
        }));

      const w = Math.min(bPng.width, aPng.width);
      const h = Math.min(bPng.height, aPng.height);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const inside = masks.some((m) => x >= m.x1 && x <= m.x2 && y >= m.y1 && y <= m.y2);
          if (inside) continue;
          totalOutside++;
          const bi = (y * bPng.width + x) * 4;
          const ai = (y * aPng.width + x) * 4;
          const diff =
            Math.abs(bPng.data[bi] - aPng.data[ai]) +
            Math.abs(bPng.data[bi + 1] - aPng.data[ai + 1]) +
            Math.abs(bPng.data[bi + 2] - aPng.data[ai + 2]);
          if (diff > 15) changedOutside++;
        }
      }
    }

    const pct = totalOutside > 0 ? (changedOutside / totalOutside) * 100 : 0;
    return {
      ok: changedOutside === 0,
      pagesCompared: count,
      changedPixelsOutsideFields: changedOutside,
      totalPixelsOutsideFields: totalOutside,
      outsideChangePercent: Number(pct.toFixed(6)),
      beforeImages,
      afterImages,
    };
  } finally {
    await fs.rm(beforeRender.dir, { recursive: true, force: true }).catch(() => {});
    await fs.rm(afterRender.dir, { recursive: true, force: true }).catch(() => {});
  }
}
