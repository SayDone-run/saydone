#!/usr/bin/env node
/**
 * Real Gemini tool-selection E2E for SayDone local photo search, selfie detection,
 * encrypted face memory, and file-engine handoff (RU & EN).
 *
 * Usage: SAYDONE_GEMINI_API_KEY=... node scripts/photos-gemini-e2e.mjs
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NativeOsEngine } from "../dist/main/os/engine.js";
import { runAgentTurn } from "../dist/main/llm/provider.js";
import { PhotoEngine, LocalPhotoModels } from "../dist/main/photos/index.js";

const API_KEY = process.env.SAYDONE_GEMINI_API_KEY;
if (!API_KEY) {
  console.error("Missing SAYDONE_GEMINI_API_KEY env var.");
  process.exit(1);
}

const MODEL = process.env.SAYDONE_GEMINI_MODEL || "gemini-3.1-flash-lite";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function createOsCryptoMock() {
  const key = crypto.createHash("sha256").update("saydone-gemini-e2e-keystore").digest();
  return {
    isEncryptionAvailable: () => true,
    encryptString: (plainText) => {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
      const enc = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), enc]);
    },
    decryptString: (encrypted) => {
      const iv = encrypted.subarray(0, 12);
      const tag = encrypted.subarray(12, 28);
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]).toString("utf8");
    },
  };
}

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
          requestTimeoutMs: 45000,
        },
        engine,
        maxSteps: 6,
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

async function main() {
  const evalDir = "/tmp/saydone-photo-eval-set";
  const photosDir = path.join(evalDir, "photos");
  if (!fs.existsSync(photosDir)) {
    throw new Error("Run scripts/photos-eval.mjs first to generate /tmp/saydone-photo-eval-set");
  }

  const dataDir = path.join(evalDir, "gemini-e2e-data");
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(dataDir, { recursive: true });

  const copyDestDir = path.join(evalDir, "march-copy");
  fs.rmSync(copyDestDir, { recursive: true, force: true });
  fs.mkdirSync(copyDestDir, { recursive: true });

  const models = new LocalPhotoModels();
  const photoEngine = new PhotoEngine({
    dataDir,
    cryptoBackend: createOsCryptoMock(),
    models,
  });

  // Pre-index the 22 synthetic photos, then enable personal face memory and name Anna
  await photoEngine.indexFolders(photosDir);
  photoEngine.enableFaceMemory({
    usageScope: "personal_only",
    personalUseConfirmed: true,
    lawfulInJurisdictionConfirmed: true,
  });
  await photoEngine.namePersonFromPhoto(path.join(photosDir, "anna_selfie_1.jpg"), "Anna");

  const osEngine = new NativeOsEngine({
    platform: process.platform,
    backupRoot: path.join(evalDir, "_bk"),
    photoEngine,
  });

  const scenarios = [
    {
      name: "EN photo_search (receipts from March)",
      prompt: "Search my locally indexed photos for receipts from March and list the matching file names.",
      expectTools: ["photo_search"],
      verify: (res) => (res.replyText ?? '').includes("receipt_march"),
    },
    {
      name: "RU photo_search (красная машина)",
      prompt: "Найди среди моих проиндексированных фотографий фото с красной машиной и назови найденные файлы.",
      expectTools: ["photo_search"],
      verify: (res) => (res.replyText ?? '').includes("red_car"),
    },
    {
      name: "EN photo_check_selfie",
      prompt: `Check whether the photo at ${path.join(photosDir, "anna_selfie_1.jpg")} is a selfie.`,
      expectTools: ["photo_check_selfie"],
      verify: (res) => /selfie/i.test(res.replyText ?? ''),
    },
    {
      name: "RU photo_find_person (Анна)",
      prompt: "Найди фотографии с человеком по имени Anna в локальной памяти лиц.",
      expectTools: ["photo_find_person"],
      verify: (res) => (res.replyText ?? '').includes("anna_"),
    },
    {
      name: "EN photo_search -> fs_copy (FileOpsEngine handoff)",
      prompt: `Find the grocery receipt photo from March in my indexed photos and copy it to ${path.join(copyDestDir, "grocery_receipt.jpg")}.`,
      expectTools: ["photo_search", "fs_copy"],
      verify: () => fs.existsSync(path.join(copyDestDir, "grocery_receipt.jpg")),
    },
  ];

  const origDispatch = osEngine.dispatch.bind(osEngine);
  let activeToolLog = [];
  osEngine.dispatch = async (input, options) => {
    activeToolLog.push(input.tool);
    return origDispatch(input, options);
  };

  let passed = 0;
  for (const sc of scenarios) {
    activeToolLog = [];
    const res = await runGemini(osEngine, sc.prompt);
    const calledTools = [...activeToolLog];
    const toolsOk = sc.expectTools.every((t) => calledTools.includes(t));
    const verified = sc.verify(res);
    const ok = toolsOk && verified;
    if (ok) passed++;
    console.log(`[${ok ? "PASS" : "FAIL"}] ${sc.name} | tools=${JSON.stringify(calledTools)} | verified=${verified}`);
    if (!ok) {
      console.log("  stoppedReason:", res.stoppedReason, "replyText:", String(res.replyText ?? "").slice(0, 300));
    }
    await sleep(2500);
  }

  console.log(`\nGEMINI E2E SUMMARY: ${passed}/${scenarios.length} passed (model=${MODEL})`);
  photoEngine.deleteAllFaceData();
  await photoEngine.dispose();
  if (passed !== scenarios.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
