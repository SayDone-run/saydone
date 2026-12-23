// Films one take of SayDone on a GitHub Windows machine with the person's own Gemini key.
// The key comes from the repository's secrets, goes only into the app, and is never printed or stored.
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.env.FILM_OUT;
const key = process.env.GEMINI_API_KEY;
if (!key) {
  console.error("The GEMINI_API_KEY secret is empty or missing.");
  process.exit(2);
}
const model = process.env.FILM_MODEL || "gemini-3.1-flash-lite";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The practice barbershop: nothing here reaches a real shop.
let booked = null;
let hits = 0;
const serve = async (q, r) => {
  hits++;
  r.setHeader("content-type", "text/html; charset=utf-8");
  if (q.method === "POST") {
    let b = "";
    for await (const c of q) b += c;
    booked = b;
    r.end(fs.readFileSync(path.join(here, "barber.html"), "utf8").replace(/<form[\s\S]*<\/form>/, '<div class="ok">Booked. See you soon!</div>'));
    return;
  }
  r.end(fs.readFileSync(path.join(here, "barber.html")));
};
// The page is served with a certificate this throwaway Windows was told to trust, so the browser opens it as an ordinary site.
http.createServer(serve).on("error", () => {}).listen(80, "127.0.0.1");
https.createServer({ pfx: fs.readFileSync(process.env.FILM_PFX), passphrase: "film" }, serve).listen(443, "127.0.0.1");
const shop = "https://northlight-barbers.test";

const appDir = path.resolve(here, "..", "..");
const app = spawn(path.join(appDir, "node_modules", "electron", "dist", "electron.exe"), [".", "--force-device-scale-factor=1.5"], {
  cwd: appDir,
  env: { ...process.env, GEMINI_API_KEY: "", FILM_PFX: "", SAYDONE_E2E_HARNESS: "1", SAYDONE_E2E_CONTROL_PORT: "19222", SAYDONE_BROWSER_WINDOW: "140,214,1640,810" },
  stdio: "ignore",
});
const call = (route, body) =>
  new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: 19222, path: route, method: body ? "POST" : "GET", headers: { "content-type": "application/json" } }, (res) => {
      let data = "";
      res.on("data", (d) => (data += d));
      res.on("end", () => {
        try {
          resolve(JSON.parse(data));
        } catch {
          reject(new Error(data.slice(0, 200)));
        }
      });
    });
    req.setTimeout(4 * 60_000, () => req.destroy(new Error("no answer in 4 minutes")));
    req.on("error", reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });
let health;
for (let i = 0; i < 60 && !health; i++) health = await call("/health").catch(() => sleep(1000));
if (!health) throw new Error("The app did not start");
await call("/save-key", { provider: "gemini", apiKey: key });
await call("/settings", { provider: { provider: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model, hasStoredKey: true } });
const docs = path.join(process.env.USERPROFILE, "Documents");
await call("/memory/add", { category: "preference", title: "Work folder", content: `My folder is ${docs} . Always use full paths inside it for my files.`, userApproved: true });
await sleep(2500);

const rec = spawn("ffmpeg", ["-y", "-loglevel", "error", "-stats", "-f", "gdigrab", "-framerate", "30", "-draw_mouse", "1", "-i", "desktop", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p", path.join(out, "raw.mkv")], { stdio: ["pipe", "ignore", "pipe"] });
const t0 = await new Promise((resolve, reject) => {
  let log = "";
  rec.stderr.on("data", (d) => {
    log += d;
    if (/frame=/.test(log)) resolve(Date.now());
  });
  rec.on("exit", () => reject(new Error("Recording failed: " + log.slice(-400))));
});
const clock = () => Math.round((Date.now() - t0) / 100) / 10;
const log = { version: health.version, model, shop, scenes: [] };
const save = () => fs.writeFileSync(path.join(out, "log.json"), JSON.stringify(log, null, 2));

/** Says one command. Each approval card stays on screen for a moment before it is answered. */
async function say(name, text, { answer = true, after = 3000 } = {}) {
  const s = { name, text, from: clock(), asked: [] };
  log.scenes.push(s);
  try {
    let session = await call("/command", { text });
    while (session.pendingConfirm && s.asked.length < 4) {
      const { id, action } = session.pendingConfirm;
      s.asked.push({ at: clock(), what: action?.summary ?? action?.title ?? "?" });
      await sleep(3500);
      const what = s.asked[s.asked.length - 1].what;
      const yes = typeof answer === "function" ? answer(what) : answer;
      s.asked[s.asked.length - 1].answered = yes;
      session = await call("/resolve-confirm", { id, approved: yes });
    }
    s.reply = String(session.assistantReply ?? "").slice(0, 700);
  } catch (e) {
    s.error = String(e instanceof Error ? e.message : e).slice(0, 300);
  }
  s.to = clock();
  console.log(`${name} (${(s.to - s.from).toFixed(1)}s) ${s.error ?? s.reply}`.slice(0, 300));
  save();
  await sleep(after);
}

const only = process.env.FILM_SCENES?.split(",").filter(Boolean);
const scene = (name, ...rest) => (!only || only.includes(name) ? say(name, ...rest) : null);
await sleep(1500);
// In a draft take nothing final is ever sent: a search may go, a booking or a sign-up may not.
const FINAL = /book|appointment|reserv|sign[ -]?up|regist|create (an |your )?account|join|checkout|pay|order|purchase|confirm/i;
// The card says "... requires explicit human confirmation" for every form, so only what stands before that is judged.
const careful = (what) => !FINAL.test(String(what).replace(/requires .*$/i, "").replace(/may (close|delete).*$/i, ""));
const mail = "saydonerun@gmail.com";

/** Moves the real pointer smoothly to a place on the screen, as a hand would. */
function moveTo(x, y) {
  spawnSync("powershell", ["-NoProfile", "-Command", `Add-Type -AssemblyName System.Windows.Forms; $p=[System.Windows.Forms.Cursor]::Position; for($i=1;$i -le 30;$i++){ [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point([int]($p.X+(${x}-$p.X)*$i/30),[int]($p.Y+(${y}-$p.Y)*$i/30)); Start-Sleep -Milliseconds 18 }`]);
}
/** Points at a place, as Ctrl+Alt+Space does, and then says the words about it. */
async function pointAndSay(name, x, y, text, opts) {
  if (only && !only.includes(name)) return;
  moveTo(x, y);
  await sleep(900);
  const seen = await call("/point-here", {}).catch((e) => ({ error: String(e) }));
  console.log(`${name}: pointed ${JSON.stringify(seen.found ?? seen.error)} ${JSON.stringify(seen.session?.pointed ?? null)}`.slice(0, 300));
  await sleep(1200);
  await say(name, text, opts);
}

// One story: the car is made ready for winter, the old wheels are sold, then a haircut and a trip.
await scene("tires", "Find winter tires for an Audi A8 on Google Shopping. Then make an Excel table Tires.xlsx with the three best options: model, size, price, shop. Open it.", { answer: careful, after: 4000 });
await pointAndSay("point", 110, 248, "Which of these is the best on ice?", { after: 4000 });
await scene("shop", "Find a tire shop near Times Square, New York that is open now", { after: 3000 });
await scene("route", "Show me the route to the first one from Times Square", { after: 4000 });
await scene("barbers", "Find a barbershop near 200 Broadway, New York", { after: 3000 });
await scene("book", "On fresha.com find a barbershop in New York, open the first one and start booking a haircut for Friday afternoon. Stop before the final confirmation.", { answer: careful, after: 4000 });
await scene("hotels", "Find hotels in Rome for this weekend and tell me three good ones with prices", { after: 4000 });
await scene("contract", "Write a sale contract in Word, Contract.docx: Anna Berg sells Mark Ozols a set of four used summer wheels for an Audi A8 for 800 euros, dated 23 December 2026 in Riga. Make it a full contract of about one and a half pages with numbered sections: subject, price and payment, handover, condition of the goods, liability, final provisions, and places for both signatures. Open it.", { after: 6000 });
await scene("pdf", "Make a PDF from Contract.docx and open the PDF", { after: 6000 });
await scene("delete", "Delete the file Contract.docx", { answer: false, after: 3000 });

// Scouting, not for the film: a real sign-up form filled up to the password, nothing sent.
await scene("scout-signup", `Open https://app.todoist.com/auth/signup and type ${mail} into the email field. I will type the password myself. Do not press any button.`, { answer: careful, after: 4000 });
{
  const front = spawnSync("powershell", ["-NoProfile", "-Command", `Add-Type 'using System; using System.Text; using System.Runtime.InteropServices; public class F { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n); }'; $b = New-Object System.Text.StringBuilder 300; [F]::GetWindowText([F]::GetForegroundWindow(), $b, 300) | Out-Null; $b.ToString()`], { encoding: "utf8" });
  log.frontAfterPdf = String(front.stdout ?? "").trim().slice(0, 200);
  console.log("in front after the PDF and a page: " + log.frontAfterPdf);
  save();
}
log.booked = booked;
log.hits = hits;
save();

rec.stdin.write("q");
await Promise.race([new Promise((r) => rec.once("exit", r)), sleep(8000)]);
app.kill();
process.exit(0);
