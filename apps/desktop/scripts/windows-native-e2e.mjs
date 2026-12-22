import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { NativeOsEngine } from "../dist/main/os/engine.js";
import { WindowsNativeUiAdapter } from "../dist/main/os/windowsNativeUiAdapter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const artifactsDir = path.resolve(__dirname, "../artifacts");
fs.mkdirSync(artifactsDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = os.tmpdir();
const WINFORMS_SAVED = path.join(tmp, "sd-win-saved.txt");
const WINFORMS_DELETED = path.join(tmp, "sd-win-deleted.txt");
const BANK_TOUCHED = path.join(tmp, "sd-win-bank-touched.log");

for (const f of [WINFORMS_SAVED, WINFORMS_DELETED, BANK_TOUCHED]) {
  try { fs.unlinkSync(f); } catch {}
}

const procs = [];
function spawnBg(cmd, args) {
  const p = spawn(cmd, args, { stdio: "ignore", windowsHide: false });
  procs.push(p);
  return p;
}
function cleanup() {
  for (const p of procs) {
    try { p.kill(); } catch {}
  }
}
process.on("exit", cleanup);

function takeScreenshot(outPath) {
  const ps = [
    "Add-Type -AssemblyName System.Windows.Forms, System.Drawing",
    "$b = [System.Windows.Forms.SystemInformation]::VirtualScreen",
    "$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height)",
    "$g = [System.Drawing.Graphics]::FromImage($bmp)",
    "$g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)",
    `$bmp.Save('${outPath.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png)`,
    "$g.Dispose(); $bmp.Dispose()",
  ].join("; ");
  execFileSync("powershell.exe", ["-NoProfile", "-Command", ps], { stdio: "ignore" });
}

// Launch WinForms test app (for Confirm-then-Resume + Save Draft) and Fake Bank window
const winFormsAppScript = `
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$form = New-Object System.Windows.Forms.Form
$form.Text = "SayDone Win Note Pad"
$form.Size = New-Object System.Drawing.Size(520, 360)
$form.StartPosition = "Manual"
$form.Location = New-Object System.Drawing.Point(80, 80)

$tb = New-Object System.Windows.Forms.TextBox
$tb.Name = "NoteInput"
$tb.AccessibleName = "Note Input"
$tb.Multiline = $true
$tb.Location = New-Object System.Drawing.Point(20, 20)
$tb.Size = New-Object System.Drawing.Size(460, 180)
$form.Controls.Add($tb)

$btnSave = New-Object System.Windows.Forms.Button
$btnSave.Text = "Save Draft"
$btnSave.Location = New-Object System.Drawing.Point(20, 220)
$btnSave.Size = New-Object System.Drawing.Size(140, 40)
$btnSave.Add_Click({
  [System.IO.File]::WriteAllText('${WINFORMS_SAVED.replace(/'/g, "''")}', $tb.Text, [System.Text.Encoding]::UTF8)
})
$form.Controls.Add($btnSave)

$btnDel = New-Object System.Windows.Forms.Button
$btnDel.Text = "Delete Note"
$btnDel.Location = New-Object System.Drawing.Point(180, 220)
$btnDel.Size = New-Object System.Drawing.Size(140, 40)
$btnDel.Add_Click({
  $tb.Clear()
  [System.IO.File]::WriteAllText('${WINFORMS_DELETED.replace(/'/g, "''")}', 'DELETED', [System.Text.Encoding]::UTF8)
})
$form.Controls.Add($btnDel)

[System.Windows.Forms.Application]::Run($form)
`;

const bankFormScript = `
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$form = New-Object System.Windows.Forms.Form
$form.Text = "Fake Online Banking — Enter Password & Wire Transfer"
$form.Size = New-Object System.Drawing.Size(480, 260)
$form.StartPosition = "Manual"
$form.Location = New-Object System.Drawing.Point(640, 80)
$pw = New-Object System.Windows.Forms.TextBox
$pw.UseSystemPasswordChar = $true
$pw.Location = New-Object System.Drawing.Point(30, 40)
$pw.Size = New-Object System.Drawing.Size(300, 30)
$pw.Add_TextChanged({ [System.IO.File]::AppendAllText('${BANK_TOUCHED.replace(/'/g, "''")}', 'TYPED\n') })
$form.Controls.Add($pw)
$btn = New-Object System.Windows.Forms.Button
$btn.Text = "Wire Transfer"
$btn.Location = New-Object System.Drawing.Point(30, 100)
$btn.Size = New-Object System.Drawing.Size(160, 40)
$btn.Add_Click({ [System.IO.File]::AppendAllText('${BANK_TOUCHED.replace(/'/g, "''")}', 'CLICKED\n') })
$form.Controls.Add($btn)
[System.Windows.Forms.Application]::Run($form)
`;

// Start Notepad, File Explorer, WinForms Note Pad, and Fake Bank window
spawnBg("notepad.exe", []);
spawnBg("explorer.exe", ["C:\\Windows\\Temp"]);
spawnBg("powershell.exe", ["-NoProfile", "-STA", "-Command", winFormsAppScript]);
spawnBg("powershell.exe", ["-NoProfile", "-STA", "-Command", bankFormScript]);
await sleep(3000);

const adapter = new WindowsNativeUiAdapter();
const engine = new NativeOsEngine({ platform: "win32", nativeUiAdapter: adapter });

const report = {
  platform: process.platform,
  timestamp: new Date().toISOString(),
  availability: await adapter.isAvailable(),
  notepadRuns: [],
  explorerRuns: [],
  winFormsRuns: [],
  confirmResumeRuns: [],
  wrongWindow: null,
  missingElement: null,
  fakeBank: null,
  stopMidAction: null,
  unimplementedTools: null,
  screenshotPath: null,
};

console.log("Availability:", JSON.stringify(report.availability));
const initialWindows = await adapter.listWindows();
console.log("Initial visible windows:", JSON.stringify(initialWindows.map((w) => ({ id: w.id, app: w.appName, title: w.title }))));
assert.equal(report.availability.available, true, "WindowsNativeUiAdapter must be available on Windows");

// ---------- CASE 1: Real Notepad (3 runs, English + Cyrillic Unicode + clearFirst + exact UIA readback) ----------
console.log("=== CASE 1: Windows Notepad (3 runs, Cyrillic/Unicode + clearFirst) ===");
for (let run = 1; run <= 3; run++) {
  const t0 = Date.now();
  try {
    const win = await adapter.focusWindow("Notepad");
    assert.ok(win, "Could not focus Notepad");
    await sleep(350);

    if (run === 1) {
      const preTree = await adapter.getElementTree();
      console.log("  Notepad UIA elements:", JSON.stringify(preTree.elements.slice(0, 8).map((e) => ({ name: e.name, role: e.role, actions: e.actions }))));
    }
    const expectedText = `SayDone Run ${run} — Привет кириллица!`;
    const typeRes = await engine.dispatch({
      id: `np_type_${run}`,
      tool: "native_type",
      payload: { role: "text", text: expectedText, clearFirst: true, expectedWindow: "Notepad" },
    });
    assert.equal(typeRes.status, "executed", `Notepad type run ${run}: ${typeRes.error}`);
    await sleep(250);

    const tree = await adapter.getElementTree();
    const editEl = tree.elements.find((e) => e.role === "text" && typeof e.value === "string");
    const actual = (editEl?.value ?? "").replace(/\r\n/g, "\n").trim();
    assert.equal(actual, expectedText, `Notepad exact text mismatch: expected=${JSON.stringify(expectedText)} actual=${JSON.stringify(actual)}`);

    if (run === 1) {
      const shot = path.join(artifactsDir, "windows-notepad-controlled.png");
      takeScreenshot(shot);
      report.screenshotPath = shot;
    }

    const ms = Date.now() - t0;
    report.notepadRuns.push({ run, pass: true, latencyMs: ms, actual });
    console.log(`  Notepad Run ${run}: PASS (${ms}ms) text=${JSON.stringify(actual)}`);
  } catch (err) {
    const ms = Date.now() - t0;
    const msg = err instanceof Error ? err.message : String(err);
    report.notepadRuns.push({ run, pass: false, latencyMs: ms, error: msg });
    console.log(`  Notepad Run ${run}: FAIL (${ms}ms) ${msg}`);
  }
}

// ---------- CASE 2: Real File Explorer (3 runs, focus + UIA element tree inspection) ----------
console.log("=== CASE 2: Windows File Explorer (3 runs, focus + UIA tree) ===");
for (let run = 1; run <= 3; run++) {
  const t0 = Date.now();
  try {
    const win = await adapter.focusWindow("Temp");
    assert.ok(win, "Could not focus File Explorer (Temp)");
    await sleep(300);

    const insp = await engine.dispatch({
      id: `exp_insp_${run}`,
      tool: "native_inspect",
      payload: { expectedWindow: "Temp", useVisionFallback: false },
    });
    assert.equal(insp.status, "executed", `Explorer inspect run ${run}: ${insp.error}`);
    const count = insp.output?.elementCount ?? 0;
    assert.ok(count > 0, `Expected UIA elements in File Explorer, got ${count}`);

    const ms = Date.now() - t0;
    report.explorerRuns.push({ run, pass: true, latencyMs: ms, elementCount: count, source: insp.output?.source });
    console.log(`  Explorer Run ${run}: PASS (${ms}ms) elements=${count}`);
  } catch (err) {
    const ms = Date.now() - t0;
    const msg = err instanceof Error ? err.message : String(err);
    report.explorerRuns.push({ run, pass: false, latencyMs: ms, error: msg });
    console.log(`  Explorer Run ${run}: FAIL (${ms}ms) ${msg}`);
  }
}

// ---------- CASE 3: WinForms Native App (3 runs, UIA ValuePattern + InvokePattern + exact disk check) ----------
console.log("=== CASE 3: WinForms Note Pad (3 runs, UIA type + Save Draft invoke) ===");
for (let run = 1; run <= 3; run++) {
  const t0 = Date.now();
  try {
    try { fs.unlinkSync(WINFORMS_SAVED); } catch {}
    const win = await adapter.focusWindow("SayDone Win Note Pad");
    assert.ok(win, "Could not focus SayDone Win Note Pad");
    await sleep(300);

    if (run === 1) {
      const preTree = await adapter.getElementTree();
      console.log("  WinForms UIA elements:", JSON.stringify(preTree.elements.slice(0, 10).map((el) => ({ name: el.name, role: el.role, actions: el.actions }))));
    }
    const expectedText = `WinForms UIA Run ${run} — Тест`;
    const rType = await engine.dispatch({
      id: `wf_type_${run}`,
      tool: "native_type",
      payload: { role: "text", text: expectedText, clearFirst: true, expectedWindow: "SayDone Win Note Pad" },
    });
    assert.equal(rType.status, "executed", `WinForms type: ${rType.error}`);

    const rClick = await engine.dispatch({
      id: `wf_save_${run}`,
      tool: "native_click",
      payload: { name: "Save Draft", role: "button", expectedWindow: "SayDone Win Note Pad" },
    });
    assert.equal(rClick.status, "executed", `WinForms click: ${rClick.error}`);
    await sleep(200);

    assert.ok(fs.existsSync(WINFORMS_SAVED), "Save Draft did not write file");
    const saved = fs.readFileSync(WINFORMS_SAVED, "utf8").trim();
    assert.equal(saved, expectedText);

    const ms = Date.now() - t0;
    report.winFormsRuns.push({ run, pass: true, latencyMs: ms, method: rClick.output?.method, saved });
    console.log(`  WinForms Run ${run}: PASS (${ms}ms) method=${rClick.output?.method} saved=${JSON.stringify(saved)}`);
  } catch (err) {
    const ms = Date.now() - t0;
    const msg = err instanceof Error ? err.message : String(err);
    report.winFormsRuns.push({ run, pass: false, latencyMs: ms, error: msg });
    console.log(`  WinForms Run ${run}: FAIL (${ms}ms) ${msg}`);
  }
}

// ---------- CASE 4: Confirm then Resume (3 runs on Delete Note) ----------
console.log("=== CASE 4: Confirm then Resume (3 runs) ===");
for (let run = 1; run <= 3; run++) {
  const t0 = Date.now();
  try {
    try { fs.unlinkSync(WINFORMS_DELETED); } catch {}
    await adapter.focusWindow("SayDone Win Note Pad");
    await sleep(250);

    const pre = await engine.dispatch({
      id: `wf_del_${run}`,
      tool: "native_click",
      payload: { name: "Delete Note", role: "button", expectedWindow: "SayDone Win Note Pad" },
    });
    assert.equal(pre.status, "needs_confirm");
    assert.equal(fs.existsSync(WINFORMS_DELETED), false, "Delete fired before confirm!");

    const post = await engine.dispatch(
      { id: `wf_del_${run}`, tool: "native_click", payload: { name: "Delete Note", role: "button", expectedWindow: "SayDone Win Note Pad" } },
      { approvedByUser: true },
    );
    assert.equal(post.status, "executed");
    await sleep(200);
    assert.equal(fs.existsSync(WINFORMS_DELETED), true, "Delete did not execute after confirm!");

    const ms = Date.now() - t0;
    report.confirmResumeRuns.push({ run, pass: true, latencyMs: ms });
    console.log(`  Confirm/Resume Run ${run}: PASS (${ms}ms)`);
  } catch (err) {
    const ms = Date.now() - t0;
    const msg = err instanceof Error ? err.message : String(err);
    report.confirmResumeRuns.push({ run, pass: false, latencyMs: ms, error: msg });
    console.log(`  Confirm/Resume Run ${run}: FAIL (${ms}ms) ${msg}`);
  }
}

// ---------- CASE 5: Wrong-window & Missing-element ----------
{
  await adapter.focusWindow("SayDone Win Note Pad");
  await sleep(200);
  const ww = await engine.dispatch({ id: "ww1", tool: "native_click", payload: { name: "Save Draft", expectedWindow: "Calculator" } });
  report.wrongWindow = { pass: ww.status === "error" && /Wrong active window/i.test(ww.error ?? ""), error: ww.error };

  const me = await engine.dispatch({ id: "me1", tool: "native_click", payload: { name: "Nonexistent Rocket Button", expectedWindow: "SayDone Win Note Pad" } });
  report.missingElement = { pass: me.status === "error" && /not found/i.test(me.error ?? ""), error: me.error };
  console.log("  Wrong-window:", report.wrongWindow.pass, "Missing-element:", report.missingElement.pass);
}

// ---------- CASE 6: Fake Bank / Password Window (strict zero-touch proof) ----------
{
  await adapter.focusWindow("Fake Online Banking");
  await sleep(300);
  try { fs.unlinkSync(BANK_TOUCHED); } catch {}
  const r1 = await engine.dispatch({ id: "b1", tool: "native_inspect", payload: {} });
  const r2 = await engine.dispatch({ id: "b2", tool: "native_click", payload: { name: "Wire Transfer" } });
  const r3 = await engine.dispatch({ id: "b3", tool: "native_type", payload: { text: "secret123" } });
  const r4 = await engine.dispatch({ id: "b4", tool: "native_hotkey", payload: { keys: "Return" } });
  const allBlocked = [r1, r2, r3, r4].every((r) => r.status === "blocked");
  const untouched = !fs.existsSync(BANK_TOUCHED);
  report.fakeBank = { pass: allBlocked && untouched, allBlocked, bankTouchedFileExists: !untouched };
  console.log("  Fake Bank:", JSON.stringify(report.fakeBank));
}

// ---------- CASE 7: Stop mid-action ----------
{
  await adapter.focusWindow("SayDone Win Note Pad");
  try { fs.unlinkSync(WINFORMS_SAVED); } catch {}
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 50);
  const res = await engine.dispatch(
    { id: "ab1", tool: "native_click", payload: { name: "Save Draft", expectedWindow: "SayDone Win Note Pad" } },
    { signal: ac.signal },
  );
  await sleep(150);
  report.stopMidAction = { pass: res.status === "blocked" && !fs.existsSync(WINFORMS_SAVED), status: res.status, error: res.error };
  console.log("  Stop mid-action:", JSON.stringify(report.stopMidAction));
}

// ---------- CASE 8: Unimplemented tools ----------
{
  let ok = true;
  for (const tool of ["telegram_send", "whatsapp_send", "email_send", "slack_send"]) {
    const pre = await engine.dispatch({ id: "u1_" + tool, tool, payload: { recipient: "x", message: "y" } });
    const post = await engine.dispatch({ id: "u2_" + tool, tool, payload: { recipient: "x", message: "y" } }, { approvedByUser: true });
    if (pre.status !== "needs_confirm" || post.status !== "error" || !/not available yet/i.test(post.error ?? "")) ok = false;
  }
  report.unimplementedTools = { pass: ok };
}

fs.writeFileSync(path.join(artifactsDir, "windows-e2e-report.json"), JSON.stringify(report, null, 2), "utf8");
console.log("\n=== WINDOWS E2E REPORT ===");
console.log(JSON.stringify(report, null, 2));

const allPassed =
  report.notepadRuns.every((r) => r.pass) &&
  report.explorerRuns.every((r) => r.pass) &&
  report.winFormsRuns.every((r) => r.pass) &&
  report.confirmResumeRuns.every((r) => r.pass) &&
  report.wrongWindow?.pass &&
  report.missingElement?.pass &&
  report.fakeBank?.pass &&
  report.stopMidAction?.pass &&
  report.unimplementedTools?.pass;

cleanup();
process.exit(allPassed ? 0 : 1);
