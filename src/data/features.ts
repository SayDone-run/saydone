/**
 * Single source of truth for SayDone feature status on the website.
 * To launch a feature, change its status from "soon" to "available" here.
 * Every page, the FAQ and the download buttons read from this file.
 */
export type FeatureStatus = "available" | "soon";

export interface Feature {
  label: string;
  status: FeatureStatus;
}

export const FEATURES = {
  // Available in the desktop app today (verified in apps/desktop source)
  chromeControl: { label: "Chrome control through page structure: open, read, click, type, scroll, tabs", status: "available" },
  multiStep: { label: "Multi-step commands with the model you choose", status: "available" },
  confirmGuard: { label: "Confirmation before send, delete or pay, then resume", status: "available" },
  sensitiveBlock: { label: "Blocks banking, wallet, payment, password and 2FA pages and fields", status: "available" },
  browserProfile: { label: "Separate persistent browser profile with a Clear data button", status: "available" },
  appsClipboard: { label: "Open and focus apps, clipboard, notifications, media keys", status: "available" },
  localFiles: { label: "List, search and organize local files", status: "available" },
  systemVoice: { label: "Spoken replies through your system voice", status: "available" },
  toneModes: { label: "Polite, Direct and Unfiltered reply tone", status: "available" },
  providers: { label: "Ollama, LM Studio, Groq, Gemini, OpenRouter, GitHub Models, OpenAI, Claude, xAI Grok, custom URL", status: "available" },
  studioVoices: { label: "OpenAI voices with your own OpenAI key", status: "available" },
  installers: { label: "Public installers for Windows and Linux with checksums", status: "available" },

  // Not available yet
  nativeAppControl: { label: "Clicking and typing inside native apps (Accessibility / UI Automation)", status: "soon" },
  screenVision: { label: "Smart Screen Vision", status: "soon" },
  messengers: { label: "Sending in messengers with Chat-Header Lock", status: "soon" },
  killSwitch: { label: "Double-Esc instant stop", status: "soon" },
  bargeIn: { label: "Talk over SayDone to interrupt (Silero VAD)", status: "soon" },
  offlineSpeech: { label: "Bundled offline speech recognition", status: "available" },
  wakeWord: { label: "Wake word", status: "soon" },
  showOnce: { label: "Show Once macros", status: "soon" },
  screenWatcher: { label: "Screen Watcher alerts", status: "soon" },
  parallelTasks: { label: "Parallel tasks", status: "soon" },
  scheduling: { label: "Scheduled routines", status: "soon" },
  newVoices: { label: "18 new SayDone voices in the desktop app", status: "soon" },
  voiceClone: { label: "Your own voice clone", status: "soon" },
  android: { label: "Android app and Drive Mode", status: "soon" },
  macInstaller: { label: "Public installer for macOS", status: "soon" },
} as const satisfies Record<string, Feature>;

export type FeatureId = keyof typeof FEATURES;

export const SOON_TEXT = "Coming soon";

export function isAvailable(id: FeatureId): boolean {
  return FEATURES[id].status === "available";
}

/** "" when available, otherwise "Coming soon". */
export function soon(id: FeatureId): string {
  return isAvailable(id) ? "" : SOON_TEXT;
}

/** Appends " (Coming soon)" to a label when the feature is not available. */
export function withStatus(id: FeatureId, text: string): string {
  return isAvailable(id) ? text : `${text} (${SOON_TEXT})`;
}

export const AVAILABLE_FEATURES = Object.values(FEATURES).filter((f) => f.status === "available");
export const SOON_FEATURES = Object.values(FEATURES).filter((f) => f.status === "soon");
