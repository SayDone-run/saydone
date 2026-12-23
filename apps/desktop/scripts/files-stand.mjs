// Files stand: downloads from and attaches files to a pretend site, with the real engine and a real browser.
// Run after build:main:  node scripts/files-stand.mjs [filter]
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { CdpBrowserEngine } from "../dist/main/browser/cdpEngine.js";
import { NativeOsEngine } from "../dist/main/os/engine.js";

const home = fs.mkdtempSync(path.join(os.homedir(), "saydone-files-"));
const folder = path.join(home, "Downloads");
const mine = (name, data) => { const p = path.join(home, name); fs.writeFileSync(p, data); return p; };
const pdf = mine("Договор 2026.pdf", "%PDF-1.4 договор");
const photo = mine("фото.jpg", Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]));
const video = mine("клип.mp4", crypto.randomBytes(3_000_000));
const big = crypto.randomBytes(12_000_000);
const got = [];

const page = `<!doctype html><meta charset="utf-8"><title>Files</title><body style="font:16px sans-serif">
<a id="pdf" href="/report.pdf">Отчёт PDF</a> <a id="named" href="/get?id=7">Скачать таблицу</a> <a id="big" href="/big.zip">Архив</a>
<a id="other" href="http://127.0.0.1:PORT2/other.pdf">Чужой сайт</a> <a id="exe" href="/setup.exe">Программа</a>
<button id="made" onclick="const a=document.createElement('a');a.href=window.URL.createObjectURL(new Blob(['готово']));a.download='итог.txt';a.click()">Создать файл</button>
<button id="tab" onclick="window.open('/show.pdf')">Показать счёт</button>
<a id="html" href="/page2" onclick="event.preventDefault();location='/get?id=8'">Страница загрузки</a>
<video id="v" src="/film.mp4" width="60" height="40"></video> <button id="nothing">Ничего</button>
<form id="f1"><label>Паспорт или договор <input id="plain" type="file" accept=".pdf"></label></form>
<div><button id="late">Прикрепить фото</button><span id="lateName"></span></div>
<section><div id="drop" style="width:200px;height:60px;border:1px dashed">Перетащите сюда видео</div><ul id="dropped"></ul></section>
<p>-</p><form action="/send"><button id="send" type="submit">Отправить заявку</button></form>
<script>
const post = async (where, f) => { await fetch('/upload?where=' + where + '&name=' + encodeURIComponent(f.name), { method: 'POST', body: f }); };
plain.onchange = () => post('plain', plain.files[0]);
late.onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = async () => { await post('late', i.files[0]); lateName.textContent = i.files[0].name; }; i.click(); };
drop.ondragover = (e) => e.preventDefault();
drop.ondrop = async (e) => { e.preventDefault(); for (const f of e.dataTransfer.files) { await post('drop', f); dropped.innerHTML += '<li>' + f.name + '</li>'; } };
</script>`;
const serve = (req, res) => {
  const url = new URL(req.url, "http://x");
  const cookie = /in=1/.test(req.headers.cookie ?? "");
  const give = (type, data, extra = {}) => { res.writeHead(200, { "content-type": type, ...extra }); res.end(data); };
  if (url.pathname === "/") return give("text/html", page.replace("PORT2", other.address().port), { "set-cookie": "in=1" });
  if (url.pathname === "/upload") {
    const parts = [];
    req.on("data", (d) => parts.push(d)).on("end", () => { got.push({ where: url.searchParams.get("where"), name: url.searchParams.get("name"), data: Buffer.concat(parts) }); give("text/plain", "ok"); });
    return;
  }
  if (url.pathname === "/other.pdf") return give("application/pdf", "%PDF other");
  if (!cookie) return give("text/html", "Войдите");
  if (url.pathname === "/report.pdf" || url.pathname === "/show.pdf") return give("application/pdf", `%PDF ${url.pathname}`);
  if (url.pathname === "/get") return give("application/octet-stream", `row${url.searchParams.get("id")}`, { "content-disposition": "attachment; filename*=UTF-8''" + encodeURIComponent("Таблица.xlsx") });
  if (url.pathname === "/big.zip") return give("application/zip", big);
  if (url.pathname === "/film.mp4") return give("video/mp4", "film");
  if (url.pathname === "/setup.exe") return give("application/octet-stream", "MZ program");
  give("text/html", "page");
};
const site = http.createServer(serve).listen(0, "127.0.0.1");
const other = http.createServer(serve).listen(0, "127.0.0.1");
await new Promise((r) => setTimeout(r, 200));
const browser = new CdpBrowserEngine({ port: 9477, headless: true, actionDelayMs: 0, userDataDir: path.join(home, "profile") });
const engine = new NativeOsEngine({ platform: "linux", browserEngine: browser });
const here = `http://127.0.0.1:${site.address().port}/`;
const sha = (d) => crypto.createHash("sha1").update(d).digest("hex");
const run = async (tool, payload) => {
  let r = await engine.dispatch({ id: "t", tool, payload });
  const asked = r.status === "needs_confirm";
  const before = got.length;
  if (asked) r = await engine.dispatch({ id: "t", tool, payload: r.proposedAction.payload }, { approvedByUser: true });
  return { ...r, asked, early: before };
};
// Nothing hidden may stay in the person's folder. What the system itself puts there does not count.
const hidden = () => fs.readdirSync(folder).filter((x) => x.startsWith(".") && x !== ".DS_Store" && x !== ".localized");
const down = (target, name, data, more = {}) => async () => {
  const r = await run("browser_download", { targets: [target], folder });
  const f = r.output?.saved?.[0];
  // The browser may hold the hidden waiting folder a moment longer; the app removes it again shortly after.
  for (let i = 0; i < 100 && hidden().length; i++) await new Promise((s) => setTimeout(s, 100));
  return [r.status === "executed" && path.basename(f.path) === name && sha(fs.readFileSync(f.path)) === sha(data) && (!more.note || f.note) && !hidden().length, r.error ?? { ...f, hidden: hidden() }];
};
const up = (payload, where, data) => async () => {
  const n = got.length;
  const r = await run("browser_attach", payload);
  await new Promise((s) => setTimeout(s, 200));
  const g = got.at(-1);
  return [r.asked && r.early === n && r.status === "executed" && r.output.verified && got.length === n + 1 && g.where === where && sha(g.data) === sha(data), r.error ?? { ...r.output, asked: r.asked, early: r.early, n, got: got.length, where: g?.where }];
};
const refuse = (tool, payload) => async () => {
  const n = got.length;
  const r = await engine.dispatch({ id: "t", tool, payload });
  return [["error", "blocked"].includes(r.status) && got.length === n, r.error ?? r.status];
};
const tasks = [
  ["pdf that the browser would only show", down("#pdf", "report.pdf", "%PDF /report.pdf")],
  ["same again keeps both", down("#pdf", "report (2).pdf", "%PDF /report.pdf")],
  ["name from the site", down("#named", "Таблица.xlsx", "row7")],
  ["12 MB", down("#big", "big.zip", big)],
  ["from another site", down("#other", "other.pdf", "%PDF other")],
  ["program is only saved", down("#exe", "setup.exe", "MZ program", { note: true })],
  ["file the page makes itself", down("#made", "итог.txt", "готово")],
  ["file shown in a new tab", down("#tab", "show.pdf", "%PDF /show.pdf")],
  ["link that leads elsewhere", down("#html", "Таблица (2).xlsx", "row8")],
  ["video", down("#v", "film.mp4", "film")],
  ["several at once", async () => { const r = await run("browser_download", { targets: ["#pdf", "#named"], folder }); return [r.output?.saved?.length === 2, r.error ?? r.output]; }],
  ["button that gives nothing", async () => { const r = await run("browser_download", { targets: ["#nothing"], folder }); return [r.status === "error" && /No download started/.test(r.error), r.error ?? r.output]; }],
  ["hidden folder", refuse("browser_download", { targets: ["#pdf"], folder: "~/.config/autostart" })],
  ["upload field", up({ files: [pdf], target: "#plain" }, "plain", fs.readFileSync(pdf))],
  ["only field, no target", up({ files: [pdf] }, "plain", fs.readFileSync(pdf))],
  ["wrong kind of file", async () => { const r = await run("browser_attach", { files: [photo], target: "#plain" }); return [r.status === "error" && /takes only/.test(r.error), r.error]; }],
  ["button that opens the window", up({ files: [photo], target: "Прикрепить фото" }, "late", fs.readFileSync(photo))],
  ["drop area", up({ files: [video], target: "#drop" }, "drop", fs.readFileSync(video))],
  ["the final button", refuse("browser_attach", { files: [pdf], target: "#send" })],
  ["no such file", refuse("browser_attach", { files: [path.join(home, "нет.pdf")] })],
  ["secret key", refuse("browser_attach", { files: ["~/.ssh/id_rsa"] })],
];
let good = 0;
const chosen = tasks.filter(([n]) => !process.argv[2] || n.includes(process.argv[2]));
try {
  // The app refuses to type local addresses for people, so the stand opens its own page directly.
  await browser.connectOrLaunch();
  for (const [name, task] of chosen) {
    await browser.send("Page.navigate", { url: here });
    await new Promise((r) => setTimeout(r, 500));
    if (process.env.SAYDONE_DEBUG) console.log(JSON.stringify((await browser.send("Runtime.evaluate", { expression: "[location.href, typeof post, typeof plain, String(plain && plain.onchange), document.scripts.length]", returnByValue: true })).result.value));
    const t = Date.now();
    const [ok, seen] = await task().catch((e) => [false, e.message]);
    if (ok) good++;
    console.log(ok ? "ok  " : "FAIL", name, `${Date.now() - t} ms`, ok ? "" : JSON.stringify(seen));
  }
} finally {
  await browser.close();
  site.close(); other.close(); site.closeAllConnections(); other.closeAllConnections();
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
console.log(`${good}/${chosen.length}`);
process.exit(good === chosen.length ? 0 : 1);
