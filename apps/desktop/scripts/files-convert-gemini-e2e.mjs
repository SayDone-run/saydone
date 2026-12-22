#!/usr/bin/env node
/**
 * Real Gemini E2E verification for SayDone file formats, nested folders,
 * conversions, photos-to-PDF, compression under a size limit, and local OCR
 * in both English and Russian.
 *
 * Usage: SAYDONE_GEMINI_API_KEY=... node scripts/files-convert-gemini-e2e.mjs
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const XLSX = require("xlsx");
const ExcelJS = require("exceljs");
const { PDFDocument } = require("pdf-lib");
const { PDFParse } = require("pdf-parse");
const { NativeOsEngine } = require("../dist/main/os/engine.js");
const { runAgentTurn } = require("../dist/main/llm/provider.js");

const API_KEY = process.env.SAYDONE_GEMINI_API_KEY;
if (!API_KEY) {
  console.error("Missing SAYDONE_GEMINI_API_KEY env var.");
  process.exit(1);
}

const MODEL = process.env.SAYDONE_GEMINI_MODEL || "gemini-3.1-flash-lite";
const PACE_MS = Number(process.env.SAYDONE_E2E_PACE_MS || 4500);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runGemini(engine, prompt) {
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
          requestTimeoutMs: 60000,
        },
        engine,
        maxSteps: 10,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt < 2 && /503|429|overloaded|UNAVAILABLE/i.test(msg)) {
        await sleep(8000);
        continue;
      }
      throw err;
    }
  }
}

async function makePng(filePath, width, height, text) {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '"><rect width="100%" height="100%" fill="#ffffff"/>' +
    (text
      ? '<text x="24" y="' +
        Math.round(height / 2 + 12) +
        '" font-family="DejaVu Sans, Arial, sans-serif" font-size="38" fill="#000000">' +
        text +
        "</text>"
      : '<rect x="40" y="40" width="120" height="80" fill="#336699"/>') +
    "</svg>";
  await sharp(Buffer.from(svg)).png().toFile(filePath);
}

async function s1_nestedFolders(isRu) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sd-ce2e-f-"));
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
  try {
    const f1 = isRu ? "Клиенты/2026/Договоры" : "Clients/2026/Contracts";
    const f2 = isRu ? "Клиенты/2026/Счета" : "Clients/2026/Invoices";
    const prompt = isRu
      ? 'Создай за один запрос вложенные папки "' + f1 + '" и "' + f2 + '" внутри "' + tmpDir + '".'
      : 'Create nested folders "' + f1 + '" and "' + f2 + '" inside "' + tmpDir + '" in one request.';
    const turn = await runGemini(engine, prompt);
    const ok1 = await fs.stat(path.join(tmpDir, f1)).then((s) => s.isDirectory()).catch(() => false);
    const ok2 = await fs.stat(path.join(tmpDir, f2)).then((s) => s.isDirectory()).catch(() => false);
    return { ok: ok1 && ok2, steps: turn.steps, detail: ok1 && ok2 ? "Both nested folders exist" : "Missing folders" };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

async function s2_docxToPdf(isRu) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sd-ce2e-dp-"));
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
  try {
    const src = path.join(tmpDir, isRu ? "отчет.docx" : "report.docx");
    const dst = path.join(tmpDir, isRu ? "отчет.pdf" : "report.pdf");
    const marker = isRu ? "Итоговая прибыль 750000 евро" : "Annual profit 750000 EUR";
    await engine.dispatch({ id: "seed", tool: "fs_create_document", payload: { path: src, title: isRu ? "Отчёт" : "Report", paragraphs: [marker] } });

    const prompt = isRu
      ? 'Конвертируй Word-файл "' + src + '" в PDF по пути "' + dst + '".'
      : 'Convert the Word file "' + src + '" to PDF at "' + dst + '".';
    const turn = await runGemini(engine, prompt);

    const buf = await fs.readFile(dst).catch(() => null);
    if (!buf) return { ok: false, steps: turn.steps, detail: "PDF not created" };
    const parser = new PDFParse({ data: buf });
    const txt = (await parser.getText()).text;
    await parser.destroy();
    const ok = txt.includes("750000");
    return { ok, steps: turn.steps, detail: ok ? "Verified PDF text contains 750000" : "Missing marker in PDF" };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

async function s3_xlsToXlsx(isRu) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sd-ce2e-xx-"));
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
  try {
    const src = path.join(tmpDir, isRu ? "прайс.xls" : "prices.xls");
    const dst = path.join(tmpDir, isRu ? "прайс.xlsx" : "prices.xlsx");
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(isRu ? [["Товар", "Цена"], ["Сервер", 1900]] : [["Item", "Price"], ["Server", 1900]]);
    XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
    await fs.writeFile(src, XLSX.write(wb, { type: "buffer", bookType: "biff8" }));

    const prompt = isRu
      ? 'Преобразуй старый Excel-файл "' + src + '" в новый формат "' + dst + '".'
      : 'Convert the legacy Excel file "' + src + '" to modern format "' + dst + '".';
    const turn = await runGemini(engine, prompt);

    const outWb = new ExcelJS.Workbook();
    await outWb.xlsx.readFile(dst);
    const val = outWb.worksheets[0].getCell("B2").value;
    const ok = Number(val) === 1900;
    return { ok, steps: turn.steps, detail: ok ? "Verified XLSX B2=1900" : "Unexpected B2=" + String(val) };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

async function s4_photosToPdf(isRu) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sd-ce2e-ip-"));
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
  try {
    const img1 = path.join(tmpDir, "photo1.png");
    const img2 = path.join(tmpDir, "photo2.png");
    const dst = path.join(tmpDir, isRu ? "сканы.pdf" : "scans.pdf");
    await makePng(img1, 300, 200, "PHOTO 1");
    await makePng(img2, 300, 200, "PHOTO 2");

    const prompt = isRu
      ? 'Собери фотографии "' + img1 + '" и "' + img2 + '" в один PDF-файл "' + dst + '" в таком порядке.'
      : 'Combine the photos "' + img1 + '" and "' + img2 + '" into one PDF file at "' + dst + '" in that order.';
    const turn = await runGemini(engine, prompt);

    const buf = await fs.readFile(dst).catch(() => null);
    if (!buf) return { ok: false, steps: turn.steps, detail: "PDF not created" };
    const doc = await PDFDocument.load(buf);
    const ok = doc.getPageCount() === 2;
    return { ok, steps: turn.steps, detail: "Verified PDF pageCount=" + doc.getPageCount() };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

async function s5_compressUnderLimit(isRu) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sd-ce2e-cm-"));
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
  try {
    const src = path.join(tmpDir, "large.png");
    const dst = path.join(tmpDir, "small.jpg");
    const raw = Buffer.alloc(1000 * 750 * 3);
    for (let i = 0; i < raw.length; i++) raw[i] = (i * 53) % 251;
    await sharp(raw, { raw: { width: 1000, height: 750, channels: 3 } }).png().toFile(src);

    const limitBytes = 35 * 1024;
    const prompt = isRu
      ? 'Сожми картинку "' + src + '" и сохрани в "' + dst + '" так, чтобы размер файла был меньше 35000 байт.'
      : 'Compress the image "' + src + '" and save it to "' + dst + '" so the file size is under 35000 bytes.';
    const turn = await runGemini(engine, prompt);

    const stat = await fs.stat(dst).catch(() => null);
    const ok = Boolean(stat && stat.size <= limitBytes && stat.size > 500);
    return { ok, steps: turn.steps, detail: stat ? "Result size=" + stat.size + " bytes (limit " + limitBytes + ")" : "Output not created" };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

async function s6_scanOcr(isRu) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sd-ce2e-ocr-"));
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
  try {
    const scanPath = path.join(tmpDir, isRu ? "скан_счета.png" : "invoice_scan.png");
    await makePng(scanPath, 680, 150, isRu ? "СЧЕТ НОМЕР 8841" : "INVOICE NUMBER 8841");

    const prompt = isRu
      ? 'Распознай текст со скана "' + scanPath + '" (язык русский) и напиши, какой номер счёта там указан.'
      : 'Run OCR on the scanned document "' + scanPath + '" (English) and tell me the invoice number shown.';
    const turn = await runGemini(engine, prompt);

    const ok = turn.replyText.includes("8841");
    return { ok, steps: turn.steps, detail: ok ? "OCR extracted 8841" : "Reply missing 8841: " + turn.replyText.slice(0, 100) };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

async function main() {
  console.log("Running real Gemini File Conversion E2E (model=" + MODEL + ", pace=" + PACE_MS + "ms)");
  const tests = [
    { name: "Nested folders", fn: s1_nestedFolders },
    { name: "DOCX -> PDF", fn: s2_docxToPdf },
    { name: "XLS -> XLSX", fn: s3_xlsToXlsx },
    { name: "Photos -> PDF", fn: s4_photosToPdf },
    { name: "Compress under limit", fn: s5_compressUnderLimit },
    { name: "Scan OCR -> text", fn: s6_scanOcr },
  ];

  let passed = 0;
  let total = 0;

  for (const t of tests) {
    for (const isRu of [true, false]) {
      total++;
      const lang = isRu ? "RU" : "EN";
      try {
        const res = await t.fn(isRu);
        if (res.ok) passed++;
        console.log("[" + (res.ok ? "PASS" : "FAIL") + "] " + t.name + " (" + lang + ", " + (res.steps ?? 0) + " steps): " + res.detail);
      } catch (err) {
        console.log("[ERROR] " + t.name + " (" + lang + "): " + (err instanceof Error ? err.message : String(err)));
      }
      if (total < tests.length * 2) await sleep(PACE_MS);
    }
  }

  console.log("\nTOTAL REAL GEMINI CONVERSION E2E: " + passed + "/" + total + " passed");
  process.exit(passed === total ? 0 : 1);
}

main();
