#!/usr/bin/env node
// Startup check: the main process must load without special Node flags, and
// PDF creation (pdfkit -> ESM-only fontkit) must work with Cyrillic text.
// Usage: node scripts/startup-check.mjs [packaged-executable] [app-dir-or-asar]
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const exe = process.argv[2] ? path.resolve(process.argv[2]) : require("electron");
const appDir = process.argv[3] ? path.resolve(process.argv[3]) : root;
const launchArgs = process.argv[2] ? ["--no-sandbox"] : ["--no-sandbox", root];
const env = { ...process.env };
delete env.NODE_OPTIONS;
delete env.ELECTRON_RUN_AS_NODE;

function fail(msg) { console.error("STARTUP CHECK FAILED: " + msg); process.exit(1); }

// 1) Launch the app and make sure it is still alive after 10 s with no load error.
const child = spawn(exe, launchArgs, { env, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
child.stdout.on("data", (d) => (log += d));
child.stderr.on("data", (d) => (log += d));
const exited = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(false), 10000);
  child.on("exit", () => { clearTimeout(t); resolve(true); });
});
child.kill("SIGKILL");
if (exited || /ERR_REQUIRE_ESM|App threw an error|error occurred in the main process/.test(log)) {
  fail("app did not stay up\n" + log.slice(-2000));
}
console.log("ok: app started and stayed up for 10 s");

// 2) Create a PDF with Russian text in Electron's own Node runtime and read it back.
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sd-startup-")), "check.pdf");
const expected = "Привет, мир. Проверка PDF";
const code = [
  "const w=require(" + JSON.stringify(path.join(appDir, "dist/main/files/documentWriters.js")) + ");",
  "const r=require(" + JSON.stringify(path.join(appDir, "dist/main/files/documentReaders.js")) + ");",
  "(async()=>{await w.createDocument(" + JSON.stringify(out) + ",{path:" + JSON.stringify(out) + ",title:'SayDone',paragraphs:[" + JSON.stringify(expected) + "]});",
  "const t=await r.extractSearchableText(" + JSON.stringify(out) + ");process.stdout.write(JSON.stringify(t&&t.text));})()",
  ".catch(e=>{console.error(e&&e.stack||e);process.exit(1)});",
].join("");
const res = spawnSync(exe, ["-e", code], { env: { ...env, ELECTRON_RUN_AS_NODE: "1" }, encoding: "utf8", timeout: 60000 });
if (res.status !== 0) fail("PDF creation failed\n" + res.stderr);
const text = JSON.parse(res.stdout || "null") || "";
if (!fs.readFileSync(out).subarray(0, 5).toString().startsWith("%PDF-")) fail("output is not a PDF");
if (!text.replace(/\s+/g, " ").includes(expected)) fail("PDF text mismatch: " + JSON.stringify(text));
console.log("ok: PDF with Russian text written and read back (" + out + ")");
