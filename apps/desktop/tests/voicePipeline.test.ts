import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { SystemTtsAdapter, WhisperSttAdapter } from "../src/main/voice/adapters";
import { speakOnline, transcribeOnline } from "../src/main/voice/cloudSpeech";
import { resolveSpeech } from "../src/shared/speech";
import { SUPPORTED_LANGUAGES } from "../src/shared/voices";
import { VoicePipeline } from "../src/main/voice/pipeline";

describe("Full-Duplex Voice Pipeline & Barge-In (<150ms)", () => {
  it("immediately aborts in-flight turn AbortSignal on barge-in under 150ms", () => {
    const pipeline = new VoicePipeline();
    const signal = pipeline.createTurnAbortSignal();
    expect(signal.aborted).toBe(false);

    const snap = pipeline.triggerBargeIn();
    expect(signal.aborted).toBe(true);
    expect(snap.state).toBe("listening");
    expect(snap.bargeInLatencyMs).toBeLessThan(150);
  });

  it("submits multipart audio cleanly to Whisper STT API when BYOK key is set", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ text: "Open Firefox on Linux" }), { status: 200 }),
    );
    const stt = new WhisperSttAdapter({
      apiKey: "sk-test",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const text = await stt.transcribe(new Uint8Array([1, 2, 3, 4]), "en", "audio/webm");
    expect(text).toBe("Open Firefox on Linux");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect((init as RequestInit).headers).toEqual({ Authorization: "Bearer sk-test" });
  });
});

describe("Choice of speech services", () => {
  const audio = new Uint8Array([1, 2, 3]);
  const reply = (body: unknown) => vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body)));
  const call = (f: unknown) => ({ apiKey: "k", fetchImpl: f as typeof fetch });

  it("never sends the voice to a service without its key, or to one that was not chosen", () => {
    const all = () => true;
    expect(resolveSpeech("xai", () => false)).toBe("computer");
    expect(resolveSpeech("computer", all)).toBe("computer");
    expect(resolveSpeech(undefined, (p) => p === "gemini")).toBe("computer");
    expect(resolveSpeech(undefined, all)).toBe("openai");
    expect(resolveSpeech("gemini", all)).toBe("gemini");
  });

  it("asks each service in its own way", async () => {
    const form = reply({ text: " привет " });
    for (const [id, host] of [["xai", "api.grok.com"], ["groq", "api.groq.com"], ["mistral", "api.mistral.ai"], ["elevenlabs", "api.elevenlabs.io"]] as const) {
      expect(await transcribeOnline(id, audio, "ru", "audio/wav", call(form))).toBe("привет");
      const [url, init] = form.mock.calls.at(-1)!;
      expect(new URL(url).host).toBe(host);
      // Grok ignores what comes after the file.
      expect([...(init.body as FormData).keys()].at(-1)).toBe("file");
    }
    const deep = reply({ results: { channels: [{ alternatives: [{ transcript: "hola" }] }] } });
    expect(await transcribeOnline("deepgram", audio, "auto", "audio/wav", call(deep))).toBe("hola");
    expect(deep.mock.calls[0][0]).toContain("detect_language=true");
    const gem = reply({ choices: [{ message: { content: "добрый день" } }] });
    expect(await transcribeOnline("gemini", audio, "auto", "audio/wav", call(gem))).toBe("добрый день");
  });

  it("gives bare sound samples from Gemini a header, and keeps ready files", async () => {
    const sound = (mimeType: string, data: string) => reply({ candidates: [{ content: { parts: [{ inlineData: { mimeType, data } }] } }] });
    const wav = Buffer.from(await speakOnline("gemini", "a", "nova", call(sound("audio/L16;rate=24000", "AAAA"))), "base64");
    expect(wav.toString("latin1", 0, 4)).toBe("RIFF");
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(await speakOnline("gemini", "a", "nova", call(sound("audio/wav", "UklGRg==")))).toBe("UklGRg==");
  });

  it("answers with the computer's voice when the free limit is used up", async () => {
    const refused = vi.fn(async () => new Response("limit", { status: 429 }));
    const tts = new SystemTtsAdapter({ service: "gemini", ...call(refused) });
    delete process.env.SAYDONE_DISABLE_TTS;
    expect(await tts.speak("ok", "nova", new AbortController().signal)).toEqual({});
    expect(refused).toHaveBeenCalledOnce();
  });

  it("offers every language of the built-in model by name", () => {
    expect(SUPPORTED_LANGUAGES.length).toBe(101);
    expect(SUPPORTED_LANGUAGES.find((l) => l.code === "ka")?.label).toContain("Georgian");
  });
});

describe("The Mac's own voice", () => {
  it("picks a voice of the spoken language, and reads the text as text", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sd-say-"));
    const log = path.join(dir, "log");
    fs.writeFileSync(
      path.join(dir, "say"),
      `#!/bin/sh\nif [ "$2" = "?" ]; then printf 'Eddy (German (Germany)) de_DE    # Hallo\\nLesya               uk_UA    # Привіт\\n'; else for a in "$@"; do echo "$a" >> "${log}"; done; fi\n`,
      { mode: 0o755 },
    );
    const before = process.env.PATH;
    const off = process.env.SAYDONE_DISABLE_TTS;
    process.env.PATH = `${dir}:${before}`;
    delete process.env.SAYDONE_DISABLE_TTS;
    try {
      await new SystemTtsAdapter({ platform: "darwin" }).speak('Привіт, "$(id)" їжак', "nova", new AbortController().signal);
      expect(fs.readFileSync(log, "utf8")).toBe('-v\nLesya\n--\nПривіт, "$(id)" їжак\n');
    } finally {
      process.env.PATH = before;
      if (off !== undefined) process.env.SAYDONE_DISABLE_TTS = off;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
