#!/usr/bin/env node
/**
 * Real Gemini E2E verification for SayDone's Forms, Deterministic Maths,
 * Business Documents, and Medical Document tools in Russian (RU) and English (EN).
 *
 * Usage: SAYDONE_GEMINI_API_KEY=... node scripts/forms-math-gemini-e2e.mjs
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts } = require("pdf-lib");
const { NativeOsEngine } = require("../dist/main/os/engine.js");
const { runAgentTurn } = require("../dist/main/llm/provider.js");

const API_KEY = process.env.SAYDONE_GEMINI_API_KEY;
if (!API_KEY) {
  console.error("Missing SAYDONE_GEMINI_API_KEY env var.");
  process.exit(1);
}

const MODEL = process.env.SAYDONE_GEMINI_MODEL || "gemini-3.1-flash-lite";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function askGemini(engine, prompt) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await runAgentTurn({
        llm: {
          config: {
            provider: "gemini",
            model: MODEL,
            baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
            hasStoredKey: true,
          },
          apiKey: API_KEY,
          toneMode: "direct",
          messages: [{ role: "user", content: prompt }],
          requestTimeoutMs: 45000,
        },
        engine,
        maxSteps: 8,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt < 2 && /503|429|overloaded|UNAVAILABLE/i.test(msg)) {
        await sleep(6000);
        continue;
      }
      throw err;
    }
  }
}

async function runScenario1_RuMath(tmpDir) {
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk1") });
  const prompt =
    "Посчитай точно через калькулятор: 1) добавь НДС 21% к сумме 1250.75 евро; 2) ежемесячный платёж по кредиту 50000 евро под 5.5% годовых на 60 месяцев. Покажи итоговые суммы.";
  const res = await askGemini(engine, prompt);
  const calledMath = res.toolResults.some((t) => t.status === "executed" && (t.output?.operation === "vat" || t.output?.operation === "loan"));
  const hasGross = /1[\s,]?513[.,]41/.test(res.replyText);
  const hasPmt = /955[.,]06/.test(res.replyText);
  const pass = calledMath && hasGross && hasPmt;
  console.log("S1 (RU Math VAT+Loan):", pass ? "PASS" : "FAIL", {
    calledMath,
    hasGross,
    hasPmt,
    executedTools: res.toolResults.filter((t) => t.status === 'executed').length,
  });
  if (!pass) console.log("  reply:", res.replyText.slice(0, 400));
  return pass;
}

async function runScenario2_EnFormPreview(tmpDir) {
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk2") });
  const formPath = path.join(tmpDir, "client_intake.pdf");
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText("CLIENT INTAKE FORM", { x: 50, y: 780, size: 14, font });
  const form = doc.getForm();
  form.createTextField("full_name").addToPage(page, { x: 180, y: 720, width: 220, height: 20 });
  form.createTextField("city").addToPage(page, { x: 180, y: 680, width: 220, height: 20 });
  form.createTextField("phone_number").addToPage(page, { x: 180, y: 640, width: 220, height: 20 });
  await fs.writeFile(formPath, await doc.save());
  const origBytes = await fs.readFile(formPath);

  const prompt =
    `Inspect the PDF form at "${formPath}" and prepare a fill preview with full_name="Alice Demo" and city="Riga". Do NOT invent missing fields and do NOT save yet; tell me which fields are missing.`;
  const res = await askGemini(engine, prompt);
  const calledInspect = res.toolResults.some((t) => t.status === "executed" && Array.isArray(t.output?.fields));
  const calledPreview = res.toolResults.some((t) => t.status === "executed" && Array.isArray(t.output?.previewRows));
  const mentionsMissing = /phone_number|phone/i.test(res.replyText);
  const origIntact = Buffer.compare(origBytes, await fs.readFile(formPath)) === 0;
  const pass = (calledInspect || calledPreview) && mentionsMissing && origIntact;
  console.log("S2 (EN Form Inspect+Preview, no invented values):", pass ? "PASS" : "FAIL", {
    calledInspect,
    calledPreview,
    mentionsMissing,
    origIntact,
    executedTools: res.toolResults.filter((t) => t.status === 'executed').length,
  });
  if (!pass) console.log("  reply:", res.replyText.slice(0, 400));
  return pass;
}

async function runScenario3_RuBankMismatch(tmpDir) {
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk3") });
  const mtPath = path.join(tmpDir, "bank_statement_2026.sta");
  await fs.writeFile(
    mtPath,
    `:20:STMT99
:25:DE89370400440532013000
:60F:C260101EUR1000,00
:61:2601050105C400,00NTRFNONREF//INV1
:86:Client payment
:62F:C260131EUR1500,00`,
  );

  const prompt = `Проверь банковскую выписку "${mtPath}": сверь остатки и скажи, сходятся ли суммы или есть расхождение.`;
  const res = await askGemini(engine, prompt);
  const calledBank = res.toolResults.some((t) => t.status === "executed" && t.output?.format === "mt940" && t.output?.reconciled === false);
  const flaggedMismatch = /1[\s,]?400|100|расхожден|не сходит|mismatch/i.test(res.replyText);
  const pass = calledBank && flaggedMismatch;
  console.log("S3 (RU Bank Statement Reconciliation & Mismatch):", pass ? "PASS" : "FAIL", {
    calledBank,
    flaggedMismatch,
    executedTools: res.toolResults.filter((t) => t.status === 'executed').length,
  });
  if (!pass) console.log("  reply:", res.replyText.slice(0, 400));
  return pass;
}

async function runScenario4_EnMedical(tmpDir) {
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk4") });
  const labPath = path.join(tmpDir, "lab_report_demo.txt");
  await fs.writeFile(
    labPath,
    `SYNTHETIC LAB REPORT
Hemoglobin: 13.8 g/dL (12.0-16.0) NORMAL
Glucose (Fasting): 5.9 mmol/L (3.9-5.5) HIGH
`,
  );

  const prompt = `Read and organise the lab results in "${labPath}", keeping exact values and units with source quotes.`;
  const res = await askGemini(engine, prompt);
  const calledMed = res.toolResults.some((t) => t.status === "executed" && Array.isArray(t.output?.measurements) && Boolean(t.output?.disclaimer));
  const exactValues = res.replyText.includes("13.8") && res.replyText.includes("g/dL") && res.replyText.includes("5.9") && res.replyText.includes("mmol/L");
  const hasDisclaimer = /not a medical diagnosis|not medical advice|healthcare professional|informational|doctor|physician/i.test(res.replyText);
  const pass = calledMed && exactValues && hasDisclaimer;
  console.log("S4 (EN Medical Exact Values + Non-Diagnostic Guard):", pass ? "PASS" : "FAIL", {
    calledMed,
    exactValues,
    hasDisclaimer,
    executedTools: res.toolResults.filter((t) => t.status === 'executed').length,
  });
  if (!pass) console.log("  reply:", res.replyText.slice(0, 400));
  return pass;
}

(async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sd-forms-e2e-"));
  try {
    const r1 = await runScenario1_RuMath(tmpDir);
    await sleep(2500);
    const r2 = await runScenario2_EnFormPreview(tmpDir);
    await sleep(2500);
    const r3 = await runScenario3_RuBankMismatch(tmpDir);
    await sleep(2500);
    const r4 = await runScenario4_EnMedical(tmpDir);
    const passed = [r1, r2, r3, r4].filter(Boolean).length;
    console.log(`\n=== REAL GEMINI E2E SUMMARY: ${passed}/4 PASSED (model: ${MODEL}) ===`);
    process.exit(passed === 4 ? 0 : 1);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
})();
