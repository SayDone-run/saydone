/**
 * Optional client-side Gemini intent parser.
 * Strictly OFF by default. Uses ONLY the user's own API key entered in Settings
 * and stored locally on their device. Output is re-parsed through our local
 * rule parser & safety gate so Gemini can never bypass safety rules.
 */
import type { ParsedAction, PwaSettings } from "./types.ts";
import { parseCommand, type ParseContext } from "./parser.ts";

export async function parseWithOptionalGemini(
  rawText: string,
  settings: PwaSettings,
  ctx: ParseContext
): Promise<ParsedAction | null> {
  if (!settings.geminiEnabled || !settings.geminiKey.trim()) return null;

  const model = settings.geminiModel || "gemini-3.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(settings.geminiKey.trim())}`;

  const systemPrompt =
    "You convert a natural Russian or English voice request for an iPhone assistant into ONE short canonical command string that matches one of these patterns: " +
    "'поехали <destination>', 'пешком <destination>', 'найди заправку рядом', 'найди еду рядом', 'найди парковку рядом', 'найди аптеку рядом', " +
    "'позвони <name or phone>', 'напиши смс <name or phone>: <text>', 'напиши в whatsapp <name or phone>: <text>', 'напиши в telegram <@user or name>: <text>', " +
    "'отправь письмо <email>: <text>', 'поставь будильник на HH:MM', 'таймер на N минут', 'включи фонарик', 'выключи фонарик', " +
    "'включи музыку', 'пауза', 'следующий трек', 'напомни <text>', 'добавь в календарь <event>', 'запиши заметку <text>', " +
    "'умный дом сцена <name>', 'заряд батареи', 'включи фокус <name>', 'громкость <0-100>', 'яркость <0-100>', 'найди в youtube <query>', 'найди <query>'. " +
    "Return ONLY the single canonical command line, no markdown, no explanation. If it involves banking, passwords, 2FA, or payments, return 'BLOCKED'.";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: `${systemPrompt}\n\nUser request: ${rawText}` }],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 80,
        },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const canonical = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
    if (!canonical || canonical === "BLOCKED") return null;
    const parsed = parseCommand(canonical, ctx);
    return parsed.kind === "unknown" ? null : parsed;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
