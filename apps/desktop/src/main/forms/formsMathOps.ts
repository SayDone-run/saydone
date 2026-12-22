import fsSync from "node:fs";
import path from "node:path";
import type { GuardrailSettings } from "../../shared/types";
import type { FileUndoManager } from "../files/backupUndo";
import { validateSafeFilePath } from "../files/pathGuard";
import { DEFAULT_GUARDRAILS, type ConfirmEvaluation } from "../os/confirmGuard";
import { parseBankStatement } from "../business/bankParsers";
import { parseAndReconcileInvoice } from "../business/invoiceParsers";
import { readMedicalDocument } from "../business/medicalDocs";
import { assessDocumentSensitivity } from "../business/privacyGuard";
import {
  validateBic,
  validateEan13,
  validateEuVat,
  validateIban,
  validateLei,
  validateLuhn,
} from "../business/validators";
import { runDeterministicMath, type MathCalcRequest } from "../math/calcEngine";
import { auditAndRecalculateExcel, type ExcelFormulaUpdate } from "../math/excelFormulas";
import { inspectAnyForm, previewFormFill, saveFilledFormCopy } from "./formEngine";
import type { FlatFieldPlacement } from "./pdfForms";

export const FORMS_MATH_TOOL_NAMES = new Set([
  "form_inspect",
  "form_fill_preview",
  "form_fill_save",
  "math_calculate",
  "excel_formulas",
  "doc_parse_bank_statement",
  "doc_parse_invoice",
  "doc_validate_id",
  "doc_read_medical",
]);

export const UNTRUSTED_FORMS_OUTPUT_TOOLS = new Set([
  "form_inspect",
  "form_fill_preview",
  "doc_parse_bank_statement",
  "doc_parse_invoice",
  "doc_read_medical",
]);

function pathExistsSync(p: string): boolean {
  try {
    fsSync.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

export function inspectFormsMathToolRisk(
  toolRaw: string,
  payload: Record<string, unknown>,
  _guardrails: GuardrailSettings = DEFAULT_GUARDRAILS,
): { evaluation: ConfirmEvaluation; confirmDetails?: Record<string, unknown> } | null {
  const tool = toolRaw.trim().toLowerCase();
  if (!FORMS_MATH_TOOL_NAMES.has(tool)) return null;

  // Validate any file paths in payload against PathGuard (fail-closed on sensitive dirs)
  const pathsToCheck: string[] = [];
  if (typeof payload.path === "string" && payload.path.trim()) pathsToCheck.push(payload.path);
  if (typeof payload.outputPath === "string" && payload.outputPath.trim()) pathsToCheck.push(payload.outputPath);

  for (const p of pathsToCheck) {
    const check = validateSafeFilePath(p);
    if (!check.ok) {
      return {
        evaluation: {
          requiresConfirm: false,
          hardBlocked: true,
          risk: "high",
          category: "delete",
          reason: check.reason ?? `Blocked unsafe file path: ${p}`,
        },
      };
    }
  }

  // form_fill_save always requires user confirmation before writing a filled form copy
  if (tool === "form_fill_save") {
    const src = String(payload.path ?? "");
    const ext = path.extname(src);
    const defaultOut = src ? `${src.slice(0, src.length - ext.length)}_filled${ext}` : "";
    const out = String(payload.outputPath || defaultOut);
    const overwrites = out && pathExistsSync(out);
    return {
      evaluation: {
        requiresConfirm: true,
        hardBlocked: false,
        risk: overwrites ? "high" : "medium",
        category: "form_submit",
        reason: overwrites
          ? `Saving filled form will overwrite existing file: ${out}`
          : `Confirm saving filled form copy to: ${out} (original remains untouched)`,
      },
      confirmDetails: {
        sourcePath: src,
        outputPath: out,
        fieldCount: payload.values && typeof payload.values === "object" ? Object.keys(payload.values).length : 0,
      },
    };
  }

  // excel_formulas writing a file requires confirmation if overwriting an existing file
  if (tool === "excel_formulas" && (payload.writeRecalculated || (Array.isArray(payload.updates) && payload.updates.length > 0))) {
    const src = String(payload.path ?? "");
    const out = String(payload.outputPath || "");
    if (out && pathExistsSync(out)) {
      return {
        evaluation: {
          requiresConfirm: true,
          hardBlocked: false,
          risk: "high",
          category: "delete",
          reason: `Saving recalculated Excel workbook will overwrite existing file: ${out}`,
        },
        confirmDetails: { sourcePath: src, outputPath: out },
      };
    }
  }

  return {
    evaluation: {
      requiresConfirm: false,
      hardBlocked: false,
      risk: "low",
      category: "safe",
      reason: "Read-only or deterministic calculation tool",
    },
  };
}

export class FormsMathEngine {
  private readonly undoManager?: FileUndoManager;
  private activeProvider?: string;
  private activeBaseUrl?: string;

  constructor(options?: { undoManager?: FileUndoManager; provider?: string; baseUrl?: string }) {
    this.undoManager = options?.undoManager;
    this.activeProvider = options?.provider;
    this.activeBaseUrl = options?.baseUrl;
  }

  public setLlmContext(provider?: string, baseUrl?: string): void {
    this.activeProvider = provider;
    this.activeBaseUrl = baseUrl;
  }

  public async execute(tool: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const t = tool.trim().toLowerCase();

    if (t === "math_calculate") {
      const res = runDeterministicMath(payload as unknown as MathCalcRequest);
      return res as unknown as Record<string, unknown>;
    }

    if (t === "doc_validate_id") {
      const type = String(payload.type ?? "").toLowerCase();
      const val = String(payload.value ?? "");
      if (type === "iban") return validateIban(val) as unknown as Record<string, unknown>;
      if (type === "bic") return validateBic(val) as unknown as Record<string, unknown>;
      if (type === "eu_vat") return validateEuVat(val) as unknown as Record<string, unknown>;
      if (type === "lei") return validateLei(val) as unknown as Record<string, unknown>;
      if (type === "luhn") return validateLuhn(val) as unknown as Record<string, unknown>;
      if (type === "ean13") return validateEan13(val) as unknown as Record<string, unknown>;
      throw new Error(`Unsupported ID validation type: ${type}`);
    }

    const rawPath = String(payload.path ?? "").trim();
    if (!rawPath) throw new Error(`${t} requires 'path'`);
    const safeSrc = validateSafeFilePath(rawPath);
    if (!safeSrc.ok) throw new Error(safeSrc.reason ?? "Blocked path");

    let safeOut: string | undefined;
    if (typeof payload.outputPath === "string" && payload.outputPath.trim()) {
      const outCheck = validateSafeFilePath(payload.outputPath);
      if (!outCheck.ok) throw new Error(outCheck.reason ?? "Blocked outputPath");
      safeOut = outCheck.resolved;
    }

    if (t === "form_inspect") {
      const res = await inspectAnyForm(safeSrc.resolved, {
        provider: this.activeProvider,
        baseUrl: this.activeBaseUrl,
      });
      return res as unknown as Record<string, unknown>;
    }

    if (t === "form_fill_preview") {
      const values = (payload.values && typeof payload.values === "object"
        ? payload.values
        : {}) as Record<string, string | number | boolean>;
      const res = await previewFormFill({
        sourcePath: safeSrc.resolved,
        values,
        outputPath: safeOut,
        explicitDeclarationConfirmed: Boolean(payload.explicitDeclarationConfirmed),
        provider: this.activeProvider,
        baseUrl: this.activeBaseUrl,
      });
      return res as unknown as Record<string, unknown>;
    }

    if (t === "form_fill_save") {
      const values = (payload.values && typeof payload.values === "object"
        ? payload.values
        : {}) as Record<string, string | number | boolean>;
      const res = await saveFilledFormCopy({
        sourcePath: safeSrc.resolved,
        values,
        outputPath: safeOut,
        flatPlacements: Array.isArray(payload.flatPlacements)
          ? (payload.flatPlacements as FlatFieldPlacement[])
          : undefined,
        explicitDeclarationConfirmed: Boolean(payload.explicitDeclarationConfirmed),
      });
      if (this.undoManager) {
        this.undoManager.record("form_fill_save", `Filled form copy from ${path.basename(safeSrc.resolved)}`, [{ kind: "created", targetPath: res.outputPath }]);
      }
      return res as unknown as Record<string, unknown>;
    }

    if (t === "excel_formulas") {
      const updates = Array.isArray(payload.updates) ? (payload.updates as ExcelFormulaUpdate[]) : undefined;
      const res = await auditAndRecalculateExcel({
        sourcePath: safeSrc.resolved,
        updates,
        outputPath: safeOut,
        writeRecalculated: Boolean(payload.writeRecalculated),
      });
      if (res.outputPath && this.undoManager) {
        this.undoManager.record("excel_formulas", `Recalculated Excel copy from ${path.basename(safeSrc.resolved)}`, [{ kind: "created", targetPath: res.outputPath }]);
      }
      return res as unknown as Record<string, unknown>;
    }

    if (t === "doc_parse_bank_statement") {
      const res = await parseBankStatement(safeSrc.resolved);
      const sens = assessDocumentSensitivity({
        filePath: safeSrc.resolved,
        textSample: "bank statement opening balance closing balance",
        provider: this.activeProvider,
        baseUrl: this.activeBaseUrl,
      });
      return {
        ...res,
        privacyNotice: sens.cloudPrivacyNotice,
        offerLocalModel: sens.offerLocalModel,
      };
    }

    if (t === "doc_parse_invoice") {
      const res = await parseAndReconcileInvoice(safeSrc.resolved);
      const sens = assessDocumentSensitivity({
        filePath: safeSrc.resolved,
        textSample: res.iban ? `IBAN ${res.iban}` : "",
        provider: this.activeProvider,
        baseUrl: this.activeBaseUrl,
      });
      return {
        ...res,
        privacyNotice: sens.cloudPrivacyNotice,
        offerLocalModel: sens.offerLocalModel,
      };
    }

    if (t === "doc_read_medical") {
      const res = await readMedicalDocument(safeSrc.resolved);
      const sens = assessDocumentSensitivity({
        filePath: safeSrc.resolved,
        textSample: res.rawTextExcerpt.slice(0, 2000),
        provider: this.activeProvider,
        baseUrl: this.activeBaseUrl,
      });
      return {
        ...res,
        privacyNotice: sens.cloudPrivacyNotice,
        offerLocalModel: sens.offerLocalModel,
      };
    }

    throw new Error(`Unknown forms/math tool: ${tool}`);
  }
}
