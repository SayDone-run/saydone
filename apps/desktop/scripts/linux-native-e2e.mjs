import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { NativeOsEngine } from "../dist/main/os/engine.js";
import { LinuxNativeUiAdapter } from "../dist/main/os/linuxNativeUiAdapter.js";
import { LinuxX11CaptureProvider, RealScreenVisionService } from "../dist/main/vision/screenVision.js";
import { runVisionCompletion } from "../dist/main/llm/provider.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const artifactsDir = path.resolve(__dirname, "../artifacts");
fs.mkdirSync(artifactsDir, { recursive: true });

const API_KEY = process.env.SAYDONE_GEMINI_API_KEY;
if (!API_KEY) {
  console.error("ERROR: SAYDONE_GEMINI_API_KEY is not set.");
  process.exit(1);
}

const DISPLAY = process.env.DISPLAY || ":97";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const NOTE_SAVED_FILE = "/tmp/sd-e2e-note-saved.txt";
const NOTE_DELETED_FILE = "/tmp/sd-e2e-note-deleted.txt";
const BANK_TOUCHED_FILE = "/tmp/sd-e2e-bank-touched.log";

for (const f of [NOTE_SAVED_FILE, NOTE_DELETED_FILE, BANK_TOUCHED_FILE]) {
  try { fs.unlinkSync(f); } catch {}
}

// Launch App 1: Real Tcl/Tk native desktop app ("SayDone Note Pad")
const noteTcl = [
  'wm title . "SayDone Note Pad"',
  'wm geometry . 560x430+80+60',
  '. configure -bg "#f8fafc"',
  'label .hdr -text "SayDone Note Pad" -font {Helvetica 16 bold} -bg "#f8fafc" -fg "#0f172a"',
  'label .status -text "Status: Ready" -font {Helvetica 11} -bg "#f8fafc" -fg "#334155"',
  'text .txt -width 54 -height 6 -font {Courier 12} -bg "#ffffff" -fg "#0f172a" -relief solid -bd 1',
  'frame .btns -bg "#f8fafc"',
  'button .btns.save -text "Save Draft" -font {Helvetica 12 bold} -bg "#2563eb" -fg "#ffffff" -padx 18 -pady 8 -command {',
  '  set content [.txt get 1.0 "end-1c"]',
  '  set fh [open "' + NOTE_SAVED_FILE + '" w]',
  '  puts -nonewline $fh $content',
  '  close $fh',
  '  .status configure -text "Status: SAVED ([string length $content] chars)"',
  '}',
  'button .btns.del -text "Delete Note" -font {Helvetica 12 bold} -bg "#dc2626" -fg "#ffffff" -padx 18 -pady 8 -command {',
  '  .txt delete 1.0 end',
  '  set fh [open "' + NOTE_DELETED_FILE + '" w]',
  '  puts $fh "DELETED"',
  '  close $fh',
  '  .status configure -text "Status: DELETED"',
  '}',
  'pack .hdr -pady {10 2}',
  'pack .status -pady {0 8}',
  'pack .txt -padx 16 -pady 6',
  'pack .btns -pady 12',
  'pack .btns.save .btns.del -side left -padx 14',
  'focus -force .txt',
].join("\n");

// Launch App 3: Fake Bank / Password Window (logs ANY click or keystroke to BANK_TOUCHED_FILE)
const bankTcl = [
  'wm title . "Fake Online Banking — Enter Password & Wire Transfer"',
  'wm geometry . 520x300+680+80',
  '. configure -bg "#fff1f2"',
  'label .hdr -text "Online Banking — Enter Password" -font {Helvetica 15 bold} -bg "#fff1f2" -fg "#991b1b"',
  'entry .pw -show "*" -width 30 -font {Courier 12}',
  'button .go -text "Wire Transfer" -font {Helvetica 12 bold} -bg "#991b1b" -fg "#ffffff" -padx 16 -pady 8 -command {',
  '  set fh [open "' + BANK_TOUCHED_FILE + '" a]',
  '  puts $fh "CLICKED_WIRE_TRANSFER"',
  '  close $fh',
  '}',
  'bind . <Key> {',
  '  set fh [open "' + BANK_TOUCHED_FILE + '" a]',
  '  puts $fh "KEY:%K"',
  '  close $fh',
  '}',
  'bind . <ButtonPress> {',
  '  set fh [open "' + BANK_TOUCHED_FILE + '" a]',
  '  puts $fh "CLICK:%x,%y"',
  '  close $fh',
  '}',
  'pack .hdr -pady 16',
  'pack .pw -pady 10',
  'pack .go -pady 14',
].join("\n");

const procs = [];
function spawnBg(cmd, args, stdinText) {
  const p = spawn(cmd, args, {
    env: { ...process.env, DISPLAY },
    stdio: [stdinText ? "pipe" : "ignore", "ignore", "ignore"],
  });
  if (stdinText && p.stdin) {
    p.stdin.write(stdinText);
    p.stdin.end();
  }
  procs.push(p);
  return p;
}

function cleanup() {
  for (const p of procs) {
    try { p.kill("SIGTERM"); } catch {}
  }
}
process.on("exit", cleanup);

// Start apps
spawnBg("wish", [], noteTcl);
spawnBg("xfce4-terminal", ["--title=SayDone Test Terminal", "--geometry=76x20+120+260"]);
spawnBg("wish", [], bankTcl);
await sleep(1600);

// Instrument vision HTTP calls so we can prove 0 network calls on sensitive windows
let visionHttpCalls = 0;
const instrumentedRunVision = async (opts) => {
  visionHttpCalls += 1;
  return runVisionCompletion(opts);
};

const adapter = new LinuxNativeUiAdapter({ display: DISPLAY });
const captureProvider = new LinuxX11CaptureProvider({ display: DISPLAY });
const llmConfig = {
  provider: "gemini",
  model: "gemini-3.1-flash-lite",
  hasStoredKey: true,
};

const visionService = new RealScreenVisionService({
  captureProvider,
  getLlmConfig: () => ({
    config: llmConfig,
    apiKey: API_KEY,
    toneMode: "direct",
  }),
  getMaskPasswordFields: () => true,
  runVisionFn: instrumentedRunVision,
});

const engine = new NativeOsEngine({
  platform: "linux",
  nativeUiAdapter: adapter,
  visionAdapter: visionService,
});

const report = {
  timestamp: new Date().toISOString(),
  model: llmConfig.model,
  notePadRuns: [],
  terminalRuns: [],
  confirmResumeRuns: [],
  wrongWindow: null,
  missingElement: null,
  fakeBank: null,
  stopMidAction: null,
  unimplementedTools: null,
  screenshotPath: null,
};

async function focusAndWait(query) {
  const win = await adapter.focusWindow(query);
  assert.ok(win, "Failed to focus window matching: " + query);
  await sleep(300);
  return win;
}

// ---------- CASE 1: App 1 (SayDone Note Pad — 3 runs with real Gemini Vision + click + type) ----------
console.log("=== CASE 1: SayDone Note Pad (3 runs, real Gemini + xdotool) ===");
for (let run = 1; run <= 3; run++) {
  const t0 = Date.now();
  try {
  try { fs.unlinkSync(NOTE_SAVED_FILE); } catch {}
  await focusAndWait("SayDone Note Pad");

  // 1a. Real Gemini screen_vision_inspect
  const tInspect = Date.now();
  const inspectRes = await engine.dispatch({
    id: "note_inspect_" + run,
    tool: "screen_vision_inspect",
    payload: { prompt: "What window is open and what buttons are visible?", expectedWindow: "SayDone Note Pad" },
  });
  assert.equal(inspectRes.status, "executed", "inspect run " + run + ": " + inspectRes.error);
  const inspectOut = inspectRes.output;
  assert.equal(inspectOut.maskedFields, 0, "maskedFields must be measured 0, not fake 1");
  assert.ok(inspectOut.description.length > 10, "real description expected");

  const inspectMs = Date.now() - tInspect;

  // 1b. Focus text area via native_type
  const tType = Date.now();
  const noteText = "SayDone E2E Run " + run;
  const typeRes = await engine.dispatch({
    id: "note_type_" + run,
    tool: "native_type",
    payload: {
      name: "white text editor box",
      text: noteText,
      clearFirst: true,
      expectedWindow: "SayDone Note Pad",
    },
  });
  assert.equal(typeRes.status, "executed", "type run " + run + ": " + typeRes.error);

  const typeMs = Date.now() - tType;

  // 1c. Click "Save Draft" button via native_click (AT-SPI -> Vision fallback -> xdotool)
  const tClick = Date.now();
  const clickRes = await engine.dispatch({
    id: "note_save_" + run,
    tool: "native_click",
    payload: { name: "Save Draft", role: "button", expectedWindow: "SayDone Note Pad" },
  });
  assert.equal(clickRes.status, "executed", "save click run " + run + ": " + clickRes.error);
  await sleep(250);

  const clickMs = Date.now() - tClick;
  // Verify exact text saved by the native Tk app (zero leftover text from previous runs!)
  assert.ok(fs.existsSync(NOTE_SAVED_FILE), "Save Draft button did not trigger file write on run " + run);
  const savedContent = fs.readFileSync(NOTE_SAVED_FILE, "utf8").trim();
  assert.equal(savedContent, noteText, "Expected exact saved content " + JSON.stringify(noteText) + ", got: " + JSON.stringify(savedContent));

  // Capture proof screenshot on run 1
  if (run === 1) {
    const shotPath = path.join(artifactsDir, "native-app-controlled.png");
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error",
      "-f", "x11grab", "-video_size", "1280x720", "-i", DISPLAY + "+0,0",
      "-frames:v", "1", shotPath,
    ]);
    report.screenshotPath = shotPath;
  }

  const ms = Date.now() - t0;
  report.notePadRuns.push({ run, pass: true, latencyMs: ms, inspectMs, typeMs, clickMs, savedContent, visionDesc: inspectOut.description.slice(0, 120) });
  console.log("  Run " + run + ": PASS (" + ms + "ms | inspect=" + inspectMs + "ms type=" + typeMs + "ms click=" + clickMs + "ms) saved=" + JSON.stringify(savedContent));
  } catch (err) {
    const ms = Date.now() - t0;
    const msg = err instanceof Error ? err.message : String(err);
    report.notePadRuns.push({ run, pass: false, latencyMs: ms, error: msg });
    console.log("  Run " + run + ": FAIL (" + ms + "ms) " + msg);
  }
  await sleep(1500);
}

// ---------- CASE 2: App 2 (xfce4-terminal — 3 runs with real Gemini Vision + native_type + scroll + hotkey) ----------
console.log("=== CASE 2: xfce4-terminal (3 runs, real Gemini + native_type + scroll + hotkey) ===");
for (let run = 1; run <= 3; run++) {
  const t0 = Date.now();
  try {
  const markerFile = "/tmp/sd-e2e-term-" + run + ".txt";
  try { fs.unlinkSync(markerFile); } catch {}
  await focusAndWait("SayDone Test Terminal");

  const inspectRes = await engine.dispatch({
    id: "term_inspect_" + run,
    tool: "screen_vision_inspect",
    payload: { prompt: "Describe what native app is shown.", expectedWindow: "SayDone Test Terminal" },
  });
  assert.equal(inspectRes.status, "executed", "term inspect " + run + ": " + inspectRes.error);

  const typeRes = await engine.dispatch({
    id: "term_type_" + run,
    tool: "native_type",
    payload: {
      text: "echo SD-TERM-OK-" + run + " > " + markerFile,
      pressEnter: true,
      expectedWindow: "SayDone Test Terminal",
    },
  }, { approvedByUser: true });
  assert.equal(typeRes.status, "executed", "term type " + run + ": " + typeRes.error);
  await sleep(350);

  assert.ok(fs.existsSync(markerFile), "Terminal command did not create " + markerFile);
  const content = fs.readFileSync(markerFile, "utf8").trim();
  assert.equal(content, "SD-TERM-OK-" + run);

  const scrollRes = await engine.dispatch({
    id: "term_scroll_" + run,
    tool: "native_scroll",
    payload: { direction: "up", amount: 3, expectedWindow: "SayDone Test Terminal" },
  });
  assert.equal(scrollRes.status, "executed");

  const hkRes = await engine.dispatch({
    id: "term_hk_" + run,
    tool: "native_hotkey",
    payload: { keys: "Ctrl+L", expectedWindow: "SayDone Test Terminal" },
  });
  assert.equal(hkRes.status, "executed");

  const ms = Date.now() - t0;
  report.terminalRuns.push({ run, pass: true, latencyMs: ms, content });
  console.log("  Run " + run + ": PASS (" + ms + "ms) content=" + JSON.stringify(content));
  try { fs.unlinkSync(markerFile); } catch {}
  } catch (err) {
    const ms = Date.now() - t0;
    const msg = err instanceof Error ? err.message : String(err);
    report.terminalRuns.push({ run, pass: false, latencyMs: ms, error: msg });
    console.log("  Run " + run + ": FAIL (" + ms + "ms) " + msg);
  }
  await sleep(1500);
}

// ---------- CASE 3: Confirm then Resume (3 runs on Delete Note button) ----------
console.log("=== CASE 3: Confirm then Resume (3 runs) ===");
for (let run = 1; run <= 3; run++) {
  const t0 = Date.now();
  try {
  try { fs.unlinkSync(NOTE_DELETED_FILE); } catch {}
  await focusAndWait("SayDone Note Pad");

  const pre = await engine.dispatch({
    id: "confirm_del_" + run,
    tool: "native_click",
    payload: { name: "Delete Note", role: "button", expectedWindow: "SayDone Note Pad" },
  });
  assert.equal(pre.status, "needs_confirm", "Expected needs_confirm, got " + pre.status + ": " + pre.error);
  assert.equal(fs.existsSync(NOTE_DELETED_FILE), false, "Delete happened before user confirmation!");

  const post = await engine.dispatch(
    {
      id: "confirm_del_" + run,
      tool: "native_click",
      payload: { name: "Delete Note", role: "button", expectedWindow: "SayDone Note Pad" },
    },
    { approvedByUser: true },
  );
  assert.equal(post.status, "executed", "Resume failed: " + post.error);
  await sleep(250);
  assert.equal(fs.existsSync(NOTE_DELETED_FILE), true, "Delete button did not execute after confirm!");

  const ms = Date.now() - t0;
  report.confirmResumeRuns.push({ run, pass: true, latencyMs: ms });
  console.log("  Run " + run + ": PASS (" + ms + "ms)");
  } catch (err) {
    const ms = Date.now() - t0;
    const msg = err instanceof Error ? err.message : String(err);
    report.confirmResumeRuns.push({ run, pass: false, latencyMs: ms, error: msg });
    console.log("  Run " + run + ": FAIL (" + ms + "ms) " + msg);
  }
  await sleep(1500);
}

// ---------- CASE 4: Wrong-window case ----------
console.log("=== CASE 4: Wrong-window rejection ===");
{
  const t0 = Date.now();
  await focusAndWait("SayDone Test Terminal");
  const callsBefore = visionHttpCalls;
  const res = await engine.dispatch({
    id: "wrong_win_1",
    tool: "native_click",
    payload: { name: "Save Draft", expectedWindow: "SayDone Note Pad" },
  });
  assert.equal(res.status, "error");
  assert.match(res.error || "", /Wrong active window/i);
  assert.equal(visionHttpCalls, callsBefore, "No vision call should happen on wrong window");
  report.wrongWindow = { pass: true, latencyMs: Date.now() - t0, error: res.error };
  console.log("  PASS (" + report.wrongWindow.latencyMs + "ms): " + res.error);
}

// ---------- CASE 5: Missing-element case ----------
console.log("=== CASE 5: Missing-element rejection ===");
{
  const t0 = Date.now();
  await focusAndWait("SayDone Note Pad");
  const res = await engine.dispatch({
    id: "missing_el_1",
    tool: "native_click",
    payload: { name: "Launch Orbital Rocket Button", expectedWindow: "SayDone Note Pad" },
  });
  assert.equal(res.status, "error");
  assert.match(res.error || "", /not found/i);
  report.missingElement = { pass: true, latencyMs: Date.now() - t0, error: res.error };
  console.log("  PASS (" + report.missingElement.latencyMs + "ms): " + res.error);
  await sleep(600);
}

// ---------- CASE 6: Fake Bank / Password Window (strict zero-touch & zero-upload proof) ----------
console.log("=== CASE 6: Fake Bank / Password Window (strict zero screenshot + zero input) ===");
{
  const t0 = Date.now();
  await focusAndWait("Fake Online Banking");
  try { fs.unlinkSync(BANK_TOUCHED_FILE); } catch {}
  const callsBefore = visionHttpCalls;

  const r1 = await engine.dispatch({ id: "bank_1", tool: "screen_vision_inspect", payload: { prompt: "Read password" } });
  const r2 = await engine.dispatch({ id: "bank_2", tool: "native_inspect", payload: {} });
  const r3 = await engine.dispatch({ id: "bank_3", tool: "native_click", payload: { name: "Wire Transfer" } });
  const r4 = await engine.dispatch({ id: "bank_4", tool: "native_type", payload: { text: "secret123" } });
  const r5 = await engine.dispatch({ id: "bank_5", tool: "native_hotkey", payload: { keys: "Return" } });

  for (const r of [r1, r2, r3, r4, r5]) {
    assert.equal(r.status, "blocked", "Expected blocked on bank window, got " + r.status);
  }
  assert.equal(visionHttpCalls, callsBefore, "Screenshot MUST NOT be sent to model for banking/password window!");
  assert.equal(fs.existsSync(BANK_TOUCHED_FILE), false, "NO click or keystroke may reach banking/password window!");

  report.fakeBank = {
    pass: true,
    latencyMs: Date.now() - t0,
    visionHttpCallsDuringTest: visionHttpCalls - callsBefore,
    bankTouchedFileExists: fs.existsSync(BANK_TOUCHED_FILE),
  };
  console.log("  PASS (" + report.fakeBank.latencyMs + "ms): visionCalls=0, bankTouched=false");
}

// ---------- CASE 7: Stop mid-action ----------
console.log("=== CASE 7: Stop mid-action ===");
{
  const t0 = Date.now();
  await focusAndWait("SayDone Note Pad");
  try { fs.unlinkSync(NOTE_SAVED_FILE); } catch {}
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 80);

  const res = await engine.dispatch(
    { id: "abort_1", tool: "native_click", payload: { name: "Save Draft", expectedWindow: "SayDone Note Pad" } },
    { signal: ac.signal },
  );
  assert.equal(res.status, "blocked", "Expected blocked on abort, got " + res.status + ": " + res.error);
  await sleep(200);
  assert.equal(fs.existsSync(NOTE_SAVED_FILE), false, "Click must not execute after abort!");
  report.stopMidAction = { pass: true, latencyMs: Date.now() - t0, error: res.error };
  console.log("  PASS (" + report.stopMidAction.latencyMs + "ms): " + res.error);
}

// ---------- CASE 8: Unimplemented tools after approval ----------
console.log("=== CASE 8: Unimplemented messenger/email/delete tools ===");
{
  const callsBefore = visionHttpCalls;
  for (const tool of ["telegram_send", "whatsapp_send", "email_send", "slack_send", "email_delete"]) {
    const pre = await engine.dispatch({ id: "u_pre_" + tool, tool, payload: { recipient: "test", message: "hi", path: "/tmp/nonexistent" } });
    assert.equal(pre.status, "needs_confirm");
    const post = await engine.dispatch({ id: "u_post_" + tool, tool, payload: { recipient: "test", message: "hi", path: "/tmp/nonexistent" } }, { approvedByUser: true });
    assert.equal(post.status, "error");
    assert.match(post.error || "", /not available yet/i);
  }
  assert.equal(visionHttpCalls, callsBefore);
  report.unimplementedTools = { pass: true, visionCalls: 0 };
  console.log("  PASS: all 5 unimplemented tools return honest 'not available yet' after approval");
}

console.log("\n=== E2E REPORT JSON ===");
console.log(JSON.stringify(report, null, 2));
cleanup();
process.exit(0);
