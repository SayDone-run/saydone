#!/usr/bin/env node
// WebKit 390x844: simulated continuous listening, free-form command (live Gemini if env key set),
// and service-worker upgrade from the first published version with settings kept.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { webkit } = require("playwright-core");
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "..", "out");
const OLD_SW = fs.readFileSync("/tmp/sw-old.js", "utf8");
let serveOldSw = false;
const MIME = { ".html": "text/html; charset=utf-8", ".js": "application/javascript", ".css": "text/css", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain" };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || "/").split("?")[0]);
  if (u === "/app/sw.js" && serveOldSw) { res.writeHead(200, { "Content-Type": MIME[".js"], "Cache-Control": "no-cache" }); res.end(OLD_SW); return; }
  let fp = path.join(outDir, u);
  if (fs.existsSync(fp) && fs.statSync(fp).isDirectory()) fp = path.join(fp, "index.html");
  if (!fs.existsSync(fp)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(fp)] || "application/octet-stream", "Cache-Control": "no-cache" });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
const browser = await webkit.launch();
const ctxOpts = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ru-RU" };

// Fake recognizer: speaks the phrase in two parts with a pause and an iOS-style early end in between.
const FAKE = String.raw`
  window.__recs = [];
  class FakeRec {
    constructor(){ this.continuous=false; window.__recs.push(this); }
    start(){ const n = window.__recs.length; const self=this;
      if (n === 1) { setTimeout(()=>self.onresult&&self.onresult({results:[{0:{transcript:"слушай найди пожалуйста мне"},isFinal:true}]}), 300);
                     setTimeout(()=>self.onend&&self.onend(), 900); }
      if (n === 2) { setTimeout(()=>self.onresult&&self.onresult({results:[{0:{transcript:"где можно поменять резину недалеко от дома"},isFinal:false}]}), 1500); }
    }
    stop(){ this.stopped=true; } abort(){ this.stopped=true; }
  }
  window.webkitSpeechRecognition = FakeRec;
`;
try {
  // 1. Listening + continuation across pause and early end
  const c1 = await browser.newContext(ctxOpts);
  await c1.addInitScript(FAKE);
  await c1.addInitScript(() => { if (!localStorage.getItem("saydone_pwa_settings_v1")) localStorage.setItem("saydone_pwa_settings_v1", JSON.stringify({ autoRun: false, speakReplies: false })); });

  const p1 = await c1.newPage();
  const errs = [];
  p1.on("pageerror", (e) => errs.push(e.message));
  await p1.goto(base + "/app/", { waitUntil: "networkidle" });
  await p1.click(".sd-pwa-a2hs-close");
  await p1.click(".sd-pwa-voice-btn");
  await p1.waitForFunction(() => document.querySelector("textarea").value.includes("резину"), null, { timeout: 5000 });
  const st = await p1.evaluate(() => ({ recs: window.__recs.length, cont: window.__recs[0].continuous, val: document.querySelector("textarea").value, btn: document.querySelector(".sd-pwa-voice-btn").textContent, h: document.querySelector("textarea").getBoundingClientRect().height, card: document.querySelectorAll(".sd-pwa-card").length }));
  console.log("listening state:", JSON.stringify(st));
  assert.equal(st.cont, true);
  assert.equal(st.recs, 2, "restarted after early end");
  assert.equal(st.val, "слушай найди пожалуйста мне где можно поменять резину недалеко от дома");
  assert.equal(st.btn.trim(), "Готово");
  assert.equal(st.card, 0, "nothing executed while listening");
  assert.ok(st.h > 50, "textarea grew to show long text");
  await p1.screenshot({ path: "/workspace/saydone-brand/saydone-iphone-listening.png" });
  // silence -> submit (no Gemini key here -> local generic search)
  await p1.waitForSelector(".sd-pwa-card-title", { timeout: 5000 });
  const t1 = await p1.textContent(".sd-pwa-card-title");
  console.log("after silence:", t1);
  assert.ok(/Найти/.test(t1));
  assert.ok(await p1.evaluate(() => window.__recs.every((r) => r.stopped || r === window.__recs[0])), "mic released");
  // the truncated phrase alone -> clarify, not executed
  await p1.fill("textarea", "Слушай найди пожалуйста мне");
  await p1.click("button[type='submit']");
  const q = await p1.textContent(".sd-pwa-card-title");
  assert.equal(q, "Что найти?");
  const overflow = await p1.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  assert.equal(overflow, false);
  assert.equal(errs.length, 0, errs.join(";"));
  await c1.close();

  // 2. Free-form command with live Gemini (key from env injected into device storage of the test browser only)
  const key = process.env.SAYDONE_GEMINI_API_KEY || "";
  const c2 = await browser.newContext(ctxOpts);
  await c2.addInitScript((k) => {
    if (!localStorage.getItem("saydone_pwa_settings_v1")) {
      localStorage.setItem("saydone_pwa_settings_v1", JSON.stringify({ lang: "ru", defaultMap: "apple", places: { home: "Brivibas iela 1, Riga", work: "" }, contacts: [], speakReplies: false, geminiEnabled: !!k, geminiModel: "gemini-3.5-flash" }));
      if (k) localStorage.setItem("saydone_pwa_gemini_key_v1", k);
    }
  }, key);
  const p2 = await c2.newPage();
  await p2.goto(base + "/app/", { waitUntil: "networkidle" });
  await p2.click(".sd-pwa-a2hs-close");
  await p2.fill("textarea", "короче мне надо заправиться, а потом поехали домой и включи музыку");
  await p2.click("button[type='submit']");
  await p2.waitForFunction(() => document.querySelectorAll(".sd-pwa-card").length >= 2 || /Gemini|интернет|понял/.test(document.querySelector(".sd-pwa-card-title")?.textContent || ""), null, { timeout: 20000 });
  const steps = await p2.$$eval(".sd-pwa-card", (els) => els.map((e) => (e.querySelector(".sd-pwa-step")?.textContent || "") + " " + e.querySelector(".sd-pwa-card-title").textContent));
  console.log("free-form steps:", JSON.stringify(steps));
  if (key) assert.ok(steps.length >= 2, "multi-step plan shown");
  const model = await p2.evaluate(() => JSON.parse(localStorage.getItem("saydone_pwa_settings_v1")).geminiModel);
  assert.equal(model, "gemini-3.1-flash-lite", "stored model migrated");
  await p2.screenshot({ path: "/workspace/saydone-brand/saydone-iphone-freeform.png" });
  await c2.close();

  // 3. Service-worker upgrade from first published version, settings kept
  serveOldSw = true;
  const c3 = await browser.newContext({ ...ctxOpts, serviceWorkers: "allow" });
  const p3 = await c3.newPage();
  await p3.goto(base + "/app/", { waitUntil: "networkidle" });
  await p3.evaluate(() => {
    localStorage.setItem("saydone_pwa_settings_v1", JSON.stringify({ lang: "ru", defaultMap: "waze", places: { home: "Home A", work: "Work B" }, contacts: [{ id: "1", name: "Мама", phone: "+37120001111" }], geminiEnabled: true, geminiModel: "gemini-3.5-flash", speakReplies: true }));
    localStorage.setItem("saydone_pwa_gemini_key_v1", "DUMMY-KEY-FOR-TEST");
  });
  await p3.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p3.reload({ waitUntil: "networkidle" });
  const before = await p3.evaluate(async () => caches.keys());
  console.log("caches before:", before);
  assert.ok(before.includes("saydone-pwa-v1"));
  serveOldSw = false;
  await p3.reload({ waitUntil: "networkidle" });
  await p3.waitForFunction(async () => (await caches.keys()).includes("saydone-pwa-0.3.0") && !(await caches.keys()).includes("saydone-pwa-v1"), null, { timeout: 10000, polling: 300 });
  await p3.reload({ waitUntil: "networkidle" });
  const after = await p3.evaluate(async () => ({ caches: await caches.keys(), s: JSON.parse(localStorage.getItem("saydone_pwa_settings_v1")), k: localStorage.getItem("saydone_pwa_gemini_key_v1") }));
  console.log("caches after:", after.caches);
  assert.deepEqual(after.caches, ["saydone-pwa-0.3.0"]);
  assert.equal(after.k, "DUMMY-KEY-FOR-TEST");
  assert.equal(after.s.places.home, "Home A");
  assert.equal(after.s.contacts.length, 1);
  assert.equal(after.s.geminiModel, "gemini-3.1-flash-lite");
  await p3.click(".sd-pwa-nav-btn:nth-child(4)");
  const ver = await p3.textContent("[data-testid=app-version]");
  assert.ok(ver.includes("0.3.0"), ver);
  console.log("version shown:", ver);
  await c3.close();
  // 4. Run right away: safe action navigates by itself; if iOS-like refusal keeps page visible, the hint appears. Calls never auto-run.
  const c4 = await browser.newContext(ctxOpts);
  const p4 = await c4.newPage();
  const navs = [];
  await p4.route(/^https:\/\/(maps\.apple\.com|www\.google\.com|waze\.com)\//, (route) => { navs.push(route.request().url()); route.abort(); });
  await p4.goto(base + "/app/", { waitUntil: "networkidle" });
  await p4.fill("textarea", "слушай найди пожалуйста заправку");
  await p4.click("button[type='submit']");
  await p4.waitForFunction(() => /не дал открыть сразу/.test(document.body.innerText), null, { timeout: 6000 });
  console.log("auto-run attempted:", navs[0]);
  assert.ok(navs.length >= 1 && navs[0].startsWith("https://maps.apple.com/search?query="));
  const navBefore = navs.length;
  await p4.fill("textarea", "позвони +37120001111");
  await p4.click("button[type='submit']");
  await p4.waitForTimeout(2000);
  assert.equal(await p4.evaluate(() => location.pathname), "/app/");
  assert.equal(navs.length, navBefore, "call must not auto-run");
  await p4.click(".sd-pwa-nav-btn:nth-child(3)");
  await p4.waitForSelector(".sd-pwa-copy");
  const copyVals = await p4.evaluate(() => Array.from(document.querySelectorAll(".sd-pwa-copy")).map((e) => e.value));
  assert.ok(copyVals[0].includes("gemini-3.1-flash-lite:generateContent"));
  assert.ok(copyVals[1].includes("ТЕКСТ") && !/AIza/.test(copyVals.join("")));
  const ovf = await p4.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  assert.equal(ovf, false);
  await p4.screenshot({ path: "/workspace/saydone-brand/saydone-iphone-shortcut-guide.png", fullPage: false });
  await c4.close();
  console.log("ALL VOICE/UPGRADE WEBKIT CHECKS PASSED");
} finally {
  await browser.close();
  server.close();
}
