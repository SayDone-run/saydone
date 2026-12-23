import path from "node:path";

export type SensitiveDocCategory = "medical" | "bank" | "tax" | "invoice_financial" | "identity" | "none";

export interface SensitiveDocAssessment {
  sensitive: boolean;
  category: SensitiveDocCategory;
  reasons: string[];
  cloudPrivacyNotice?: string;
  offerLocalModel: boolean;
}

const FILENAME_RULES: Array<{ category: SensitiveDocCategory; re: RegExp; reason: string }> = [
  {
    category: "medical",
    re: /(?:lab[_\s-]?report|blood[_\s-]?test|medical|patient|diagnosis|prescription|radiology|pathology|анализ|медиц|выписк|рецепт|диагноз|клиник)/iu,
    reason: "Filename indicates a medical or lab document",
  },
  {
    category: "bank",
    re: /(?:bank[_\s-]?statement|mt940|camt\.?053|\.sta$|\.ofx$|\.qif$|выписка[_\s-]?банк|счет|statement)/iu,
    reason: "Filename indicates a bank statement",
  },
  {
    category: "tax",
    re: /(?:tax|w-?9|w-?8|1040|1099|vat[_\s-]?return|steuer|elster|налог|декларац|ндфл|ндс|fiscale|impot)/iu,
    reason: "Filename indicates a tax form or return",
  },
  {
    category: "identity",
    re: /(?:passport|id[_\s-]?card|driver[_\s-]?licen|паспорт|удостоверен|ssn|tin)/iu,
    reason: "Filename indicates an identity document",
  },
];

const CONTENT_RULES: Array<{ category: SensitiveDocCategory; re: RegExp; reason: string }> = [
  {
    category: "medical",
    re: /(?:hemoglobin|haemoglobin|cholesterol|glucose|creatinine|tsh|wbc|rbc|platelet|reference\s*range|lab\s*result|patient\s*name|гемоглобин|глюкоза|холестерин|креатинин|референс|лаборатор)/iu,
    reason: "Content contains clinical/laboratory measurements",
  },
  {
    category: "bank",
    re: /(?:opening\s*balance|closing\s*balance|BkToCstmrStmt|:60F:|:62F:|<STMTTRN>|!Type:Bank|остаток\s+на\s+начало|банковская\s+выписка)/iu,
    reason: "Content contains bank statement balances or transactions",
  },
  {
    category: "tax",
    re: /(?:taxpayer\s+identification|internal\s+revenue\s+service|form\s+w-?9|form\s+1040|steueridentifikationsnummer|налоговая\s+декларация|идентификационный\s+номер\s+налогоплательщика)/iu,
    reason: "Content contains tax filing information",
  },
];

export function isLocalProvider(provider?: string, baseUrl?: string): boolean {
  const p = (provider ?? "").toLowerCase();
  if (p === "ollama" || p === "lmstudio" || p === "qvac") return true;
  if (baseUrl && /^https?:\/\/(127\.0\.0\.1|localhost|::1)(:\d+)?/i.test(baseUrl)) {
    return true;
  }
  return false;
}

export function assessDocumentSensitivity(input: {
  filePath?: string;
  textSample?: string;
  provider?: string;
  baseUrl?: string;
}): SensitiveDocAssessment {
  const reasons: string[] = [];
  let category: SensitiveDocCategory = "none";
  const baseName = input.filePath ? path.basename(input.filePath) : "";

  for (const rule of FILENAME_RULES) {
    if (baseName && rule.re.test(baseName)) {
      if (category === "none") category = rule.category;
      reasons.push(rule.reason);
    }
  }
  const sample = (input.textSample ?? "").slice(0, 6000);
  if (sample) {
    for (const rule of CONTENT_RULES) {
      if (rule.re.test(sample)) {
        if (category === "none") category = rule.category;
        if (!reasons.includes(rule.reason)) reasons.push(rule.reason);
      }
    }
  }

  const sensitive = category !== "none";
  const local = isLocalProvider(input.provider, input.baseUrl);
  const cloudPrivacyNotice =
    sensitive && !local
      ? `Privacy notice: This appears to be a sensitive ${category} document (${reasons.join("; ")}). Before sending its contents to a cloud model (${input.provider ?? "cloud"}), consider switching to a local offline model (Ollama or LM Studio) so the document never leaves your computer. Contents are excluded from logs and local memory.`
      : undefined;

  return {
    sensitive,
    category,
    reasons,
    cloudPrivacyNotice,
    offerLocalModel: sensitive && !local,
  };
}

/**
 * Redacts sensitive document payloads before any logging or audit output.
 */
export function redactSensitiveLogPayload(text: string): string {
  return text
    .replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g, "[IBAN_REDACTED]")
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[SSN_REDACTED]")
    .replace(/(?:^|\D)(?:\d[ -]?){13,19}(?:\D|$)/g, " [CARD_REDACTED] ");
}
