import fs from "node:fs/promises";
import path from "node:path";
import { assessDocumentSensitivity } from "../business/privacyGuard";
import { fillExcelForm, inspectExcelForm } from "./excelForms";
import { fillPdfForm, inspectPdfForm, type FlatFieldPlacement, type PdfRect } from "./pdfForms";
import { fillWordForm, inspectWordForm } from "./wordForms";

export interface UnifiedFormField {
  name: string;
  label?: string;
  type: string;
  page?: number;
  sheet?: string;
  cell?: string;
  options?: string[];
  maxLength?: number;
  isComb?: boolean;
  combCells?: number;
  readOnly?: boolean;
  isSignatureOrDeclaration: boolean;
  source: string;
}

export interface UnifiedFormInspection {
  ok: boolean;
  sourcePath: string;
  format: "pdf" | "docx" | "xlsx";
  kind: string;
  unsupportedXfa?: boolean;
  hasDigitalSignature?: boolean;
  isTaxForm: boolean;
  taxDisclaimer?: string;
  privacyNotice?: string;
  offerLocalModel?: boolean;
  warnings: string[];
  fields: UnifiedFormField[];
}

export interface FormFillPreview {
  ok: boolean;
  sourcePath: string;
  proposedOutputPath: string;
  originalUntouched: true;
  previewRows: Array<{
    field: string;
    proposedValue: string | number | boolean;
    type: string;
    status: "ready" | "blocked_declaration" | "unknown_field" | "invalid_option" | "too_long";
    note?: string;
  }>;
  missingFields: string[];
  unclearFields: Array<{ field: string; reason: string }>;
  blockedDeclarationFields: string[];
  warnings: string[];
  taxDisclaimer?: string;
  privacyNotice?: string;
}

const TAX_FORM_DISCLAIMER =
  "Tax notice: SayDone fills tax forms strictly from the data you supply. Tax rules, deductions, thresholds, and rates change frequently and MUST be verified against a current official tax authority source — never relied upon from memory.";

function defaultOutputCopyPath(sourcePath: string): string {
  const ext = path.extname(sourcePath);
  const stem = sourcePath.slice(0, sourcePath.length - ext.length);
  return `${stem}_filled${ext}`;
}

export async function inspectAnyForm(
  filePath: string,
  options?: { provider?: string; baseUrl?: string },
): Promise<UnifiedFormInspection> {
  const ext = path.extname(filePath).toLowerCase();
  const sens = assessDocumentSensitivity({
    filePath,
    provider: options?.provider,
    baseUrl: options?.baseUrl,
  });

  if (ext === ".pdf") {
    const res = await inspectPdfForm(filePath);
    const fieldText = res.fields.map((f) => f.name).join(" ");
    const sens2 = assessDocumentSensitivity({
      filePath,
      textSample: fieldText,
      provider: options?.provider,
      baseUrl: options?.baseUrl,
    });
    const isTaxForm = sens.category === "tax" || sens2.category === "tax";
    return {
      ok: res.kind !== "xfa_unsupported",
      sourcePath: filePath,
      format: "pdf",
      kind: res.kind,
      unsupportedXfa: res.kind === "xfa_unsupported",
      hasDigitalSignature: res.hasDigitalSignature,
      isTaxForm,
      taxDisclaimer: isTaxForm ? TAX_FORM_DISCLAIMER : undefined,
      privacyNotice: sens2.cloudPrivacyNotice ?? sens.cloudPrivacyNotice,
      offerLocalModel: sens2.offerLocalModel || sens.offerLocalModel,
      warnings: res.warnings,
      fields: res.fields.map((f) => ({
        name: f.name,
        type: f.type,
        page: f.page,
        options: f.options,
        maxLength: f.maxLength,
        isComb: f.isComb,
        combCells: f.combCells,
        readOnly: f.readOnly,
        isSignatureOrDeclaration: f.isSignatureOrDeclaration,
        source: f.source,
      })),
    };
  }

  if (ext === ".docx") {
    const res = await inspectWordForm(filePath);
    const isTaxForm = sens.category === "tax";
    return {
      ok: true,
      sourcePath: filePath,
      format: "docx",
      kind: "word_form",
      isTaxForm,
      taxDisclaimer: isTaxForm ? TAX_FORM_DISCLAIMER : undefined,
      privacyNotice: sens.cloudPrivacyNotice,
      offerLocalModel: sens.offerLocalModel,
      warnings: res.warnings,
      fields: res.fields.map((f) => ({
        name: f.name,
        label: f.label,
        type: f.type,
        options: f.options,
        isSignatureOrDeclaration: f.isSignatureOrDeclaration,
        source: f.kind,
      })),
    };
  }

  if (ext === ".xlsx") {
    const res = await inspectExcelForm(filePath);
    const isTaxForm = sens.category === "tax";
    return {
      ok: true,
      sourcePath: filePath,
      format: "xlsx",
      kind: "excel_form",
      isTaxForm,
      taxDisclaimer: isTaxForm ? TAX_FORM_DISCLAIMER : undefined,
      privacyNotice: sens.cloudPrivacyNotice,
      offerLocalModel: sens.offerLocalModel,
      warnings: res.warnings,
      fields: res.fields.map((f) => ({
        name: f.name,
        label: f.label,
        type: f.type,
        sheet: f.sheet,
        cell: f.cell,
        options: f.options,
        isSignatureOrDeclaration: f.isSignatureOrDeclaration,
        source: "excel_cell",
      })),
    };
  }

  throw new Error(`Unsupported form format '${ext}'. Supported form formats: .pdf, .docx, .xlsx.`);
}

export async function previewFormFill(input: {
  sourcePath: string;
  values: Record<string, string | number | boolean>;
  outputPath?: string;
  explicitDeclarationConfirmed?: boolean;
  provider?: string;
  baseUrl?: string;
}): Promise<FormFillPreview> {
  const inspection = await inspectAnyForm(input.sourcePath, {
    provider: input.provider,
    baseUrl: input.baseUrl,
  });

  const proposedOutputPath = input.outputPath || defaultOutputCopyPath(input.sourcePath);
  if (inspection.unsupportedXfa) {
    return {
      ok: false,
      sourcePath: input.sourcePath,
      proposedOutputPath,
      originalUntouched: true,
      previewRows: [],
      missingFields: [],
      unclearFields: [],
      blockedDeclarationFields: [],
      warnings: inspection.warnings,
      taxDisclaimer: inspection.taxDisclaimer,
      privacyNotice: inspection.privacyNotice,
    };
  }

  const fieldMap = new Map(inspection.fields.map((f) => [f.name, f]));
  const previewRows: FormFillPreview["previewRows"] = [];
  const unclearFields: Array<{ field: string; reason: string }> = [];
  const blockedDeclarationFields: string[] = [];

  for (const [k, v] of Object.entries(input.values)) {
    const meta = fieldMap.get(k);
    if (!meta) {
      previewRows.push({
        field: k,
        proposedValue: v,
        type: "unknown",
        status: "unknown_field",
        note: "Field name does not match any detected field in the form",
      });
      unclearFields.push({ field: k, reason: "Does not match any detected field name" });
      continue;
    }
    if (meta.isSignatureOrDeclaration && !input.explicitDeclarationConfirmed) {
      previewRows.push({
        field: k,
        proposedValue: v,
        type: meta.type,
        status: "blocked_declaration",
        note: "Signature or legal declaration field — requires explicit user decision",
      });
      blockedDeclarationFields.push(k);
      continue;
    }
    if (meta.options && meta.options.length > 0 && !meta.options.includes(String(v))) {
      previewRows.push({
        field: k,
        proposedValue: v,
        type: meta.type,
        status: "invalid_option",
        note: `Value not in allowed options: ${meta.options.join(", ")}`,
      });
      unclearFields.push({ field: k, reason: `Allowed options: ${meta.options.join(", ")}` });
      continue;
    }
    if (meta.maxLength && String(v).length > meta.maxLength) {
      previewRows.push({
        field: k,
        proposedValue: v,
        type: meta.type,
        status: "too_long",
        note: `Length ${String(v).length} exceeds maxLength ${meta.maxLength}`,
      });
      unclearFields.push({ field: k, reason: `Exceeds max length (${meta.maxLength})` });
      continue;
    }
    previewRows.push({
      field: k,
      proposedValue: v,
      type: meta.type,
      status: "ready",
    });
  }

  // Never invent values: list all detected editable non-signature fields that were not supplied
  const suppliedKeys = new Set(Object.keys(input.values));
  const missingFields = inspection.fields
    .filter((f) => !f.readOnly && !f.isSignatureOrDeclaration && !suppliedKeys.has(f.name))
    .map((f) => f.name);

  return {
    ok: true,
    sourcePath: input.sourcePath,
    proposedOutputPath,
    originalUntouched: true,
    previewRows,
    missingFields,
    unclearFields,
    blockedDeclarationFields,
    warnings: inspection.warnings,
    taxDisclaimer: inspection.taxDisclaimer,
    privacyNotice: inspection.privacyNotice,
  };
}

export async function saveFilledFormCopy(input: {
  sourcePath: string;
  values: Record<string, string | number | boolean>;
  outputPath?: string;
  flatPlacements?: FlatFieldPlacement[];
  explicitDeclarationConfirmed?: boolean;
}): Promise<{
  ok: boolean;
  sourcePath: string;
  outputPath: string;
  originalUntouched: true;
  filledFields: string[];
  skippedFields: Array<{ name: string; reason: string }>;
  warnings: string[];
  filledRects?: Array<{ page: number; rect: PdfRect }>;
}> {
  const outPath = input.outputPath || defaultOutputCopyPath(input.sourcePath);
  if (path.resolve(outPath) === path.resolve(input.sourcePath)) {
    throw new Error("Refusing to overwrite original form file; form_fill_save always saves to a new copy.");
  }
  const ext = path.extname(input.sourcePath).toLowerCase();

  // Ensure source exists
  await fs.access(input.sourcePath);

  if (ext === ".pdf") {
    const strValues: Record<string, string | boolean> = {};
    for (const [k, v] of Object.entries(input.values)) {
      strValues[k] = typeof v === "boolean" ? v : String(v);
    }
    const res = await fillPdfForm({
      sourcePath: input.sourcePath,
      outputPath: outPath,
      values: strValues,
      flatPlacements: input.flatPlacements,
      explicitDeclarationConfirmed: input.explicitDeclarationConfirmed,
    });
    return {
      ok: true,
      sourcePath: input.sourcePath,
      outputPath: res.outputPath,
      originalUntouched: true,
      filledFields: res.filledFields,
      skippedFields: res.skippedFields,
      warnings: res.warnings,
      filledRects: res.filledRects,
    };
  }

  if (ext === ".docx") {
    const strValues: Record<string, string | boolean> = {};
    for (const [k, v] of Object.entries(input.values)) {
      strValues[k] = typeof v === "boolean" ? v : String(v);
    }
    const res = await fillWordForm({
      sourcePath: input.sourcePath,
      outputPath: outPath,
      values: strValues,
      explicitDeclarationConfirmed: input.explicitDeclarationConfirmed,
    });
    return {
      ok: true,
      sourcePath: input.sourcePath,
      outputPath: res.outputPath,
      originalUntouched: true,
      filledFields: res.filledFields,
      skippedFields: res.skippedFields,
      warnings: [],
    };
  }

  if (ext === ".xlsx") {
    const res = await fillExcelForm({
      sourcePath: input.sourcePath,
      outputPath: outPath,
      values: input.values,
      explicitDeclarationConfirmed: input.explicitDeclarationConfirmed,
    });
    return {
      ok: true,
      sourcePath: input.sourcePath,
      outputPath: res.outputPath,
      originalUntouched: true,
      filledFields: res.filledFields,
      skippedFields: res.skippedFields,
      warnings: [],
    };
  }

  throw new Error(`Unsupported form format '${ext}'. Supported: .pdf, .docx, .xlsx.`);
}
