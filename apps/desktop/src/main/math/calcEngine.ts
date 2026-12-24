import Decimal from "decimal.js";

Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

export type MathOperation =
  | "expression"
  | "vat"
  | "percent"
  | "currency"
  | "loan"
  | "depreciation"
  | "statistics"
  | "algebra"
  | "units"
  | "date";

export interface MathCalcRequest {
  operation: MathOperation;
  expression?: string;
  // VAT / percent / money
  amount?: number | string;
  rate?: number | string;
  mode?: string;
  fromValue?: number | string;
  toValue?: number | string;
  // Currency
  fromCurrency?: string;
  toCurrency?: string;
  exchangeRate?: number | string;
  rateSource?: string;
  rateDate?: string;
  // Loan / finance
  principal?: number | string;
  annualRatePercent?: number | string;
  months?: number;
  periods?: number;
  cashFlows?: Array<number | string>;
  discountRatePercent?: number | string;
  includeSchedule?: boolean;
  // Depreciation
  cost?: number | string;
  salvage?: number | string;
  lifeYears?: number;
  method?: "straight_line" | "declining_balance" | "double_declining" | "sum_of_years";
  // Statistics
  values?: Array<number | string>;
  weights?: Array<number | string>;
  percentile?: number;
  // Algebra
  a?: number | string;
  b?: number | string;
  c?: number | string;
  a2?: number | string;
  b2?: number | string;
  c2?: number | string;
  // Units
  value?: number | string;
  fromUnit?: string;
  toUnit?: string;
  // Dates
  startDate?: string;
  endDate?: string;
  addDays?: number;
  addMonths?: number;
  addYears?: number;
  // Rounding
  decimals?: number;
}

export interface MathCalcResult {
  ok: boolean;
  operation: MathOperation;
  result: unknown;
  formatted: string;
  steps: string[];
  warnings?: string[];
  error?: string;
}

/**
 * A number as people write it: "1 234,56", "1,234.56", "1.234,56", "12,5". The last of two different
 * marks is the decimal one. "1,234" alone can be read two ways, and a guess a thousand times off is
 * worse than a question, so it is refused.
 */
export function plainNumber(raw: string, name = "number"): string {
  const t = raw.replace(/[\s\u00a0\u2009\u202f'’]/g, "").replace(/\u2212/g, "-");
  const commas = (t.match(/,/g) ?? []).length;
  const dots = (t.match(/\./g) ?? []).length;
  if (commas === 0 && dots <= 1) return t;
  if (commas > 0 && dots > 0) {
    const decimal = t.lastIndexOf(",") > t.lastIndexOf(".") ? "," : ".";
    const other = decimal === "," ? /\./g : /,/g;
    return t.replace(other, "").replace(",", ".");
  }
  const mark = commas > 0 ? "," : ".";
  const parts = t.split(mark);
  if (parts.length > 2) {
    if (parts.slice(1).every((p) => /^\d{3}$/.test(p))) return parts.join("");
    throw new Error(`Invalid number for ${name}: ${raw}`);
  }
  // One comma: "1234,56" and "12,5" are decimals; "1,234" may be either.
  if (/^\d{3}$/.test(parts[1]) && /^-?\d{1,3}$/.test(parts[0]) && parts[0].replace("-", "") !== "0") {
    throw new Error(`Ambiguous number for ${name}: "${raw}" can mean ${parts.join("")} or ${parts.join(".")}. Write it without the comma or with a point.`);
  }
  return parts.join(".");
}

function toDec(v: number | string | undefined, name: string): Decimal {
  if (v === undefined || v === null || v === "") {
    throw new Error(`Missing numeric parameter: ${name}`);
  }
  const s = typeof v === "string" ? plainNumber(v, name) : String(v);
  try {
    const d = new Decimal(s);
    if (!d.isFinite()) throw new Error("Non-finite");
    return d;
  } catch {
    throw new Error(`Invalid number for ${name}: ${String(v)}`);
  }
}

function fmtDec(d: Decimal, decimals?: number): string {
  if (typeof decimals === "number" && decimals >= 0 && decimals <= 12) {
    return d.toFixed(decimals);
  }
  // Clean trailing zeroes for exact decimals
  const fixed = d.toDecimalPlaces(10, Decimal.ROUND_HALF_UP).toFixed();
  return fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
}

// ---------- Deterministic Recursive-Descent Expression Parser (no eval/Function) ----------

type Token =
  | { type: "num"; value: Decimal }
  | { type: "id"; value: string }
  | { type: "op"; value: string }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let start = i;
      let seenDot = ch === ".";
      i++;
      while (i < expr.length && (/[0-9]/.test(expr[i]) || (!seenDot && expr[i] === "."))) {
        if (expr[i] === ".") seenDot = true;
        i++;
      }
      // Scientific notation e.g. 1e-5
      if (i < expr.length && (expr[i] === "e" || expr[i] === "E")) {
        let j = i + 1;
        if (j < expr.length && (expr[j] === "+" || expr[j] === "-")) j++;
        if (j < expr.length && /[0-9]/.test(expr[j])) {
          i = j + 1;
          while (i < expr.length && /[0-9]/.test(expr[i])) i++;
        }
      }
      const raw = expr.slice(start, i);
      tokens.push({ type: "num", value: new Decimal(raw) });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      i++;
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) i++;
      tokens.push({ type: "id", value: expr.slice(start, i).toLowerCase() });
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i++;
      continue;
    }
    if ("+-*/^%".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected character in expression: '${ch}'`);
  }
  return tokens;
}

export function evaluateExpression(expression: string): { value: Decimal; steps: string[] } {
  const cleaned = expression.trim();
  if (!cleaned) throw new Error("Expression is empty");
  if (cleaned.length > 500) throw new Error("Expression too long (max 500 chars)");
  const tokens = tokenize(cleaned);
  let pos = 0;
  const steps: string[] = [];

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  function parseAddSub(): Decimal {
    let left = parseMulDiv();
    while (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parseMulDiv();
      const res = op === "+" ? left.plus(right) : left.minus(right);
      steps.push(`${fmtDec(left)} ${op} ${fmtDec(right)} = ${fmtDec(res)}`);
      left = res;
    }
    return left;
  }

  function parseMulDiv(): Decimal {
    let left = parsePower();
    while (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value.match(/^[*\/%]$/)) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parsePower();
      if ((op === "/" || op === "%") && right.isZero()) {
        throw new Error("Division by zero");
      }
      const res =
        op === "*" ? left.times(right) : op === "/" ? left.div(right) : left.mod(right);
      steps.push(`${fmtDec(left)} ${op} ${fmtDec(right)} = ${fmtDec(res)}`);
      left = res;
    }
    return left;
  }

  function parsePower(): Decimal {
    let base = parseUnary();
    if (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "^") {
      consume();
      const exp = parsePower(); // right-associative
      const res = base.pow(exp);
      steps.push(`${fmtDec(base)} ^ ${fmtDec(exp)} = ${fmtDec(res)}`);
      return res;
    }
    return base;
  }

  function parseUnary(): Decimal {
    if (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "-") {
      consume();
      return parseUnary().neg();
    }
    if (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "+") {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): Decimal {
    const tok = peek();
    if (!tok) throw new Error("Unexpected end of expression");
    if (tok.type === "num") {
      consume();
      // Support postfix percent e.g. 20% -> 0.2 when not followed by number/lparen/id
      return tok.value;
    }
    if (tok.type === "lparen") {
      consume();
      const val = parseAddSub();
      if (peek()?.type !== "rparen") throw new Error("Missing closing parenthesis ')'");
      consume();
      return val;
    }
    if (tok.type === "id") {
      consume();
      const name = tok.value;
      if (name === "pi") return Decimal.acos(-1);
      if (name === "e") return new Decimal(1).exp();
      if (peek()?.type !== "lparen") {
        throw new Error(`Unknown identifier '${name}' (only numbers, constants pi/e, and math functions are allowed)`);
      }
      consume(); // '('
      const args: Decimal[] = [];
      if (peek()?.type !== "rparen") {
        args.push(parseAddSub());
        while (peek()?.type === "comma") {
          consume();
          args.push(parseAddSub());
        }
      }
      if (peek()?.type !== "rparen") throw new Error(`Missing ')' after function ${name}`);
      consume();
      const res = applyMathFunction(name, args);
      steps.push(`${name}(${args.map((a) => fmtDec(a)).join(", ")}) = ${fmtDec(res)}`);
      return res;
    }
    throw new Error(`Unexpected token in expression`);
  }

  const value = parseAddSub();
  if (pos < tokens.length) {
    throw new Error("Unexpected trailing tokens in expression");
  }
  return { value, steps };
}

function applyMathFunction(name: string, args: Decimal[]): Decimal {
  const req = (n: number) => {
    if (args.length < n) throw new Error(`Function ${name} requires at least ${n} argument(s)`);
  };
  switch (name) {
    case "abs":
      req(1);
      return args[0].abs();
    case "sqrt":
      req(1);
      if (args[0].isNegative()) throw new Error("sqrt of negative number");
      return args[0].sqrt();
    case "round": {
      req(1);
      const dp = args.length >= 2 ? args[1].toNumber() : 0;
      return args[0].toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
    }
    case "ceil":
      req(1);
      return args[0].ceil();
    case "floor":
      req(1);
      return args[0].floor();
    case "pow":
      req(2);
      return args[0].pow(args[1]);
    case "min":
      req(1);
      return Decimal.min(...args);
    case "max":
      req(1);
      return Decimal.max(...args);
    case "ln":
      req(1);
      if (args[0].lte(0)) throw new Error("ln requires positive number");
      return args[0].ln();
    case "log10":
    case "log":
      req(1);
      if (args[0].lte(0)) throw new Error("log10 requires positive number");
      return args[0].log(10);
    case "exp":
      req(1);
      return args[0].exp();
    case "sum":
      req(1);
      return args.reduce((acc, v) => acc.plus(v), new Decimal(0));
    case "avg":
    case "mean":
      req(1);
      return args.reduce((acc, v) => acc.plus(v), new Decimal(0)).div(args.length);
    default:
      throw new Error(`Unsupported function: ${name}`);
  }
}

// ---------- Unit Conversion Tables (exact factors via Decimal) ----------

type UnitDef = { category: string; toBase: (v: Decimal) => Decimal; fromBase: (v: Decimal) => Decimal };

function linearUnit(category: string, factor: string): UnitDef {
  const f = new Decimal(factor);
  return {
    category,
    toBase: (v) => v.times(f),
    fromBase: (v) => v.div(f),
  };
}

const UNITS: Record<string, UnitDef> = {
  // Length (base: meter)
  mm: linearUnit("length", "0.001"),
  cm: linearUnit("length", "0.01"),
  m: linearUnit("length", "1"),
  km: linearUnit("length", "1000"),
  in: linearUnit("length", "0.0254"),
  ft: linearUnit("length", "0.3048"),
  yd: linearUnit("length", "0.9144"),
  mi: linearUnit("length", "1609.344"),
  // Mass (base: kilogram)
  mg: linearUnit("mass", "0.000001"),
  g: linearUnit("mass", "0.001"),
  kg: linearUnit("mass", "1"),
  t: linearUnit("mass", "1000"),
  oz: linearUnit("mass", "0.028349523125"),
  lb: linearUnit("mass", "0.45359237"),
  // Volume (base: liter)
  ml: linearUnit("volume", "0.001"),
  cl: linearUnit("volume", "0.01"),
  l: linearUnit("volume", "1"),
  m3: linearUnit("volume", "1000"),
  gal: linearUnit("volume", "3.785411784"),
  qt: linearUnit("volume", "0.946352946"),
  pt: linearUnit("volume", "0.473176473"),
  floz: linearUnit("volume", "0.0295735295625"),
  // Area (base: m2)
  cm2: linearUnit("area", "0.0001"),
  m2: linearUnit("area", "1"),
  ha: linearUnit("area", "10000"),
  km2: linearUnit("area", "1000000"),
  ft2: linearUnit("area", "0.09290304"),
  acre: linearUnit("area", "4046.8564224"),
  // Time (base: second)
  ms: linearUnit("time", "0.001"),
  s: linearUnit("time", "1"),
  min: linearUnit("time", "60"),
  h: linearUnit("time", "3600"),
  hr: linearUnit("time", "3600"),
  day: linearUnit("time", "86400"),
  week: linearUnit("time", "604800"),
  // Data (base: byte)
  b: linearUnit("data", "1"),
  kb: linearUnit("data", "1000"),
  mb: linearUnit("data", "1000000"),
  gb: linearUnit("data", "1000000000"),
  tb: linearUnit("data", "1000000000000"),
  kib: linearUnit("data", "1024"),
  mib: linearUnit("data", "1048576"),
  gib: linearUnit("data", "1073741824"),
  // Speed (base: m/s)
  "m/s": linearUnit("speed", "1"),
  "km/h": linearUnit("speed", "0.2777777777777777777777777777777778"),
  mph: linearUnit("speed", "0.44704"),
  knot: linearUnit("speed", "0.5144444444444444444444444444444444"),
  // Temperature (base: Celsius)
  c: { category: "temperature", toBase: (v) => v, fromBase: (v) => v },
  f: {
    category: "temperature",
    toBase: (v) => v.minus(32).times(5).div(9),
    fromBase: (v) => v.times(9).div(5).plus(32),
  },
  k: {
    category: "temperature",
    toBase: (v) => v.minus("273.15"),
    fromBase: (v) => v.plus("273.15"),
  },
};

// ---------- Date Utilities ----------

function parseIsoDate(raw: string, fieldName: string): Date {
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error(`Invalid ISO date for ${fieldName} (expected YYYY-MM-DD): ${raw}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    throw new Error(`Calendar date does not exist for ${fieldName}: ${raw}`);
  }
  return dt;
}

function formatIsoDate(dt: Date): string {
  const y = String(dt.getUTCFullYear()).padStart(4, "0");
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function countBusinessDays(start: Date, end: Date): number {
  const sign = end >= start ? 1 : -1;
  const a = sign === 1 ? new Date(start.getTime()) : new Date(end.getTime());
  const b = sign === 1 ? new Date(end.getTime()) : new Date(start.getTime());
  let count = 0;
  const cur = new Date(a.getTime());
  while (cur < b) {
    cur.setUTCDate(cur.getUTCDate() + 1);
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) count++;
  }
  return count * sign;
}

// ---------- Main Calculator Dispatcher ----------

export function runDeterministicMath(req: MathCalcRequest): MathCalcResult {
  try {
    switch (req.operation) {
      case "expression": {
        if (!req.expression) throw new Error("Missing expression");
        const { value, steps } = evaluateExpression(req.expression);
        const formatted = fmtDec(value, req.decimals);
        return {
          ok: true,
          operation: "expression",
          result: formatted,
          formatted,
          steps: steps.length > 0 ? steps : [`${req.expression} = ${formatted}`],
        };
      }

      case "vat": {
        const amount = toDec(req.amount, "amount");
        const rate = toDec(req.rate, "rate");
        const mode = (req.mode ?? "add").toLowerCase();
        const factor = rate.div(100);
        const dp = req.decimals ?? 2;
        if (mode === "add" || mode === "net_to_gross") {
          const vat = amount.times(factor).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
          const gross = amount.plus(vat).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
          const net = amount.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
          return {
            ok: true,
            operation: "vat",
            result: { net: net.toFixed(dp), vatRatePercent: fmtDec(rate), vat: vat.toFixed(dp), gross: gross.toFixed(dp) },
            formatted: `Net ${net.toFixed(dp)} + VAT (${fmtDec(rate)}%) ${vat.toFixed(dp)} = Gross ${gross.toFixed(dp)}`,
            steps: [
              `VAT = ${fmtDec(amount)} * (${fmtDec(rate)} / 100) = ${vat.toFixed(dp)}`,
              `Gross = ${fmtDec(amount)} + ${vat.toFixed(dp)} = ${gross.toFixed(dp)}`,
            ],
          };
        } else {
          const divisor = new Decimal(1).plus(factor);
          const net = amount.div(divisor).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
          const vat = amount.minus(net).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
          const gross = amount.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
          return {
            ok: true,
            operation: "vat",
            result: { net: net.toFixed(dp), vatRatePercent: fmtDec(rate), vat: vat.toFixed(dp), gross: gross.toFixed(dp) },
            formatted: `Gross ${gross.toFixed(dp)} -> Net ${net.toFixed(dp)} + VAT (${fmtDec(rate)}%) ${vat.toFixed(dp)}`,
            steps: [
              `Net = ${fmtDec(amount)} / (1 + ${fmtDec(rate)}/100) = ${net.toFixed(dp)}`,
              `VAT = ${fmtDec(amount)} - ${net.toFixed(dp)} = ${vat.toFixed(dp)}`,
            ],
          };
        }
      }

      case "percent": {
        const mode = (req.mode ?? "change").toLowerCase();
        const dp = req.decimals ?? 4;
        if (mode === "change") {
          const from = toDec(req.fromValue ?? req.amount, "fromValue");
          const to = toDec(req.toValue, "toValue");
          if (from.isZero()) throw new Error("Cannot compute percentage change from 0");
          const diff = to.minus(from);
          const pct = diff.div(from).times(100);
          return {
            ok: true,
            operation: "percent",
            result: { difference: fmtDec(diff, dp), percentChange: fmtDec(pct, dp) },
            formatted: `${fmtDec(pct, 2)}% (difference: ${fmtDec(diff, 2)})`,
            steps: [
              `Difference = ${fmtDec(to)} - ${fmtDec(from)} = ${fmtDec(diff)}`,
              `Percent change = (${fmtDec(diff)} / ${fmtDec(from)}) * 100 = ${fmtDec(pct, dp)}%`,
            ],
          };
        }
        if (mode === "discount") {
          const amount = toDec(req.amount, "amount");
          const rate = toDec(req.rate, "rate");
          const discount = amount.times(rate).div(100).toDecimalPlaces(req.decimals ?? 2, Decimal.ROUND_HALF_UP);
          const final = amount.minus(discount).toDecimalPlaces(req.decimals ?? 2, Decimal.ROUND_HALF_UP);
          return {
            ok: true,
            operation: "percent",
            result: { original: fmtDec(amount, 2), discount: fmtDec(discount, 2), final: fmtDec(final, 2) },
            formatted: `${fmtDec(final, 2)} (discount: ${fmtDec(discount, 2)})`,
            steps: [
              `Discount = ${fmtDec(amount)} * ${fmtDec(rate)}% = ${fmtDec(discount, 2)}`,
              `Final = ${fmtDec(amount)} - ${fmtDec(discount, 2)} = ${fmtDec(final, 2)}`,
            ],
          };
        }
        // default: of
        const amount = toDec(req.amount, "amount");
        const rate = toDec(req.rate, "rate");
        const res = amount.times(rate).div(100);
        return {
          ok: true,
          operation: "percent",
          result: fmtDec(res, dp),
          formatted: fmtDec(res, dp),
          steps: [`${fmtDec(rate)}% of ${fmtDec(amount)} = ${fmtDec(amount)} * (${fmtDec(rate)} / 100) = ${fmtDec(res, dp)}`],
        };
      }

      case "currency": {
        const amount = toDec(req.amount, "amount");
        const from = String(req.fromCurrency ?? "").trim().toUpperCase();
        const to = String(req.toCurrency ?? "").trim().toUpperCase();
        if (!from || !to) throw new Error("Both fromCurrency and toCurrency are required");
        if (req.exchangeRate === undefined || req.exchangeRate === null || req.exchangeRate === "") {
          return {
            ok: false,
            operation: "currency",
            result: null,
            formatted: "",
            steps: [],
            error:
              "Exchange rate is required. Provide the rate supplied by the user or a named dated official source (rateSource + rateDate); SayDone never invents exchange rates from memory.",
          };
        }
        const rate = toDec(req.exchangeRate, "exchangeRate");
        if (rate.lte(0)) throw new Error("exchangeRate must be positive");
        const dp = req.decimals ?? 2;
        const converted = amount.times(rate).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
        const sourceNote = req.rateSource
          ? `Source: ${req.rateSource}${req.rateDate ? ` (${req.rateDate})` : ""}`
          : "Rate supplied by user";
        return {
          ok: true,
          operation: "currency",
          result: {
            fromAmount: fmtDec(amount, dp),
            fromCurrency: from,
            toAmount: converted.toFixed(dp),
            toCurrency: to,
            exchangeRate: fmtDec(rate),
            rateSource: req.rateSource ?? "user-supplied",
            rateDate: req.rateDate ?? null,
          },
          formatted: `${fmtDec(amount, dp)} ${from} = ${converted.toFixed(dp)} ${to} (rate ${fmtDec(rate)}; ${sourceNote})`,
          steps: [
            `${fmtDec(amount)} ${from} * ${fmtDec(rate)} = ${converted.toFixed(dp)} ${to}`,
            sourceNote,
          ],
        };
      }

      case "loan": {
        const mode = (req.mode ?? "amortization").toLowerCase();
        if (mode === "npv") {
          const r = toDec(req.discountRatePercent ?? req.annualRatePercent, "discountRatePercent").div(100);
          const flows = (req.cashFlows ?? []).map((v, idx) => toDec(v, `cashFlows[${idx}]`));
          if (flows.length === 0) throw new Error("cashFlows required for NPV");
          let npv = new Decimal(0);
          const steps: string[] = [];
          for (let t = 0; t < flows.length; t++) {
            const pv = flows[t].div(new Decimal(1).plus(r).pow(t));
            npv = npv.plus(pv);
            steps.push(`t=${t}: ${fmtDec(flows[t])} / (1 + ${fmtDec(r)})^${t} = ${fmtDec(pv, 4)}`);
          }
          const rounded = npv.toDecimalPlaces(req.decimals ?? 2, Decimal.ROUND_HALF_UP);
          return {
            ok: true,
            operation: "loan",
            result: { npv: rounded.toFixed(req.decimals ?? 2) },
            formatted: `NPV = ${rounded.toFixed(req.decimals ?? 2)}`,
            steps,
          };
        }
        const P = toDec(req.principal, "principal");
        const annualRate = toDec(req.annualRatePercent, "annualRatePercent");
        const n = Number(req.months ?? req.periods);
        if (!Number.isInteger(n) || n <= 0 || n > 1200) {
          throw new Error("months must be a positive integer (1..1200)");
        }
        const r = annualRate.div(100).div(12);
        let payment: Decimal;
        if (r.isZero()) {
          payment = P.div(n);
        } else {
          const pow = new Decimal(1).plus(r).pow(n);
          payment = P.times(r).times(pow).div(pow.minus(1));
        }
        const monthlyPayment = payment.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        let balance = P;
        let totalInterest = new Decimal(0);
        let totalPaid = new Decimal(0);
        const schedule: Array<{ month: number; payment: string; principal: string; interest: string; balance: string }> = [];
        for (let m = 1; m <= n; m++) {
          const interest = balance.times(r).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          let prin = monthlyPayment.minus(interest);
          let pmt = monthlyPayment;
          if (m === n || prin.gt(balance)) {
            prin = balance;
            pmt = prin.plus(interest);
          }
          balance = balance.minus(prin);
          totalInterest = totalInterest.plus(interest);
          totalPaid = totalPaid.plus(pmt);
          if (req.includeSchedule) {
            schedule.push({
              month: m,
              payment: pmt.toFixed(2),
              principal: prin.toFixed(2),
              interest: interest.toFixed(2),
              balance: balance.toFixed(2),
            });
          }
        }
        return {
          ok: true,
          operation: "loan",
          result: {
            principal: P.toFixed(2),
            annualRatePercent: fmtDec(annualRate),
            months: n,
            monthlyPayment: monthlyPayment.toFixed(2),
            totalPayment: totalPaid.toFixed(2),
            totalInterest: totalInterest.toFixed(2),
            ...(req.includeSchedule ? { schedule } : {}),
          },
          formatted: `Monthly payment: ${monthlyPayment.toFixed(2)}, Total paid: ${totalPaid.toFixed(2)}, Total interest: ${totalInterest.toFixed(2)}`,
          steps: [
            `Monthly rate r = ${fmtDec(annualRate)}% / 12 = ${fmtDec(r, 8)}`,
            `PMT = P * r * (1+r)^n / ((1+r)^n - 1) = ${monthlyPayment.toFixed(2)}`,
            `Total paid over ${n} months = ${totalPaid.toFixed(2)} (interest: ${totalInterest.toFixed(2)})`,
          ],
        };
      }

      case "depreciation": {
        const cost = toDec(req.cost, "cost");
        const salvage = toDec(req.salvage ?? 0, "salvage");
        const life = Number(req.lifeYears);
        if (!Number.isInteger(life) || life <= 0 || life > 100) {
          throw new Error("lifeYears must be an integer between 1 and 100");
        }
        if (salvage.gt(cost)) throw new Error("salvage cannot exceed cost");
        const method = req.method ?? "straight_line";
        const depreciable = cost.minus(salvage);
        const schedule: Array<{ year: number; depreciation: string; accumulated: string; bookValue: string }> = [];
        let book = cost;
        let acc = new Decimal(0);
        const steps: string[] = [`Depreciable base = ${cost.toFixed(2)} - ${salvage.toFixed(2)} = ${depreciable.toFixed(2)}`];

        if (method === "straight_line") {
          const annual = depreciable.div(life).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          for (let y = 1; y <= life; y++) {
            const dep = y === life ? book.minus(salvage) : annual;
            acc = acc.plus(dep);
            book = book.minus(dep);
            schedule.push({ year: y, depreciation: dep.toFixed(2), accumulated: acc.toFixed(2), bookValue: book.toFixed(2) });
          }
          steps.push(`Annual straight-line depreciation = ${depreciable.toFixed(2)} / ${life} = ${annual.toFixed(2)}`);
        } else if (method === "double_declining" || method === "declining_balance") {
          const factor = method === "double_declining" ? new Decimal(2).div(life) : new Decimal(1).div(life);
          for (let y = 1; y <= life; y++) {
            let dep = book.times(factor).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
            if (book.minus(dep).lt(salvage)) dep = book.minus(salvage);
            if (y === life && book.minus(dep).gt(salvage)) dep = book.minus(salvage);
            acc = acc.plus(dep);
            book = book.minus(dep);
            schedule.push({ year: y, depreciation: dep.toFixed(2), accumulated: acc.toFixed(2), bookValue: book.toFixed(2) });
          }
          steps.push(`Declining rate = ${fmtDec(factor.times(100), 2)}% per year`);
        } else {
          // sum_of_years
          const syd = (life * (life + 1)) / 2;
          for (let y = 1; y <= life; y++) {
            const rem = life - y + 1;
            const dep =
              y === life
                ? book.minus(salvage)
                : depreciable.times(rem).div(syd).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
            acc = acc.plus(dep);
            book = book.minus(dep);
            schedule.push({ year: y, depreciation: dep.toFixed(2), accumulated: acc.toFixed(2), bookValue: book.toFixed(2) });
          }
          steps.push(`Sum of years digits = ${syd}`);
        }

        return {
          ok: true,
          operation: "depreciation",
          result: { method, cost: cost.toFixed(2), salvage: salvage.toFixed(2), lifeYears: life, schedule },
          formatted: `${method}: Year 1 = ${schedule[0].depreciation}, Final book value = ${schedule[schedule.length - 1].bookValue}`,
          steps,
        };
      }

      case "statistics": {
        const vals = (req.values ?? []).map((v, idx) => toDec(v, `values[${idx}]`));
        if (vals.length === 0) throw new Error("values array cannot be empty");
        const n = vals.length;
        const sum = vals.reduce((a, b) => a.plus(b), new Decimal(0));
        const mean = sum.div(n);
        const sorted = [...vals].sort((a, b) => a.comparedTo(b));
        const median =
          n % 2 === 1
            ? sorted[(n - 1) / 2]
            : sorted[n / 2 - 1].plus(sorted[n / 2]).div(2);
        const min = sorted[0];
        const max = sorted[n - 1];
        const sumSqDiff = vals.reduce((a, v) => a.plus(v.minus(mean).pow(2)), new Decimal(0));
        const variancePop = sumSqDiff.div(n);
        const varianceSample = n > 1 ? sumSqDiff.div(n - 1) : new Decimal(0);
        const stdevPop = variancePop.sqrt();
        const stdevSample = varianceSample.sqrt();

        let weightedAverage: string | undefined;
        if (req.weights && req.weights.length === n) {
          const ws = req.weights.map((w, idx) => toDec(w, `weights[${idx}]`));
          const wSum = ws.reduce((a, b) => a.plus(b), new Decimal(0));
          if (!wSum.isZero()) {
            const num = vals.reduce((a, v, idx) => a.plus(v.times(ws[idx])), new Decimal(0));
            weightedAverage = fmtDec(num.div(wSum), req.decimals ?? 6);
          }
        }

        const dp = req.decimals ?? 6;
        const resObj = {
          count: n,
          sum: fmtDec(sum, dp),
          mean: fmtDec(mean, dp),
          median: fmtDec(median, dp),
          min: fmtDec(min, dp),
          max: fmtDec(max, dp),
          range: fmtDec(max.minus(min), dp),
          variancePopulation: fmtDec(variancePop, dp),
          varianceSample: fmtDec(varianceSample, dp),
          stdevPopulation: fmtDec(stdevPop, dp),
          stdevSample: fmtDec(stdevSample, dp),
          ...(weightedAverage !== undefined ? { weightedAverage } : {}),
        };
        return {
          ok: true,
          operation: "statistics",
          result: resObj,
          formatted: `n=${n}, sum=${resObj.sum}, mean=${resObj.mean}, median=${resObj.median}, stdev(sample)=${resObj.stdevSample}`,
          steps: [
            `Count n = ${n}, Sum = ${resObj.sum}`,
            `Mean = ${resObj.sum} / ${n} = ${resObj.mean}`,
            `Median = ${resObj.median}, Min = ${resObj.min}, Max = ${resObj.max}`,
            `Sample variance = ${resObj.varianceSample}, Sample stdev = ${resObj.stdevSample}`,
          ],
        };
      }

      case "algebra": {
        const mode = (req.mode ?? "linear").toLowerCase();
        const dp = req.decimals ?? 6;
        if (mode === "linear") {
          // ax + b = c
          const a = toDec(req.a, "a");
          const b = toDec(req.b ?? 0, "b");
          const c = toDec(req.c ?? 0, "c");
          if (a.isZero()) throw new Error("Coefficient a cannot be 0 in linear equation ax + b = c");
          const x = c.minus(b).div(a);
          return {
            ok: true,
            operation: "algebra",
            result: { x: fmtDec(x, dp) },
            formatted: `x = ${fmtDec(x, dp)}`,
            steps: [
              `${fmtDec(a)}x + ${fmtDec(b)} = ${fmtDec(c)}`,
              `${fmtDec(a)}x = ${fmtDec(c.minus(b))}`,
              `x = ${fmtDec(c.minus(b))} / ${fmtDec(a)} = ${fmtDec(x, dp)}`,
            ],
          };
        }
        if (mode === "quadratic") {
          // ax^2 + bx + c = 0
          const a = toDec(req.a, "a");
          const b = toDec(req.b ?? 0, "b");
          const c = toDec(req.c ?? 0, "c");
          if (a.isZero()) throw new Error("Coefficient a cannot be 0 in quadratic equation");
          const disc = b.pow(2).minus(a.times(c).times(4));
          const steps = [`Discriminant D = b^2 - 4ac = ${fmtDec(disc, dp)}`];
          if (disc.gt(0)) {
            const sqrtD = disc.sqrt();
            const x1 = b.neg().plus(sqrtD).div(a.times(2));
            const x2 = b.neg().minus(sqrtD).div(a.times(2));
            steps.push(`x1 = (-b + sqrt(D)) / 2a = ${fmtDec(x1, dp)}`, `x2 = (-b - sqrt(D)) / 2a = ${fmtDec(x2, dp)}`);
            return {
              ok: true,
              operation: "algebra",
              result: { discriminant: fmtDec(disc, dp), roots: [fmtDec(x1, dp), fmtDec(x2, dp)], real: true },
              formatted: `x1 = ${fmtDec(x1, dp)}, x2 = ${fmtDec(x2, dp)}`,
              steps,
            };
          }
          if (disc.isZero()) {
            const x = b.neg().div(a.times(2));
            steps.push(`Double root x = -b / 2a = ${fmtDec(x, dp)}`);
            return {
              ok: true,
              operation: "algebra",
              result: { discriminant: "0", roots: [fmtDec(x, dp)], real: true },
              formatted: `x = ${fmtDec(x, dp)}`,
              steps,
            };
          }
          const realPart = b.neg().div(a.times(2));
          const imagPart = disc.abs().sqrt().div(a.times(2)).abs();
          const r1 = `${fmtDec(realPart, dp)} + ${fmtDec(imagPart, dp)}i`;
          const r2 = `${fmtDec(realPart, dp)} - ${fmtDec(imagPart, dp)}i`;
          steps.push(`Complex roots: ${r1}, ${r2}`);
          return {
            ok: true,
            operation: "algebra",
            result: { discriminant: fmtDec(disc, dp), roots: [r1, r2], real: false },
            formatted: `x1 = ${r1}, x2 = ${r2}`,
            steps,
          };
        }
        if (mode === "system2x2") {
          // a*x + b*y = c, a2*x + b2*y = c2
          const a = toDec(req.a, "a");
          const b = toDec(req.b, "b");
          const c = toDec(req.c, "c");
          const a2 = toDec(req.a2, "a2");
          const b2 = toDec(req.b2, "b2");
          const c2 = toDec(req.c2, "c2");
          const det = a.times(b2).minus(b.times(a2));
          if (det.isZero()) throw new Error("System has no unique solution (determinant is 0)");
          const x = c.times(b2).minus(b.times(c2)).div(det);
          const y = a.times(c2).minus(c.times(a2)).div(det);
          return {
            ok: true,
            operation: "algebra",
            result: { x: fmtDec(x, dp), y: fmtDec(y, dp), determinant: fmtDec(det, dp) },
            formatted: `x = ${fmtDec(x, dp)}, y = ${fmtDec(y, dp)}`,
            steps: [
              `Determinant D = ${fmtDec(a)}*${fmtDec(b2)} - ${fmtDec(b)}*${fmtDec(a2)} = ${fmtDec(det)}`,
              `x = ${fmtDec(x, dp)}, y = ${fmtDec(y, dp)}`,
            ],
          };
        }
        throw new Error(`Unsupported algebra mode: ${mode}`);
      }

      case "units": {
        const val = toDec(req.value ?? req.amount, "value");
        const fromKey = String(req.fromUnit ?? "").trim().toLowerCase();
        const toKey = String(req.toUnit ?? "").trim().toLowerCase();
        const uFrom = UNITS[fromKey];
        const uTo = UNITS[toKey];
        if (!uFrom) throw new Error(`Unsupported unit: ${req.fromUnit}`);
        if (!uTo) throw new Error(`Unsupported unit: ${req.toUnit}`);
        if (uFrom.category !== uTo.category) {
          throw new Error(`Incompatible unit categories: ${uFrom.category} vs ${uTo.category}`);
        }
        const base = uFrom.toBase(val);
        const out = uTo.fromBase(base);
        const dp = req.decimals ?? 6;
        return {
          ok: true,
          operation: "units",
          result: { value: fmtDec(out, dp), unit: toKey, category: uFrom.category },
          formatted: `${fmtDec(val)} ${fromKey} = ${fmtDec(out, dp)} ${toKey}`,
          steps: [
            `Convert ${fmtDec(val)} ${fromKey} to base (${uFrom.category}): ${fmtDec(base, 8)}`,
            `Convert base to ${toKey}: ${fmtDec(out, dp)}`,
          ],
        };
      }

      case "date": {
        const start = parseIsoDate(String(req.startDate ?? ""), "startDate");
        if (req.endDate) {
          const end = parseIsoDate(req.endDate, "endDate");
          const diffMs = end.getTime() - start.getTime();
          const calendarDays = Math.round(diffMs / 86400000);
          const businessDays = countBusinessDays(start, end);
          return {
            ok: true,
            operation: "date",
            result: { startDate: formatIsoDate(start), endDate: formatIsoDate(end), calendarDays, businessDays },
            formatted: `${calendarDays} calendar day(s), ${businessDays} business day(s)`,
            steps: [
              `Start: ${formatIsoDate(start)}, End: ${formatIsoDate(end)}`,
              `Calendar days = ${calendarDays}, Business days (Mon-Fri) = ${businessDays}`,
            ],
          };
        }
        // A month after 31 January is the last day of February, not a day in March.
        const months = start.getUTCFullYear() * 12 + start.getUTCMonth() + (req.addYears ?? 0) * 12 + (req.addMonths ?? 0);
        const year = Math.floor(months / 12);
        const month = months - year * 12;
        const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        const target = new Date(Date.UTC(year, month, Math.min(start.getUTCDate(), lastDay)));
        if (typeof req.addDays === "number") target.setUTCDate(target.getUTCDate() + req.addDays);
        const resDate = formatIsoDate(target);
        return {
          ok: true,
          operation: "date",
          result: { startDate: formatIsoDate(start), resultDate: resDate },
          formatted: resDate,
          steps: [
            `Start: ${formatIsoDate(start)} + (${req.addYears ?? 0}y, ${req.addMonths ?? 0}m, ${req.addDays ?? 0}d) = ${resDate}`,
          ],
        };
      }

      default:
        throw new Error(`Unsupported math operation: ${String(req.operation)}`);
    }
  } catch (err) {
    return {
      ok: false,
      operation: req.operation,
      result: null,
      formatted: "",
      steps: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
