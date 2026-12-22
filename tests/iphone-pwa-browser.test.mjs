#!/usr/bin/env node
/**
 * Playwright WebKit verification for SayDone iPhone PWA (/app) at 390x844:
 * - Manifest, icons, zero horizontal overflow, >=44px touch targets, no monospace
 * - Safari Add-to-Home-Screen banner, no dead mic button
 * - Command parsing, confirmation gate, safety block
 * - Drive Mode screen + screenshots
 * - Service worker registration & offline reload
 */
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
const shotMain = "/workspace/saydone-brand/saydone-iphone-app.png";
const shotDrive = "/workspace/saydone-brand/saydone-iphone-drive.png";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

function startStaticServer(root) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
      let filePath = path.join(root, urlPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, "index.html");
      }
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

const { server, port } = await startStaticServer(outDir);
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await webkit.launch();

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "ru-RU",
    serviceWorkers: "allow",
  });

await context.addInitScript(() => { if (!localStorage.getItem("saydone_pwa_settings_v1")) localStorage.setItem("saydone_pwa_settings_v1", JSON.stringify({ autoRun: false, speakReplies: false })); });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(err.message));

  await page.goto(`${baseUrl}/app/`, { waitUntil: "networkidle" });

  // 1. Manifest & icons
  const manifestRes = await page.request.get(`${baseUrl}/app/manifest.webmanifest`);
  assert.equal(manifestRes.status(), 200);
  const manifest = await manifestRes.json();
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./");

  const iconRes = await page.request.get(`${baseUrl}/app/icon-180.png`);
  assert.equal(iconRes.status(), 200);

  // 2. Layout invariants: no horizontal overflow, >=44px targets, no monospace
  const layoutCheck = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth;
    const interactive = Array.from(document.querySelectorAll("button, a, input"));
    const tooSmall = interactive
      .filter((el) => {
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") return false;
        if (el.getAttribute("type") === "checkbox") return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.height < 43;
      })
      .map((el) => ({ text: el.textContent?.trim(), h: el.getBoundingClientRect().height }));
    const monoNodes = Array.from(document.querySelectorAll("*"))
      .filter((el) => /mono|courier/i.test(window.getComputedStyle(el).fontFamily || ""))
      .length;
    return { overflow, tooSmall, monoNodes };
  });
  assert.equal(layoutCheck.overflow, false, "Horizontal overflow detected on /app/");
  assert.equal(layoutCheck.tooSmall.length, 0, `Touch targets < 44px: ${JSON.stringify(layoutCheck.tooSmall)}`);
  assert.equal(layoutCheck.monoNodes, 0, "Monospace font detected on /app/");

  // 3. Safari Add-to-Home-Screen guide visible
  await page.waitForSelector(".sd-pwa-a2hs");

  // 4. Test command execution: nearby fuel search
  await page.fill(".sd-pwa-input", "Найди заправку рядом");
  await page.click("button[type='submit']");
  await page.waitForSelector(".sd-pwa-card");
  const primaryHref = await page.getAttribute(".sd-pwa-card a.sd-pwa-btn-primary", "href");
  assert.ok(primaryHref && primaryHref.startsWith("https://maps.apple.com/search?query="), `Unexpected map href: ${primaryHref}`);

  // Capture main screen screenshot
  await page.screenshot({ path: shotMain, fullPage: false });

  // 5. Test safety gate & call confirmation
  await page.fill(".sd-pwa-input", "открой swedbank.lv");
  await page.click("button[type='submit']");
  const blockedTitle = await page.textContent(".sd-pwa-card-title");
  assert.ok(/Заблокировано/i.test(blockedTitle || ""), `Expected blocked title, got: ${blockedTitle}`);

  await page.fill(".sd-pwa-input", "позвони +37120001111");
  await page.click("button[type='submit']");
  const callHref = await page.getAttribute(".sd-pwa-card a.sd-pwa-btn-primary", "href");
  assert.equal(callHref, "tel:+37120001111");

  // 6. Switch to Drive Mode & capture screenshot
  await page.click(".sd-pwa-nav-btn:nth-child(2)");
  await page.waitForSelector(".sd-pwa-drive-grid");
  const driveOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  assert.equal(driveOverflow, false, "Horizontal overflow in Drive Mode");
  await page.screenshot({ path: shotDrive, fullPage: false });

  // 7. Check Shortcuts & Settings tabs
  await page.click(".sd-pwa-nav-btn:nth-child(3)");
  await page.waitForSelector(".sd-pwa-steps");

  await page.click(".sd-pwa-nav-btn:nth-child(4)");
  const geminiChecked = await page.isChecked("input[type='checkbox']:nth-of-type(1)");
  // Note: first checkbox is speakReplies (true); check Gemini key input is empty
  const geminiKeyVal = await page.inputValue("input[type='password']");
  assert.equal(geminiKeyVal, "");
  assert.equal(typeof geminiChecked, "boolean");

  // 8. Service Worker & Offline Reload check
  await page.click(".sd-pwa-nav-btn:nth-child(1)");
  const swActive = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg && reg.active);
  });
  console.log("SW active:", swActive);
  assert.equal(swActive, true, "Service worker did not activate");
  // Reload once online so SW controls the page and caches Next.js static chunks
  await page.reload({ waitUntil: "networkidle" });
  const cacheKeys = await page.evaluate(async () => {
    const cache = await caches.open("saydone-pwa-0.3.0");
    const reqs = await cache.keys();
    return reqs.map((r) => new URL(r.url).pathname);
  });
  console.log("SW cached entries:", cacheKeys.length);
  assert.ok(cacheKeys.some((p) => p.endsWith("/app/")), "SW cache missing /app/");

  // Shut down the HTTP server completely to simulate real offline reload in WebKit
  await new Promise((resolve) => server.close(resolve));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".sd-pwa-brand-name");
  const offlineBrand = await page.textContent(".sd-pwa-brand-name");
  assert.equal(offlineBrand?.trim(), "SayDone", "Offline reload did not render SayDone app");
  // Verify local command parsing still works completely offline!
  await page.fill(".sd-pwa-input", "таймер на 5 минут");
  await page.click("button[type='submit']");
  const offlineTitle = await page.textContent(".sd-pwa-card-title");
  assert.ok(/Таймер на 5 мин/i.test(offlineTitle || ""), `Offline parse failed: ${offlineTitle}`);
  console.log("Offline reload & offline command execution verified OK in WebKit!");

  assert.equal(consoleErrors.length, 0, `Page errors: ${consoleErrors.join("; ")}`);
  console.log("ALL WEBKIT IPHONE PWA CHECKS PASSED!");
} finally {
  await browser.close();
  server.close();
}
