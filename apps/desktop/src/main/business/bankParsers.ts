import Decimal from "decimal.js";
import ExcelJS from "exceljs";
import { XMLParser } from "fast-xml-parser";
import fs from "node:fs/promises";
import path from "node:path";
import { parseCsv } from "../files/csvUtils";
import { readDocument } from "../files/documentReaders";
import { validateIban, type ValidationResult } from "./validators";

Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

export type BankStatementFormat = "csv" | "xlsx" | "pdf" | "mt940" | "camt053" | "ofx" | "qif";

export interface BankTransaction {
  date: string;
  valueDate?: string;
  amount: string; // signed exact decimal string (+ credit, - debit)
  direction: "credit" | "debit";
  currency?: string;
  counterparty?: string;
  iban?: string;
  reference?: string;
  runningBalance?: string;
}

export interface ReconciliationIssue {
  code:
    | "CLOSING_BALANCE_MISMATCH"
    | "RUNNING_BALANCE_MISMATCH"
    | "INVALID_IBAN"
    | "MISSING_BALANCES"
    | "PARSE_WARNING";
  message: string;
  expected?: string;
  actual?: string;
  difference?: string;
  rowIndex?: number;
}

export interface BankStatementResult {
  ok: boolean;
  format: BankStatementFormat;
  sourcePath: string;
  accountIban?: string;
  currency?: string;
  openingBalance?: string;
  closingBalance?: string;
  totalCredits: string;
  totalDebits: string;
  netMovement: string;
  computedClosingBalance?: string;
  reconciled: boolean;
  issues: ReconciliationIssue[];
  ibanValidations: ValidationResult[];
  transactions: BankTransaction[];
}

function parseLocaleDecimal(raw: unknown): Decimal | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? new Decimal(raw) : null;
  }
  let s = String(raw).trim();
  if (!s) return null;
  // Strip currency symbols and spaces
  s = s.replace(/[€$£¥\s\u00A0]/g, "");
  // Parentheses for negative e.g. (123.45)
  let neg = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith("-")) {
    neg = true;
    s = s.slice(0, -1);
  }
  // European vs US decimal separator
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot && lastComma >= s.length - 3) {
    // 1.234,56 -> 1234.56
    s = s.replace(/\./g, "").replace(",", ".");
  } else {
    // 1,234.56 -> 1234.56
    s = s.replace(/,/g, "");
  }
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(s)) return null;
  const d = new Decimal(s);
  return neg ? d.abs().neg() : d;
}

function normalizeDate(raw: string): string {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // YYYYMMDD
  const compact = s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  // YYMMDD (MT940)
  const yymmdd = s.match(/^(\d{2})(\d{2})(\d{2})$/);
  if (yymmdd) {
    const yy = Number(yymmdd[1]);
    const yyyy = yy >= 70 ? 1900 + yy : 2000 + yy;
    return `${yyyy}-${yymmdd[2]}-${yymmdd[3]}`;
  }
  // DD.MM.YYYY or DD/MM/YYYY
  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  // MM/DD/YYYY (QIF)
  return s;
}

function parseMt940(text: string): {
  accountIban?: string;
  currency?: string;
  openingBalance?: Decimal;
  closingBalance?: Decimal;
  transactions: BankTransaction[];
} {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let accountIban: string | undefined;
  let currency: string | undefined;
  let openingBalance: Decimal | undefined;
  let closingBalance: Decimal | undefined;
  const transactions: BankTransaction[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith(":25:")) {
      const acct = line.slice(4).trim();
      const ibanMatch = acct.match(/[A-Z]{2}\d{2}[A-Z0-9]{11,30}/);
      accountIban = ibanMatch ? ibanMatch[0] : acct;
    } else if (line.startsWith(":60F:") || line.startsWith(":60M:")) {
      // :60F:C260101EUR1000,00
      const m = line.slice(5).match(/^([CD])(\d{6})([A-Z]{3})([0-9,]+)$/);
      if (m) {
        currency = m[3];
        const amt = new Decimal(m[4].replace(",", "."));
        openingBalance = m[1] === "D" ? amt.neg() : amt;
      }
    } else if (line.startsWith(":62F:") || line.startsWith(":62M:")) {
      const m = line.slice(5).match(/^([CD])(\d{6})([A-Z]{3})([0-9,]+)$/);
      if (m) {
        currency = currency ?? m[3];
        const amt = new Decimal(m[4].replace(",", "."));
        closingBalance = m[1] === "D" ? amt.neg() : amt;
      }
    } else if (line.startsWith(":61:")) {
      // :61:2601050105D250,50NTRFNONREF//REF123
      const body = line.slice(4);
      const m = body.match(/^(\d{6})(\d{4})?(R?[CD])([A-Z])?([0-9,]+)([A-Z]{4})(.*)$/);
      if (m) {
        const valueDate = normalizeDate(m[1]);
        const isDebit = m[3].endsWith("D");
        const absAmt = new Decimal(m[5].replace(",", "."));
        const signed = isDebit ? absAmt.neg() : absAmt;
        let reference = m[7]?.trim() || "";
        let counterparty: string | undefined;
        let txIban: string | undefined;
        // Peek following :86: lines
        if (i + 1 < lines.length && lines[i + 1].trim().startsWith(":86:")) {
          i++;
          let info = lines[i].trim().slice(4);
          while (i + 1 < lines.length && !lines[i + 1].trim().startsWith(":")) {
            i++;
            info += " " + lines[i].trim();
          }
          reference = info.trim();
          const ibanM = info.match(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/);
          if (ibanM) txIban = ibanM[0];
          const nameM = info.match(/(?:NAME|BENM|ORDP|\?32)[:/]?([^?\n]{2,60})/i);
          if (nameM) counterparty = nameM[1].trim();
        }
        transactions.push({
          date: valueDate,
          valueDate,
          amount: signed.toFixed(2),
          direction: isDebit ? "debit" : "credit",
          currency,
          counterparty,
          iban: txIban,
          reference,
        });
      }
    }
  }
  return { accountIban, currency, openingBalance, closingBalance, transactions };
}

function asArray<T>(v: T | T[] | undefined): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

function parseCamt053(xmlText: string): {
  accountIban?: string;
  currency?: string;
  openingBalance?: Decimal;
  closingBalance?: Decimal;
  transactions: BankTransaction[];
} {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });
  const doc = parser.parse(xmlText);
  const root = doc.Document?.BkToCstmrStmt ?? doc.BkToCstmrStmt;
  const stmt = asArray(root?.Stmt)[0];
  if (!stmt) throw new Error("Invalid CAMT.053 XML: missing BkToCstmrStmt/Stmt");

  const accountIban = stmt.Acct?.Id?.IBAN ? String(stmt.Acct.Id.IBAN).trim() : undefined;
  let currency = stmt.Acct?.Ccy ? String(stmt.Acct.Ccy).trim() : undefined;
  let openingBalance: Decimal | undefined;
  let closingBalance: Decimal | undefined;

  for (const bal of asArray(stmt.Bal)) {
    const code = bal.Tp?.CdOrPrtry?.Cd;
    const rawAmt = typeof bal.Amt === "object" ? bal.Amt["#text"] : bal.Amt;
    if (typeof bal.Amt === "object" && bal.Amt["@_Ccy"]) {
      currency = currency ?? String(bal.Amt["@_Ccy"]);
    }
    const amt = parseLocaleDecimal(rawAmt);
    if (!amt) continue;
    const signed = bal.CdtDbtInd === "DBIT" ? amt.neg() : amt;
    if (code === "OPBD" || code === "PRCD") openingBalance = signed;
    if (code === "CLBD") closingBalance = signed;
  }

  const transactions: BankTransaction[] = [];
  for (const ntry of asArray(stmt.Ntry)) {
    const rawAmt = typeof ntry.Amt === "object" ? ntry.Amt["#text"] : ntry.Amt;
    const ccy = (typeof ntry.Amt === "object" ? ntry.Amt["@_Ccy"] : undefined) ?? currency;
    const amt = parseLocaleDecimal(rawAmt);
    if (!amt) continue;
    const isDebit = ntry.CdtDbtInd === "DBIT";
    const signed = isDebit ? amt.neg() : amt;
    const dt = String(ntry.BookgDt?.Dt ?? ntry.ValDt?.Dt ?? ntry.BookgDt?.DtTm ?? "").slice(0, 10);
    const valDt = String(ntry.ValDt?.Dt ?? dt).slice(0, 10);
    const txDtls = asArray(ntry.NtryDtls?.TxDtls)[0];
    const counterparty =
      txDtls?.RltdPties?.Cdtr?.Nm ??
      txDtls?.RltdPties?.Dbtr?.Nm ??
      undefined;
    const txIban =
      txDtls?.RltdPties?.CdtrAcct?.Id?.IBAN ??
      txDtls?.RltdPties?.DbtrAcct?.Id?.IBAN ??
      undefined;
    const reference =
      txDtls?.RmtInf?.Ustrd ??
      ntry.AddtlNtryInf ??
      txDtls?.Refs?.EndToEndId ??
      undefined;

    transactions.push({
      date: normalizeDate(dt),
      valueDate: normalizeDate(valDt),
      amount: signed.toFixed(2),
      direction: isDebit ? "debit" : "credit",
      currency: ccy ? String(ccy) : undefined,
      counterparty: counterparty ? String(counterparty) : undefined,
      iban: txIban ? String(txIban) : undefined,
      reference: reference ? String(reference) : undefined,
    });
  }

  return { accountIban, currency, openingBalance, closingBalance, transactions };
}

function parseOfx(text: string): {
  currency?: string;
  closingBalance?: Decimal;
  transactions: BankTransaction[];
} {
  const ccyM = text.match(/<CURDEF>([A-Z]{3})/i);
  const currency = ccyM ? ccyM[1].toUpperCase() : undefined;
  const balM = text.match(/<LEDGERBAL>[\s\S]*?<BALAMT>([+-]?[0-9.,]+)/i);
  const closingBalance = balM ? (parseLocaleDecimal(balM[1]) ?? undefined) : undefined;
  const transactions: BankTransaction[] = [];

  const blocks = text.match(/<STMTTRN>[\s\S]*?(?:<\/STMTTRN>|(?=<STMTTRN>|<\/BANKTRANLIST>))/gi) ?? [];
  for (const blk of blocks) {
    const dtM = blk.match(/<DTPOSTED>(\d{8})/i);
    const amtM = blk.match(/<TRNAMT>([+-]?[0-9.,]+)/i);
    const nameM = blk.match(/<NAME>([^<\r\n]+)/i);
    const memoM = blk.match(/<MEMO>([^<\r\n]+)/i);
    const amt = amtM ? parseLocaleDecimal(amtM[1]) : null;
    if (!amt) continue;
    transactions.push({
      date: dtM ? normalizeDate(dtM[1]) : "",
      amount: amt.toFixed(2),
      direction: amt.isNegative() ? "debit" : "credit",
      currency,
      counterparty: nameM ? nameM[1].trim() : undefined,
      reference: memoM ? memoM[1].trim() : undefined,
    });
  }
  return { currency, closingBalance, transactions };
}

function parseQif(text: string): { transactions: BankTransaction[] } {
  const records = text.replace(/\r\n/g, "\n").split(/^\^\s*$/m);
  const transactions: BankTransaction[] = [];
  for (const rec of records) {
    const lines = rec.split("\n").map((l) => l.trim()).filter(Boolean);
    let date = "";
    let amt: Decimal | null = null;
    let payee: string | undefined;
    let memo: string | undefined;
    for (const line of lines) {
      if (line.startsWith("!")) continue;
      const tag = line[0];
      const val = line.slice(1).trim();
      if (tag === "D") date = normalizeDate(val);
      else if (tag === "T" || tag === "U") amt = parseLocaleDecimal(val);
      else if (tag === "P") payee = val;
      else if (tag === "M") memo = val;
    }
    if (amt !== null) {
      transactions.push({
        date,
        amount: amt.toFixed(2),
        direction: amt.isNegative() ? "debit" : "credit",
        counterparty: payee,
        reference: memo,
      });
    }
  }
  return { transactions };
}

function parseTabularRows(rows: string[][]): {
  openingBalance?: Decimal;
  closingBalance?: Decimal;
  currency?: string;
  accountIban?: string;
  transactions: BankTransaction[];
} {
  let openingBalance: Decimal | undefined;
  let closingBalance: Decimal | undefined;
  let currency: string | undefined;
  let accountIban: string | undefined;

  // Scan top metadata rows for Opening/Closing balance & IBAN
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const joined = rows[i].join(" ");
    const ibanM = joined.match(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/);
    if (ibanM && !accountIban) accountIban = ibanM[0];
    if (/opening\s*balance|начальный\s*остаток/i.test(joined)) {
      for (const cell of rows[i]) {
        const d = parseLocaleDecimal(cell);
        if (d !== null) openingBalance = d;
      }
    }
    if (/closing\s*balance|конечный\s*остаток/i.test(joined)) {
      for (const cell of rows[i]) {
        const d = parseLocaleDecimal(cell);
        if (d !== null) closingBalance = d;
      }
    }
    const lower = rows[i].map((c) => c.trim().toLowerCase());
    const hasDate = lower.some((c) => /date|дата/i.test(c));
    const hasAmt = lower.some((c) => /amount|debit|credit|сумма|дебет|кредит/i.test(c));
    if (hasDate && hasAmt) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) headerIdx = 0;
  const headers = (rows[headerIdx] ?? []).map((h) => h.trim().toLowerCase());

  const findCol = (re: RegExp) => headers.findIndex((h) => re.test(h));
  const dateCol = findCol(/date|дата/i);
  const amtCol = findCol(/^(amount|сумма|value|sum)$/i);
  const debitCol = findCol(/debit|дебет|withdrawal|out/i);
  const creditCol = findCol(/credit|кредит|deposit|in/i);
  const balCol = findCol(/balance|остаток/i);
  const partyCol = findCol(/counterparty|payee|merchant|name|контрагент|получатель/i);
  const refCol = findCol(/description|reference|memo|details|назначение|описание/i);
  const ccyCol = findCol(/currency|ccy|валюта/i);
  const ibanCol = findCol(/iban|account|счет/i);

  const transactions: BankTransaction[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every((c) => !c.trim())) continue;
    const joined = r.join(" ");
    if (/closing\s*balance|конечный\s*остаток/i.test(joined)) {
      for (const cell of r) {
        const d = parseLocaleDecimal(cell);
        if (d !== null) closingBalance = d;
      }
      continue;
    }
    let signed: Decimal | null = null;
    if (amtCol >= 0) {
      signed = parseLocaleDecimal(r[amtCol]);
    } else {
      const deb = debitCol >= 0 ? parseLocaleDecimal(r[debitCol]) : null;
      const cred = creditCol >= 0 ? parseLocaleDecimal(r[creditCol]) : null;
      if (cred && !cred.isZero()) signed = cred.abs();
      else if (deb && !deb.isZero()) signed = deb.abs().neg();
    }
    if (signed === null) continue;
    const ccy = ccyCol >= 0 && r[ccyCol]?.trim() ? r[ccyCol].trim().toUpperCase() : currency;
    if (ccy && !currency) currency = ccy;
    const rb = balCol >= 0 ? parseLocaleDecimal(r[balCol]) : null;
    const txIban = ibanCol >= 0 && r[ibanCol]?.trim() ? r[ibanCol].trim() : undefined;
    transactions.push({
      date: dateCol >= 0 ? normalizeDate(r[dateCol] ?? "") : "",
      amount: signed.toFixed(2),
      direction: signed.isNegative() ? "debit" : "credit",
      currency: ccy,
      counterparty: partyCol >= 0 ? r[partyCol]?.trim() || undefined : undefined,
      reference: refCol >= 0 ? r[refCol]?.trim() || undefined : undefined,
      iban: txIban,
      runningBalance: rb !== null ? rb.toFixed(2) : undefined,
    });
  }

  return { openingBalance, closingBalance, currency, accountIban, transactions };
}

function parsePdfBankText(text: string): {
  openingBalance?: Decimal;
  closingBalance?: Decimal;
  currency?: string;
  accountIban?: string;
  transactions: BankTransaction[];
} {
  const ibanM = text.match(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/);
  const accountIban = ibanM ? ibanM[0] : undefined;
  const ccyM = text.match(/\b(EUR|USD|GBP|CHF|PLN|UAH|SEK|NOK|DKK|CZK)\b/);
  const currency = ccyM ? ccyM[1] : undefined;

  const openM = text.match(/(?:opening\s*balance|начальный\s*остаток)[^\d-+]*([+-]?[0-9.,]+)/i);
  const closeM = text.match(/(?:closing\s*balance|конечный\s*остаток)[^\d-+]*([+-]?[0-9.,]+)/i);
  const openingBalance = openM ? (parseLocaleDecimal(openM[1]) ?? undefined) : undefined;
  const closingBalance = closeM ? (parseLocaleDecimal(closeM[1]) ?? undefined) : undefined;

  const transactions: BankTransaction[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    // Match lines starting with a date and containing a signed/decimal amount
    const m = trimmed.match(/^(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\s+(.+?)\s+([+-]?\d[\d.,]*\.\d{2}|[+-]?\d[\d.]*,\d{2})(?:\s+([+-]?\d[\d.,]*\.\d{2}|[+-]?\d[\d.]*,\d{2}))?$/);
    if (!m) continue;
    const amt = parseLocaleDecimal(m[3]);
    if (!amt) continue;
    const rb = m[4] ? parseLocaleDecimal(m[4]) : null;
    transactions.push({
      date: normalizeDate(m[1]),
      amount: amt.toFixed(2),
      direction: amt.isNegative() ? "debit" : "credit",
      currency,
      reference: m[2].trim(),
      runningBalance: rb !== null ? rb.toFixed(2) : undefined,
    });
  }

  return { openingBalance, closingBalance, currency, accountIban, transactions };
}

export async function parseBankStatement(filePath: string): Promise<BankStatementResult> {
  const ext = path.extname(filePath).toLowerCase();
  let format: BankStatementFormat;
  let parsed: {
    accountIban?: string;
    currency?: string;
    openingBalance?: Decimal;
    closingBalance?: Decimal;
    transactions: BankTransaction[];
  };

  if (ext === ".xlsx") {
    format = "xlsx";
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(filePath);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("XLSX bank statement has no worksheets");
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const arr: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        const v = cell.value;
        const txt =
          v instanceof Date
            ? v.toISOString().slice(0, 10)
            : v && typeof v === "object" && "result" in v
              ? String((v as { result: unknown }).result ?? "")
              : String(v ?? "");
        arr[col - 1] = txt;
      });
      rows.push(arr.map((c) => c ?? ""));
    });
    parsed = parseTabularRows(rows);
  } else if (ext === ".pdf") {
    format = "pdf";
    const doc = await readDocument(filePath, { maxChars: 200000 });
    parsed = parsePdfBankText(doc.content);
  } else {
    const raw = await fs.readFile(filePath, "utf8");
    const trimmed = raw.trim();
    if (ext === ".sta" || ext === ".mt940" || /:60F:|:61:|:62F:/.test(trimmed)) {
      format = "mt940";
      parsed = parseMt940(trimmed);
    } else if (ext === ".xml" || /<BkToCstmrStmt/i.test(trimmed)) {
      format = "camt053";
      parsed = parseCamt053(trimmed);
    } else if (ext === ".ofx" || ext === ".qfx" || /<OFX>|<STMTTRN>/i.test(trimmed)) {
      format = "ofx";
      parsed = parseOfx(trimmed);
    } else if (ext === ".qif" || /^!Type:/im.test(trimmed)) {
      format = "qif";
      parsed = parseQif(trimmed);
    } else {
      format = "csv";
      const rows = parseCsv(trimmed);
      parsed = parseTabularRows(rows);
    }
  }

  // Deterministic Decimal reconciliation
  let totalCredits = new Decimal(0);
  let totalDebits = new Decimal(0);
  for (const tx of parsed.transactions) {
    const amt = new Decimal(tx.amount);
    if (amt.gte(0)) totalCredits = totalCredits.plus(amt);
    else totalDebits = totalDebits.plus(amt.abs());
  }
  const netMovement = totalCredits.minus(totalDebits);
  const issues: ReconciliationIssue[] = [];

  let computedClosing: Decimal | undefined;
  if (parsed.openingBalance !== undefined) {
    computedClosing = parsed.openingBalance.plus(netMovement);
    if (parsed.closingBalance !== undefined) {
      const diff = parsed.closingBalance.minus(computedClosing);
      if (!diff.isZero()) {
        issues.push({
          code: "CLOSING_BALANCE_MISMATCH",
          message: `Closing balance mismatch: opening (${parsed.openingBalance.toFixed(2)}) + net movement (${netMovement.toFixed(2)}) = ${computedClosing.toFixed(2)}, but statement reports ${parsed.closingBalance.toFixed(2)} (difference: ${diff.toFixed(2)}).`,
          expected: computedClosing.toFixed(2),
          actual: parsed.closingBalance.toFixed(2),
          difference: diff.toFixed(2),
        });
      }
    }
    // Check per-row running balances if present
    let running = parsed.openingBalance;
    for (let idx = 0; idx < parsed.transactions.length; idx++) {
      const tx = parsed.transactions[idx];
      running = running.plus(new Decimal(tx.amount));
      if (tx.runningBalance !== undefined) {
        const reported = new Decimal(tx.runningBalance);
        const diff = reported.minus(running);
        if (!diff.isZero()) {
          issues.push({
            code: "RUNNING_BALANCE_MISMATCH",
            message: `Row ${idx + 1} (${tx.date}) running balance mismatch: expected ${running.toFixed(2)}, reported ${reported.toFixed(2)} (diff ${diff.toFixed(2)}).`,
            expected: running.toFixed(2),
            actual: reported.toFixed(2),
            difference: diff.toFixed(2),
            rowIndex: idx + 1,
          });
        }
      }
    }
  } else {
    issues.push({
      code: "MISSING_BALANCES",
      message: "Opening balance not found in statement; totals computed from extracted transactions only.",
    });
  }

  // Validate all IBANs found
  const ibanSet = new Set<string>();
  if (parsed.accountIban) ibanSet.add(parsed.accountIban);
  for (const tx of parsed.transactions) {
    if (tx.iban) ibanSet.add(tx.iban);
  }
  const ibanValidations: ValidationResult[] = [];
  for (const ib of ibanSet) {
    const v = validateIban(ib);
    ibanValidations.push(v);
    if (!v.valid) {
      issues.push({
        code: "INVALID_IBAN",
        message: `Invalid IBAN '${ib}': ${v.reason}`,
      });
    }
  }

  const reconciled = issues.filter((i) => i.code !== "MISSING_BALANCES").length === 0;

  return {
    ok: true,
    format,
    sourcePath: filePath,
    accountIban: parsed.accountIban,
    currency: parsed.currency,
    openingBalance: parsed.openingBalance?.toFixed(2),
    closingBalance: parsed.closingBalance?.toFixed(2),
    totalCredits: totalCredits.toFixed(2),
    totalDebits: totalDebits.toFixed(2),
    netMovement: netMovement.toFixed(2),
    computedClosingBalance: computedClosing?.toFixed(2),
    reconciled,
    issues,
    ibanValidations,
    transactions: parsed.transactions,
  };
}
