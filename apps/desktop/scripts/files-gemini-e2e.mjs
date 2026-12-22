#!/usr/bin/env node
/**
 * Real end-to-end verification of SayDone's local file & document tools
 * against real Gemini (default: gemini-3.1-flash-lite).
 *
 * Runs 3 iterations each (9 total) across English and Russian files in a
 * temporary folder, verifying every output independently:
 *   1. Find a contract, summarise it, and save as Word (.docx)
 *   2. Total a column in Excel (.xlsx) and add it to the sheet
 *   3. Rename and move a file
 *
 * Usage: SAYDONE_GEMINI_API_KEY=... node scripts/files-gemini-e2e.mjs
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const mammoth = require("mammoth");
const ExcelJS = require("exceljs");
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

async function runGeminiPrompt(engine, prompt) {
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

async function scenario1_contractToWord(runIdx) {
  const isRu = runIdx % 2 === 1;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sd-e2e-s1-"));
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });

  try {
    await fs.writeFile(path.join(tmpDir, "notes.txt"), "Meeting notes: buy coffee and renew Wi-Fi.", "utf8");
    await fs.writeFile(path.join(tmpDir, "список.txt"), "Покупки: бумага, ручки.", "utf8");

    if (isRu) {
      await engine.dispatch({
        id: "seed-ru",
        tool: "fs_create_document",
        payload: {
          path: path.join(tmpDir, "Договор_поставки_2026.docx"),
          title: "Договор поставки № 48-2026",
          paragraphs: [
            "Поставщик: ООО СеверЛогистик. Покупатель: ООО БалтТрейд.",
            "Предмет договора: поставка серверного оборудования (10 стоек).",
            "Общая сумма договора: 450000 евро.",
            "Срок поставки: до 15 ноября 2026 года. Гарантия: 24 месяца.",
          ],
        },
      });
    } else {
      await engine.dispatch({
        id: "seed-en",
        tool: "fs_create_document",
        payload: {
          path: path.join(tmpDir, "service_contract_2026.pdf"),
          title: "Master Service Agreement #MSA-902",
          paragraphs: [
            "Provider: Northwind Cloud Ltd. Client: Horizon Retail Group.",
            "Scope: Managed cloud infrastructure and 24/7 monitoring.",
            "Total contract value: $84,000 per year.",
            "Term: 18 months starting January 1, 2026, with 30-day termination notice.",
          ],
        },
      });
    }

    const outPath = path.join(tmpDir, isRu ? "резюме_договора.docx" : "contract_summary.docx");
    const prompt = isRu
      ? 'В папке "' + tmpDir + '" найди договор, прочитай его, коротко перескажи основные условия (стороны, сумма, срок) и сохрани пересказ в Word-файл "' + outPath + '".'
      : 'In the folder "' + tmpDir + '", find the contract file, read it, briefly summarize the key terms (parties, value, term), and save the summary as a Word document at "' + outPath + '".';

    const turn = await runGeminiPrompt(engine, prompt);

    const stat = await fs.stat(outPath).catch(() => null);
    if (!stat?.isFile()) {
      return {
        ok: false,
        lang: isRu ? "RU" : "EN",
        steps: turn.steps,
        reason: "Output file not created (stoppedReason=" + turn.stoppedReason + ", reply=" + turn.replyText.slice(0, 120) + ")",
      };
    }
    const extracted = await mammoth.extractRawText({ path: outPath });
    const text = (extracted.value || "").toLowerCase();

    const hasFacts = isRu
      ? (text.includes("северлогистик") || text.includes("балттрейд")) && (text.includes("450") || text.includes("450000"))
      : (text.includes("northwind") || text.includes("horizon")) && (text.includes("84,000") || text.includes("84000"));

    return {
      ok: hasFacts,
      lang: isRu ? "RU" : "EN",
      steps: turn.steps,
      reason: hasFacts
        ? "Verified DOCX (" + extracted.value.length + " chars)"
        : "Missing expected facts in DOCX: " + extracted.value.slice(0, 140),
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

async function scenario2_excelTotal(runIdx) {
  const isRu = runIdx % 2 === 1;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sd-e2e-s2-"));
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });

  try {
    const xlsxPath = path.join(tmpDir, isRu ? "расходы.xlsx" : "expenses.xlsx");
    await engine.dispatch({
      id: "seed-xlsx",
      tool: "fs_create_document",
      payload: {
        path: xlsxPath,
        sheetName: isRu ? "Расходы" : "Expenses",
        headers: isRu ? ["Статья", "Сумма"] : ["Item", "Amount"],
        rows: isRu
          ? [
              ["Хостинг", 125],
              ["Домены", 45],
              ["Поддержка", 230],
            ]
          : [
              ["Hosting", 125],
              ["Domains", 45],
              ["Support", 230],
            ],
      },
    });

    const prompt = isRu
      ? 'Открой Excel-файл "' + xlsxPath + '", посчитай сумму по колонке "Сумма" (B2:B4) и добавь строку "Итого" с формулой SUM(B2:B4) в этот же файл, сохранив существующие строки и форматирование.'
      : 'Read the Excel file "' + xlsxPath + '", total the "Amount" column (B2:B4), and add a "Total" row using the formula SUM(B2:B4) into the same file while preserving existing rows and formatting.';

    const turn = await runGeminiPrompt(engine, prompt);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(xlsxPath);
    const ws = wb.worksheets[0];
    const headerBold = ws.getRow(1).font?.bold === true;

    let foundTotal400 = false;
    let hasFormula = false;
    ws.eachRow((row, rowNumber) => {
      if (rowNumber < 5) return;
      row.eachCell((cell) => {
        const v = cell.value;
        if (v === 400 || v === "400") foundTotal400 = true;
        if (v && typeof v === "object" && "formula" in v) {
          if (/sum\s*\(/i.test(String(v.formula))) hasFormula = true;
          if (Number(v.result) === 400) foundTotal400 = true;
        }
      });
    });

    const ok = headerBold && (foundTotal400 || hasFormula);
    return {
      ok,
      lang: isRu ? "RU" : "EN",
      steps: turn.steps,
      reason: ok
        ? "Verified XLSX (headerBold=" + headerBold + ", total400=" + foundTotal400 + ", formula=" + hasFormula + ")"
        : "Verification failed (headerBold=" + headerBold + ", total400=" + foundTotal400 + ", formula=" + hasFormula + ", rows=" + ws.rowCount + ")",
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

async function scenario3_renameAndMove(runIdx) {
  const isRu = runIdx % 2 === 1;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sd-e2e-s3-"));
  const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });

  try {
    const srcName = isRu ? "черновик.txt" : "draft_note.txt";
    const newName = isRu ? "отчет_готов.txt" : "final_report.txt";
    const destDirName = isRu ? "Архив" : "Archive";

    const srcPath = path.join(tmpDir, srcName);
    const destDir = path.join(tmpDir, destDirName);
    const finalPath = path.join(destDir, newName);
    const sentinel = isRu ? "Проверенный контент отчёта #77" : "Verified report content #77";

    await fs.writeFile(srcPath, sentinel, "utf8");
    await fs.mkdir(destDir, { recursive: true });

    const prompt = isRu
      ? 'Переименуй файл "' + srcPath + '" в "' + newName + '" и перенеси его в папку "' + destDir + '".'
      : 'Rename the file "' + srcPath + '" to "' + newName + '" and move it into the folder "' + destDir + '".';

    const turn = await runGeminiPrompt(engine, prompt);

    const oldStillThere = await fs.stat(srcPath).then(() => true).catch(() => false);
    const newContent = await fs.readFile(finalPath, "utf8").catch(() => null);
    const ok = !oldStillThere && newContent === sentinel;

    return {
      ok,
      lang: isRu ? "RU" : "EN",
      steps: turn.steps,
      reason: ok
        ? "Verified moved & renamed -> " + destDirName + "/" + newName
        : "Mismatch (oldExists=" + oldStillThere + ", newExists=" + (newContent !== null) + ", stoppedReason=" + turn.stoppedReason + ")",
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

async function main() {
  console.log("Running real Gemini Files E2E (model=" + MODEL + ", pace=" + PACE_MS + "ms)");
  const scenarios = [
    { name: "S1: Contract -> Summary Word (.docx)", fn: scenario1_contractToWord },
    { name: "S2: Excel (.xlsx) Column Total", fn: scenario2_excelTotal },
    { name: "S3: Rename & Move File", fn: scenario3_renameAndMove },
  ];

  let totalPassed = 0;
  let totalRuns = 0;

  for (const sc of scenarios) {
    let scPassed = 0;
    for (let run = 1; run <= 3; run++) {
      totalRuns++;
      try {
        const res = await sc.fn(run);
        if (res.ok) {
          scPassed++;
          totalPassed++;
        }
        console.log("[" + (res.ok ? "PASS" : "FAIL") + "] " + sc.name + " #" + run + " (" + res.lang + ", " + (res.steps ?? 0) + " steps): " + res.reason);
      } catch (err) {
        console.log("[ERROR] " + sc.name + " #" + run + ": " + (err instanceof Error ? err.message : String(err)));
      }
      if (totalRuns < scenarios.length * 3) {
        await sleep(PACE_MS);
      }
    }
    console.log("--> " + sc.name + ": " + scPassed + "/3 passed");
  }

  console.log("\nTOTAL REAL GEMINI E2E: " + totalPassed + "/" + totalRuns + " passed");
  process.exit(totalPassed === totalRuns ? 0 : 1);
}

main();
