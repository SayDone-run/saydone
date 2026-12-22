import Decimal from "decimal.js";
import { XMLParser } from "fast-xml-parser";
import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { readDocument } from "../files/documentReaders";
import { validateEuVat, validateIban, type ValidationResult } from "./validators";

Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

export type InvoiceFormat = "ubl_xml" | "zugferd_facturx_xml" | "zugferd_facturx_pdf" | "pdf_text" | "document_text";

export interface InvoiceLineItem {
  lineNumber?: string;
  description: string;
  quantity?: string;
  unitPrice?: string;
  taxRatePercent?: string;
  lineTotal: string;
}

export interface InvoiceMismatch {
  code: "LINE_MATH_MISMATCH" | "SUBTOTAL_MISMATCH" | "GROSS_TOTAL_MISMATCH" | "INVALID_IBAN" | "INVALID_VAT_ID";
  message: string;
  expected?: string;
  actual?: string;
  difference?: string;
}

export interface ParsedInvoiceResult {
  ok: boolean;
  format: InvoiceFormat;
  sourcePath: string;
  invoiceNumber?: string;
  issueDate?: string;
  dueDate?: string;
  sellerName?: string;
  buyerName?: string;
  currency?: string;
  iban?: string;
  vatIds: string[];
  lineItems: InvoiceLineItem[];
  reportedNetTotal?: string;
  reportedTaxTotal?: string;
  reportedGrossTotal?: string;
  computedLineSum: string;
  computedGrossTotal?: string;
  reconciled: boolean;
  mismatches: InvoiceMismatch[];
  validations: ValidationResult[];
}

function asArray<T>(v: T | T[] | undefined): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

function textVal(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v === "object" && "#text" in (v as Record<string, unknown>)) {
    return String((v as Record<string, unknown>)["#text"]).trim();
  }
  return String(v).trim();
}

function decOrNull(v: unknown): Decimal | null {
  const t = textVal(v);
  if (!t) return null;
  const cleaned = t.replace(/[€$£\s]/g, "").replace(/,(?=\d{2}$)/, ".").replace(/,/g, "");
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  return new Decimal(cleaned);
}

function parseUblXml(xmlText: string): Omit<ParsedInvoiceResult, "ok" | "format" | "sourcePath" | "computedLineSum" | "computedGrossTotal" | "reconciled" | "mismatches" | "validations"> {
  const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, attributeNamePrefix: "@_" });
  const doc = parser.parse(xmlText);
  const inv = doc.Invoice ?? doc.CreditNote;
  if (!inv) throw new Error("Invalid UBL XML: missing Invoice/CreditNote root");

  const vatIds: string[] = [];
  const sellerVat = textVal(inv.AccountingSupplierParty?.Party?.PartyTaxScheme?.CompanyID);
  const buyerVat = textVal(inv.AccountingCustomerParty?.Party?.PartyTaxScheme?.CompanyID);
  if (sellerVat) vatIds.push(sellerVat);
  if (buyerVat) vatIds.push(buyerVat);

  const lineItems: InvoiceLineItem[] = [];
  for (const line of asArray(inv.InvoiceLine ?? inv.CreditNoteLine)) {
    const desc = textVal(line.Item?.Name) ?? textVal(line.Item?.Description) ?? "Item";
    const qty = decOrNull(line.InvoicedQuantity ?? line.CreditedQuantity);
    const price = decOrNull(line.Price?.PriceAmount);
    const total = decOrNull(line.LineExtensionAmount);
    const taxPct = decOrNull(line.Item?.ClassifiedTaxCategory?.Percent);
    if (total) {
      lineItems.push({
        lineNumber: textVal(line.ID),
        description: desc,
        quantity: qty?.toFixed(),
        unitPrice: price?.toFixed(2),
        taxRatePercent: taxPct?.toFixed(),
        lineTotal: total.toFixed(2),
      });
    }
  }

  const net = decOrNull(inv.LegalMonetaryTotal?.TaxExclusiveAmount ?? inv.LegalMonetaryTotal?.LineExtensionAmount);
  const tax = decOrNull(asArray(inv.TaxTotal)[0]?.TaxAmount);
  const gross = decOrNull(inv.LegalMonetaryTotal?.TaxInclusiveAmount ?? inv.LegalMonetaryTotal?.PayableAmount);

  return {
    invoiceNumber: textVal(inv.ID),
    issueDate: textVal(inv.IssueDate),
    dueDate: textVal(inv.DueDate),
    sellerName:
      textVal(inv.AccountingSupplierParty?.Party?.PartyLegalEntity?.RegistrationName) ??
      textVal(inv.AccountingSupplierParty?.Party?.PartyName?.Name),
    buyerName:
      textVal(inv.AccountingCustomerParty?.Party?.PartyLegalEntity?.RegistrationName) ??
      textVal(inv.AccountingCustomerParty?.Party?.PartyName?.Name),
    currency: textVal(inv.DocumentCurrencyCode),
    iban: textVal(asArray(inv.PaymentMeans)[0]?.PayeeFinancialAccount?.ID),
    vatIds,
    lineItems,
    reportedNetTotal: net?.toFixed(2),
    reportedTaxTotal: tax?.toFixed(2),
    reportedGrossTotal: gross?.toFixed(2),
  };
}

function parseCiiXml(xmlText: string): Omit<ParsedInvoiceResult, "ok" | "format" | "sourcePath" | "computedLineSum" | "computedGrossTotal" | "reconciled" | "mismatches" | "validations"> {
  const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, attributeNamePrefix: "@_" });
  const doc = parser.parse(xmlText);
  const root = doc.CrossIndustryInvoice;
  if (!root) throw new Error("Invalid ZUGFeRD/Factur-X CII XML: missing CrossIndustryInvoice root");

  const header = root.ExchangedDocument;
  const tx = root.SupplyChainTradeTransaction;
  const agreement = tx?.ApplicableHeaderTradeAgreement;
  const settlement = tx?.ApplicableHeaderTradeSettlement;
  const summary = settlement?.SpecifiedTradeSettlementHeaderMonetarySummation;

  const vatIds: string[] = [];
  for (const reg of asArray(agreement?.SellerTradeParty?.SpecifiedTaxRegistration)) {
    const id = textVal(reg.ID);
    if (id) vatIds.push(id);
  }
  for (const reg of asArray(agreement?.BuyerTradeParty?.SpecifiedTaxRegistration)) {
    const id = textVal(reg.ID);
    if (id) vatIds.push(id);
  }

  const lineItems: InvoiceLineItem[] = [];
  for (const item of asArray(tx?.IncludedSupplyChainTradeLineItem)) {
    const desc = textVal(item.SpecifiedTradeProduct?.Name) ?? "Item";
    const qty = decOrNull(item.SpecifiedLineTradeDelivery?.BilledQuantity);
    const price = decOrNull(item.SpecifiedLineTradeAgreement?.NetPriceProductTradePrice?.ChargeAmount);
    const total = decOrNull(item.SpecifiedLineTradeSettlement?.SpecifiedTradeSettlementLineMonetarySummation?.LineTotalAmount);
    const taxPct = decOrNull(item.SpecifiedLineTradeSettlement?.ApplicableTradeTax?.RateApplicablePercent);
    if (total) {
      lineItems.push({
        lineNumber: textVal(item.AssociatedDocumentLineDocument?.LineID),
        description: desc,
        quantity: qty?.toFixed(),
        unitPrice: price?.toFixed(2),
        taxRatePercent: taxPct?.toFixed(),
        lineTotal: total.toFixed(2),
      });
    }
  }

  const rawDate = textVal(header?.IssueDateTime?.DateTimeString);
  const issueDate = rawDate && /^\d{8}$/.test(rawDate)
    ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
    : rawDate;

  const net = decOrNull(summary?.TaxBasisTotalAmount ?? summary?.LineTotalAmount);
  const tax = decOrNull(summary?.TaxTotalAmount);
  const gross = decOrNull(summary?.GrandTotalAmount ?? summary?.DuePayableAmount);

  return {
    invoiceNumber: textVal(header?.ID),
    issueDate,
    sellerName: textVal(agreement?.SellerTradeParty?.Name),
    buyerName: textVal(agreement?.BuyerTradeParty?.Name),
    currency: textVal(settlement?.InvoiceCurrencyCode),
    iban: textVal(asArray(settlement?.SpecifiedTradeSettlementPaymentMeans)[0]?.PayeePartyCreditorFinancialAccount?.IBANID),
    vatIds,
    lineItems,
    reportedNetTotal: net?.toFixed(2),
    reportedTaxTotal: tax?.toFixed(2),
    reportedGrossTotal: gross?.toFixed(2),
  };
}

/**
 * Extracts embedded ZUGFeRD / Factur-X XML from a PDF's /Names /EmbeddedFiles tree.
 */
async function extractEmbeddedInvoiceXmlFromPdf(pdfBytes: Uint8Array): Promise<string | null> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const catalog = pdfDoc.catalog;
  const fileSpecs: PDFDict[] = [];

  const names = catalog.lookupMaybe(PDFName.of("Names"), PDFDict);
  const embeddedFiles = names?.lookupMaybe(PDFName.of("EmbeddedFiles"), PDFDict);
  const namesArr = embeddedFiles?.lookupMaybe(PDFName.of("Names"), PDFArray);
  if (namesArr) {
    for (let i = 0; i < namesArr.size(); i += 2) {
      const fsDict = namesArr.lookupMaybe(i + 1, PDFDict);
      if (fsDict) fileSpecs.push(fsDict);
    }
  }
  const afArr = catalog.lookupMaybe(PDFName.of("AF"), PDFArray);
  if (afArr) {
    for (let i = 0; i < afArr.size(); i++) {
      const fsDict = afArr.lookupMaybe(i, PDFDict);
      if (fsDict) fileSpecs.push(fsDict);
    }
  }

  for (const fileSpec of fileSpecs) {
    const ef = fileSpec.lookupMaybe(PDFName.of("EF"), PDFDict);
    if (!ef) continue;
    const rawObj = ef.lookup(PDFName.of("F")) ?? ef.lookup(PDFName.of("UF"));
    if (!(rawObj instanceof PDFRawStream)) continue;
    const stream = rawObj;
    const decoded = decodePDFRawStream(stream).decode();
    const xmlStr = Buffer.from(decoded).toString("utf8");
    if (/<(?:[a-z0-9_]+:)?CrossIndustryInvoice|<(?:[a-z0-9_]+:)?Invoice\b/i.test(xmlStr)) {
      return xmlStr;
    }
  }
  return null;
}

function parsePlainTextInvoice(text: string): Omit<ParsedInvoiceResult, "ok" | "format" | "sourcePath" | "computedLineSum" | "computedGrossTotal" | "reconciled" | "mismatches" | "validations"> {
  const invM = text.match(/(?:invoice\s*(?:no\.?|number|#)|счет\s*№)\s*[:#]?\s*([A-Z0-9\/-]+)/i);
  const dateM = text.match(/(?:issue\s*date|invoice\s*date|дата)\s*[:#]?\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i);
  const ibanM = text.match(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/);
  const ccyM = text.match(/\b(EUR|USD|GBP|CHF|PLN|UAH)\b/);
  const vatMatches = text.match(/\b(?:AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)[A-Z0-9]{8,12}\b/g) ?? [];

  const netM = text.match(/(?:subtotal|net\s*total|итого\s*без\s*ндс)[^\d-+]*([0-9.,]+)/i);
  const taxM = text.match(/(?:vat|tax\s*total|ндс)[^\d-+]*([0-9.,]+)/i);
  const grossM = text.match(/(?:grand\s*total|total\s*due|gross\s*total|всего\s*к\s*оплате|total:)[^\d-+]*([0-9.,]+)/i);

  const lineItems: InvoiceLineItem[] = [];
  for (const line of text.split(/\r?\n/)) {
    // Match "Description | qty x price = total" or "Description   qty   price   total"
    const m = line.trim().match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d{2}))\s*[=:]?\s*(\d+(?:[.,]\d{2}))$/i);
    if (m) {
      const qty = decOrNull(m[2]);
      const up = decOrNull(m[3]);
      const tot = decOrNull(m[4]);
      if (tot) {
        lineItems.push({
          description: m[1].trim(),
          quantity: qty?.toFixed(),
          unitPrice: up?.toFixed(2),
          lineTotal: tot.toFixed(2),
        });
      }
    }
  }

  return {
    invoiceNumber: invM ? invM[1] : undefined,
    issueDate: dateM ? dateM[1] : undefined,
    currency: ccyM ? ccyM[1] : undefined,
    iban: ibanM ? ibanM[0] : undefined,
    vatIds: Array.from(new Set(vatMatches)),
    lineItems,
    reportedNetTotal: decOrNull(netM?.[1])?.toFixed(2),
    reportedTaxTotal: decOrNull(taxM?.[1])?.toFixed(2),
    reportedGrossTotal: decOrNull(grossM?.[1])?.toFixed(2),
  };
}

export async function parseAndReconcileInvoice(filePath: string): Promise<ParsedInvoiceResult> {
  const ext = path.extname(filePath).toLowerCase();
  let format: InvoiceFormat;
  let core: Omit<ParsedInvoiceResult, "ok" | "format" | "sourcePath" | "computedLineSum" | "computedGrossTotal" | "reconciled" | "mismatches" | "validations">;

  if (ext === ".xml") {
    const xml = await fs.readFile(filePath, "utf8");
    if (/<(?:[a-z0-9_]+:)?CrossIndustryInvoice/i.test(xml)) {
      format = "zugferd_facturx_xml";
      core = parseCiiXml(xml);
    } else {
      format = "ubl_xml";
      core = parseUblXml(xml);
    }
  } else if (ext === ".pdf") {
    const bytes = await fs.readFile(filePath);
    const embeddedXml = await extractEmbeddedInvoiceXmlFromPdf(new Uint8Array(bytes));
    if (embeddedXml) {
      format = "zugferd_facturx_pdf";
      core = /<(?:[a-z0-9_]+:)?CrossIndustryInvoice/i.test(embeddedXml)
        ? parseCiiXml(embeddedXml)
        : parseUblXml(embeddedXml);
    } else {
      format = "pdf_text";
      const doc = await readDocument(filePath, { maxChars: 100000 });
      core = parsePlainTextInvoice(doc.content);
    }
  } else {
    format = "document_text";
    const doc = await readDocument(filePath, { maxChars: 100000 });
    core = parsePlainTextInvoice(doc.content);
  }

  // Deterministic Decimal reconciliation
  const mismatches: InvoiceMismatch[] = [];
  let lineSum = new Decimal(0);

  for (let i = 0; i < core.lineItems.length; i++) {
    const item = core.lineItems[i];
    const reported = new Decimal(item.lineTotal);
    lineSum = lineSum.plus(reported);
    if (item.quantity && item.unitPrice) {
      const expected = new Decimal(item.quantity).times(new Decimal(item.unitPrice)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const diff = reported.minus(expected);
      if (!diff.isZero()) {
        mismatches.push({
          code: "LINE_MATH_MISMATCH",
          message: `Line ${item.lineNumber ?? i + 1} ("${item.description}"): ${item.quantity} * ${item.unitPrice} = ${expected.toFixed(2)}, but invoice states ${reported.toFixed(2)} (diff ${diff.toFixed(2)}).`,
          expected: expected.toFixed(2),
          actual: reported.toFixed(2),
          difference: diff.toFixed(2),
        });
      }
    }
  }

  if (core.reportedNetTotal !== undefined && core.lineItems.length > 0) {
    const repNet = new Decimal(core.reportedNetTotal);
    const diff = repNet.minus(lineSum);
    if (!diff.isZero()) {
      mismatches.push({
        code: "SUBTOTAL_MISMATCH",
        message: `Net subtotal mismatch: sum of line items is ${lineSum.toFixed(2)}, but invoice states ${repNet.toFixed(2)} (diff ${diff.toFixed(2)}).`,
        expected: lineSum.toFixed(2),
        actual: repNet.toFixed(2),
        difference: diff.toFixed(2),
      });
    }
  }

  let computedGross: Decimal | undefined;
  if (core.reportedNetTotal !== undefined && core.reportedTaxTotal !== undefined) {
    computedGross = new Decimal(core.reportedNetTotal).plus(new Decimal(core.reportedTaxTotal));
    if (core.reportedGrossTotal !== undefined) {
      const repGross = new Decimal(core.reportedGrossTotal);
      const diff = repGross.minus(computedGross);
      if (!diff.isZero()) {
        mismatches.push({
          code: "GROSS_TOTAL_MISMATCH",
          message: `Gross total mismatch: net (${core.reportedNetTotal}) + tax (${core.reportedTaxTotal}) = ${computedGross.toFixed(2)}, but invoice states ${repGross.toFixed(2)} (diff ${diff.toFixed(2)}).`,
          expected: computedGross.toFixed(2),
          actual: repGross.toFixed(2),
          difference: diff.toFixed(2),
        });
      }
    }
  }

  const validations: ValidationResult[] = [];
  if (core.iban) {
    const v = validateIban(core.iban);
    validations.push(v);
    if (!v.valid) {
      mismatches.push({ code: "INVALID_IBAN", message: `Invalid IBAN '${core.iban}': ${v.reason}` });
    }
  }
  for (const vat of core.vatIds) {
    const v = validateEuVat(vat);
    validations.push(v);
    if (!v.valid) {
      mismatches.push({ code: "INVALID_VAT_ID", message: `Invalid VAT ID '${vat}': ${v.reason}` });
    }
  }

  return {
    ok: true,
    format,
    sourcePath: filePath,
    ...core,
    computedLineSum: lineSum.toFixed(2),
    computedGrossTotal: computedGross?.toFixed(2),
    reconciled: mismatches.length === 0,
    mismatches,
    validations,
  };
}
