/**
 * Spoken-command clean-up: fillers, politeness, speech-recognition mistakes,
 * number words, word order, and detection of unfinished phrases.
 */
import type { Lang } from "./types.ts";

const B = "(?<![a-zа-яё0-9])";
const E = "(?![a-zа-яё0-9])";

const FILLERS = [
  "слушай(?:те)?(?![a-zа-яё0-9])(?!\\s+в\\s+фоне)", "слышь", "пожалуйста", "плиз", "давай(?:те)?", "можешь", "можете",
  "не\\s+мог(?:ла|ли)?\\s+бы", "мог(?:ла|ли)?\\s+бы", "ты", "ну", "короче", "эй", "вот", "типа",
  "значит", "ладно", "окей", "ок", "мне", "сэй\\s*д[аэо]н", "сей\\s*д[аэо]н", "сэйдан", "сейдан",
  "сэйдон", "сейдон", "сэйдун", "saydone", "say\\s+done",
  "hey", "please", "pls", "can\\s+you", "could\\s+you", "would\\s+you", "will\\s+you", "just",
  "um+", "uh+", "okay", "ok", "so",
];
const FILLER_RE = new RegExp(B + "(?:" + FILLERS.join("|") + ")" + E, "gi");

const ASR_FIXES: [RegExp, string][] = [
  [new RegExp(B + "(?:в[еэ]йз[еау]?|в[еэ]йс[еау]?)" + E, "gi"), "waze"],
  [new RegExp(B + "гугл\\s*мапс" + E, "gi"), "google maps"],
  [new RegExp(B + "(?:эп?пл|апл)\\s*мапс" + E, "gi"), "apple maps"],
  [new RegExp(B + "(?:ютуб[а-яё]*|you\\s*tube)" + E, "gi"), "youtube"],
  [new RegExp(B + "(?:ватсап[а-яё]*|вотсап[а-яё]*|вацап[а-яё]*)" + E, "gi"), "whatsapp"],
  [new RegExp(B + "телеграмм[а-яё]*" + E, "gi"), "телеграм"],
];

const UNITS_RU: Record<string, number> = { один: 1, одну: 1, одна: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9 };
const NUM_RU: Record<string, number> = {
  ...UNITS_RU, десять: 10, одиннадцать: 11, двенадцать: 12, пятнадцать: 15, двадцать: 20,
  тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, сто: 100,
};
const UNITS_EN: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const NUM_EN: Record<string, number> = { ...UNITS_EN, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, eighty: 80, hundred: 100 };

function numberWords(t: string): string {
  let s = t
    .replace(new RegExp(B + "полчаса" + E, "gi"), "30 минут")
    .replace(new RegExp(B + "полтора\\s+часа" + E, "gi"), "90 минут")
    .replace(/\bhalf\s+an\s+hour\b/gi, "30 minutes");
  s = s.replace(new RegExp(B + "(двадцать|тридцать|сорок|пятьдесят)\\s+(" + Object.keys(UNITS_RU).join("|") + ")" + E, "gi"),
    (_m, a: string, b: string) => String(NUM_RU[a.toLowerCase()] + UNITS_RU[b.toLowerCase()]));
  s = s.replace(new RegExp("\\b(twenty|thirty|forty|fifty)[\\s-]+(" + Object.keys(UNITS_EN).join("|") + ")\\b", "gi"),
    (_m, a: string, b: string) => String(NUM_EN[a.toLowerCase()] + UNITS_EN[b.toLowerCase()]));
  s = s.replace(new RegExp(B + "(" + Object.keys(NUM_RU).join("|") + ")" + E, "gi"), (m) => String(NUM_RU[m.toLowerCase()]));
  s = s.replace(new RegExp("\\b(" + Object.keys(NUM_EN).join("|") + ")\\b", "gi"), (m) => String(NUM_EN[m.toLowerCase()]));
  return s;
}

export function stripFillers(raw: string): string {
  let s = String(raw || "").replace(/[«»„“"'\u2018\u2019]/g, "").replace(/[,!?;…]+/g, " ");
  for (const [re, rep] of ASR_FIXES) s = s.replace(re, rep);
  s = s.replace(/\b(find|show|get|give)\s+me\b/gi, "$1");
  s = s.replace(FILLER_RE, " ");
  s = numberWords(s);
  s = s.replace(/(?<=(?:на|в|at)\s)(\d{1,2})\s+(\d{2})(?!\d)/gi, "$1:$2");
  s = s.replace(/\s+/g, " ").replace(/^[\s.:-]+|[\s.]+$/g, "").trim();
  const re1 = s.match(/^(.+?)\s+(поехали|едем|найди|покажи)$/i);
  if (re1) s = re1[2] + " " + re1[1];
  return s;
}

const TRAILING_RE = new RegExp(
  "(?:^|\\s)(в|во|на|до|к|ко|по|с|со|для|про|из|от|и|или|а|что|где|куда|около|возле|to|at|in|into|for|and|or|the|a|an|of|on|from|with|near|me)$", "i");
const BARE_VERB_RE = new RegExp(
  "^(найди|найти|поищи|покажи|открой|запусти|позвони|набери|напиши|отправь|поехали|едем|маршрут|проложи маршрут|включи|выключи|поставь|напомни|запиши|где|где ближайш[а-яё]*|ближайш[а-яё]*|нужн[аоы]?|find|show|open|launch|call|dial|text|send|navigate|drive|go|play|set|remind|where|where is|wheres|nearest|search)$", "i");

export function isIncompletePhrase(raw: string): boolean {
  const t = stripFillers(raw).trim();
  if (!t) return true;
  return TRAILING_RE.test(t) || BARE_VERB_RE.test(t);
}

export function clarifyQuestion(raw: string, lang: Lang): string {
  const t = stripFillers(raw).toLowerCase();
  const ru = lang === "ru";
  if (/^(найди|найти|поищи|покажи|где|ближайш|нужн|find|show|where|nearest|search)/.test(t)) return ru ? "Что найти?" : "What should I find?";
  if (/^(позвони|набери|call|dial)/.test(t)) return ru ? "Кому позвонить?" : "Who should I call?";
  if (/^(напиши|отправь|text|send)/.test(t)) return ru ? "Кому и что написать?" : "Who should I message, and what?";
  if (/^(поехали|едем|маршрут|проложи|navigate|drive|go)/.test(t)) return ru ? "Куда едем?" : "Where to?";
  if (/^(открой|запусти|open|launch)/.test(t)) return ru ? "Что открыть?" : "What should I open?";
  return ru ? "Договори, пожалуйста: что сделать?" : "Please finish: what should I do?";
}

export function looksMultiStep(raw: string): boolean {
  return /(?<![a-zа-яё])(и\s+потом|а\s+потом|потом|затем|после\s+этого|а\s+ещё|and\s+then|then|after\s+that|also)(?![a-zа-яё])/i.test(raw);
}
