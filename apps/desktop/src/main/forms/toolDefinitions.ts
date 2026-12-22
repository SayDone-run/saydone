import type { ToolDefinition } from "../llm/provider";

export const FORMS_MATH_TOOLS: ToolDefinition[] = [
  {
    name: "form_inspect",
    description:
      "Inspect a PDF (fillable AcroForm, flat, or scanned), Word (.docx), or Excel (.xlsx) form. Lists all fields, types, options, XFA unsupported notice, existing digital signature warning, tax disclaimer, and cloud privacy notice.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Full local path to the form (.pdf, .docx, .xlsx)" },
      },
      required: ["path"],
    },
  },
  {
    name: "form_fill_preview",
    description:
      "Dry-run preview of filling a form with user-supplied values. NEVER invents values: shows every field->value mapping, lists missing or unclear fields to ask the user, flags blocked signature/legal declaration fields, and shows the proposed new copy path (original stays untouched).",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Source form path (.pdf, .docx, .xlsx)" },
        values: {
          type: "object",
          description: "Map of exact field names (from form_inspect) to user-supplied values",
        },
        outputPath: { type: "string", description: "Optional new copy output path (never overwrites original)" },
        explicitDeclarationConfirmed: {
          type: "boolean",
          description: "Only set true if the user explicitly decided to fill a signature or legal declaration field.",
        },
      },
      required: ["path", "values"],
    },
  },
  {
    name: "form_fill_save",
    description:
      "Fill an existing blank PDF, Word (.docx), or Excel (.xlsx) form (to write a new invoice, letter or table use fs_create_document) and save to a NEW copy after user confirmation. Original file is never modified. Embeds a Unicode font (Latin, Cyrillic, Arabic). Never signs or ticks legal declarations without explicit user decision.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Source form path (.pdf, .docx, .xlsx)" },
        values: {
          type: "object",
          description: "Map of exact field names to user-supplied values",
        },
        outputPath: { type: "string", description: "Destination path for the new filled copy" },
        flatPlacements: {
          type: "array",
          description: "Optional explicit coordinate placements for flat/scanned PDFs",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              page: { type: "number" },
              rect: {
                type: "object",
                properties: {
                  x: { type: "number" },
                  y: { type: "number" },
                  width: { type: "number" },
                  height: { type: "number" },
                },
                required: ["x", "y", "width", "height"],
              },
              value: { type: "string" },
              align: { type: "string", enum: ["left", "center", "right"] },
              combCells: { type: "number" },
            },
            required: ["name", "page", "rect", "value"],
          },
        },
        explicitDeclarationConfirmed: {
          type: "boolean",
          description: "Only set true if the user explicitly decided to sign or tick a legal declaration.",
        },
      },
      required: ["path", "values"],
    },
  },
  {
    name: "math_calculate",
    description:
      "Deterministic local exact-decimal calculator (no mental arithmetic!). Supports expression evaluation, VAT (add/remove), percentages, currency conversion (with user-supplied or named dated rate), loans/amortization/NPV, depreciation (straight_line, declining_balance, double_declining, sum_of_years), statistics, algebra (linear, quadratic, system2x2), unit conversions, and date math. Always returns step-by-step calculations.",
    parameters: {
      type: "object",
      properties: {
        operation: {
          type: "string",
          enum: [
            "expression",
            "vat",
            "percent",
            "currency",
            "loan",
            "depreciation",
            "statistics",
            "algebra",
            "units",
            "date",
          ],
        },
        expression: { type: "string", description: "Math expression for operation='expression'" },
        amount: { type: "number" },
        rate: { type: "number" },
        mode: { type: "string" },
        fromValue: { type: "number" },
        toValue: { type: "number" },
        fromCurrency: { type: "string" },
        toCurrency: { type: "string" },
        exchangeRate: { type: "number", description: "Required for currency conversion (never invented)" },
        rateSource: { type: "string", description: "Named official source for exchange rate" },
        rateDate: { type: "string", description: "ISO date of exchange rate" },
        principal: { type: "number" },
        annualRatePercent: { type: "number" },
        months: { type: "number" },
        cashFlows: { type: "array", items: { type: "number" } },
        discountRatePercent: { type: "number" },
        includeSchedule: { type: "boolean" },
        cost: { type: "number" },
        salvage: { type: "number" },
        lifeYears: { type: "number" },
        method: { type: "string", enum: ["straight_line", "declining_balance", "double_declining", "sum_of_years"] },
        values: { type: "array", items: { type: "number" } },
        weights: { type: "array", items: { type: "number" } },
        a: { type: "number" },
        b: { type: "number" },
        c: { type: "number" },
        a2: { type: "number" },
        b2: { type: "number" },
        c2: { type: "number" },
        value: { type: "number" },
        fromUnit: { type: "string" },
        toUnit: { type: "string" },
        startDate: { type: "string", description: "YYYY-MM-DD" },
        endDate: { type: "string", description: "YYYY-MM-DD" },
        addDays: { type: "number" },
        addMonths: { type: "number" },
        addYears: { type: "number" },
        decimals: { type: "number" },
      },
      required: ["operation"],
    },
  },
  {
    name: "excel_formulas",
    description:
      "Read, audit, write, and deterministically recalculate Excel (.xlsx) formulas using exact decimals. Detects #DIV/0!, #REF!, #VALUE!, #NAME?, #N/A, #NUM!, circular references, and stale cached results, and shows calculation steps.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path to .xlsx workbook" },
        updates: {
          type: "array",
          description: "Optional cells/formulas to write before recalculating",
          items: {
            type: "object",
            properties: {
              sheet: { type: "string" },
              cell: { type: "string", description: "e.g. B10" },
              formula: { type: "string", description: "e.g. SUM(B2:B9)" },
              value: {},
            },
            required: ["cell"],
          },
        },
        outputPath: { type: "string", description: "Optional output path for recalculated copy" },
        writeRecalculated: { type: "boolean", description: "Set true to save recalculated workbook copy" },
      },
      required: ["path"],
    },
  },
  {
    name: "doc_parse_bank_statement",
    description:
      "Extract transactions and reconcile totals from bank statements in CSV, XLSX, PDF, MT940, CAMT.053 (ISO 20022 XML), OFX, or QIF format. Validates IBANs and explicitly flags any balance or running-balance mismatches.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path to bank statement file" },
      },
      required: ["path"],
    },
  },
  {
    name: "doc_parse_invoice",
    description:
      "Extract and reconcile invoices (UBL 2.1 XML, ZUGFeRD/Factur-X PDF or XML, PDF, DOCX, XLSX, CSV, TXT). Checks qty*price=lineTotal, sum(lines)=net, net+tax=gross, validates IBAN and EU VAT IDs, and flags any mismatches.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path to invoice file" },
      },
      required: ["path"],
    },
  },
  {
    name: "doc_validate_id",
    description:
      "Validate check digits and format of an IBAN, BIC/SWIFT, EU VAT ID, LEI, Luhn number, or EAN-13 code.",
    parameters: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["iban", "bic", "eu_vat", "lei", "luhn", "ean13"] },
        value: { type: "string" },
      },
      required: ["type", "value"],
    },
  },
  {
    name: "doc_read_medical",
    description:
      "Read, extract, and organise medical/lab documents (.pdf, .docx, .txt, .csv, .xlsx). Keeps every value and unit exact with verbatim source quotes. Informational only — never diagnoses or gives treatment advice.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path to medical document" },
      },
      required: ["path"],
    },
  },
];
