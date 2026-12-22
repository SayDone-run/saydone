import ExcelJS from "exceljs";
import fs from "node:fs/promises";
import path from "node:path";
import { auditAndRecalculateExcel } from "../math/excelFormulas";

export interface DetectedExcelField {
  name: string;
  label: string;
  sheet: string;
  cell: string;
  type: "text" | "number" | "dropdown" | "date" | "checkbox" | "signature";
  options?: string[];
  currentValue?: string | number | boolean | null;
  isSignatureOrDeclaration: boolean;
}

export interface ExcelFormInspection {
  sourcePath: string;
  sheets: string[];
  fields: DetectedExcelField[];
  warnings: string[];
}

const DECLARATION_RE =
  /(?:sign|signature|attest|perjury|declar|certif|consent|agree|подпис|декларац|соглас|توقيع)/iu;

export async function inspectExcelForm(filePath: string): Promise<ExcelFormInspection> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const fields: DetectedExcelField[] = [];
  const seen = new Set<string>();

  for (const ws of wb.worksheets) {
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        if (typeof cell.value !== "string") return;
        const rawLabel = cell.value.trim();
        if (rawLabel.length < 2 || rawLabel.length > 60) return;
        // Skip header-only title rows if cell to the right is also non-empty text
        const rightCell = ws.getCell(rowNumber, colNumber + 1);
        const rightVal = rightCell.value;
        const isFormula = Boolean(rightVal && typeof rightVal === "object" && "formula" in rightVal);
        if (isFormula) return;

        const isEmptyOrPlaceholder =
          rightVal === null ||
          rightVal === undefined ||
          (typeof rightVal === "string" && (rightVal.trim() === "" || /^_{3,}$/.test(rightVal.trim())));

        if (!isEmptyOrPlaceholder) return;

        const cleanLabel = rawLabel.replace(/:$/, "").trim();
        const key = `${ws.name}!${rightCell.address}`;
        if (seen.has(key)) return;
        seen.add(key);

        // Check data validation for dropdown list
        let options: string[] | undefined;
        let type: DetectedExcelField["type"] = "text";
        const dv = rightCell.dataValidation;
        if (dv && dv.type === "list" && Array.isArray(dv.formulae) && dv.formulae[0]) {
          const listStr = String(dv.formulae[0]).replace(/^"|"$/g, "");
          options = listStr.split(",").map((s) => s.trim()).filter(Boolean);
          type = "dropdown";
        } else if (/date|дата|تاريخ/i.test(cleanLabel)) {
          type = "date";
        } else if (/amount|total|price|sum|qty|quantity|rate|tax|сумма|цена|кол-во/i.test(cleanLabel)) {
          type = "number";
        }

        fields.push({
          name: cleanLabel,
          label: cleanLabel,
          sheet: ws.name,
          cell: rightCell.address,
          type,
          options,
          currentValue: rightVal === undefined ? null : (rightVal as string | number | boolean | null),
          isSignatureOrDeclaration: DECLARATION_RE.test(cleanLabel),
        });
      });
    });
  }

  return {
    sourcePath: filePath,
    sheets: wb.worksheets.map((w) => w.name),
    fields,
    warnings: [],
  };
}

export async function fillExcelForm(input: {
  sourcePath: string;
  outputPath: string;
  values: Record<string, string | number | boolean>;
  explicitDeclarationConfirmed?: boolean;
}): Promise<{
  outputPath: string;
  filledFields: string[];
  skippedFields: Array<{ name: string; reason: string }>;
  recalculatedFormulas: number;
}> {
  const inspection = await inspectExcelForm(input.sourcePath);
  const byName = new Map(inspection.fields.map((f) => [f.name, f]));
  const byCell = new Map(inspection.fields.map((f) => [`${f.sheet}!${f.cell}`, f]));

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(input.sourcePath);

  const filledFields: string[] = [];
  const skippedFields: Array<{ name: string; reason: string }> = [];

  for (const [key, rawVal] of Object.entries(input.values)) {
    const meta = byName.get(key) ?? byCell.get(key);
    let ws: ExcelJS.Worksheet | undefined;
    let targetAddr: string | undefined;

    if (meta) {
      if (meta.isSignatureOrDeclaration && !input.explicitDeclarationConfirmed) {
        skippedFields.push({
          name: key,
          reason: "Blocked: signature or legal declaration field requires explicit user decision",
        });
        continue;
      }
      ws = wb.getWorksheet(meta.sheet);
      targetAddr = meta.cell;
    } else if (/^(?:[^!]+!)?[A-Za-z]{1,3}\d+$/.test(key)) {
      const [sPart, cPart] = key.includes("!") ? key.split("!") : [wb.worksheets[0]?.name, key];
      ws = sPart ? wb.getWorksheet(sPart) : wb.worksheets[0];
      targetAddr = cPart;
    } else {
      skippedFields.push({ name: key, reason: "Field/cell not found in Excel form" });
      continue;
    }

    if (!ws || !targetAddr) {
      skippedFields.push({ name: key, reason: "Target worksheet not found" });
      continue;
    }

    const cell = ws.getCell(targetAddr);
    // Preserve formatting; parse numeric strings when cell expects a number
    if (meta?.type === "number" && typeof rawVal === "string" && /^[+-]?\d+(?:\.\d+)?$/.test(rawVal.trim())) {
      cell.value = Number(rawVal.trim());
    } else {
      cell.value = rawVal;
    }
    filledFields.push(key);
  }

  await fs.mkdir(path.dirname(input.outputPath), { recursive: true });
  await wb.xlsx.writeFile(input.outputPath);

  // Recalculate any dependent formulas deterministically
  const audit = await auditAndRecalculateExcel({
    sourcePath: input.outputPath,
    outputPath: input.outputPath,
    writeRecalculated: true,
  });

  return {
    outputPath: input.outputPath,
    filledFields,
    skippedFields,
    recalculatedFormulas: audit.formulaCount,
  };
}
