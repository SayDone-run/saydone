import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const APP_BIN = process.env.SAYDONE_APP_BIN;
const OUT_DIR = process.env.SAYDONE_E2E_OUT || path.join(os.tmpdir(), "saydone-mac-e2e");
fs.mkdirSync(OUT_DIR, { recursive: true });

if (!APP_BIN || !fs.existsSync(APP_BIN)) {
  console.error("SAYDONE_APP_BIN is missing or does not exist:", APP_BIN);
  process.exit(1);
}

const TEST_PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SayDone macOS Chrome E2E</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 32px; background: #f8f9fb; color: #14161a; }
    .card { background: #fff; border: 1px solid #d9dde5; border-radius: 12px; padding: 20px; max-width: 640px; margin-bottom: 24px; }
    input, button { font-size: 16px; padding: 10px 14px; border-radius: 8px; border: 1px solid #c5cbd6; }
    button { background: #14161a; color: #fff; cursor: pointer; margin-left: 8px; }
    #status, #click-count { margin-top: 12px; font-weight: 600; color: #0f5132; }
    .spacer { height: 1900px; display: flex; align-items: flex-end; }
    #bottom-marker { padding: 18px; background: #e9f5ee; border-radius: 10px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <h1>SayDone macOS Browser Test</h1>
    <p id="intro">Local deterministic test page for real Chrome automation on macOS.</p>
    <div style="margin-top: 12px;">
      <input id="note-input" type="text" aria-label="Note input" placeholder="Type a note..." />
      <button id="save-btn" type="button">Save Note</button>
    </div>
    <div id="status">Status: idle</div>
    <div style="margin-top: 16px;">
      <button id="ping-btn" type="button">Click Counter</button>
      <span id="click-count">Clicks: 0</span>
    </div>
  </div>
  <div class="card">
    <h2>Sensitive Password Guard Test</h2>
    <input id="secret-pass" type="password" autocomplete="current-password" aria-label="Account Password" placeholder="Password" />
  </div>
  <div class="spacer">
    <div id="bottom-marker">Reached bottom marker SD-MAC-99</div>
  </div>
  <script>
    let clicks = 0;
    document.getElementById("save-btn").addEventListener("click", () => {
      const val = document.getElementById("note-input").value;
      document.getElementById("status").textContent = "Saved: " + val;
    });
    document.getElementById("ping-btn").addEventListener("click", () => {
      clicks += 1;
      document.getElementById("click-count").textContent = "Clicks: " + clicks;
    });
  </script>
</body>
</html>`;

function sendSse(res, chunks) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  for (const c of chunks) {
    res.write("data: " + JSON.stringify(c) + "\n\n");
  }
  res.write("data: [DONE]\n\n");
  res.end();
}

function toolCallChunk(id, name, args) {
  return {
    choices: [
      {
        delta: {
          tool_calls: [
            {
              index: 0,
              id,
              type: "function",
              function: { name, arguments: JSON.stringify(args) },
            },
          ],
        },
      },
    ],
  };
}

function textChunk(content) {
  return { choices: [{ delta: { content } }] };
}

function captureScreen(filename) {
  const outPath = path.join(OUT_DIR, filename);
  try {
    execFileSync("screencapture", ["-x", outPath], { timeout: 10000 });
    return outPath;
  } catch (err) {
    console.warn("screencapture failed:", filename, err?.message ?? err);
    return null;
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const report = {
    startedAt: new Date().toISOString(),
    platform: process.platform,
    arch: process.arch,
    tests: [],
    screenshots: [],
    meta: {},
  };

  function record(name, status, detail) {
    report.tests.push({ name, status, detail });
    console.log(`[${status}] ${name}: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
  }

  // 1. Start local test page server
  const pageServer = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(TEST_PAGE_HTML);
  });
  await new Promise((r) => pageServer.listen(0, "127.0.0.1", r));
  const pagePort = pageServer.address().port;
  const testUrl = `http://127.0.0.1:${pagePort}/app`;

  // 2. Start deterministic fake OpenAI-compatible LLM server
  const llmServer = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const messages = body.messages || [];
      const userMsg = [...messages].reverse().find((m) => m.role === "user")?.content || "";
      const toolMsgs = messages.filter((m) => m.role === "tool");

      if (userMsg.includes("SLOW_BARGE_TEST")) {
        await sleep(3000);
        return sendSse(res, [textChunk("Should have been aborted")]);
      }

      if (userMsg.includes("CONFIRM_GATE_TEST")) {
        if (toolMsgs.length === 0) {
          return sendSse(res, [
            toolCallChunk("call_confirm_1", "telegram_send", {
              recipient: "@mac_test",
              message: "Confirm gate verification",
            }),
          ]);
        }
        return sendSse(res, [textChunk("Confirmed action finished cleanly.")]);
      }

      if (userMsg.includes("MULTISTEP_CHROME_TEST")) {
        if (toolMsgs.length === 0) {
          return sendSse(res, [toolCallChunk("ms_1", "browser_navigate", { url: testUrl })]);
        }
        if (toolMsgs.length === 1) {
          return sendSse(res, [
            toolCallChunk("ms_2", "browser_type", { target: "#note-input", text: "MultiStep macOS OK" }),
          ]);
        }
        if (toolMsgs.length === 2) {
          return sendSse(res, [toolCallChunk("ms_3", "browser_click", { target: "#save-btn" })]);
        }
        if (toolMsgs.length === 3) {
          return sendSse(res, [toolCallChunk("ms_4", "browser_read_page", {})]);
        }
        const lastTool = toolMsgs[toolMsgs.length - 1]?.content || "";
        const ok = lastTool.includes("Saved: MultiStep macOS OK");
        return sendSse(res, [
          textChunk(ok ? "Multi-step complete: Saved: MultiStep macOS OK" : "Multi-step mismatch: " + lastTool.slice(0, 120)),
        ]);
      }

      return sendSse(res, [textChunk("Echo: " + userMsg)]);
    });
  });
  await new Promise((r) => llmServer.listen(0, "127.0.0.1", r));
  const llmPort = llmServer.address().port;
  const llmUrl = `http://127.0.0.1:${llmPort}/v1/chat/completions`;

  // 3. Launch the packaged SayDone.app binary
  const controlPort = 39481;
  const chromeProfile = path.join(OUT_DIR, "chrome-profile");
  const userDataDir = path.join(OUT_DIR, "electron-userdata");
  const appLogs = [];

  const child = spawn(APP_BIN, [`--user-data-dir=${userDataDir}`], {
    env: {
      ...process.env,
      SAYDONE_E2E_HARNESS: "1",
      SAYDONE_E2E_CONTROL_PORT: String(controlPort),
      SAYDONE_CHROME_PROFILE: chromeProfile,
      SAYDONE_DISABLE_TTS: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => appLogs.push("[stdout] " + d.toString()));
  child.stderr.on("data", (d) => appLogs.push("[stderr] " + d.toString()));

  async function api(endpoint, body) {
    const res = await fetch(`http://127.0.0.1:${controlPort}${endpoint}`, {
      method: body !== undefined ? "POST" : "GET",
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30000),
    });
    return res.json();
  }

  try {
    // Wait for packaged app harness to become ready
    let health = null;
    for (let i = 0; i < 40; i++) {
      try {
        health = await api("/health");
        if (health?.ok) break;
      } catch {
        await sleep(500);
      }
    }
    if (!health?.ok) throw new Error("Packaged SayDone.app did not start E2E harness in time");
    report.meta.health = health;
    record("packaged_app_launch", "PASS", health);

    // Configure fake LLM provider
    await api("/settings", {
      provider: {
        provider: "custom",
        model: "saydone-fake-e2e",
        baseUrl: llmUrl,
        hasStoredKey: false,
      },
      followActiveTarget: true,
    });

    // Test Keychain / safeStorage roundtrip
    const keyRes = await api("/save-key", { provider: "custom", apiKey: "sk-test-macos-roundtrip-12345" });
    record("keychain_safe_storage", keyRes.ok && keyRes.roundtripMatched ? "PASS" : "FAIL", keyRes);

    // Check permissions snapshot
    const perms = await api("/permissions");
    report.meta.permissions = perms;
    record("macos_permissions_api", perms && typeof perms.hotkeyRegistered === "boolean" ? "PASS" : "FAIL", perms);

    // Capture initial HUD screenshot
    await sleep(600);
    const shotHud = captureScreen("saydone-mac-hud.png");
    if (shotHud) report.screenshots.push(shotHud);

    // Browser Test 1: Navigate in real Chrome with dedicated profile
    const navRes = await api("/dispatch-tool", {
      tool: { id: "t1", tool: "browser_navigate", payload: { url: testUrl } },
    });
    record("chrome_navigate", navRes.status === "executed" ? "PASS" : "FAIL", navRes);

    // Browser Test 2: Read page
    const readRes = await api("/dispatch-tool", {
      tool: { id: "t2", tool: "browser_read_page", payload: {} },
    });
    const readText = JSON.stringify(readRes.output ?? "");
    record("chrome_read_page", readRes.status === "executed" && readText.includes("SayDone macOS Browser Test") ? "PASS" : "FAIL", {
      status: readRes.status,
      excerpt: readText.slice(0, 180),
    });

    // Browser Test 3: Click counter button
    const clickRes = await api("/dispatch-tool", {
      tool: { id: "t3", tool: "browser_click", payload: { target: "#ping-btn" } },
    });
    const readAfterClick = await api("/dispatch-tool", {
      tool: { id: "t3b", tool: "browser_read_page", payload: {} },
    });
    const clickOk = clickRes.status === "executed" && JSON.stringify(readAfterClick.output).includes("Clicks: 1");
    record("chrome_click", clickOk ? "PASS" : "FAIL", { clickStatus: clickRes.status, verified: clickOk });

    // Capture screenshot while Chrome + overlay are active
    const overlaySnap = await api("/overlay");
    report.meta.overlay = overlaySnap;
    const shotBrowser = captureScreen("saydone-mac-chrome-acting.png");
    if (shotBrowser) report.screenshots.push(shotBrowser);

    // Browser Test 4: Type into input & click save
    const typeRes = await api("/dispatch-tool", {
      tool: { id: "t4", tool: "browser_type", payload: { target: "#note-input", text: "Hello from macOS" } },
    });
    const saveClick = await api("/dispatch-tool", {
      tool: { id: "t4b", tool: "browser_click", payload: { target: "#save-btn" } },
    });
    const readAfterType = await api("/dispatch-tool", {
      tool: { id: "t4c", tool: "browser_read_page", payload: {} },
    });
    const typeOk =
      typeRes.status === "executed" &&
      saveClick.status === "executed" &&
      JSON.stringify(readAfterType.output).includes("Saved: Hello from macOS");
    record("chrome_type", typeOk ? "PASS" : "FAIL", { typeStatus: typeRes.status, verified: typeOk });

    // Browser Test 5: Scroll down
    const scrollRes = await api("/dispatch-tool", {
      tool: { id: "t5", tool: "browser_scroll", payload: { direction: "down", amount: 900 } },
    });
    const scrollY = Number(scrollRes?.output?.scrollY ?? 0);
    record("chrome_scroll", scrollRes.status === "executed" && scrollY > 200 ? "PASS" : "FAIL", {
      status: scrollRes.status,
      scrollY,
    });

    // Browser Test 6: Multi-step agent loop (4 tool calls in 1 command)
    const multiRes = await api("/command", { text: "MULTISTEP_CHROME_TEST" });
    const multiOk = String(multiRes?.assistantReply ?? "").includes("Saved: MultiStep macOS OK");
    record("chrome_multistep", multiOk ? "PASS" : "FAIL", {
      state: multiRes?.state,
      reply: multiRes?.assistantReply,
    });

    // Test 7: Stop / Barge-in aborts in-flight turn
    await api("/command-async", { text: "SLOW_BARGE_TEST" });
    await sleep(300);
    const bargeRes = await api("/barge-in", {});
    await sleep(400);
    record("stop_barge_in", bargeRes?.state === "listening" ? "PASS" : "FAIL", {
      state: bargeRes?.state,
      bargeInLatencyMs: bargeRes?.bargeInLatencyMs,
    });

    // Test 8: Confirm gate (pause -> screenshot -> cancel -> pause again -> approve)
    const confirm1 = await api("/command", { text: "CONFIRM_GATE_TEST" });
    const hasConfirm1 = confirm1?.state === "confirm" && Boolean(confirm1?.pendingConfirm?.id);
    await sleep(400);
    const shotConfirm = captureScreen("saydone-mac-confirm.png");
    if (shotConfirm) report.screenshots.push(shotConfirm);

    const cancelRes = hasConfirm1
      ? await api("/resolve-confirm", { id: confirm1.pendingConfirm.id, approved: false })
      : null;
    const cancelOk = String(cancelRes?.assistantReply ?? "").toLowerCase().includes("cancelled");

    const confirm2 = await api("/command", { text: "CONFIRM_GATE_TEST" });
    const hasConfirm2 = confirm2?.state === "confirm" && Boolean(confirm2?.pendingConfirm?.id);
    const approveRes = hasConfirm2
      ? await api("/resolve-confirm", { id: confirm2.pendingConfirm.id, approved: true })
      : null;
    const approveOk = approveRes?.state === "done";
    record("confirm_gate", hasConfirm1 && cancelOk && hasConfirm2 && approveOk ? "PASS" : "FAIL", {
      hasConfirm1,
      cancelOk,
      hasConfirm2,
      approveOk,
    });

    // Test 9: Blocked sensitive surfaces (banking, crypto, 2FA, checkout, password field)
    const blockedUrls = [
      ["banking", "https://www.revolut.com/app"],
      ["crypto", "https://app.uniswap.org"],
      ["2fa", "https://accounts.google.com/signin/v2/challenge/totp"],
      ["checkout", "https://checkout.stripe.com/c/pay/cs_test"],
    ];
    const blockResults = {};
    let allBlocked = true;
    for (const [label, url] of blockedUrls) {
      const r = await api("/dispatch-tool", {
        tool: { id: "blk_" + label, tool: "browser_navigate", payload: { url } },
      });
      blockResults[label] = r.status;
      if (r.status !== "blocked") allBlocked = false;
    }
    const pwdRes = await api("/dispatch-tool", {
      tool: { id: "blk_pwd", tool: "browser_type", payload: { target: "#secret-pass", text: "supersecret" } },
    });
    blockResults.password_field = pwdRes.status;
    if (pwdRes.status !== "blocked") allBlocked = false;
    record("sensitive_surfaces_blocked", allBlocked ? "PASS" : "FAIL", blockResults);

    // Test 10: Overlay & display scale metadata check
    const ov = await api("/overlay");
    const overlayOk = Boolean(ov?.bounds && ov.bounds.width > 0 && Array.isArray(ov.displays) && ov.displays.length > 0);
    record("overlay_display_alignment", overlayOk ? "PASS" : "FAIL", ov);
  } finally {
    try {
      await api("/quit", {});
    } catch {
      child.kill("SIGTERM");
    }
    await sleep(500);
    pageServer.close();
    llmServer.close();
    fs.writeFileSync(path.join(OUT_DIR, "app.log"), appLogs.join(""), "utf8");
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(OUT_DIR, "e2e-report.json"), JSON.stringify(report, null, 2), "utf8");
  }

  const failed = report.tests.filter((t) => t.status !== "PASS");
  console.log(`\nE2E Summary: ${report.tests.length - failed.length}/${report.tests.length} passed`);
  if (failed.length > 0) {
    console.error("Failed tests:", failed.map((f) => f.name));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal E2E error:", err);
  process.exit(1);
});
