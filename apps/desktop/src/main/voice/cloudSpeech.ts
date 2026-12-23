import type { SpeechServiceId } from "../../shared/types";

export type CloudSpeechId = Exclude<SpeechServiceId, "auto" | "computer">;

interface CallOptions {
  apiKey: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

const GEMINI = "https://generativelanguage.googleapis.com/v1beta";

/** Services with OpenAI's way of sending a recording: a form with the file. */
const FORM_SERVICES: Record<"openai" | "groq" | "xai" | "mistral" | "elevenlabs", { url: string; model: string }> = {
  mistral: { url: "https://api.mistral.ai/v1/audio/transcriptions", model: "voxtral-mini-latest" },
  elevenlabs: { url: "https://api.elevenlabs.io/v1/speech-to-text", model: "scribe_v2" },
  openai: { url: "https://api.openai.com/v1/audio/transcriptions", model: "whisper-1" },
  groq: { url: "https://api.groq.com/openai/v1/audio/transcriptions", model: "whisper-large-v3-turbo" },
  xai: { url: "https://api.grok.com/v1/stt", model: "grok-voice-transcribe-2.0" },
};

type SpeakingId = "openai" | "xai" | "gemini";

export function isSpeaking(service: CloudSpeechId): service is SpeakingId {
  return service === "openai" || service === "xai" || service === "gemini";
}

/** Each service has its own voices; ours are matched by character. */
const VOICES: Record<SpeakingId, { fallback: string; bySlug: Record<string, string> }> = {
  openai: {
    fallback: "nova",
    bySlug: {
      lyra: "shimmer",
      nova: "nova",
      vega: "alloy",
      astra: "sage",
      kael: "echo",
      orion: "ash",
      zenith: "onyx",
      atlas: "onyx",
      kronos: "onyx",
      solon: "onyx",
    },
  },
  xai: {
    fallback: "eve",
    bySlug: { lyra: "ara", nova: "eve", vega: "eve", astra: "ara", kael: "rex", orion: "rex", zenith: "rex", atlas: "rex", kronos: "rex", solon: "rex" },
  },
  gemini: {
    fallback: "Kore",
    bySlug: {
      lyra: "Zephyr",
      nova: "Kore",
      vega: "Leda",
      astra: "Aoede",
      kael: "Puck",
      orion: "Fenrir",
      zenith: "Orus",
      atlas: "Charon",
      kronos: "Charon",
      solon: "Charon",
    },
  },
};

async function failure(name: string, res: Response): Promise<Error> {
  const body = await res.text().catch(() => "");
  return new Error(`${name} HTTP ${res.status}: ${body.slice(0, 160)}`);
}

export async function transcribeOnline(
  service: CloudSpeechId,
  audio: Uint8Array,
  language: string,
  mimeType: string,
  opts: CallOptions,
): Promise<string> {
  const fetchFn = opts.fetchImpl ?? fetch;
  const lang = language && language !== "auto" ? language : "";
  const wav = mimeType.includes("wav");

  if (service === "gemini") {
    const res = await fetchFn(`${GEMINI}/openai/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.apiKey}` },
      body: JSON.stringify({
        model: "gemini-3.5-transcribe",
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text:
                  "Write down exactly what is said, in the language it is said in. Only the words, nothing else." +
                  (lang ? ` The language is most likely: ${lang}.` : ""),
              },
              {
                type: "input_audio",
                input_audio: { data: Buffer.from(audio).toString("base64"), format: wav ? "wav" : "webm" },
              },
            ],
          },
        ],
      }),
      signal: opts.signal,
    });
    if (!res.ok) throw await failure("Gemini speech", res);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return (data.choices?.[0]?.message?.content ?? "").trim();
  }

  if (service === "deepgram") {
    const query = `model=nova-3&smart_format=true&${lang ? `language=${encodeURIComponent(lang)}` : "detect_language=true"}`;
    const res = await fetchFn(`https://api.deepgram.com/v1/listen?${query}`, {
      method: "POST",
      headers: { "Content-Type": mimeType, Authorization: `Token ${opts.apiKey}` },
      body: Buffer.from(audio),
      signal: opts.signal,
    });
    if (!res.ok) throw await failure("deepgram speech", res);
    const data = (await res.json()) as { results?: { channels?: { alternatives?: { transcript?: string }[] }[] } };
    return (data.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? "").trim();
  }

  const target = FORM_SERVICES[service];
  const eleven = service === "elevenlabs";
  const form = new FormData();
  form.append(eleven ? "model_id" : "model", target.model);
  if (lang) form.append(eleven ? "language_code" : "language", lang);
  // Grok ignores fields that come after the file.
  form.append("file", new Blob([Buffer.from(audio)], { type: mimeType }), `utterance.${wav ? "wav" : "webm"}`);
  const res = await fetchFn(target.url, {
    method: "POST",
    headers: eleven ? { "xi-api-key": opts.apiKey } : { Authorization: `Bearer ${opts.apiKey}` },
    body: form,
    signal: opts.signal,
  });
  if (!res.ok) throw await failure(`${service} speech`, res);
  const data = (await res.json()) as { text?: string };
  return (data.text ?? "").trim();
}

/** Bare sound samples need a header before a player accepts them. */
export function pcmToWav(pcm: Buffer, sampleRate: number): Buffer {
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + pcm.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(sampleRate, 24);
  head.writeUInt32LE(sampleRate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

/** Returns mp3 or wav as base64. */
export async function speakOnline(
  service: SpeakingId,
  text: string,
  voiceSlug: string,
  opts: CallOptions,
): Promise<string> {
  const fetchFn = opts.fetchImpl ?? fetch;
  const voice = VOICES[service].bySlug[voiceSlug] ?? VOICES[service].fallback;

  if (service === "gemini") {
    const res = await fetchFn(`${GEMINI}/models/gemini-3.8-flash-lite-tts:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": opts.apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
      }),
      signal: opts.signal,
    });
    if (!res.ok) throw await failure("Gemini voice", res);
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] } }[];
    };
    const sound = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!sound?.data) throw new Error("Gemini voice: no sound in the answer");
    if (!/l16|pcm/i.test(sound.mimeType ?? "")) return sound.data;
    const rate = Number(/rate=(\d+)/.exec(sound.mimeType ?? "")?.[1] ?? 24000);
    return pcmToWav(Buffer.from(sound.data, "base64"), rate).toString("base64");
  }

  const [url, body] =
    service === "xai"
      ? ["https://api.grok.com/v1/tts", { text, voice_id: voice, language: "auto" }]
      : ["https://api.openai.com/v1/audio/speech", { model: "gpt-4o-mini-tts", voice, input: text, response_format: "mp3" }];
  const res = await fetchFn(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.apiKey}` },
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  if (!res.ok) throw await failure(`${service} voice`, res);
  return Buffer.from(await res.arrayBuffer()).toString("base64");
}
