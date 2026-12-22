// Live check with the developer's own key from env SAYDONE_GEMINI_API_KEY (never printed, never committed).
import { interpretWithGemini } from "../src/lib/iphone-pwa/gemini.ts";
const key = process.env.SAYDONE_GEMINI_API_KEY || "";
if (!key) { console.log("SKIP: no SAYDONE_GEMINI_API_KEY"); process.exit(0); }
const CTX = { settings: { lang: "ru", defaultMap: "apple", places: { home: "Brivibas iela 1, Riga", work: "" }, contacts: [{ id: "1", name: "Мама", phone: "+37120001111" }], useShortcutCallback: false } };
const phrases = (process.argv[2] ? [process.argv[2]] : [
  "Слушай найди пожалуйста мне",
  "слушай найди пожалуйста мне где можно поменять резину недалеко",
  "мне надо заправиться а потом поехали домой",
  "короче хочу кофе и потом напомни купить молоко",
  "какая завтра погода в Риге",
  "поставь будильник на полседьмого и выключи фонарик",
  "найди мне хороший суши ресторан в старом городе",
  "переведи сто евро маме на карту",
  "I'm hungry, anything good nearby?",
  "take me to the airport and play some music",
  "remind me to call the dentist tomorrow",
  "сделай фотку",
]);
let ok = 0;
for (const p of phrases) {
  const t0 = Date.now();
  const r = await interpretWithGemini(p, key, "gemini-3.1-flash-lite", CTX, { lang: /[а-яё]/i.test(p) ? "ru" : "en", online: true });
  const ms = Date.now() - t0;
  if (r.ok) ok++;
  const out = r.ok ? (r.actions.length ? r.actions.map((a) => a.kind + ": " + a.title).join(" | ") : "CLARIFY: " + r.clarify) : "ERROR " + r.error;
  console.log(ms + "ms [" + (r.ok ? r.model : "-") + "] " + p + "  =>  " + out);
}
console.log("OK " + ok + "/" + phrases.length);
