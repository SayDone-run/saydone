export interface ValidationResult {
  valid: boolean;
  type: "iban" | "bic" | "eu_vat" | "lei" | "luhn" | "ean13";
  normalized: string;
  countryCode?: string;
  reason?: string;
}

const IBAN_LENGTHS: Record<string, number> = {
  AD: 24, AE: 23, AL: 28, AT: 20, AZ: 28, BA: 20, BE: 16, BG: 22, BH: 22, BR: 29,
  BY: 28, CH: 21, CR: 22, CY: 28, CZ: 24, DE: 22, DK: 18, DO: 28, EE: 20, EG: 29,
  ES: 24, FI: 18, FO: 18, FR: 27, GB: 22, GE: 22, GI: 23, GL: 18, GR: 27, GT: 28,
  HR: 21, HU: 28, IE: 22, IL: 23, IQ: 23, IS: 26, IT: 27, JO: 30, KW: 30, KZ: 20,
  LB: 28, LC: 32, LI: 21, LT: 20, LU: 20, LV: 21, LY: 25, MC: 27, MD: 24, ME: 22,
  MK: 19, MR: 27, MT: 31, MU: 30, NL: 18, NO: 15, PK: 24, PL: 28, PS: 29, PT: 25,
  QA: 29, RO: 24, RS: 22, SA: 24, SC: 31, SD: 18, SE: 24, SI: 19, SK: 24, SM: 27,
  ST: 25, SV: 28, TL: 23, TN: 24, TR: 26, UA: 29, VA: 22, VG: 24, XK: 20,
};

function mod97(alphanumeric: string): number {
  let expanded = "";
  for (const ch of alphanumeric) {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) {
      expanded += String(code - 55);
    } else {
      expanded += ch;
    }
  }
  let remainder = 0;
  for (let i = 0; i < expanded.length; i += 7) {
    const chunk = String(remainder) + expanded.slice(i, i + 7);
    remainder = Number(chunk) % 97;
  }
  return remainder;
}

export function validateIban(raw: string): ValidationResult {
  const normalized = raw.replace(/[\s-]+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(normalized)) {
    return { valid: false, type: "iban", normalized, reason: "Invalid IBAN format" };
  }
  const cc = normalized.slice(0, 2);
  const expectedLen = IBAN_LENGTHS[cc];
  if (expectedLen && normalized.length !== expectedLen) {
    return {
      valid: false,
      type: "iban",
      normalized,
      countryCode: cc,
      reason: `Invalid IBAN length for ${cc}: expected ${expectedLen}, got ${normalized.length}`,
    };
  }
  const rearranged = normalized.slice(4) + normalized.slice(0, 4);
  const rem = mod97(rearranged);
  if (rem !== 1) {
    return {
      valid: false,
      type: "iban",
      normalized,
      countryCode: cc,
      reason: `IBAN check digits failed MOD 97-10 (remainder ${rem}, expected 1)`,
    };
  }
  return { valid: true, type: "iban", normalized, countryCode: cc };
}

export function validateBic(raw: string): ValidationResult {
  const normalized = raw.replace(/\s+/g, "").toUpperCase();
  const ok = /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(normalized);
  return {
    valid: ok,
    type: "bic",
    normalized,
    countryCode: ok ? normalized.slice(4, 6) : undefined,
    reason: ok ? undefined : "Invalid BIC/SWIFT format (expected 8 or 11 characters)",
  };
}

export function validateLei(raw: string): ValidationResult {
  const normalized = raw.replace(/[\s-]+/g, "").toUpperCase();
  if (!/^[A-Z0-9]{18}\d{2}$/.test(normalized)) {
    return { valid: false, type: "lei", normalized, reason: "Invalid LEI format (expected 20 alphanumeric chars)" };
  }
  const rem = mod97(normalized);
  return {
    valid: rem === 1,
    type: "lei",
    normalized,
    reason: rem === 1 ? undefined : `LEI check digits failed MOD 97-10 (remainder ${rem})`,
  };
}

export function validateLuhn(raw: string): ValidationResult {
  const normalized = raw.replace(/[\s-]+/g, "");
  if (!/^\d{2,30}$/.test(normalized)) {
    return { valid: false, type: "luhn", normalized: "[redacted]", reason: "Expected digits only" };
  }
  let sum = 0;
  let dbl = false;
  for (let i = normalized.length - 1; i >= 0; i--) {
    let d = Number(normalized[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  const ok = sum % 10 === 0;
  const masked =
    normalized.length >= 8
      ? `${normalized.slice(0, 2)}***${normalized.slice(-4)}`
      : "***";
  return {
    valid: ok,
    type: "luhn",
    normalized: masked,
    reason: ok ? undefined : "Luhn check digit failed",
  };
}

export function validateEan13(raw: string): ValidationResult {
  const normalized = raw.replace(/[\s-]+/g, "");
  if (!/^\d{13}$/.test(normalized)) {
    return { valid: false, type: "ean13", normalized, reason: "Expected 13 digits" };
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(normalized[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  const ok = check === Number(normalized[12]);
  return {
    valid: ok,
    type: "ean13",
    normalized,
    reason: ok ? undefined : `EAN-13 check digit mismatch (expected ${check}, got ${normalized[12]})`,
  };
}

const EU_VAT_REGEX: Record<string, RegExp> = {
  AT: /^ATU\d{8}$/,
  BE: /^BE[01]\d{9}$/,
  BG: /^BG\d{9,10}$/,
  CY: /^CY\d{8}[A-Z]$/,
  CZ: /^CZ\d{8,10}$/,
  DE: /^DE\d{9}$/,
  DK: /^DK\d{8}$/,
  EE: /^EE\d{9}$/,
  EL: /^EL\d{9}$/,
  ES: /^ES[A-Z0-9]\d{7}[A-Z0-9]$/,
  FI: /^FI\d{8}$/,
  FR: /^FR[A-HJ-NP-Z0-9]{2}\d{9}$/,
  HR: /^HR\d{11}$/,
  HU: /^HU\d{8}$/,
  IE: /^IE(\d{7}[A-W][A-I]?|\d[A-Z+*]\d{5}[A-W])$/,
  IT: /^IT\d{11}$/,
  LT: /^LT(\d{9}|\d{12})$/,
  LU: /^LU\d{8}$/,
  LV: /^LV\d{11}$/,
  MT: /^MT\d{8}$/,
  NL: /^NL\d{9}B\d{2}$/,
  PL: /^PL\d{10}$/,
  PT: /^PT\d{9}$/,
  RO: /^RO\d{2,10}$/,
  SE: /^SE\d{12}$/,
  SI: /^SI\d{8}$/,
  SK: /^SK\d{10}$/,
};

export function validateEuVat(raw: string): ValidationResult {
  const normalized = raw.replace(/[\s.-]+/g, "").toUpperCase();
  const cc = normalized.slice(0, 2);
  const re = EU_VAT_REGEX[cc];
  if (!re) {
    return { valid: false, type: "eu_vat", normalized, countryCode: cc, reason: `Unknown EU VAT country prefix: ${cc}` };
  }
  const ok = re.test(normalized);
  return {
    valid: ok,
    type: "eu_vat",
    normalized,
    countryCode: cc,
    reason: ok ? undefined : `EU VAT ID does not match ${cc} format`,
  };
}
