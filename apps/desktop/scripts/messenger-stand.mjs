// Messenger stand: finds people and sends in a pretend messenger, with the real engine, mouse and keyboard.
// Linux, X11. Run it inside its own D-Bus session:  dbus-run-session -- node scripts/messenger-stand.mjs
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NativeOsEngine } from "../dist/main/os/engine.js";
import { LinuxNativeUiAdapter } from "../dist/main/os/linuxNativeUiAdapter.js";
import { LocalMemoryStore } from "../dist/main/memory/localMemory.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const port = 19441;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const data = fs.mkdtempSync(path.join(os.homedir(), "saydone-stand-"));
const started = [
  spawn("/usr/libexec/at-spi-bus-launcher", ["--launch-immediately"], { stdio: "ignore" }),
  spawn(path.join(here, "../node_modules/.bin/electron"), [path.join(here, "stand/window.cjs"), "--no-sandbox", "--force-renderer-accessibility"], {
    stdio: "ignore", detached: true, env: { ...process.env, STAND_DATA: path.join(data, "app"), STAND_PORT: String(port), STAND_PAGE: "messenger.html", ACCESSIBILITY_ENABLED: "1" },
  }),
];
const stop = () => { try { process.kill(-started[1].pid); } catch {} started[0].kill(); fs.rmSync(data, { recursive: true, force: true }); };
const state = async () => (await fetch(`http://127.0.0.1:${port}/state`)).json();
const picture = path.join(data, "герой.png");
fs.writeFileSync(picture, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));

execFileSync("xclip", ["-selection", "clipboard"], { input: "моё", stdio: ["pipe", "ignore", "ignore"] });
const people = new LocalMemoryStore(path.join(data, "memory.json"));
const engine = new NativeOsEngine({
  platform: "linux",
  nativeUiAdapter: new LinuxNativeUiAdapter({ display: process.env.DISPLAY }),
  people: { find: (w, a) => people.findPerson(w, a), remember: (w, a, c) => people.rememberPerson(w, a, c) },
});
const app = "Telegram";
// expect: a chat = sent there after a yes; "ask" = nothing sent and the answer names what it found; "refuse" = nothing sent.
const tasks = [
  ["mum", { who: "мама", app, text: "С днём рождения, мамочка! Обнимаю 🎂" }, "Мама ❤️"],
  ["mum again, no app", { who: "Мама", text: "Позвоню вечером" }, "Мама ❤️"],
  ["picture with words", { who: "Любимая", app, text: "Это будет наш новый герой", files: [picture] }, "Любимая"],
  ["two lines", { who: "Tante Helga", app, text: "Liebe Helga,\nalles Gute!" }, "Tante Helga"],
  ["two Andreys", { who: "Андрей", app, text: "Привет" }, "ask"],
  ["similar only", { who: "Олена", app, text: "Привіт" }, "ask"],
  ["Olena chosen", { who: "Олена", app, chat: "Олена Коваль", text: "Привіт, Олено!" }, "Олена Коваль"],
  ["nobody", { who: "Дедушка", app, text: "Привет" }, "refuse"],
  ["unfinished draft", { who: "Сергій", app, text: "Привіт" }, "refuse"],
  ["no such file", { who: "Mum", app, files: ["~/nothing.png"] }, "refuse"],
];
let good = 0;
try {
  for (let i = 0; ; i++) { try { await state(); break; } catch { if (i > 40) throw new Error("window did not start"); await wait(250); } }
  await wait(1200);
  const only = process.argv[2];
  const run = tasks.filter(([n]) => !only || n.includes(only));
  for (const [name, payload, want] of run) {
    const t = Date.now();
    const before = (await state()).sent.length;
    let res = await engine.dispatch({ id: name, tool: "message_send", payload });
    const asked = res.status === "needs_confirm";
    const early = (await state()).sent.length !== before;
    if (asked) res = await engine.dispatch({ id: name, tool: "message_send", payload: res.proposedAction.payload }, { approvedByUser: true });
    const now = (await state()).sent.slice(before);
    const right = now.length === 1 && now[0].chat === want && now[0].text === (payload.text ?? "") && now[0].files.length === (payload.files?.length ?? 0);
    const ok = !early && (want === "ask" || want === "refuse" ? !now.length && res.status !== "executed" && (want === "refuse" || /Ask the user/.test(res.error)) : asked && right && res.output?.verified);
    good += ok ? 1 : 0;
    console.log(ok ? "ok  " : "FAIL", name, `${Date.now() - t} ms`, ok && want !== "ask" ? "" : JSON.stringify({ now, status: res.status, say: res.error ?? res.output?.outcome }).slice(0, 420));
  }
  const kept = execFileSync("xclip", ["-o", "-selection", "clipboard"], { timeout: 3000 }).toString();
  console.log(kept === "моё" ? "ok   the user's clipboard is back" : `FAIL clipboard: ${kept}`);
  console.log(`${good}/${run.length}`);
} finally { stop(); }
process.exit(0);
