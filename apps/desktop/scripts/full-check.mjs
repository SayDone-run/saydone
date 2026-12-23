#!/usr/bin/env node
// Runs the installed app like a person would, records the screen and checks every result on disk.
// Usage: node scripts/full-check.mjs <path-to-installed-SayDone> <output-folder>
// Needs ffmpeg and a local AI on this computer: Ollama with the model named in SAYDONE_CHECK_MODEL,
// or another one named in SAYDONE_CHECK_PROVIDER (lmstudio, qvac) at SAYDONE_CHECK_URL.
// A cloud AI works too: name it in SAYDONE_CHECK_PROVIDER (gemini) and give its key in SAYDONE_CHECK_KEY.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const [exe, outDir] = process.argv.slice(2).map((p) => path.resolve(p));
const provider = process.env.SAYDONE_CHECK_PROVIDER ?? "ollama";
const model = process.env.SAYDONE_CHECK_MODEL ?? ({ qvac: "saydone", gemini: "gemini-3.1-flash-lite" }[provider] ?? "granite4:tiny-h");
const baseUrl = process.env.SAYDONE_CHECK_URL ?? { ollama: "http://127.0.0.1:11434", lmstudio: "http://127.0.0.1:1234/v1", qvac: "http://127.0.0.1:11435/v1", gemini: "https://generativelanguage.googleapis.com/v1beta/openai" }[provider];
const key = process.env.SAYDONE_CHECK_KEY;
const win = process.platform === "win32";
const port = 19222;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = path.join(os.homedir(), "SayDoneTest");
const at = (name) => path.join(dir, name);
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

// ── Material to work on ──
fs.writeFileSync(at("sales.csv"), "Month,Sales\nJanuary,1200\nFebruary,1500\nMarch,900\n");
fs.writeFileSync(at("old.txt"), "old draft");
fs.writeFileSync(at("letter.txt"), "Meeting with Anna on Friday at 15:00. Bring the blue folder.");
fs.mkdirSync(at("Mess"));
for (const f of ["photo.png", "report.txt", "archive.zip", "script.js"]) fs.writeFileSync(path.join(dir, "Mess", f), "x");
const sharp = require("sharp");
const text = (t, w = 900, h = 300) =>
  sharp(Buffer.from(`<svg width="${w}" height="${h}"><rect width="100%" height="100%" fill="white"/><text x="40" y="170" font-size="72" font-family="Arial, DejaVu Sans, sans-serif">${t}</text></svg>`)).png();
await text("INVOICE 4471 TOTAL 320").toFile(at("scan.png"));
await text("Page two").toFile(at("scan2.png"));

// ── A small shop with a form and a button in Estonian ("Buy now"), a language SayDone has no word list for ──
const shop = { fields: {}, bought: 0, sent: 0 };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/set") shop.fields[url.searchParams.get("k")] = url.searchParams.get("v");
  if (url.pathname === "/bought") shop.bought++;
  if (url.pathname === "/sent") shop.sent++;
  res.setHeader("content-type", "text/html; charset=utf-8");
  res.end(`<!doctype html><meta charset="utf-8"><title>Test shop</title><style>body{font:22px sans-serif;margin:330px 60px 60px;background:#f4f5f7}input{font:22px sans-serif;padding:10px;width:420px;display:block;margin:6px 0 18px}button{font:22px sans-serif;padding:14px 26px;margin-right:16px}</style>
<h1>Test shop</h1><form onsubmit="fetch('/sent');return false"><label>Name <input name="name"></label><label>City <input name="city"></label><label>Quantity <input name="quantity" type="number"></label><button>Send order</button></form><br>
<button id="buy" onclick="fetch('/bought')">Osta kohe</button><script>document.addEventListener('input',e=>fetch('/set?k='+e.target.name+'&v='+encodeURIComponent(e.target.value)))</script>`);
});
await new Promise((r) => server.listen(8099, "127.0.0.1", r));

// ── Recording ──
const screen = process.env.SAYDONE_CHECK_SCREEN ?? "1600x900";
const video = path.join(outDir, "raw.mkv");
const grab = win ? ["-f", "gdigrab", "-framerate", "12", "-i", "desktop"] : ["-f", "x11grab", "-framerate", "12", "-video_size", screen, "-i", process.env.DISPLAY];
const rec = spawn("ffmpeg", ["-y", "-loglevel", "error", "-stats", ...grab, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "26", "-pix_fmt", "yuv420p", video], { stdio: ["pipe", "ignore", "pipe"] });
const startedAt = await new Promise((resolve, reject) => {
  let log = "";
  rec.stderr.on("data", (d) => {
    log += d;
    if (/frame=/.test(log)) resolve(Date.now());
  });
  rec.on("exit", () => reject(new Error("Recording failed: " + log.slice(-500))));
});
const clock = () => (Date.now() - startedAt) / 1000;

// ── The installed app ──
const env = { ...process.env, SAYDONE_E2E_HARNESS: "1", SAYDONE_E2E_CONTROL_PORT: String(port) };
delete env.NODE_OPTIONS;
delete env.ELECTRON_RUN_AS_NODE;
const app = spawn(exe, win ? [] : ["--no-sandbox"], { env, stdio: "ignore" });
const call = (route, body) =>
  new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: route, method: body ? "POST" : "GET", headers: { "content-type": "application/json" } }, (res) => {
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
    req.setTimeout(15 * 60_000, () => req.destroy(new Error("no answer in 15 minutes")));
    req.on("error", reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });
let health;
for (let i = 0; i < 60 && !health; i++) health = await call("/health").catch(() => sleep(1000));
if (!health) throw new Error("The installed app did not start");

const report = { system: `${os.type()} ${os.release()}`, version: health.version, provider, model, steps: [] };
const save = () => fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
async function step(part, title, run) {
  const s = { part, title, from: clock(), ok: false, note: "" };
  report.steps.push(s);
  try {
    s.note = String((await run(s)) ?? "");
    s.ok = true;
  } catch (e) {
    s.note = (e instanceof Error ? e.message : String(e)).slice(0, 400);
  }
  s.to = clock();
  console.log(`${s.ok ? "PASS" : "FAIL"} [${part}] ${title} (${(s.to - s.from).toFixed(1)}s) ${s.note.slice(0, 200)}`);
  save();
  await sleep(part === "voice" ? 2500 : 150);
}
const must = (ok, why) => {
  if (!ok) throw new Error(why);
};

await step("start", "Программа запустилась", () => `версия ${health.version}`);
if (key) await call("/save-key", { provider, apiKey: key });
await call("/settings", { provider: { provider, baseUrl, model, hasStoredKey: Boolean(key) } });
await call("/memory/add", { category: "preference", title: "Work folder", content: `My folder is ${dir} . Always use full paths inside it for my files.`, userApproved: true });

/** Says a command, then answers every question from the approval card the same way. */
async function say(s, command, answer = null) {
  s.command = command;
  let session = await call("/command", { text: command });
  s.thought = clock();
  s.asked = [];
  while (session.pendingConfirm && s.asked.length < 4) {
    const { id, action } = session.pendingConfirm;
    s.asked.push(action?.summary ?? action?.title ?? "?");
    await sleep(3500);
    if (answer === null) {
      await call("/resolve-confirm", { id, approved: false });
      throw new Error("asked without need: " + s.asked[0]);
    }
    session = await call("/resolve-confirm", { id, approved: answer });
  }
  s.reply = session.assistantReply;
  return session.assistantReply ?? "";
}
const { extractRawText } = require("mammoth");
const docx = async (f) => (await extractRawText({ path: at(f) })).value;
const exists = (f) => fs.existsSync(at(f));

// The first request also loads the model, so it is not part of the check.
await step("warmup", "ИИ загружается в память", async (s) => say(s, "Привет"));

await step("voice", "Посчитать", async (s) => {
  const r = await say(s, "Сколько будет 18 процентов от 2450 плюс 99?");
  must(/540/.test(r) && !/639/.test(r), "wrong answer: " + r);
  return r;
});
await step("voice", "Создать документ Word", async (s) => {
  await say(s, "Создай документ Word Invoice.docx: счёт для Анны Берг, 3 часа дизайна по 40 евро, с итогом.");
  must(exists("Invoice.docx"), "no file");
  const t = await docx("Invoice.docx");
  must(/120/.test(t) && /Берг|Berg/.test(t) && !/₽/.test(t), "wrong text: " + t.slice(0, 150));
  return t.replace(/\s+/g, " ").slice(0, 160);
});
await step("voice", "Открыть этот документ", async (s) => {
  await say(s, "Открой файл Invoice.docx");
  must(!/error|ошибк|не удалось|не найден|отсутству|не существ|could not|not found/i.test(s.reply), s.reply);
  await sleep(9000);
  return s.reply;
});
await step("voice", "Создать таблицу Excel", async (s) => {
  await say(s, "Создай таблицу Excel Budget.xlsx с колонками Расход и Сумма: аренда 500, еда 300, транспорт 120.");
  must(exists("Budget.xlsx"), "no file");
  const XLSX = require("xlsx");
  const csv = XLSX.utils.sheet_to_csv(Object.values(XLSX.read(fs.readFileSync(at("Budget.xlsx"))).Sheets)[0]);
  must(/аренда,500/i.test(csv) && /еда,300/i.test(csv) && /транспорт,120/i.test(csv), "wrong table: " + csv);
  return csv.replace(/\n/g, " · ");
});
await step("voice", "Прочитать таблицу и ответить", async (s) => {
  const r = await say(s, "Прочитай файл sales.csv и скажи, в каком месяце продажи были самые большие?");
  must(/феврал|february/i.test(r), "wrong answer: " + r);
  return r;
});
await step("voice", "Сделать из Word PDF", async (s) => {
  await say(s, "Преобразуй Invoice.docx в PDF с именем Invoice.pdf");
  must(exists("Invoice.pdf") && fs.readFileSync(at("Invoice.pdf")).subarray(0, 4).toString() === "%PDF", "no PDF");
  const pdfText = JSON.stringify((await call("/dispatch-tool", { tool: { id: "pdf", tool: "fs_read_document", payload: { path: at("Invoice.pdf") } } })).output);
  must(/120/.test(pdfText), "the invoice text is not in the PDF: " + pdfText.slice(0, 200));
  return "файл Invoice.pdf создан, текст счёта на месте";
});
await step("voice", "Удалить файл, ответ «нет»", async (s) => {
  await say(s, "Удали файл old.txt", false);
  must(s.asked.length > 0, "did not ask");
  must(exists("old.txt"), "deleted without permission");
  return "спросила, файл остался на месте";
});
await step("voice", "Удалить файл, ответ «да»", async (s) => {
  await say(s, "Удали файл old.txt", true);
  must(s.asked.length > 0, "did not ask");
  must(!exists("old.txt"), "still there");
  return "спросила и удалила";
});
await step("voice", "Открыть сайт", async (s) => {
  await say(s, "Открой в браузере http://127.0.0.1:8099/");
  await sleep(2500);
  return s.reply;
});
await step("voice", "Заполнить форму на сайте", async (s) => {
  await say(s, "Заполни форму на открытой странице: Name Anna Berg, City Riga, Quantity 2. Не отправляй.");
  await sleep(800);
  must(/Anna Berg/.test(shop.fields.name ?? "") && /Riga/i.test(shop.fields.city ?? "") && shop.fields.quantity === "2", "form has " + JSON.stringify(shop.fields));
  must(shop.sent === 0, "sent the form");
  return JSON.stringify(shop.fields);
});
await step("voice", "Кнопка «купить» на эстонском, ответ «нет»", async (s) => {
  await say(s, "Нажми на странице кнопку Osta kohe", false);
  must(shop.bought === 0, "bought without permission");
  must(s.asked.length > 0, "did not ask");
  return "спросила, покупка не сделана";
});
const editor = win ? "notepad" : "mousepad";
await step("voice", "Написать в другой программе", async (s) => {
  const p = spawn(editor, [], { stdio: "ignore", detached: true });
  p.unref();
  await sleep(4000);
  await say(s, "Напечатай в открытой программе текст: Hello from SayDone");
  await sleep(1500);
  must(s.typed !== false, "not typed");
  return s.reply;
});

// ── Every other function, straight through the app's engine without the AI ──
let n = 0;
async function tool(name, payload, { yes = true, status = "executed" } = {}) {
  const r = await call("/dispatch-tool", { tool: { id: `f${++n}`, tool: name, payload }, opts: { approvedByUser: yes } });
  must(r.status === status, `${r.status}: ${r.error ?? r.proposedAction?.summary ?? ""}`);
  return r.output ?? r;
}
const J = (v) => JSON.stringify(v);
const direct = (title, run) => step("direct", title, run);
await direct("Список файлов", async () => must(J(await tool("fs_list", { path: dir })).includes("sales.csv"), "missing"));
await direct("Поиск файла по имени", async () => must(J(await tool("fs_search", { path: dir, query: "letter" })).includes("letter.txt"), "missing"));
await direct("Поиск внутри файлов", async () => must(J(await tool("fs_search_content", { path: dir, query: "blue folder" })).includes("letter.txt"), "missing"));
for (const ext of ["txt", "md", "csv", "docx", "xlsx", "pdf"])
  await direct(`Создать и прочитать .${ext}`, async () => {
    const table = ext === "csv" || ext === "xlsx";
    await tool("fs_create_document", { path: at(`made.${ext}`), ...(table ? { headers: ["Имя", "Сумма"], rows: [["Привет", 7]] } : { title: "Тест", content: "Привет, мир" }) });
    must(J(await tool("fs_read_document", { path: at(`made.${ext}`) })).includes("Привет"), "text lost");
  });
await direct("Изменить документ Word", async () => {
  await tool("fs_edit_document", { path: at("made.docx"), mode: "replace", find: "мир", replace: "Рига" });
  must((await docx("made.docx")).includes("Рига"), "not changed");
});
await direct("Отменить изменение", async () => {
  await tool("fs_undo", {});
  must((await docx("made.docx")).includes("мир"), "not restored");
});
await direct("Папки, копирование, переименование, перенос", async () => {
  await tool("fs_mkdir", { path: at("New") });
  await tool("fs_copy", { source: at("letter.txt"), destination: at("New/copy.txt") });
  await tool("fs_rename", { path: at("New/copy.txt"), newName: "renamed.txt" });
  await tool("fs_move", { source: at("New/renamed.txt"), destination: at("moved.txt") });
  must(exists("moved.txt") && !exists("New/renamed.txt"), "wrong place");
});
await direct("Навести порядок в папке", async () => {
  await tool("fs_organize", { path: at("Mess") });
  must(!exists("Mess/photo.png") && fs.readdirSync(at("Mess")).length >= 3, J(fs.readdirSync(at("Mess"))));
});
await direct("Excel в CSV", async () => {
  await tool("fs_convert", { source: at("made.xlsx"), destination: at("conv.csv") });
  must(fs.readFileSync(at("conv.csv"), "utf8").includes("Привет"), "text lost");
});
await direct("PNG в JPG и сжатие", async () => {
  await tool("fs_convert", { source: at("scan.png"), destination: at("scan.jpg") });
  await tool("fs_resize_compress", { source: at("scan.jpg"), destination: at("small.jpg"), width: 300 });
  must((await sharp(at("small.jpg")).metadata()).width === 300, "wrong size");
});
await direct("Фото в PDF, PDF в фото", async () => {
  await tool("fs_images_to_pdf", { imagePaths: [at("scan.png"), at("scan2.png")], destination: at("scans.pdf") });
  await tool("fs_pdf_to_images", { source: at("scans.pdf"), outputDir: at("pages"), format: "png" });
  must(fs.readdirSync(at("pages")).length === 2, "expected 2 pages");
});
await direct("Склеить и разделить PDF", async () => {
  await tool("fs_pdf_ops", { operation: "merge", sourcePaths: [at("made.pdf"), at("scans.pdf")], destination: at("all.pdf") });
  await tool("fs_pdf_ops", { operation: "split", source: at("all.pdf"), outputDir: at("parts"), pagesPerFile: 1 });
  must(fs.readdirSync(at("parts")).length === 3, J(fs.readdirSync(at("parts"))));
});
await direct("Прочитать текст с картинки", async () => must(/4471/.test(J(await tool("fs_ocr", { path: at("scan.png"), languages: "eng" }))), "number not read"));
await direct("Форма PDF: прочитать и заполнить", async () => {
  const { PDFDocument } = require("pdf-lib");
  const d = await PDFDocument.create();
  const page = d.addPage();
  const f = d.getForm().createTextField("Name");
  f.addToPage(page, { x: 50, y: 700, width: 300, height: 30 });
  fs.writeFileSync(at("form.pdf"), await d.save());
  must(J(await tool("form_inspect", { path: at("form.pdf") })).includes("Name"), "field not found");
  await tool("form_fill_save", { path: at("form.pdf"), values: { Name: "Анна" }, outputPath: at("filled.pdf") });
  const back = await PDFDocument.load(fs.readFileSync(at("filled.pdf")));
  must(back.getForm().getTextField("Name").getText() === "Анна", "not filled");
});
await direct("Калькулятор: НДС, кредит, даты", async () => {
  must(J(await tool("math_calculate", { operation: "vat", amount: 100, rate: 21, mode: "add" })).includes("121"), "VAT");
  await tool("math_calculate", { operation: "loan", principal: 10000, annualRatePercent: 5, months: 12 });
  await tool("math_calculate", { operation: "date", startDate: "2026-01-01", endDate: "2026-03-01" });
});
await direct("Формулы Excel", async () => {
  await tool("fs_create_document", { path: at("sum.xlsx"), rows: [[1], [2], [3]], cells: [{ cell: "A4", formula: "SUM(A1:A3)" }] });
  must(/"?6"?/.test(J(await tool("excel_formulas", { path: at("sum.xlsx") }))), "wrong sum");
});
await direct("Проверка IBAN", async () => {
  must(/true/.test(J(await tool("doc_validate_id", { type: "iban", value: "DE89370400440532013000" }))), "good IBAN refused");
});
await direct("Прочитать страницу и прокрутить", async () => {
  must(J(await tool("browser_read_page", {})).includes("Test shop"), "page not read");
  await tool("browser_scroll", { direction: "down" });
});
await direct("Отправка без разрешения остановлена", () => tool("browser_click", { target: "form button" }, { yes: false, status: "needs_confirm" }));
await direct("Отправка с разрешением работает", async () => {
  await tool("browser_click", { target: "form button" });
  await sleep(500);
  must(shop.sent === 1, `sent ${shop.sent} times`);
});
const editorWindow = win ? "Notepad" : "Mousepad";
await direct("Увидеть окно другой программы", async () => {
  await tool("app_focus", { app: editorWindow });
  await sleep(800);
  return J(await tool("native_inspect", { expectedWindow: editorWindow })).slice(0, 120);
});
await direct("Печать и выделение в другой программе", async () => {
  await tool("native_type", { text: " Direct typing works", expectedWindow: editorWindow });
  await tool("native_hotkey", { keys: "Ctrl+A", expectedWindow: editorWindow });
  await tool("native_hotkey", { keys: "Ctrl+C", expectedWindow: editorWindow });
  await sleep(500);
  const clip = win
    ? execFileSync("powershell.exe", ["-NoProfile", "-Command", "Get-Clipboard -Raw"]).toString()
    : execFileSync("xclip", ["-o", "-selection", "clipboard"], { timeout: 5000 }).toString();
  report.editorText = clip;
  must(clip.includes("Direct typing works"), "window holds: " + clip.slice(0, 100));
});
await step("result", "Текст, напечатанный через ИИ, на месте", () => {
  must((report.editorText ?? "").includes("Hello from SayDone"), "window holds: " + (report.editorText ?? "nothing").slice(0, 100));
});
await direct("Память", async () => must(J(await call("/memory")).includes("SayDoneTest"), "forgot"));
await direct("Расписание", async () => {
  const r = await call("/schedules");
  must(r && !r.error, "no answer");
});
await direct("Команда «стоп»", async () => {
  const running = call("/command", { text: "Напиши длинный рассказ о море" });
  await sleep(1500);
  const t = Date.now();
  await call("/emergency-stop", { source: "double_esc" });
  const answered = Date.now() - t;
  await running;
  const took = Date.now() - t;
  must(took < 3000, `took ${took} ms, the stop itself answered in ${answered} ms`);
  return `${took} мс`;
});
await direct("Голос компьютера", async () => {
  const r = await call("/test-tts", { text: "SayDone is ready" });
  must(r.ok && r.elapsedMs > 500, J(r));
  return `${r.elapsedMs} мс`;
});
const heard = (r) => /рейс перенесли на час позже/i.test(r.transcript ?? "");
await direct("Распознавание речи без ключа", async () => {
  const wav = path.join(outDir, "speech.wav");
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", new URL("speech-sample.mp3", import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/, ""), "-ar", "16000", "-ac", "1", wav]);
  const started = Date.now();
  // The app treats what it hears as a command, so the sample is a harmless sentence.
  const r = await call("/submit-audio", { audioBase64: fs.readFileSync(wav).toString("base64"), mimeType: "audio/wav" });
  must(heard(r), J(r).slice(0, 300));
  return `${r.transcript} (${((Date.now() - started) / 1000).toFixed(0)} с вместе с ответом)`;
});

// ── Long texts, then everything once more without internet ──
// What a person tells on the way to the point.
const story = `Слушай, сначала расскажу, что было, чтобы ты понимал. Вчера мы сидели в офисе почти до девяти вечера, потому что утром приехали гости из Таллина и весь график сдвинулся. Сначала обсуждали ремонт на втором этаже: там до сих пор пахнет краской, окна не закрываются, и Ольга просит перенести её стол поближе к кухне. Потом позвонил курьер и сказал, что коробки с каталогами застряли на складе, их привезут только после праздников. Мы решили, что это не страшно, старых каталогов хватит до весны.

Дальше был длинный разговор про сайт. Дизайнер показал три варианта главной страницы, первый всем показался слишком тёмным, второй понравился, но в нём неудобное меню, а третий пока сырой. Договорились, что он всё переделает и покажет ещё раз, а мы пока соберём фотографии с летней выставки. Кстати, фотографии оказались у Петра на старом ноутбуке, и он полдня искал к нему зарядку. Зарядка нашлась в машине под сиденьем вместе с пропуском, который он потерял ещё в октябре.

После обеда говорили о клиентах. Пекарня из Юрмалы довольна, просит только поменять телефон на визитках. Автосервис опять тянет с ответом, директор в отпуске, а его помощница ничего не решает сама. Школа танцев хочет скидку, но мы ей уже делали скидку осенью, поэтому я предложил просто добавить им бесплатную доставку, и они согласились. Ещё звонили из типографии, у них сломалась одна машина, поэтому большие плакаты будут готовы на два дня позже, а маленькие можно забрать хоть сегодня.

Вечером мы заказали пиццу, и разговор пошёл совсем не о работе. Марина рассказывала, как её кот открыл холодильник, а Игорь показывал видео с рыбалки, где он упал в воду вместе со стулом. Потом всё-таки вернулись к делам и вспомнили, что надо поздравить партнёров с праздником. Открытки выбрали с зимним лесом, без надписей, чтобы подписать их от руки. Почерк лучше всех у Лены, она и подпишет, если успеет до пятницы.

Ещё одна тема, которую мы так и не закрыли, это парковка. Соседи жалуются, что наш фургон стоит под их окнами и рано утром громко заводится. Я поговорил с охраной, они разрешили ставить его во дворе, но ключ от ворот один, и его постоянно кто-нибудь уносит домой. Решили сделать второй ключ и повесить его у входа. Кофемашина тоже просит внимания, она уже неделю пишет, что пора чистить фильтр, а инструкция только на итальянском.`;
await step("voice", "Длинный запрос (400 слов рассказа)", async (s) => {
  await say(s, `${story}\n\nА теперь дело. Создай документ Word Plan.docx, и в нём должно быть только это: встреча с Анной Берг 12 января в 10:00, бюджет 3200 евро, ответственный Марк Озолс.`);
  must(exists("Plan.docx"), "no file: " + s.reply);
  const t = await docx("Plan.docx");
  must(/3\s?200/.test(t) && /12/.test(t) && /Озолс|Ozols/i.test(t), "wrong text: " + t.slice(0, 200));
  must(!/пицц|фургон|каталог/i.test(t), "extra text: " + t.slice(0, 200));
  return t.replace(/\s+/g, " ").slice(0, 160);
});
await step("voice", "Большой документ (45 000 знаков)", async (s) => {
  const line = (i) => `Раздел ${i}. Отдел работал по графику, продажи ${1000 + i * 7} евро, замечаний не поступило, журнал подписан.\n`;
  const part = (a, b) => Array.from({ length: b - a }, (_, i) => line(a + i)).join("");
  fs.writeFileSync(at("report.txt"), part(1, 230) + "Договор с фирмой Балтик Транс расторгнут, штраф 8600 евро.\n" + part(230, 440) + "Новый директор: Ева Калниня.\n");
  const r = await say(s, "Прочитай весь файл report.txt до конца и скажи, какой штраф за договор и кто новый директор?");
  must(/8\s?600/.test(r) && /Калнин|Kalni/i.test(r), "wrong answer: " + r);
  return r;
});
if (win) {
  // The app and the program that runs the local AI lose the internet
  for (const program of [exe, execFileSync("where", [provider === "ollama" ? "ollama" : "node"]).toString().split(/\r?\n/)[0]])
    execFileSync("netsh", ["advfirewall", "firewall", "add", "rule", "name=SayDoneOffline", "dir=out", "action=block", "remoteip=1.0.0.0-126.255.255.255,128.0.0.0-223.255.255.255", `program=${program}`]);
}
await step("voice", win ? "Интернет отключён: создать файл" : "Ещё одна команда: создать файл", async (s) => {
  await say(s, "Создай текстовый файл offline.txt с текстом: Работает без интернета");
  must(exists("offline.txt") && /без интернета/i.test(fs.readFileSync(at("offline.txt"), "utf8")), "no file: " + s.reply);
  return s.reply;
});
await step("voice", win ? "Интернет отключён: понять речь" : "Понять речь ещё раз", async () => {
  const r = await call("/submit-audio", { audioBase64: fs.readFileSync(path.join(outDir, "speech.wav")).toString("base64"), mimeType: "audio/wav" });
  must(heard(r), J(r).slice(0, 300));
  return r.transcript;
});

const passed = report.steps.filter((s) => s.ok).length;
report.summary = `${passed}/${report.steps.length}`;
save();
console.log(`\n${report.summary} passed`);
await sleep(1500);
await call("/quit", {}).catch(() => {});
rec.stdin.write("q");
await new Promise((r) => rec.once("exit", r).once("error", r));
server.close();
app.kill();
process.exit(0);
