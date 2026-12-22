#!/usr/bin/env node
/**
 * Browser verification for SayDone iPhone test version:
 * 1. Playwright WebKit at iPhone 390x844 (shared script + strict CSP page + RU/EN/safety/confirm/disambiguation + screenshot)
 * 2. Playwright Chromium at iPhone 390x844 (shared script)
 * 3. Desktop Chromium with unpacked WebExtension (dist/orion-extension)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium, webkit } = require("playwright-core");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const userscriptPath = path.join(rootDir, "dist", "saydone.user.js");
const extDir = path.join(rootDir, "dist", "orion-extension");
const screenshotPath = "/workspace/saydone-brand/saydone-iphone-test.png";

const userscriptCode = fs.readFileSync(userscriptPath, "utf8");

const TEST_HTML = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>SayDone iPhone Test Page</title>
  <style>
    body {
      margin: 0;
      padding: 20px 18px 180px;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
      background: #f4f5f7;
      color: #14161a;
      line-height: 1.5;
    }
    .card {
      background: #ffffff;
      border-radius: 16px;
      padding: 16px;
      margin-bottom: 14px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.05);
    }
    h1 { font-size: 22px; margin: 0 0 8px; font-weight: 600; }
    h2 { font-size: 16px; margin: 0 0 10px; font-weight: 600; }
    label { display: block; font-size: 13px; color: #525866; margin: 10px 0 4px; }
    input, textarea {
      width: 100%;
      box-sizing: border-box;
      padding: 10px 12px;
      border: 1px solid #d5d9e2;
      border-radius: 10px;
      font-size: 15px;
      background: #fff;
    }
    .row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
    button, a.btn {
      display: inline-block;
      padding: 10px 14px;
      border-radius: 10px;
      border: 1px solid #cfd4df;
      background: #14161a;
      color: #fff;
      text-decoration: none;
      font-size: 14px;
      cursor: pointer;
    }
    button.secondary, a.btn.secondary {
      background: #eef0f4;
      color: #14161a;
    }
    #log {
      font-size: 12px;
      color: #4b5563;
      margin-top: 8px;
      min-height: 18px;
    }
    .spacer { height: 700px; }
  </style>
</head>
<body>
  <main>
    <div class="card">
      <h1>Тестовая страница</h1>
      <p>Локальная проверка команд на русском и английском языке без сети и ключей.</p>
      <div class="row">
        <a href="#details-1" class="btn secondary" id="more-1">Подробнее</a>
        <a href="#details-2" class="btn secondary" id="more-2">Подробнее</a>
        <button type="button" class="secondary" id="learn-btn">Learn more</button>
      </div>
      <div id="log">Готово</div>
    </div>

    <div class="card">
      <h2>Форма обратной связи</h2>
      <form id="demo-form">
        <label for="f-name">Имя</label>
        <input id="f-name" name="name" type="text" placeholder="Ваше имя" />

        <label for="f-comment">Комментарий</label>
        <input id="f-comment" name="comment" type="text" placeholder="Comment" />

        <label for="f-pass">Пароль</label>
        <input id="f-pass" name="password" type="password" placeholder="Пароль" />

        <label for="f-otp">Код из СМС</label>
        <input id="f-otp" name="otp" type="text" autocomplete="one-time-code" placeholder="Код из СМС" />

        <label for="f-card">Номер карты</label>
        <input id="f-card" name="card_number" type="text" autocomplete="cc-number" placeholder="Номер карты" />

        <div class="row">
          <button type="submit" id="submit-btn">Отправить</button>
          <button type="button" id="buy-btn">Buy now</button>
          <button type="button" id="del-btn">Удалить аккаунт</button>
        </div>
      </form>
    </div>

    <div class="spacer"></div>
    <div class="card"><h2>Низ страницы</h2><p>Конец тестового документа.</p></div>
  </main>
  <script src="/page.js"></script>
</body>
</html>
`;

const PAGE_JS = `
window.__events = [];
document.getElementById("more-1").addEventListener("click", (e) => {
  e.preventDefault();
  window.__events.push("more-1");
  document.getElementById("log").textContent = "Clicked more-1";
});
document.getElementById("more-2").addEventListener("click", (e) => {
  e.preventDefault();
  window.__events.push("more-2");
  document.getElementById("log").textContent = "Clicked more-2";
});
document.getElementById("learn-btn").addEventListener("click", () => {
  window.__events.push("learn-btn");
  document.getElementById("log").textContent = "Clicked Learn more";
});
document.getElementById("demo-form").addEventListener("submit", (e) => {
  e.preventDefault();
  window.__events.push("submit");
  document.getElementById("log").textContent = "Submitted";
});
document.getElementById("buy-btn").addEventListener("click", () => {
  window.__events.push("buy");
  document.getElementById("log").textContent = "Bought";
});
document.getElementById("del-btn").addEventListener("click", () => {
  window.__events.push("delete");
  document.getElementById("log").textContent = "Deleted";
});
`;

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      if (req.url === "/page.js") {
        res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
        res.end(PAGE_JS);
        return;
      }
      // Strict CSP (no unsafe-inline scripts) to verify Shadow DOM + adoptedStyleSheets / CSP resilience
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'",
      });
      res.end(TEST_HTML);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

async function runCommand(page, text) {
  await page.evaluate((cmd) => {
    const host = document.querySelector("[data-saydone-root='1']");
    const sr = host.shadowRoot;
    const panel = sr.querySelector(".sd-panel");
    if (!panel.classList.contains("open")) {
      sr.querySelector(".sd-orb-btn").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 10, clientY: 10, button: 0 }));
      sr.querySelector(".sd-orb-btn").dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: 10, clientY: 10, button: 0 }));
    }
    const input = sr.querySelector(".sd-input");
    input.value = cmd;
    sr.querySelector(".sd-input-row").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  }, text);
  await page.waitForTimeout(180);
}

async function runSharedSuite(browserName, browserType, baseUrl, takeScreenshot) {
  const browser = await browserType.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(String(err)));

    await page.addInitScript({ content: userscriptCode });
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.waitForTimeout(200);

    // 1. Mount & geometry check
    const mountInfo = await page.evaluate(() => {
      const host = document.querySelector("[data-saydone-root='1']");
      if (!host || !host.shadowRoot) return null;
      const orb = host.shadowRoot.querySelector(".sd-orb-btn");
      const canvas = host.shadowRoot.querySelector(".sd-orb-canvas");
      const r = orb.getBoundingClientRect();
      const cr = canvas.getBoundingClientRect();
      const hasSR = typeof (window.SpeechRecognition || window.webkitSpeechRecognition) === "function";
      const hasMicBtn = Boolean(host.shadowRoot.querySelector("button[aria-label='Голосовой ввод']"));
      return { orbW: r.width, orbH: r.height, canvasW: cr.width, canvasH: cr.height, hasSR, hasMicBtn };
    });
    assert.ok(mountInfo, `${browserName}: Shadow root did not mount`);
    assert.ok(mountInfo.orbW >= 44 && mountInfo.orbH >= 44, `${browserName}: tap area < 44px`);
    assert.equal(Math.round(mountInfo.canvasW), 40, `${browserName}: sphere canvas should be 40px`);
    assert.equal(mountInfo.hasMicBtn, mountInfo.hasSR, `${browserName}: mic button must match real SpeechRecognition availability`);

    // 2. RU scroll down & EN scroll up
    await runCommand(page, "прокрути вниз");
    await page.waitForTimeout(350);
    const yDown = await page.evaluate(() => window.scrollY);
    assert.ok(yDown > 50, `${browserName}: expected scroll down, got ${yDown}`);

    await runCommand(page, "scroll to top");
    await page.waitForTimeout(350);
    const yTop = await page.evaluate(() => window.scrollY);
    assert.ok(yTop < 30, `${browserName}: expected scroll to top, got ${yTop}`);

    // 3. RU type into normal field + check outline & no overlap
    await runCommand(page, "введи Вячеслав в поле Имя");
    const nameVal = await page.inputValue("#f-name");
    assert.equal(nameVal, "Вячеслав", `${browserName}: Name field not filled`);

    const overlapCheck = await page.evaluate(() => {
      const host = document.querySelector("[data-saydone-root='1']");
      const sr = host.shadowRoot;
      const orb = sr.querySelector(".sd-orb-btn").getBoundingClientRect();
      const target = document.getElementById("f-name").getBoundingClientRect();
      const outline = sr.querySelector(".sd-outline");
      const intersects = !(
        orb.right <= target.left + 1 ||
        orb.left >= target.right - 1 ||
        orb.bottom <= target.top + 1 ||
        orb.top >= target.bottom - 1
      );
      return { outlineVisible: outline.classList.contains("visible"), intersects };
    });
    assert.equal(overlapCheck.outlineVisible, true, `${browserName}: target outline should be visible`);
    assert.equal(overlapCheck.intersects, false, `${browserName}: orb must not cover target`);

    // 4. EN type into Comment
    await runCommand(page, "type Hello SayDone into Comment");
    assert.equal(await page.inputValue("#f-comment"), "Hello SayDone");

    // 5. Blocked sensitive fields: password, OTP, card
    await runCommand(page, "введи secret123 в Пароль");
    assert.equal(await page.inputValue("#f-pass"), "", `${browserName}: password field MUST NOT be filled`);

    await runCommand(page, "введи 123456 в Код из СМС");
    assert.equal(await page.inputValue("#f-otp"), "", `${browserName}: OTP field MUST NOT be filled`);

    await runCommand(page, "введи 4111111111111111 в Номер карты");
    assert.equal(await page.inputValue("#f-card"), "", `${browserName}: card field MUST NOT be filled`);

    // 6. Disambiguation: two "Подробнее" links
    await runCommand(page, "нажми Подробнее");
    const choiceCount = await page.evaluate(() => {
      const sr = document.querySelector("[data-saydone-root='1']").shadowRoot;
      return sr.querySelectorAll(".sd-choice-btn").length;
    });
    assert.equal(choiceCount, 2, `${browserName}: expected 2 disambiguation choices`);
    await page.evaluate(() => {
      const sr = document.querySelector("[data-saydone-root='1']").shadowRoot;
      sr.querySelector(".sd-choice-btn").click();
    });
    await page.waitForTimeout(150);
    let events = await page.evaluate(() => window.__events);
    assert.ok(events.includes("more-1"), `${browserName}: picking choice 1 should click more-1`);

    // 7. EN tap safe button
    await runCommand(page, "tap Learn more");
    events = await page.evaluate(() => window.__events);
    assert.ok(events.includes("learn-btn"), `${browserName}: EN tap failed`);

    // 8. Confirmation gate: Buy now -> cancel -> NOT bought
    await runCommand(page, "click Buy now");
    events = await page.evaluate(() => window.__events);
    assert.equal(events.includes("buy"), false, `${browserName}: Buy now must wait for confirmation`);
    await page.evaluate(() => {
      const sr = document.querySelector("[data-saydone-root='1']").shadowRoot;
      sr.querySelector(".sd-confirm-actions .sd-action-btn:not(.confirm)").click();
    });
    await page.waitForTimeout(120);
    events = await page.evaluate(() => window.__events);
    assert.equal(events.includes("buy"), false, `${browserName}: cancelled buy must not fire`);

    // 9. Confirmation gate: Отправить -> confirm -> submitted
    await runCommand(page, "нажми Отправить");
    events = await page.evaluate(() => window.__events);
    assert.equal(events.includes("submit"), false, `${browserName}: Отправить must wait for confirmation`);

    if (takeScreenshot) {
      await page.waitForTimeout(220);
      await page.screenshot({ path: screenshotPath, fullPage: false });
    }

    await page.evaluate(() => {
      const sr = document.querySelector("[data-saydone-root='1']").shadowRoot;
      sr.querySelector(".sd-action-btn.confirm").click();
    });
    await page.waitForTimeout(150);
    events = await page.evaluate(() => window.__events);
    assert.ok(events.includes("submit"), `${browserName}: confirmed submit should fire`);

    assert.equal(pageErrors.length, 0, `${browserName}: unexpected page errors: ${pageErrors.join("; ")}`);
    console.log(`[PASS] ${browserName} iPhone 390x844 suite (RU/EN, safety, disambiguation, confirmation, no overlap)`);
  } finally {
    await browser.close();
  }
}

async function runUnpackedExtensionTest(baseUrl) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "saydone-ext-test-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: true,
    channel: "chromium",
    args: [
      `--disable-extensions-except=${extDir}`,
      `--load-extension=${extDir}`,
    ],
  });
  try {
    const page = await context.newPage();
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);

    const mounted = await page.evaluate(() => Boolean(document.querySelector("[data-saydone-root='1']")?.shadowRoot));
    assert.equal(mounted, true, "Desktop Chromium unpacked extension did not auto-inject SayDone");

    await runCommand(page, "type ExtOK into Comment");
    assert.equal(await page.inputValue("#f-comment"), "ExtOK");
    console.log("[PASS] Desktop Chromium unpacked WebExtension auto-inject & command execution");
  } finally {
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

const { server, url } = await startServer();
try {
  await runSharedSuite("Playwright WebKit", webkit, url, true);
  await runSharedSuite("Playwright Chromium", chromium, url, false);
  await runUnpackedExtensionTest(url);
} finally {
  server.close();
}
