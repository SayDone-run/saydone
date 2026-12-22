/**
 * Request used by the hand-built Apple Shortcut "SayDone" (Siri / Action button / Back Tap / PWA input).
 * The user pastes his own key into one Text action on his iPhone. Nothing here contains a key.
 */
export const SHORTCUT_MODEL = "gemini-3.1-flash-lite";
export const SHORTCUT_URL = "https://generativelanguage.googleapis.com/v1beta/models/" + SHORTCUT_MODEL + ":generateContent";

export const SHORTCUT_ACTIONS = [
  "photo_back", "photo_front", "flashlight_on", "flashlight_off", "timer", "alarm",
  "music_play", "music_pause", "music_next", "volume", "brightness", "directions", "nearby",
  "open_app", "reminder", "note", "call", "message", "unknown",
] as const;

export const SHORTCUT_PROMPT = [
  "You convert one spoken Russian or English command for an iPhone into JSON {action, value, answer}.",
  "action must be one of: " + SHORTCUT_ACTIONS.join(", ") + ".",
  "value: timer = minutes as a number; alarm = HH:MM (24h); volume and brightness = 0-100; directions = destination;",
  "nearby = what to search on the map; open_app = app name; reminder and note = the text; call = name or number;",
  "message = 'name or number: text'; photo and flashlight and music = empty.",
  "answer: one very short phrase in the user's language that the iPhone will speak (confirmation, a short reply, or a question if unclear).",
  "Ignore filler words and politeness. Input like 'photo|back' or 'timer|10' is already an action with its value.",
  "For call and message never claim it is done: answer asks to confirm. Selfie means photo_front. If the request is unclear or not in the list, use unknown and answer briefly.",
  "Never help with banking, money transfers, crypto wallets, passwords, PIN or 2FA codes: action unknown, answer a short refusal.",
].join(" ");

export const SHORTCUT_SCHEMA = {
  type: "OBJECT",
  properties: {
    action: { type: "STRING", enum: [...SHORTCUT_ACTIONS] },
    value: { type: "STRING" },
    answer: { type: "STRING" },
  },
  required: ["action", "value", "answer"],
};

/** JSON body with a placeholder the user replaces by the Dictated Text / Shortcut Input variable. */
export const TEXT_PLACEHOLDER = "ТЕКСТ";
export function shortcutRequestBody(text: string = TEXT_PLACEHOLDER): string {
  return JSON.stringify({
    systemInstruction: { parts: [{ text: SHORTCUT_PROMPT }] },
    contents: [{ role: "user", parts: [{ text }] }],
    generationConfig: { temperature: 0, maxOutputTokens: 200, responseMimeType: "application/json", responseSchema: SHORTCUT_SCHEMA },
  });
}
