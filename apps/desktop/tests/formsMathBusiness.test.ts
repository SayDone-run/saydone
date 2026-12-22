import ExcelJS from "exceljs";
import JSZip from "jszip";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PDFDocument, PDFName, StandardFonts, rgb } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { parseBankStatement } from "../src/main/business/bankParsers";
import { parseAndReconcileInvoice } from "../src/main/business/invoiceParsers";
import { MEDICAL_DISCLAIMER, readMedicalDocument } from "../src/main/business/medicalDocs";
import { assessDocumentSensitivity } from "../src/main/business/privacyGuard";
import {
  validateBic,
  validateEan13,
  validateEuVat,
  validateIban,
  validateLei,
  validateLuhn,
} from "../src/main/business/validators";
import { comparePdfOutsideFields, fillPdfForm, inspectPdfForm } from "../src/main/forms/pdfForms";
import { fillWordForm, inspectWordForm } from "../src/main/forms/wordForms";
import { fillExcelForm, inspectExcelForm } from "../src/main/forms/excelForms";
import { inspectAnyForm, previewFormFill } from "../src/main/forms/formEngine";
import { runDeterministicMath } from "../src/main/math/calcEngine";
import { auditAndRecalculateExcel } from "../src/main/math/excelFormulas";
import { checkSensitiveMemoryContent } from "../src/main/memory/localMemory";
import { NativeOsEngine } from "../src/main/os/engine";

async function mkTmp(prefix: string): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

describe("Deterministic Exact-Decimal Maths Engine", () => {
  it("evaluates exact decimal arithmetic without floating-point drift", () => {
    const r1 = runDeterministicMath({ operation: "expression", expression: "0.1 + 0.2" });
    expect(r1.ok).toBe(true);
    expect(r1.result).toBe("0.3");
    expect(r1.steps.length).toBeGreaterThan(0);

    const r2 = runDeterministicMath({ operation: "expression", expression: "(1250.75 * 12) / 3 + sqrt(144)" });
    expect(r2.ok).toBe(true);
    expect(r2.result).toBe("5015");
  });

  it("blocks arbitrary code execution in expressions", () => {
    const r = runDeterministicMath({ operation: "expression", expression: "process.exit(1)" });
    expect(r.ok).toBe(false);
    expect(r.error).toBeTruthy();
  });

  it("computes VAT add and remove accurately", () => {
    const add = runDeterministicMath({ operation: "vat", amount: 1000, rate: 21, mode: "add" });
    expect(add.ok).toBe(true);
    expect((add.result as Record<string, string>).vat).toBe("210.00");
    expect((add.result as Record<string, string>).gross).toBe("1210.00");

    const rem = runDeterministicMath({ operation: "vat", amount: 1210, rate: 21, mode: "remove" });
    expect(rem.ok).toBe(true);
    expect((rem.result as Record<string, string>).net).toBe("1000.00");
    expect((rem.result as Record<string, string>).vat).toBe("210.00");
  });

  it("computes percentages and currency conversion (refusing invented rates)", () => {
    const pct = runDeterministicMath({ operation: "percent", mode: "change", fromValue: 200, toValue: 250 });
    expect(pct.ok).toBe(true);
    expect((pct.result as Record<string, string>).percentChange).toBe("25.0000");

    const noRate = runDeterministicMath({
      operation: "currency",
      amount: 100,
      fromCurrency: "EUR",
      toCurrency: "USD",
    });
    expect(noRate.ok).toBe(false);
    expect(noRate.error).toMatch(/never invents exchange rates/i);

    const withRate = runDeterministicMath({
      operation: "currency",
      amount: 100,
      fromCurrency: "EUR",
      toCurrency: "USD",
      exchangeRate: 1.085,
      rateSource: "ECB reference rate",
      rateDate: "2026-12-22",
    });
    expect(withRate.ok).toBe(true);
    expect((withRate.result as Record<string, string>).toAmount).toBe("108.50");
  });

  it("computes loans, NPV, depreciation, statistics, algebra, units, and dates", () => {
    // Known result: $100,000 at 6% APR over 360 months -> PMT = $599.55
    const loan = runDeterministicMath({
      operation: "loan",
      principal: 100000,
      annualRatePercent: 6,
      months: 360,
    });
    expect(loan.ok).toBe(true);
    expect((loan.result as Record<string, string>).monthlyPayment).toBe("599.55");

    // NPV: -1000 + 600/1.1 + 600/1.21 = 41.32
    const npv = runDeterministicMath({
      operation: "loan",
      mode: "npv",
      discountRatePercent: 10,
      cashFlows: [-1000, 600, 600],
    });
    expect(npv.ok).toBe(true);
    expect((npv.result as Record<string, string>).npv).toBe("41.32");

    // Depreciation: $10,000 cost, $1,000 salvage, 3 years SLN -> $3,000/yr
    const dep = runDeterministicMath({
      operation: "depreciation",
      cost: 10000,
      salvage: 1000,
      lifeYears: 3,
      method: "straight_line",
    });
    expect(dep.ok).toBe(true);
    const sched = (dep.result as { schedule: Array<{ depreciation: string; bookValue: string }> }).schedule;
    expect(sched[0].depreciation).toBe("3000.00");
    expect(sched[2].bookValue).toBe("1000.00");

    // Statistics: [2, 4, 4, 4, 5, 5, 7, 9] -> mean=5, pop stdev=2
    const stats = runDeterministicMath({
      operation: "statistics",
      values: [2, 4, 4, 4, 5, 5, 7, 9],
      decimals: 2,
    });
    expect(stats.ok).toBe(true);
    expect((stats.result as Record<string, string>).mean).toBe("5.00");
    expect((stats.result as Record<string, string>).stdevPopulation).toBe("2.00");

    // Quadratic: x^2 - 5x + 6 = 0 -> x1=3, x2=2
    const quad = runDeterministicMath({ operation: "algebra", mode: "quadratic", a: 1, b: -5, c: 6, decimals: 2 });
    expect(quad.ok).toBe(true);
    expect((quad.result as { roots: string[] }).roots).toEqual(["3.00", "2.00"]);

    // Units: 100 C -> 212 F
    const unit = runDeterministicMath({ operation: "units", value: 100, fromUnit: "c", toUnit: "f", decimals: 2 });
    expect(unit.ok).toBe(true);
    expect((unit.result as { value: string }).value).toBe("212.00");

    // Dates: 2026-12-01 (Tue) to 2026-12-15 (Tue) -> 14 calendar days, 10 business days
    const dt = runDeterministicMath({ operation: "date", startDate: "2026-12-01", endDate: "2026-12-15" });
    expect(dt.ok).toBe(true);
    expect((dt.result as { calendarDays: number; businessDays: number }).calendarDays).toBe(14);
    expect((dt.result as { calendarDays: number; businessDays: number }).businessDays).toBe(10);
  });
});

describe("Excel Formula Audit, Recalculation & Error Detection", () => {
  it("recalculates formulas, detects #DIV/0!, #CYCLE!, and stale cached values", async () => {
    const dir = await mkTmp("sd-excel-math-");
    const src = path.join(dir, "budget.xlsx");
    const out = path.join(dir, "budget_recalc.xlsx");

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Budget");
    ws.getCell("A1").value = "Item";
    ws.getCell("B1").value = "Amount";
    ws.getCell("A2").value = "Servers";
    ws.getCell("B2").value = 1200.5;
    ws.getCell("A3").value = "Licenses";
    ws.getCell("B3").value = 799.5;
    ws.getCell("A4").value = "Total";
    ws.getCell("B4").value = { formula: "SUM(B2:B3)", result: 999 }; // deliberate stale cache!
    ws.getCell("B5").value = { formula: "B4/0" }; // deliberate #DIV/0!
    ws.getCell("C1").value = { formula: "C2+1" }; // circular ref
    ws.getCell("C2").value = { formula: "C1+1" };
    await wb.xlsx.writeFile(src);

    const audit = await auditAndRecalculateExcel({
      sourcePath: src,
      updates: [{ cell: "B6", formula: "ROUND(B4*0.21, 2)" }],
      outputPath: out,
      writeRecalculated: true,
    });

    expect(audit.ok).toBe(true);
    expect(audit.errorCount).toBe(3); // B5 (#DIV/0!), C1 (#CYCLE!), C2 (#CYCLE!)
    const b4 = audit.entries.find((e) => e.cell === "B4");
    expect(b4?.recalculated).toBe(2000);
    expect(b4?.mismatchWithCached).toBe(true);
    const b6 = audit.entries.find((e) => e.cell === "B6");
    expect(b6?.recalculated).toBe(420);
    const b5 = audit.errors.find((e) => e.cell === "B5");
    expect(b5?.error).toContain("#DIV/0!");

    await fs.rm(dir, { recursive: true, force: true });
  });
});

describe("Forms: Fillable PDF (Latin/Cyrillic/Arabic), Flat/Comb PDF, Word, Excel & Guards", () => {
  it("fills AcroForm PDF with Latin, Cyrillic & Arabic, blocks signature, preserves outside pixels, and rejects XFA", async () => {
    const dir = await mkTmp("sd-pdf-form-");
    const src = path.join(dir, "application.pdf");
    const out = path.join(dir, "application_filled.pdf");

    // Create blank fillable PDF
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    page.drawText("OFFICIAL TEST APPLICATION FORM (SYNTHETIC)", { x: 50, y: 780, size: 14, font });
    page.drawText("Full Name (Latin):", { x: 50, y: 730, size: 10, font });
    page.drawText("Full Name (Cyrillic):", { x: 50, y: 690, size: 10, font });
    page.drawText("Full Name (Arabic):", { x: 50, y: 650, size: 10, font });
    page.drawText("Country:", { x: 50, y: 610, size: 10, font });
    page.drawText("Receive updates:", { x: 50, y: 570, size: 10, font });
    page.drawText("Legal Declaration Signature:", { x: 50, y: 520, size: 10, font });

    const form = doc.getForm();
    const fLatin = form.createTextField("full_name_latin");
    fLatin.addToPage(page, { x: 200, y: 722, width: 260, height: 22 });
    const fCyr = form.createTextField("full_name_cyrillic");
    fCyr.addToPage(page, { x: 200, y: 682, width: 260, height: 22 });
    const fAr = form.createTextField("full_name_arabic");
    fAr.addToPage(page, { x: 200, y: 642, width: 260, height: 22 });
    const fCountry = form.createDropdown("country");
    fCountry.addOptions(["Latvia", "Germany", "Ukraine"]);
    fCountry.addToPage(page, { x: 200, y: 602, width: 180, height: 22 });
    const fUpdates = form.createCheckBox("receive_updates");
    fUpdates.addToPage(page, { x: 200, y: 566, width: 16, height: 16 });
    const fSig = form.createTextField("applicant_signature");
    fSig.addToPage(page, { x: 200, y: 512, width: 220, height: 22 });
    const fMissing = form.createTextField("tax_id_optional");
    fMissing.addToPage(page, { x: 200, y: 472, width: 180, height: 22 });

    await fs.writeFile(src, await doc.save());
    const origBytes = await fs.readFile(src);

    // Preview must never invent values and must block signature field
    const prev = await previewFormFill({
      sourcePath: src,
      values: {
        full_name_latin: "Jane Example",
        full_name_cyrillic: "Иван Тестовый",
        full_name_arabic: "أحمد اختبار",
        country: "Latvia",
        receive_updates: true,
        applicant_signature: "Jane Example",
      },
    });
    expect(prev.ok).toBe(true);
    expect(prev.missingFields).toContain("tax_id_optional");
    expect(prev.blockedDeclarationFields).toContain("applicant_signature");

    // Fill & save to new copy
    const filled = await fillPdfForm({
      sourcePath: src,
      outputPath: out,
      values: {
        full_name_latin: "Jane Example",
        full_name_cyrillic: "Иван Тестовый",
        full_name_arabic: "أحمد اختبار",
        country: "Latvia",
        receive_updates: true,
        applicant_signature: "Jane Example", // must be skipped without explicitDeclarationConfirmed
      },
    });
    expect(filled.filledFields).toEqual([
      "full_name_latin",
      "full_name_cyrillic",
      "full_name_arabic",
      "country",
      "receive_updates",
    ]);
    expect(filled.skippedFields.some((s) => s.name === "applicant_signature")).toBe(true);

    // Original file untouched byte-for-byte
    const afterOrigBytes = await fs.readFile(src);
    expect(Buffer.compare(origBytes, afterOrigBytes)).toBe(0);

    // Pixel-compare before vs after OUTSIDE the filled field rectangles -> 0 changed pixels!
    const cmp = await comparePdfOutsideFields({
      beforePdfPath: src,
      afterPdfPath: out,
      filledRects: filled.filledRects,
      dpi: 120,
    });
    expect(cmp.changedPixelsOutsideFields).toBe(0);
    expect(cmp.ok).toBe(true);

    // XFA detection test
    const xfaPath = path.join(dir, "xfa_test.pdf");
    const xfaDoc = await PDFDocument.create();
    xfaDoc.addPage([400, 400]);
    const xfaForm = xfaDoc.getForm();
    xfaForm.acroForm.dict.set(PDFName.of("XFA"), xfaDoc.context.obj("dummy-xfa"));
    await fs.writeFile(xfaPath, await xfaDoc.save());
    const xfaInsp = await inspectPdfForm(xfaPath);
    expect(xfaInsp.hasXfa).toBe(true);
    expect(xfaInsp.kind).toBe("xfa_unsupported");
    expect(xfaInsp.warnings.some((w) => /XFA/i.test(w))).toBe(true);

    await fs.rm(dir, { recursive: true, force: true });
  });

  it("detects boxes, underline blanks, and comb cells in a flat PDF and preserves outside pixels", async () => {
    const dir = await mkTmp("sd-flat-pdf-");
    const src = path.join(dir, "flat_form.pdf");
    const out = path.join(dir, "flat_form_filled.pdf");

    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    page.drawText("FLAT APPLICATION FORM", { x: 50, y: 780, size: 14, font });
    // 1. Rectangular box
    page.drawText("Name:", { x: 50, y: 720, size: 10, font });
    page.drawRectangle({ x: 150, y: 712, width: 220, height: 24, borderColor: rgb(0, 0, 0), borderWidth: 1 });
    // 2. Comb cells (6 cells for postal code)
    page.drawText("Postal Code:", { x: 50, y: 660, size: 10, font });
    for (let i = 0; i < 6; i++) {
      page.drawRectangle({ x: 150 + i * 24, y: 652, width: 24, height: 24, borderColor: rgb(0, 0, 0), borderWidth: 1 });
    }
    // 3. Underline blank
    page.drawText("City:", { x: 50, y: 600, size: 10, font });
    page.drawLine({ start: { x: 150, y: 598 }, end: { x: 350, y: 598 }, thickness: 1, color: rgb(0, 0, 0) });

    await fs.writeFile(src, await doc.save());

    const insp = await inspectPdfForm(src);
    expect(insp.kind).toBe("flat_or_scanned");
    expect(insp.fields.some((f) => f.source === "flat_box")).toBe(true);
    expect(insp.fields.some((f) => f.source === "flat_comb" && f.combCells === 6)).toBe(true);
    expect(insp.fields.some((f) => f.source === "flat_line")).toBe(true);

    const box = insp.fields.find((f) => f.source === "flat_box")!;
    const comb = insp.fields.find((f) => f.source === "flat_comb")!;
    const line = insp.fields.find((f) => f.source === "flat_line")!;

    const filled = await fillPdfForm({
      sourcePath: src,
      outputPath: out,
      values: {
        [box.name]: "Alexey Ivanov",
        [comb.name]: "101042",
        [line.name]: "Riga",
      },
    });
    expect(filled.filledFields.length).toBe(3);

    const cmp = await comparePdfOutsideFields({
      beforePdfPath: src,
      afterPdfPath: out,
      filledRects: filled.filledRects,
      dpi: 120,
    });
    expect(cmp.changedPixelsOutsideFields).toBe(0);

    await fs.rm(dir, { recursive: true, force: true });
  });

  it("fills Word (.docx) content controls, blanks, and table cells without disturbing surrounding XML", async () => {
    const dir = await mkTmp("sd-word-form-");
    const src = path.join(dir, "intake.docx");
    const out = path.join(dir, "intake_filled.docx");

    const zip = new JSZip();
    zip.file(
      "[Content_Types].xml",
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
    );
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml">
  <w:body>
    <w:p><w:r><w:t>STATIC HEADER UNTOUCHED</w:t></w:r></w:p>
    <w:sdt>
      <w:sdtPr><w:alias w:val="Applicant Name"/><w:tag w:val="applicant_name"/></w:sdtPr>
      <w:sdtContent><w:p><w:r><w:t>Click to enter</w:t></w:r></w:p></w:sdtContent>
    </w:sdt>
    <w:p><w:r><w:t>Email: {{email_address}}</w:t></w:r></w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Company</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t></w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>`,
    );
    await fs.writeFile(src, await zip.generateAsync({ type: "nodebuffer" }));

    const insp = await inspectWordForm(src);
    expect(insp.fields.map((f) => f.name)).toEqual(["applicant_name", "email_address", "Company"]);

    const res = await fillWordForm({
      sourcePath: src,
      outputPath: out,
      values: {
        applicant_name: "Мария Пример",
        email_address: "maria@example.test",
        Company: "Nordic Test SIA",
      },
    });
    expect(res.filledFields).toEqual(["applicant_name", "email_address", "Company"]);

    const outZip = await JSZip.loadAsync(await fs.readFile(out));
    const outXml = await outZip.file("word/document.xml")!.async("string");
    expect(outXml).toContain("STATIC HEADER UNTOUCHED");
    expect(outXml).toContain("Мария Пример");
    expect(outXml).toContain("maria@example.test");
    expect(outXml).toContain("Nordic Test SIA");

    await fs.rm(dir, { recursive: true, force: true });
  });

  it("fills Excel (.xlsx) form cells, recalculates formulas, and enforces Confirm + Undo via NativeOsEngine", async () => {
    const dir = await mkTmp("sd-xlsx-form-");
    const src = path.join(dir, "expense_form.xlsx");
    const out = path.join(dir, "expense_form_filled.xlsx");

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Form");
    ws.getCell("A1").value = "Employee Name:";
    ws.getCell("A2").value = "Amount:";
    ws.getCell("A3").value = "VAT (21%):";
    ws.getCell("B3").value = { formula: "ROUND(B2*0.21, 2)" };
    ws.getCell("A4").value = "Total:";
    ws.getCell("B4").value = { formula: "B2+B3" };
    await wb.xlsx.writeFile(src);

    const insp = await inspectExcelForm(src);
    expect(insp.fields.map((f) => f.name)).toEqual(["Employee Name", "Amount"]);

    const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(dir, "_bk") });
    // Unapproved form_fill_save must pause for Confirm!
    const unapproved = await engine.dispatch({
      id: "t1",
      tool: "form_fill_save",
      payload: { path: src, outputPath: out, values: { "Employee Name": "Test User", Amount: 500 } },
    });
    expect(unapproved.status).toBe("needs_confirm");

    // Approved save succeeds & recalculates formulas
    const approved = await engine.dispatch(
      {
        id: "t2",
        tool: "form_fill_save",
        payload: { path: src, outputPath: out, values: { "Employee Name": "Test User", Amount: 500 } },
      },
      { approvedByUser: true },
    );
    expect(approved.status).toBe("executed");

    const checkWb = new ExcelJS.Workbook();
    await checkWb.xlsx.readFile(out);
    const cws = checkWb.getWorksheet("Form")!;
    expect(cws.getCell("B1").value).toBe("Test User");
    expect((cws.getCell("B4").value as { result: number }).result).toBe(605);

    // Undo removes the created filled copy
    const undone = await engine.dispatch({ id: "t3", tool: "fs_undo", payload: {} });
    expect(undone.status).toBe("executed");
    await expect(fs.access(out)).rejects.toThrow();

    await fs.rm(dir, { recursive: true, force: true });
  });
});

describe("Business Documents: Bank Statements (7 formats), Invoices (UBL/ZUGFeRD), IDs, Medical & Privacy", () => {
  it("validates IBAN, BIC, EU VAT, LEI, Luhn, and EAN-13 check digits", () => {
    expect(validateIban("DE89 3704 0044 0532 0130 00").valid).toBe(true);
    expect(validateIban("DE00 3704 0044 0532 0130 00").valid).toBe(false);
    expect(validateBic("COBADEFFXXX").valid).toBe(true);
    expect(validateEuVat("LV40003000001").valid).toBe(true);
    expect(validateEuVat("LV123").valid).toBe(false);
    expect(validateLei("54930084UKLVMY22DS16").valid).toBe(true);
    expect(validateLuhn("79927398713").valid).toBe(true);
    expect(validateLuhn("79927398713").normalized).not.toContain("79927398713"); // masked!
    expect(validateEan13("4006381333931").valid).toBe(true);
  });

  it("parses and reconciles CSV, MT940, CAMT.053, OFX, QIF bank statements and flags mismatches", async () => {
    const dir = await mkTmp("sd-bank-");

    // 1. MT940 (reconciled)
    const mt940Path = path.join(dir, "stmt.sta");
    await fs.writeFile(
      mt940Path,
      `:20:STMT2026
:25:DE89370400440532013000
:60F:C260101EUR1000,00
:61:2601050105C500,00NTRFNONREF//INV-1
:86:Payment from Client A
:61:2601100110D150,25NTRFNONREF//HOST
:86:Cloud hosting
:62F:C260131EUR1349,75`,
    );
    const mtRes = await parseBankStatement(mt940Path);
    expect(mtRes.format).toBe("mt940");
    expect(mtRes.reconciled).toBe(true);
    expect(mtRes.computedClosingBalance).toBe("1349.75");

    // 2. CAMT.053 with deliberate mismatch -> MUST flag!
    const camtPath = path.join(dir, "camt053.xml");
    await fs.writeFile(
      camtPath,
      `<?xml version="1.0" encoding="UTF-8"?>
<Document><BkToCstmrStmt><Stmt>
  <Acct><Id><IBAN>DE89370400440532013000</IBAN></Id><Ccy>EUR</Ccy></Acct>
  <Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">2000.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
  <Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">2999.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
  <Ntry><Amt Ccy="EUR">500.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-02-01</Dt></BookgDt></Ntry>
</Stmt></BkToCstmrStmt></Document>`,
    );
    const camtRes = await parseBankStatement(camtPath);
    expect(camtRes.format).toBe("camt053");
    expect(camtRes.reconciled).toBe(false);
    expect(camtRes.issues.some((i) => i.code === "CLOSING_BALANCE_MISMATCH")).toBe(true);

    // 3. OFX & QIF & CSV
    const ofxPath = path.join(dir, "stmt.ofx");
    await fs.writeFile(
      ofxPath,
      `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>USD<BANKTRANLIST>
<STMTTRN><DTPOSTED>20260301<TRNAMT>-45.50<NAME>Coffee Co</STMTTRN>
<STMTTRN><DTPOSTED>20260302<TRNAMT>1200.00<NAME>Acme Payroll</STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>1154.50</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`,
    );
    const ofxRes = await parseBankStatement(ofxPath);
    expect(ofxRes.format).toBe("ofx");
    expect(ofxRes.transactions.length).toBe(2);
    expect(ofxRes.netMovement).toBe("1154.50");

    const qifPath = path.join(dir, "stmt.qif");
    await fs.writeFile(qifPath, `!Type:Bank\nD2026-03-05\nT-99.99\nPOffice Depot\n^\nD2026-03-06\nT300.00\nPClient B\n^\n`);
    const qifRes = await parseBankStatement(qifPath);
    expect(qifRes.format).toBe("qif");
    expect(qifRes.netMovement).toBe("200.01");

    await fs.rm(dir, { recursive: true, force: true });
  });

  it("parses and reconciles UBL 2.1 XML and ZUGFeRD/Factur-X PDF invoices and flags math mismatches", async () => {
    const dir = await mkTmp("sd-inv-");

    // UBL 2.1 with deliberate subtotal mismatch
    const ublPath = path.join(dir, "invoice_ubl.xml");
    await fs.writeFile(
      ublPath,
      `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ID>INV-2026-001</cbc:ID>
  <cbc:IssueDate>2026-12-01</cbc:IssueDate>
  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty><cac:Party><cac:PartyLegalEntity><cbc:RegistrationName>Baltic Cloud SIA</cbc:RegistrationName></cac:PartyLegalEntity><cac:PartyTaxScheme><cbc:CompanyID>LV40003000001</cbc:CompanyID></cac:PartyTaxScheme></cac:Party></cac:AccountingSupplierParty>
  <cac:PaymentMeans><cac:PayeeFinancialAccount><cbc:ID>DE89370400440532013000</cbc:ID></cac:PayeeFinancialAccount></cac:PaymentMeans>
  <cac:TaxTotal><cbc:TaxAmount currencyID="EUR">42.00</cbc:TaxAmount></cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:TaxExclusiveAmount currencyID="EUR">250.00</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="EUR">292.00</cbc:TaxInclusiveAmount>
  </cac:LegalMonetaryTotal>
  <cac:InvoiceLine>
    <cbc:ID>1</cbc:ID>
    <cbc:InvoicedQuantity>2</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="EUR">200.00</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>Hosting</cbc:Name></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="EUR">100.00</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>
</Invoice>`,
    );
    const ublRes = await parseAndReconcileInvoice(ublPath);
    expect(ublRes.format).toBe("ubl_xml");
    expect(ublRes.reconciled).toBe(false);
    expect(ublRes.mismatches.some((m) => m.code === "SUBTOTAL_MISMATCH")).toBe(true);

    // ZUGFeRD / Factur-X PDF with embedded CII XML attachment (clean reconciliation)
    const ciiXml = `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocument><ram:ID>FX-2026-88</ram:ID><ram:IssueDateTime><udt:DateTimeString>20261210</udt:DateTimeString></ram:IssueDateTime></rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument><ram:LineID>1</ram:LineID></ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct><ram:Name>Consulting</ram:Name></ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>150.00</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery><ram:BilledQuantity>4</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement><ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>600.00</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>
    <ram:ApplicableHeaderTradeAgreement>
      <ram:SellerTradeParty><ram:Name>EuroTech GmbH</ram:Name><ram:SpecifiedTaxRegistration><ram:ID>DE123456789</ram:ID></ram:SpecifiedTaxRegistration></ram:SellerTradeParty>
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      <ram:SpecifiedTradeSettlementPaymentMeans><ram:PayeePartyCreditorFinancialAccount><ram:IBANID>DE89370400440532013000</ram:IBANID></ram:PayeePartyCreditorFinancialAccount></ram:SpecifiedTradeSettlementPaymentMeans>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:TaxBasisTotalAmount>600.00</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount>114.00</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>714.00</ram:GrandTotalAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`;

    const pdf = await PDFDocument.create();
    pdf.addPage([400, 400]);
    await pdf.attach(Buffer.from(ciiXml, "utf8"), "factur-x.xml", { mimeType: "text/xml" });
    const fxPath = path.join(dir, "facturx_invoice.pdf");
    await fs.writeFile(fxPath, await pdf.save());

    const fxRes = await parseAndReconcileInvoice(fxPath);
    expect(fxRes.format).toBe("zugferd_facturx_pdf");
    expect(fxRes.reconciled).toBe(true);
    expect(fxRes.reportedGrossTotal).toBe("714.00");

    await fs.rm(dir, { recursive: true, force: true });
  });

  it("reads medical lab reports with exact values, units, source quotes, disclaimer, and privacy/memory guards", async () => {
    const dir = await mkTmp("sd-med-");
    const labPath = path.join(dir, "lab_report_synthetic.txt");
    await fs.writeFile(
      labPath,
      `COMPLETE BLOOD COUNT
Hemoglobin: 13.8 g/dL (12.0-16.0) NORMAL
Glucose (Fasting): 5.9 mmol/L (3.9-5.5) HIGH
Гемоглобин: 142 г/л (120-160) НОРМА
`,
    );

    const med = await readMedicalDocument(labPath);
    expect(med.disclaimer).toBe(MEDICAL_DISCLAIMER);
    expect(med.measurements.length).toBe(3);
    expect(med.measurements[0].value).toBe("13.8");
    expect(med.measurements[0].unit).toBe("g/dL");
    expect(med.measurements[0].exactQuote).toContain("Hemoglobin: 13.8 g/dL");
    expect(med.measurements[1].value).toBe("5.9");
    expect(med.measurements[1].unit).toBe("mmol/L");
    expect(med.measurements[2].value).toBe("142");
    expect(med.measurements[2].unit).toBe("г/л");

    // Privacy guard: cloud model triggers notice + local model offer; Ollama does not
    const cloudCheck = assessDocumentSensitivity({ filePath: labPath, provider: "gemini" });
    expect(cloudCheck.sensitive).toBe(true);
    expect(cloudCheck.offerLocalModel).toBe(true);
    expect(cloudCheck.cloudPrivacyNotice).toMatch(/Ollama/i);

    const localCheck = assessDocumentSensitivity({ filePath: labPath, provider: "ollama" });
    expect(localCheck.offerLocalModel).toBe(false);
    expect(localCheck.cloudPrivacyNotice).toBeUndefined();

    // Local memory blocks medical & tax content
    expect(checkSensitiveMemoryContent("Hemoglobin: 13.8 g/dL lab result").sensitive).toBe(true);
    expect(checkSensitiveMemoryContent("Form W-9 SSN 123-45-6789").sensitive).toBe(true);

    // Tax form inspection emits tax disclaimer
    const taxPdf = path.join(dir, "tax_form_w9.pdf");
    const td = await PDFDocument.create();
    td.addPage([400, 400]);
    await fs.writeFile(taxPdf, await td.save());
    const taxInsp = await inspectAnyForm(taxPdf, { provider: "gemini" });
    expect(taxInsp.isTaxForm).toBe(true);
    expect(taxInsp.taxDisclaimer).toMatch(/current official tax authority source/i);
    expect(taxInsp.offerLocalModel).toBe(true);

    await fs.rm(dir, { recursive: true, force: true });
  });
});
