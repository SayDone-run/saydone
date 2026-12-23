import type { KeyOwner, SpeechServiceId } from "./types";

export interface SpeechService {
  id: SpeechServiceId;
  label: string;
  /** Whose saved key the service uses. The key is the person's own. */
  keyProvider?: KeyOwner;
  listens: boolean;
  speaks: boolean;
  /** Plain words about price and privacy, shown under the choice. */
  note: string;
  keyUrl?: string;
}

export const SPEECH_SERVICES: SpeechService[] = [
  {
    id: "auto",
    label: "Automatic",
    listens: true,
    speaks: true,
    note: "OpenAI if you saved its key, otherwise this computer.",
  },
  {
    id: "computer",
    label: "This computer",
    listens: true,
    speaks: true,
    note: "Free and offline. Your voice stays on this computer.",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    keyProvider: "gemini",
    listens: true,
    speaks: true,
    note: "Your own key. Has a free plan with daily limits; on it Google may use what you send to improve its products.",
    keyUrl: "https://aistudio.google.com/apikey",
  },
  {
    id: "groq",
    label: "Groq",
    keyProvider: "groq",
    listens: true,
    speaks: false,
    note: "Your own key. Has a free plan with daily limits.",
    keyUrl: "https://console.groq.com/keys",
  },
  {
    id: "elevenlabs",
    label: "ElevenLabs",
    keyProvider: "elevenlabs",
    listens: true,
    speaks: false,
    note: "Your own key. Has a free plan with a monthly limit.",
    keyUrl: "https://elevenlabs.io/app/settings/api-keys",
  },
  {
    id: "deepgram",
    label: "Deepgram",
    keyProvider: "deepgram",
    listens: true,
    speaks: false,
    note: "Your own key. Gives a starting credit, then paid by use.",
    keyUrl: "https://console.deepgram.com",
  },
  {
    id: "mistral",
    label: "Mistral",
    keyProvider: "mistral",
    listens: true,
    speaks: false,
    note: "Your own key. Paid by use to Mistral.",
    keyUrl: "https://console.mistral.ai/api-keys",
  },
  {
    id: "xai",
    label: "Grok Voice",
    keyProvider: "xai",
    listens: true,
    speaks: true,
    note: "Your own key. Paid by use to xAI.",
    keyUrl: "https://console.x.ai",
  },
  {
    id: "openai",
    label: "OpenAI",
    keyProvider: "openai",
    listens: true,
    speaks: true,
    note: "Your own key. Paid by use to OpenAI.",
    keyUrl: "https://platform.openai.com/api-keys",
  },
];

export function getSpeechService(id: SpeechServiceId | undefined): SpeechService {
  return SPEECH_SERVICES.find((s) => s.id === id) ?? SPEECH_SERVICES[0];
}

/**
 * The service that will really be used. Without its key the computer does the work:
 * a voice is never sent to a service the person did not choose.
 */
export function resolveSpeech(
  wanted: SpeechServiceId | undefined,
  hasKey: (provider: KeyOwner) => boolean,
): Exclude<SpeechServiceId, "auto"> {
  const service = getSpeechService(wanted);
  if (service.id === "auto") return hasKey("openai") ? "openai" : "computer";
  if (service.keyProvider && !hasKey(service.keyProvider)) return "computer";
  return service.id;
}
