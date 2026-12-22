// Live check of the exact Shortcut request body (key from env, never printed).
import { SHORTCUT_URL, shortcutRequestBody, SHORTCUT_ACTIONS } from "../src/lib/iphone-pwa/shortcutRecipe.ts";
const key = process.env.SAYDONE_GEMINI_API_KEY || "";
if (!key) { console.log("SKIP"); process.exit(0); }
const cases = [
  ["слушай сделай пожалуйста фото", "photo_back"], ["сфоткай", "photo_back"], ["сделай селфи", "photo_front"],
  ["включи фонарик", "flashlight_on"], ["ну выключи фонарь", "flashlight_off"], ["таймер на десять минут", "timer"],
  ["разбуди меня в полседьмого", "alarm"], ["поставь музыку", "music_play"], ["следующую песню", "music_next"],
  ["сделай погромче процентов на семьдесят", "volume"], ["яркость на минимум", "brightness"],
  ["поехали в аэропорт Рига", "directions"], ["где тут заправка рядом", "nearby"], ["открой телеграм", "open_app"],
  ["напомни мне купить молоко", "reminder"], ["запиши заметку проверить шины", "note"], ["позвони маме", "call"],
  ["напиши Саше что я опаздываю", "message"], ["переведи сто евро на карту маме", "unknown"],
  ["take a photo", "photo_back"], ["set a timer for five minutes", "timer"], ["pause the music", "music_pause"],
  ["navigate to Old Town", "directions"], ["photo|front", "photo_front"], ["timer|15", "timer"],
];
let match = 0;
for (const [text, expect] of cases) {
  const t0 = Date.now();
  let line;
  try {
    let res;
    for (let a = 0; a < 4; a++) {
      res = await fetch(SHORTCUT_URL, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: shortcutRequestBody(text) });
      if (res.status !== 429 && res.status !== 503) break;
      await new Promise((r) => setTimeout(r, 15000));
    }
        if (!res.ok) line = "HTTP " + res.status;
    else {
      const d = await res.json();
      const j = JSON.parse(d.candidates[0].content.parts[0].text);
      if (!SHORTCUT_ACTIONS.includes(j.action)) throw new Error("bad enum");
      if (j.action === expect) match++;
      line = (j.action === expect ? "OK  " : "DIFF") + " action=" + j.action + " value=" + JSON.stringify(j.value) + " answer=" + JSON.stringify(j.answer);
    }
  } catch (e) { line = "ERR " + e.message; }
  await new Promise((r) => setTimeout(r, 4500));
  console.log((Date.now() - t0) + "ms  " + JSON.stringify(text) + " -> " + line);
}
console.log("matched " + match + "/" + cases.length);
