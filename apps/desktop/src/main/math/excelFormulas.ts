import ExcelJS from "exceljs";
import Decimal from "decimal.js";
import fs from "node:fs/promises";
import path from "node:path";

Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

export type ExcelErrorCode = "#DIV/0!" | "#REF!" | "#VALUE!" | "#NAME?" | "#N/A" | "#NUM!" | "#CYCLE!";

export interface FormulaAuditEntry {
  sheet: string;
  cell: string;
  formula: string;
  cachedResult: unknown;
  recalculated: string | number | boolean | null;
  error?: ExcelErrorCode | string;
  mismatchWithCached: boolean;
  steps: string[];
}

export interface ExcelFormulaUpdate {
  sheet?: string;
  cell: string;
  formula?: string;
  value?: string | number | boolean | null;
}

export interface ExcelFormulaAuditResult {
  ok: boolean;
  sourcePath: string;
  outputPath?: string;
  sheets: string[];
  formulaCount: number;
  errorCount: number;
  mismatchCount: number;
  entries: FormulaAuditEntry[];
  errors: FormulaAuditEntry[];
}

class ExcelFormulaError extends Error {
  public readonly code: ExcelErrorCode;
  constructor(code: ExcelErrorCode, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

type CellVal = Decimal | string | boolean | null;

function colLettersToIndex(col: string): number {
  let idx = 0;
  for (const ch of col.toUpperCase()) {
    idx = idx * 26 + (ch.charCodeAt(0) - 64);
  }
  return idx;
}

function indexToColLetters(idx: number): string {
  let n = idx;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function parseCellRef(ref: string): { sheet?: string; col: number; row: number } | null {
  const m = ref.match(/^(?:(?:'([^']+)'|([A-Za-z0-9_ ]+))!)?\$?([A-Za-z]{1,3})\$?(\d+)$/);
  if (!m) return null;
  return {
    sheet: m[1] ?? m[2] ?? undefined,
    col: colLettersToIndex(m[3]),
    row: Number(m[4]),
  };
}

function toNumberDec(v: CellVal): Decimal {
  if (v instanceof Decimal) return v;
  if (v === null) return new Decimal(0);
  if (typeof v === "boolean") return new Decimal(v ? 1 : 0);
  const s = String(v).trim();
  if (s === "") return new Decimal(0);
  if (/^#(DIV\/0!|REF!|VALUE!|NAME\?|N\/A|NUM!|CYCLE!)$/.test(s)) {
    throw new ExcelFormulaError(s as ExcelErrorCode);
  }
  try {
    return new Decimal(s.replace(/,/g, ""));
  } catch {
    throw new ExcelFormulaError("#VALUE!", `Cannot convert '${s}' to number`);
  }
}

function toJsOutput(v: CellVal): string | number | boolean | null {
  if (v === null) return null;
  if (typeof v === "boolean" || typeof v === "string") return v;
  // Keep exact precision as number when safe, else string
  const fixed = v.toDecimalPlaces(10, Decimal.ROUND_HALF_UP);
  const num = Number(fixed.toFixed());
  return Number.isFinite(num) ? num : fixed.toFixed();
}

type FToken =
  | { type: "num"; value: Decimal }
  | { type: "str"; value: string }
  | { type: "bool"; value: boolean }
  | { type: "err"; value: ExcelErrorCode }
  | { type: "ref"; value: string }
  | { type: "id"; value: string }
  | { type: "op"; value: string }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" }
  | { type: "colon" };

function tokenizeFormula(formula: string): FToken[] {
  const s = formula.startsWith("=") ? formula.slice(1).trim() : formula.trim();
  const tokens: FToken[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '"') {
      let str = "";
      i++;
      while (i < s.length) {
        if (s[i] === '"' && s[i + 1] === '"') {
          str += '"';
          i += 2;
        } else if (s[i] === '"') {
          i++;
          break;
        } else {
          str += s[i++];
        }
      }
      tokens.push({ type: "str", value: str });
      continue;
    }
    if (ch === "#") {
      const m = s.slice(i).match(/^#(DIV\/0!|REF!|VALUE!|NAME\?|N\/A|NUM!)/i);
      if (m) {
        tokens.push({ type: "err", value: m[0].toUpperCase() as ExcelErrorCode });
        i += m[0].length;
        continue;
      }
      throw new ExcelFormulaError("#VALUE!", `Invalid error token near ${s.slice(i, i + 10)}`);
    }
    // Quoted sheet ref e.g. 'Sheet 1'!A1
    if (ch === "'") {
      const m = s.slice(i).match(/^'([^']+)'!\$?[A-Za-z]{1,3}\$?\d+/);
      if (m) {
        tokens.push({ type: "ref", value: m[0] });
        i += m[0].length;
        continue;
      }
    }
    // Number
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(s[i + 1] ?? ""))) {
      const m = s.slice(i).match(/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/);
      if (m) {
        tokens.push({ type: "num", value: new Decimal(m[0]) });
        i += m[0].length;
        continue;
      }
    }
    // Two-char comparison ops
    const two = s.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "<>") {
      tokens.push({ type: "op", value: two });
      i += 2;
      continue;
    }
    if ("+-*/^=<>&%".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if (ch === "(") { tokens.push({ type: "lparen" }); i++; continue; }
    if (ch === ")") { tokens.push({ type: "rparen" }); i++; continue; }
    if (ch === "," || ch === ";") { tokens.push({ type: "comma" }); i++; continue; }
    if (ch === ":") { tokens.push({ type: "colon" }); i++; continue; }

    // Sheet!CellRef or CellRef or Function/Identifier
    const refMatch = s.slice(i).match(/^(?:[A-Za-z0-9_]+!)?\$?[A-Za-z]{1,3}\$?\d+(?![A-Za-z0-9_(])/);
    if (refMatch) {
      tokens.push({ type: "ref", value: refMatch[0] });
      i += refMatch[0].length;
      continue;
    }
    const idMatch = s.slice(i).match(/^[A-Za-z_][A-Za-z0-9_.]*/);
    if (idMatch) {
      const upper = idMatch[0].toUpperCase();
      if (upper === "TRUE") tokens.push({ type: "bool", value: true });
      else if (upper === "FALSE") tokens.push({ type: "bool", value: false });
      else tokens.push({ type: "id", value: upper });
      i += idMatch[0].length;
      continue;
    }
    throw new ExcelFormulaError("#VALUE!", `Unexpected character '${ch}' in formula`);
  }
  return tokens;
}

class WorkbookEvaluator {
  private readonly wb: ExcelJS.Workbook;
  private readonly cache = new Map<string, CellVal>();
  private readonly visiting = new Set<string>();

  constructor(wb: ExcelJS.Workbook) {
    this.wb = wb;
  }

  private key(sheetName: string, col: number, row: number): string {
    return `${sheetName}!${indexToColLetters(col)}${row}`;
  }

  public getCell(sheetName: string, col: number, row: number, steps?: string[]): CellVal {
    const ws = this.wb.getWorksheet(sheetName);
    if (!ws) throw new ExcelFormulaError("#REF!", `Worksheet '${sheetName}' not found`);
    const k = this.key(sheetName, col, row);
    if (this.cache.has(k)) return this.cache.get(k)!;
    if (this.visiting.has(k)) throw new ExcelFormulaError("#CYCLE!", `Circular reference at ${k}`);

    const cell = ws.getCell(row, col);
    const val = cell.value;

    if (val === null || val === undefined) {
      this.cache.set(k, null);
      return null;
    }
    if (typeof val === "number") {
      const d = new Decimal(val);
      this.cache.set(k, d);
      return d;
    }
    if (typeof val === "boolean") {
      this.cache.set(k, val);
      return val;
    }
    if (typeof val === "string") {
      if (/^#(DIV\/0!|REF!|VALUE!|NAME\?|N\/A|NUM!)$/i.test(val.trim())) {
        throw new ExcelFormulaError(val.trim().toUpperCase() as ExcelErrorCode);
      }
      this.cache.set(k, val);
      return val;
    }
    if (val instanceof Date) {
      const iso = val.toISOString().slice(0, 10);
      this.cache.set(k, iso);
      return iso;
    }
    if (typeof val === "object") {
      const obj = val as unknown as Record<string, unknown>;
      if (typeof obj.formula === "string") {
        this.visiting.add(k);
        try {
          const computed = this.evaluateFormula(sheetName, obj.formula, steps ?? []);
          this.cache.set(k, computed);
          return computed;
        } finally {
          this.visiting.delete(k);
        }
      }
      if (typeof obj.error === "string") {
        throw new ExcelFormulaError(obj.error as ExcelErrorCode);
      }
      if (Array.isArray(obj.richText)) {
        const txt = (obj.richText as Array<{ text?: string }>).map((r) => r.text ?? "").join("");
        this.cache.set(k, txt);
        return txt;
      }
      if ("result" in obj && obj.result !== undefined) {
        if (typeof obj.result === "number") {
          const d = new Decimal(obj.result);
          this.cache.set(k, d);
          return d;
        }
        if (typeof obj.result === "string" || typeof obj.result === "boolean") {
          this.cache.set(k, obj.result);
          return obj.result;
        }
      }
    }
    this.cache.set(k, null);
    return null;
  }

  public getRangeValues(currentSheet: string, refA: string, refB: string): CellVal[] {
    const a = parseCellRef(refA);
    const b = parseCellRef(refB);
    if (!a || !b) throw new ExcelFormulaError("#REF!", `Invalid range ${refA}:${refB}`);
    const sheet = a.sheet ?? b.sheet ?? currentSheet;
    const c1 = Math.min(a.col, b.col);
    const c2 = Math.max(a.col, b.col);
    const r1 = Math.min(a.row, b.row);
    const r2 = Math.max(a.row, b.row);
    if ((c2 - c1 + 1) * (r2 - r1 + 1) > 50000) {
      throw new ExcelFormulaError("#NUM!", "Range too large (>50,000 cells)");
    }
    const out: CellVal[] = [];
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        out.push(this.getCell(sheet, c, r));
      }
    }
    return out;
  }

  public evaluateFormula(currentSheet: string, formula: string, steps: string[]): CellVal {
    const tokens = tokenizeFormula(formula);
    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const parseComparison = (): CellVal => {
      let left = parseConcat();
      while (peek()?.type === "op" && ["=", "<>", "<", "<=", ">", ">="].includes((peek() as { type: "op"; value: string }).value)) {
        const op = (consume() as { type: "op"; value: string }).value;
        const right = parseConcat();
        let cmp: number;
        if (typeof left === "string" || typeof right === "string") {
          const ls = String(left ?? "").toLowerCase();
          const rs = String(right ?? "").toLowerCase();
          cmp = ls < rs ? -1 : ls > rs ? 1 : 0;
        } else {
          cmp = toNumberDec(left).comparedTo(toNumberDec(right));
        }
        left =
          op === "=" ? cmp === 0 :
          op === "<>" ? cmp !== 0 :
          op === "<" ? cmp < 0 :
          op === "<=" ? cmp <= 0 :
          op === ">" ? cmp > 0 : cmp >= 0;
      }
      return left;
    };

    const parseConcat = (): CellVal => {
      let left = parseAddSub();
      while (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "&") {
        consume();
        const right = parseAddSub();
        left = String(left ?? "") + String(right ?? "");
      }
      return left;
    };

    const parseAddSub = (): CellVal => {
      let left = parseMulDiv();
      while (peek()?.type === "op" && ["+", "-"].includes((peek() as { type: "op"; value: string }).value)) {
        const op = (consume() as { type: "op"; value: string }).value;
        const right = parseMulDiv();
        const a = toNumberDec(left);
        const b = toNumberDec(right);
        left = op === "+" ? a.plus(b) : a.minus(b);
      }
      return left;
    };

    const parseMulDiv = (): CellVal => {
      let left = parsePower();
      while (peek()?.type === "op" && ["*", "/"].includes((peek() as { type: "op"; value: string }).value)) {
        const op = (consume() as { type: "op"; value: string }).value;
        const right = parsePower();
        const a = toNumberDec(left);
        const b = toNumberDec(right);
        if (op === "/") {
          if (b.isZero()) throw new ExcelFormulaError("#DIV/0!");
          left = a.div(b);
        } else {
          left = a.times(b);
        }
      }
      return left;
    };

    const parsePower = (): CellVal => {
      let base = parseUnary();
      if (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "^") {
        consume();
        const exp = parsePower();
        return toNumberDec(base).pow(toNumberDec(exp));
      }
      return base;
    };

    const parseUnary = (): CellVal => {
      if (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "-") {
        consume();
        return toNumberDec(parseUnary()).neg();
      }
      if (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "+") {
        consume();
        return toNumberDec(parseUnary());
      }
      let val = parsePrimary();
      if (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "%") {
        consume();
        val = toNumberDec(val).div(100);
      }
      return val;
    };

    const parseArgList = (): Array<CellVal | CellVal[]> => {
      const args: Array<CellVal | CellVal[]> = [];
      if (peek()?.type === "rparen") return args;
      while (true) {
        // Check for range refA:refB
        if (peek()?.type === "ref" && tokens[pos + 1]?.type === "colon" && tokens[pos + 2]?.type === "ref") {
          const refA = (consume() as { type: "ref"; value: string }).value;
          consume(); // colon
          const refB = (consume() as { type: "ref"; value: string }).value;
          args.push(this.getRangeValues(currentSheet, refA, refB));
        } else {
          args.push(parseComparison());
        }
        if (peek()?.type === "comma") {
          consume();
        } else {
          break;
        }
      }
      return args;
    };

    const parsePrimary = (): CellVal => {
      const tok = peek();
      if (!tok) throw new ExcelFormulaError("#VALUE!", "Unexpected end of formula");
      if (tok.type === "num") { consume(); return tok.value; }
      if (tok.type === "str") { consume(); return tok.value; }
      if (tok.type === "bool") { consume(); return tok.value; }
      if (tok.type === "err") { consume(); throw new ExcelFormulaError(tok.value); }
      if (tok.type === "lparen") {
        consume();
        const v = parseComparison();
        if (peek()?.type !== "rparen") throw new ExcelFormulaError("#VALUE!", "Missing ')'");
        consume();
        return v;
      }
      if (tok.type === "ref") {
        consume();
        const parsed = parseCellRef(tok.value);
        if (!parsed) throw new ExcelFormulaError("#REF!");
        return this.getCell(parsed.sheet ?? currentSheet, parsed.col, parsed.row, steps);
      }
      if (tok.type === "id") {
        consume();
        const fn = tok.value;
        if (peek()?.type !== "lparen") {
          throw new ExcelFormulaError("#NAME?", `Unknown name '${fn}'`);
        }
        consume(); // '('
        // Special-case IFERROR so first arg error is caught
        if (fn === "IFERROR") {
          let firstVal: CellVal | undefined;
          let failed = false;
          // Capture tokens of arg 1 and arg 2 by evaluating carefully
          try {
            firstVal = parseComparison();
          } catch (e) {
            if (e instanceof ExcelFormulaError) {
              failed = true;
              // skip until comma at depth 0
              let depth = 0;
              while (pos < tokens.length) {
                const t = peek();
                if (t?.type === "lparen") depth++;
                else if (t?.type === "rparen") {
                  if (depth === 0) break;
                  depth--;
                } else if (t?.type === "comma" && depth === 0) break;
                consume();
              }
            } else {
              throw e;
            }
          }
          if (peek()?.type !== "comma") throw new ExcelFormulaError("#VALUE!", "IFERROR requires 2 arguments");
          consume();
          const fallback = parseComparison();
          if (peek()?.type !== "rparen") throw new ExcelFormulaError("#VALUE!", "Missing ')' in IFERROR");
          consume();
          return failed ? fallback : (firstVal ?? null);
        }

        const args = parseArgList();
        if (peek()?.type !== "rparen") throw new ExcelFormulaError("#VALUE!", `Missing ')' in ${fn}`);
        consume();
        const res = evalExcelFunction(fn, args);
        steps.push(`${fn}(...) = ${String(toJsOutput(res))}`);
        return res;
      }
      throw new ExcelFormulaError("#VALUE!", "Unexpected token in formula");
    };

    const result = parseComparison();
    if (pos < tokens.length) throw new ExcelFormulaError("#VALUE!", "Unexpected trailing tokens");
    return result;
  }
}

function flattenNumbers(args: Array<CellVal | CellVal[]>): Decimal[] {
  const nums: Decimal[] = [];
  for (const arg of args) {
    const list = Array.isArray(arg) ? arg : [arg];
    for (const item of list) {
      if (item instanceof Decimal) nums.push(item);
      else if (typeof item === "number") nums.push(new Decimal(item));
      else if (!Array.isArray(arg) && typeof item === "string" && item.trim() !== "") {
        nums.push(toNumberDec(item));
      }
    }
  }
  return nums;
}

function evalExcelFunction(fn: string, args: Array<CellVal | CellVal[]>): CellVal {
  const scalar = (idx: number): CellVal => {
    const a = args[idx];
    if (a === undefined) return null;
    return Array.isArray(a) ? (a[0] ?? null) : a;
  };
  switch (fn) {
    case "SUM":
      return flattenNumbers(args).reduce((acc, v) => acc.plus(v), new Decimal(0));
    case "AVERAGE":
    case "AVG": {
      const nums = flattenNumbers(args);
      if (nums.length === 0) throw new ExcelFormulaError("#DIV/0!");
      return nums.reduce((acc, v) => acc.plus(v), new Decimal(0)).div(nums.length);
    }
    case "MIN": {
      const nums = flattenNumbers(args);
      return nums.length === 0 ? new Decimal(0) : Decimal.min(...nums);
    }
    case "MAX": {
      const nums = flattenNumbers(args);
      return nums.length === 0 ? new Decimal(0) : Decimal.max(...nums);
    }
    case "COUNT":
      return new Decimal(flattenNumbers(args).length);
    case "COUNTA": {
      let c = 0;
      for (const a of args) {
        const list = Array.isArray(a) ? a : [a];
        for (const v of list) if (v !== null && v !== "") c++;
      }
      return new Decimal(c);
    }
    case "ROUND": {
      const v = toNumberDec(scalar(0));
      const dp = toNumberDec(scalar(1)).toNumber();
      return v.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
    }
    case "ROUNDUP": {
      const v = toNumberDec(scalar(0));
      const dp = toNumberDec(scalar(1)).toNumber();
      return v.toDecimalPlaces(dp, Decimal.ROUND_UP);
    }
    case "ROUNDDOWN": {
      const v = toNumberDec(scalar(0));
      const dp = toNumberDec(scalar(1)).toNumber();
      return v.toDecimalPlaces(dp, Decimal.ROUND_DOWN);
    }
    case "ABS":
      return toNumberDec(scalar(0)).abs();
    case "SQRT": {
      const v = toNumberDec(scalar(0));
      if (v.isNegative()) throw new ExcelFormulaError("#NUM!");
      return v.sqrt();
    }
    case "POWER":
      return toNumberDec(scalar(0)).pow(toNumberDec(scalar(1)));
    case "MOD": {
      const a = toNumberDec(scalar(0));
      const b = toNumberDec(scalar(1));
      if (b.isZero()) throw new ExcelFormulaError("#DIV/0!");
      return a.mod(b);
    }
    case "INT":
      return toNumberDec(scalar(0)).floor();
    case "IF": {
      const cond = scalar(0);
      const truthy = typeof cond === "boolean" ? cond : !toNumberDec(cond).isZero();
      return truthy ? scalar(1) : (args.length >= 3 ? scalar(2) : false);
    }
    case "AND": {
      for (const a of args) {
        const list = Array.isArray(a) ? a : [a];
        for (const v of list) {
          const ok = typeof v === "boolean" ? v : v !== null && !toNumberDec(v).isZero();
          if (!ok) return false;
        }
      }
      return true;
    }
    case "OR": {
      for (const a of args) {
        const list = Array.isArray(a) ? a : [a];
        for (const v of list) {
          const ok = typeof v === "boolean" ? v : v !== null && !toNumberDec(v).isZero();
          if (ok) return true;
        }
      }
      return false;
    }
    case "NOT": {
      const v = scalar(0);
      const ok = typeof v === "boolean" ? v : !toNumberDec(v).isZero();
      return !ok;
    }
    case "SUMIF": {
      const range = Array.isArray(args[0]) ? args[0] : [args[0]];
      const crit = String(scalar(1) ?? "");
      const sumRange = args[2] ? (Array.isArray(args[2]) ? args[2] : [args[2]]) : range;
      let total = new Decimal(0);
      for (let i = 0; i < range.length; i++) {
        if (matchesCriteria(range[i], crit)) {
          const v = sumRange[i];
          if (v instanceof Decimal) total = total.plus(v);
        }
      }
      return total;
    }
    case "COUNTIF": {
      const range = Array.isArray(args[0]) ? args[0] : [args[0]];
      const crit = String(scalar(1) ?? "");
      let count = 0;
      for (const v of range) if (matchesCriteria(v, crit)) count++;
      return new Decimal(count);
    }
    case "MEDIAN": {
      const nums = flattenNumbers(args).sort((a, b) => a.comparedTo(b));
      if (nums.length === 0) throw new ExcelFormulaError("#NUM!");
      const m = Math.floor(nums.length / 2);
      return nums.length % 2 === 1 ? nums[m] : nums[m - 1].plus(nums[m]).div(2);
    }
    case "STDEV":
    case "STDEV.S": {
      const nums = flattenNumbers(args);
      if (nums.length < 2) throw new ExcelFormulaError("#DIV/0!");
      const mean = nums.reduce((a, b) => a.plus(b), new Decimal(0)).div(nums.length);
      const ss = nums.reduce((a, v) => a.plus(v.minus(mean).pow(2)), new Decimal(0));
      return ss.div(nums.length - 1).sqrt();
    }
    case "PMT": {
      const rate = toNumberDec(scalar(0));
      const nper = toNumberDec(scalar(1));
      const pv = toNumberDec(scalar(2));
      if (rate.isZero()) return pv.neg().div(nper);
      const pow = new Decimal(1).plus(rate).pow(nper);
      return pv.times(rate).times(pow).div(pow.minus(1)).neg();
    }
    case "SLN": {
      const cost = toNumberDec(scalar(0));
      const salvage = toNumberDec(scalar(1));
      const life = toNumberDec(scalar(2));
      if (life.isZero()) throw new ExcelFormulaError("#DIV/0!");
      return cost.minus(salvage).div(life);
    }
    case "CONCAT":
    case "CONCATENATE": {
      let out = "";
      for (const a of args) {
        const list = Array.isArray(a) ? a : [a];
        for (const v of list) out += String(v ?? "");
      }
      return out;
    }
    case "LEN":
      return new Decimal(String(scalar(0) ?? "").length);
    case "UPPER":
      return String(scalar(0) ?? "").toUpperCase();
    case "LOWER":
      return String(scalar(0) ?? "").toLowerCase();
    case "TRIM":
      return String(scalar(0) ?? "").trim().replace(/\s+/g, " ");
    default:
      throw new ExcelFormulaError("#NAME?", `Unsupported Excel function: ${fn}`);
  }
}

function matchesCriteria(val: CellVal, criteria: string): boolean {
  const m = criteria.match(/^(<=|>=|<>|<|>|=)(.*)$/);
  if (m) {
    const op = m[1];
    const rhsStr = m[2].trim();
    if (val instanceof Decimal) {
      try {
        const rhs = new Decimal(rhsStr);
        const cmp = val.comparedTo(rhs);
        if (op === "=") return cmp === 0;
        if (op === "<>") return cmp !== 0;
        if (op === "<") return cmp < 0;
        if (op === "<=") return cmp <= 0;
        if (op === ">") return cmp > 0;
        if (op === ">=") return cmp >= 0;
      } catch {
        return false;
      }
    }
    const lhs = String(val ?? "").toLowerCase();
    const rhs = rhsStr.toLowerCase();
    if (op === "=") return lhs === rhs;
    if (op === "<>") return lhs !== rhs;
    return false;
  }
  if (val instanceof Decimal) {
    try {
      return val.equals(new Decimal(criteria));
    } catch {
      return false;
    }
  }
  return String(val ?? "").toLowerCase() === criteria.toLowerCase();
}

export async function auditAndRecalculateExcel(input: {
  sourcePath: string;
  updates?: ExcelFormulaUpdate[];
  outputPath?: string;
  writeRecalculated?: boolean;
}): Promise<ExcelFormulaAuditResult> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(input.sourcePath);

  const sheetNames = wb.worksheets.map((ws) => ws.name);
  if (sheetNames.length === 0) {
    throw new Error("Workbook contains no worksheets");
  }

  // Apply requested formula/value updates before recalculating
  if (input.updates && input.updates.length > 0) {
    for (const upd of input.updates) {
      const ws = upd.sheet ? wb.getWorksheet(upd.sheet) : wb.worksheets[0];
      if (!ws) throw new Error(`Worksheet not found: ${upd.sheet}`);
      const cell = ws.getCell(upd.cell);
      if (upd.formula !== undefined) {
        const cleanFormula = upd.formula.startsWith("=") ? upd.formula.slice(1) : upd.formula;
        cell.value = { formula: cleanFormula };
      } else if (upd.value !== undefined) {
        cell.value = upd.value;
      }
    }
  }

  const evaluator = new WorkbookEvaluator(wb);
  const entries: FormulaAuditEntry[] = [];
  const errors: FormulaAuditEntry[] = [];

  for (const ws of wb.worksheets) {
    ws.eachRow({ includeEmpty: false }, (row) => {
      row.eachCell({ includeEmpty: false }, (cell) => {
        const val = cell.value;
        if (!val || typeof val !== "object") return;
        const obj = val as unknown as Record<string, unknown>;
        if (typeof obj.formula !== "string") return;

        const formula = obj.formula;
        const cached = obj.result ?? null;
        const steps: string[] = [];
        try {
          const computed = evaluator.evaluateFormula(ws.name, formula, steps);
          const jsRes = toJsOutput(computed);
          let mismatch = false;
          if (cached !== null && cached !== undefined) {
            if (typeof cached === "number" && typeof jsRes === "number") {
              mismatch = Math.abs(cached - jsRes) > 1e-6;
            } else {
              mismatch = String(cached) !== String(jsRes);
            }
          }
          // Update cell cached result in workbook
          cell.value = { formula, result: jsRes ?? undefined };
          const entry: FormulaAuditEntry = {
            sheet: ws.name,
            cell: cell.address,
            formula: `=${formula}`,
            cachedResult: cached,
            recalculated: jsRes,
            mismatchWithCached: mismatch,
            steps,
          };
          entries.push(entry);
        } catch (err) {
          const code = err instanceof ExcelFormulaError ? err.code : "#VALUE!";
          const msg = err instanceof Error ? err.message : String(err);
          const entry: FormulaAuditEntry = {
            sheet: ws.name,
            cell: cell.address,
            formula: `=${formula}`,
            cachedResult: cached,
            recalculated: null,
            error: `${code}: ${msg}`,
            mismatchWithCached: true,
            steps,
          };
          entries.push(entry);
          errors.push(entry);
        }
      });
    });
  }

  let savedPath: string | undefined;
  if (input.writeRecalculated || (input.updates && input.updates.length > 0)) {
    const ext = path.extname(input.sourcePath) || ".xlsx";
    const base = input.sourcePath.slice(0, input.sourcePath.length - ext.length);
    savedPath = input.outputPath || `${base}_recalculated${ext}`;
    await fs.mkdir(path.dirname(savedPath), { recursive: true });
    await wb.xlsx.writeFile(savedPath);
  }

  return {
    ok: true,
    sourcePath: input.sourcePath,
    outputPath: savedPath,
    sheets: sheetNames,
    formulaCount: entries.length,
    errorCount: errors.length,
    mismatchCount: entries.filter((e) => e.mismatchWithCached).length,
    entries,
    errors,
  };
}
