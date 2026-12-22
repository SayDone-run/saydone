/**
 * Optional Gemini interpreter (off by default, user's own key, stored only on the device).
 * Every step Gemini returns is converted back into a canonical command and passes
 * through SayDone's own parser and safety gate, so Gemini can never bypass them.
 */
import type { Lang, ParsedAction } from "./types.ts";
import { parseCommand, type ParseContext } from "./parser.ts";

export const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";
export const FALLBACK_GEMINI_MODELS = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
export const LEGACY_GEMINI_MODELS = ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"];

export type GeminiErrorCode = "bad_key" | "quota" | "network" | "busy" | "not_understood";
export type GeminiResult =
  | { ok: true; actions: ParsedAction[]; clarify?: string; model: string }
  | { ok: false; error: GeminiErrorCode };

export interface GeminiOptions {
  lang: Lang;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  totalBudgetMs?: number;
  retryDelayMs?: number;
  online?: boolean;
}

const SYSTEM = [
  "You turn a spoken Russian or English request for an iPhone voice assistant into a JSON plan.",
  "Return JSON: {\"steps\":[{\"command\":\"...\"}],\"clarify\":\"\"}.",
  "Each step is ONE canonical command in the user's language, in the order to perform, at most 5 steps.",
  "Canonical command forms (Russian; English equivalents are fine for English requests):",
  "'поехали <место>', 'пешком до <место>', 'на транспорте до <место>', 'поехали домой', 'маршрут на работу',",
  "'найди <что угодно>' (map search for any place or business, e.g. 'найди заправку', 'найди Rimi', 'найди шиномонтаж'),",
  "'позвони <имя или номер>', 'напиши смс <имя или номер>: <текст>', 'напиши в whatsapp <имя или номер>: <текст>',",
  "'напиши в telegram <@user или имя>: <текст>', 'отправь письмо <email>: <текст>',",
  "'поставь будильник на HH:MM', 'таймер на N минут', 'включи фонарик', 'выключи фонарик', 'включи музыку', 'пауза', 'следующий трек',",
  "'напомни <текст>', 'добавь в календарь <событие> в HH:MM', 'запиши заметку <текст>', 'умный дом сцена <имя>', 'заряд батареи',",
  "'сделай фото', 'сделай селфи', 'включи фокус <имя>', 'громкость <0-100>', 'яркость <0-100>', 'найди в youtube <запрос>', 'погугли <запрос>', 'открой <приложение или сайт>'.",
  "For questions needing information (weather, facts, prices) use 'погугли <запрос>'.",
  "Write commands in the same language as the request. Drop filler words and politeness. Keep names, places and message text exactly as said.",
  "If the request is unfinished or unclear, return steps=[] and put ONE short question in the user's language into clarify.",
  "If it involves banking, money transfers, crypto wallets, passwords, PIN, 2FA codes or payment cards, return steps=[{\"command\":\"BLOCKED\"}].",
].join("\n");

const SCHEMA = {
  type: "OBJECT",
  properties: {
    steps: { type: "ARRAY", items: { type: "OBJECT", properties: { command: { type: "STRING" } }, required: ["command"] } },
    clarify: { type: "STRING" },
  },
  required: ["steps"],
};

type Attempt = { kind: "ok"; text: string } | { kind: "bad_key" | "quota" | "busy" | "network" | "skip" };

async function callModel(model: string, key: string, raw: string, f: typeof fetch, timeoutMs: number): Promise<Attempt> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await f("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: ctrl.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: raw }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 1024, responseMimeType: "application/json", responseSchema: SCHEMA },
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
      return { kind: "ok", text };
    }
    let body = "";
    try { body = await res.text(); } catch { /* ignore */ }
    if (res.status === 400 && /API_KEY_INVALID|API key not valid|API key expired/i.test(body)) return { kind: "bad_key" };
    if (res.status === 401 || res.status === 403) return { kind: "bad_key" };
    if (res.status === 429) return { kind: "quota" };
    if (res.status >= 500) return { kind: "busy" };
    return { kind: "skip" };
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") return { kind: "busy" };
    return { kind: "network" };
  } finally {
    clearTimeout(t);
  }
}

export function planToActions(text: string, ctx: ParseContext, lang: Lang): { actions: ParsedAction[]; clarify?: string } | null {
  let plan: { steps?: { command?: string }[]; clarify?: string };
  try {
    plan = JSON.parse(text.replace(/^```(?:json)?|```$/g, "").trim());
  } catch {
    return null;
  }
  const actions: ParsedAction[] = [];
  for (const step of (plan.steps || []).slice(0, 5)) {
    const cmd = String(step?.command || "").trim();
    if (!cmd) continue;
    if (cmd === "BLOCKED") {
      const msg = lang === "ru"
        ? "SayDone не работает с банками, переводами, кошельками, паролями и кодами."
        : "SayDone does not handle banking, transfers, wallets, passwords, or codes.";
      actions.push({ kind: "blocked", title: lang === "ru" ? "Заблокировано правилами безопасности" : "Blocked by safety rules", summary: msg, spoken: msg });
      continue;
    }
    const parsed = parseCommand(cmd, ctx);
    if (parsed.kind !== "unknown") actions.push(parsed);
  }
  const clarify = String(plan.clarify || "").trim();
  return { actions, clarify: actions.length ? undefined : clarify || undefined };
}

export async function interpretWithGemini(raw: string, key: string, model: string, ctx: ParseContext, opts: GeminiOptions): Promise<GeminiResult> {
  const f = opts.fetchImpl || fetch;
  const online = opts.online ?? (typeof navigator === "undefined" ? true : navigator.onLine !== false);
  if (!online) return { ok: false, error: "network" };
  if (!key.trim()) return { ok: false, error: "bad_key" };
  const timeoutMs = opts.timeoutMs ?? 8000;
  const deadline = Date.now() + (opts.totalBudgetMs ?? 15000);
  const retryDelay = opts.retryDelayMs ?? 500;
  const models = [model || DEFAULT_GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS].filter((m, i, a) => m && a.indexOf(m) === i);

  let sawQuota = false, sawBusy = false, sawUnparsed = false;
  for (const m of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const left = deadline - Date.now();
      if (left < 800) break;
      const r = await callModel(m, key.trim(), raw, f, Math.min(timeoutMs, left));
      if (r.kind === "ok") {
        const plan = planToActions(r.text, ctx, opts.lang);
        if (!plan) { sawUnparsed = true; break; }
        if (!plan.actions.length && !plan.clarify) return { ok: false, error: "not_understood" };
        return { ok: true, actions: plan.actions, clarify: plan.clarify, model: m };
      }
      if (r.kind === "bad_key") return { ok: false, error: "bad_key" };
      if (r.kind === "network") return { ok: false, error: "network" };
      if (r.kind === "skip") break;
      if (r.kind === "quota") sawQuota = true;
      if (r.kind === "busy") sawBusy = true;
      if (attempt === 0) await new Promise((res) => setTimeout(res, retryDelay));
    }
  }
  if (sawBusy) return { ok: false, error: "busy" };
  if (sawQuota) return { ok: false, error: "quota" };
  if (sawUnparsed) return { ok: false, error: "not_understood" };
  return { ok: false, error: "busy" };
}

export function describeGeminiError(code: GeminiErrorCode, lang: Lang): ParsedAction {
  const ru = lang === "ru";
  const map: Record<GeminiErrorCode, [string, string, string, string]> = {
    bad_key: ["Ключ Gemini не подходит", "Google не принял ключ. Проверь его в Настройках.", "Gemini key rejected", "Google did not accept the key. Check it in Settings."],
    quota: ["Лимит Gemini исчерпан", "Бесплатный лимит на сейчас закончился. Попробуй через минуту или скажи короче, например «найди заправку».", "Gemini limit reached", "The free limit is used up for now. Try again in a minute or use a short command."],
    network: ["Нет интернета", "Без сети Gemini недоступен. Короткие команды вроде «поехали домой» работают и так.", "No internet", "Gemini needs a connection. Short commands like \"drive home\" still work."],
    busy: ["Gemini сейчас перегружен", "Серверы Google не ответили вовремя. Попробуй ещё раз через несколько секунд.", "Gemini is busy", "Google's servers did not answer in time. Try again in a few seconds."],
    not_understood: ["Не понял, что сделать", "Скажи иначе, например: «найди аптеку рядом» или «поехали домой».", "I didn't get that", "Try saying it differently, e.g. \"find a pharmacy nearby\"."],
  };
  const v = map[code];
  return { kind: "unknown", title: ru ? v[0] : v[2], summary: ru ? v[1] : v[3], spoken: ru ? v[0] : v[2], meta: { error: code } };
}
