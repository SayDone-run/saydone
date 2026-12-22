import { validateIban } from "./validators";

export interface BankDetail {
  label: string;
  value: string;
  /** False when the check digits do not match; undefined when the number has none. */
  valid?: boolean;
}

const IBAN = /(?<![A-Z0-9])[A-Z]{2}\d{2}(?:[ \u00a0]?[A-Z0-9]{4}){2,7}(?:[ \u00a0]?[A-Z0-9]{1,3})?(?![A-Z0-9])/g;
/** "Account number", "routing number", "р/с" and the like, followed by the number itself. */
const NAMED =
  /(?:\biban\b|\baccount\s*(?:no\.?|number|nr\.?|#)|\bacct\b|\brouting\b|\bsort\s*code\b|\bkonto(?:nummer|\s*nr\.?)?\b|\bcuenta\b|\bcompte\b|р\/с|к\/с|расч[её]тн\S*\s+сч[её]т\S*|банковск\S*\s+сч[её]т\S*|номер\s+(?:банковского\s+)?сч[её]та(?=[^\d\n]{0,20}\d(?:[ -]?\d){13,}))[^\d\n]{0,20}(\d(?:[ -]?\d){5,33})/giu;

/** Every account number that a document is about to contain. */
export function findBankDetails(payload: unknown): BankDetail[] {
  const found = new Map<string, BankDetail>();
  const visit = (value: unknown, name = ""): void => {
    if (typeof value === "string" || typeof value === "number") {
      const text = String(value);
      for (const m of text.matchAll(IBAN)) {
        const raw = m[0].replace(/\s/g, "");
        const valid = validateIban(raw).valid;
        // Order codes can look alike: without right check digits it counts only when it is named as an IBAN.
        if (!valid && !/iban/i.test(`${name} ${text.slice(Math.max(0, m.index - 30), m.index)}`)) continue;
        found.set(raw, { label: "Account number (IBAN)", value: raw.replace(/(.{4})(?=.)/g, "$1 "), valid });
      }
      for (const m of `${name}: ${text}`.matchAll(NAMED)) {
        const raw = m[1].replace(/[ -]/g, "");
        if (![...found.keys()].some((k) => k.includes(raw))) found.set(raw, { label: "Account number", value: m[1].trim() });
      }
      return;
    }
    if (Array.isArray(value)) {
      // In a table the name stands in the cell before the number.
      value.forEach((v, i) => visit(v, typeof value[i - 1] === "string" && String(value[i - 1]).length < 60 ? String(value[i - 1]) : ""));
      return;
    }
    if (value && typeof value === "object") {
      const o = value as Record<string, unknown>;
      const field = typeof o.field === "string" ? o.field : "";
      for (const [k, v] of Object.entries(o)) if (k !== "path" && k !== "outputPath") visit(v, k === "value" && field ? field : k);
    }
  };
  visit(payload);
  return [...found.values()].slice(0, 6);
}
