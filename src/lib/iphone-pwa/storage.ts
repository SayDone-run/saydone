/**
 * Local-only device storage for SayDone iPhone PWA.
 * Zero analytics, zero backend sync. Addresses, contacts and optional Gemini key
 * never leave the user's device (except Gemini API calls if explicitly enabled).
 */
import type { Lang, PwaSettings } from "./types.ts";

const SETTINGS_KEY = "saydone_pwa_settings_v1";
const GEMINI_KEY_STORAGE = "saydone_pwa_gemini_key_v1";

export function detectDefaultLang(): Lang {
  if (typeof navigator !== "undefined" && /^ru/i.test(navigator.language || "")) {
    return "ru";
  }
  return "ru";
}

export function getDefaultSettings(): PwaSettings {
  return {
    lang: detectDefaultLang(),
    defaultMap: "apple",
    places: { home: "", work: "" },
    contacts: [],
    speakReplies: true,
    useShortcutCallback: false,
    geminiEnabled: false,
    geminiKey: "",
    geminiModel: "gemini-3.5-flash",
  };
}

export function loadSettings(): PwaSettings {
  const defaults = getDefaultSettings();
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    const geminiKey = window.localStorage.getItem(GEMINI_KEY_STORAGE) || "";
    if (!raw) return { ...defaults, geminiKey };
    const parsed = JSON.parse(raw) as Partial<PwaSettings>;
    return {
      ...defaults,
      ...parsed,
      places: {
        home: parsed.places?.home || "",
        work: parsed.places?.work || "",
      },
      contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
      geminiEnabled: Boolean(parsed.geminiEnabled && geminiKey),
      geminiKey,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(next: PwaSettings): void {
  if (typeof window === "undefined") return;
  try {
    const { geminiKey, ...rest } = next;
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(rest));
    if (geminiKey.trim()) {
      window.localStorage.setItem(GEMINI_KEY_STORAGE, geminiKey.trim());
    } else {
      window.localStorage.removeItem(GEMINI_KEY_STORAGE);
    }
  } catch {
    // Ignore storage quota errors in private mode
  }
}
