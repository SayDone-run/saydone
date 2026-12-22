import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { SttAdapter, TtsAdapter } from "./pipeline";

const execFileAsync = promisify(execFile);

export interface WhisperSttOptions {
  apiKey?: string;
  endpoint?: string; // OpenAI or Groq Whisper compatible endpoint
  model?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Real STT Adapter:
 * 1. Uses OpenAI / Groq Whisper API when a BYOK API key is configured.
 * 2. Falls back to local Whisper CLI (whisper-cli / whisper) for offline mode.
 */
export class WhisperSttAdapter implements SttAdapter {
  private opts: WhisperSttOptions;

  constructor(opts: WhisperSttOptions = {}) {
    this.opts = opts;
  }

  public async transcribe(
    audioChunk: Uint8Array,
    language: string,
    mimeType = "audio/webm",
  ): Promise<string> {
    if (this.opts.apiKey) {
      const fetchFn = this.opts.fetchImpl ?? fetch;
      const endpoint =
        this.opts.endpoint ?? "https://api.openai.com/v1/audio/transcriptions";
      const form = new FormData();
      const ext = mimeType.includes("wav") ? "wav" : "webm";
      const blob = new Blob([Buffer.from(audioChunk)], { type: mimeType });
      form.append("file", blob, `utterance.${ext}`);
      form.append("model", this.opts.model ?? "whisper-1");
      if (language && language !== "auto") {
        form.append("language", language);
      }

      const res = await fetchFn(endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.opts.apiKey}` },
        body: form,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Whisper STT HTTP ${res.status}: ${body.slice(0, 160)}`);
      }
      const data = (await res.json()) as { text?: string };
      return (data.text ?? "").trim();
    }

    // Local offline fallback via whisper-cli / whisper binary
    const localExt = mimeType.includes("wav") ? "wav" : mimeType.includes("mp3") ? "mp3" : "webm";
    const tmpFile = path.join(os.tmpdir(), `saydone-stt-${Date.now()}.${localExt}`);
    await fs.writeFile(tmpFile, audioChunk);
    try {
      const args = ["-f", tmpFile, "-nt"];
      if (language && language !== "auto") args.push("-l", language);
      const { stdout } = await execFileAsync("whisper-cli", args, { timeout: 15000 });
      return stdout.trim();
    } catch {
      const { stdout } = await execFileAsync(
        "whisper",
        [tmpFile, "--output_format", "txt", "--fp16", "False"],
        { timeout: 30000 },
      );
      return stdout.trim();
    } finally {
      await fs.unlink(tmpFile).catch(() => {});
    }
  }
}

export interface SystemTtsOptions {
  openAiApiKey?: string;
  platform?: NodeJS.Platform;
  fetchImpl?: typeof fetch;
}

const COSMIC_TO_OPENAI_VOICE: Record<string, string> = {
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
};

/**
 * Real TTS Adapter with instant AbortSignal barge-in cancellation:
 * - Uses OpenAI TTS API when an OpenAI key is configured (returns base64 mp3 for renderer playback).
 * - Otherwise speaks locally via macOS `say`, Windows SpeechSynthesizer, or Linux `espeak-ng`/`spd-say`.
 */
export class SystemTtsAdapter implements TtsAdapter {
  private opts: SystemTtsOptions;

  constructor(opts: SystemTtsOptions = {}) {
    this.opts = opts;
  }

  public async speak(
    text: string,
    voiceSlug: string,
    signal: AbortSignal,
  ): Promise<{ audioBase64?: string }> {
    const clean = text.trim();
    if (!clean || signal.aborted || process.env.SAYDONE_DISABLE_TTS === "1") return {};

    if (this.opts.openAiApiKey) {
      const fetchFn = this.opts.fetchImpl ?? fetch;
      const res = await fetchFn("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.opts.openAiApiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini-tts",
          voice: COSMIC_TO_OPENAI_VOICE[voiceSlug] ?? "nova",
          input: clean,
          response_format: "mp3",
        }),
        signal,
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        return { audioBase64: buf.toString("base64") };
      }
    }

    const platform = this.opts.platform ?? process.platform;
    return new Promise((resolve) => {
      if (signal.aborted) return resolve({});

      const safeDarwinText = clean.startsWith("-") ? ` ${clean}` : clean;
      const [cmd, args] =
        platform === "darwin"
          ? ["say", [safeDarwinText]]
          : platform === "win32"
            ? [
                "powershell.exe",
                [
                  "-NoProfile",
                  "-Command",
                  `Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).Speak('${clean.replace(/'/g, "''")}')`,
                ],
              ]
            : ["espeak-ng", [clean]];

      const child = spawn(cmd, args, { stdio: "ignore" });
      const onAbort = () => {
        child.kill("SIGKILL");
        resolve({});
      };
      signal.addEventListener("abort", onAbort, { once: true });
      child.on("error", () => {
        signal.removeEventListener("abort", onAbort);
        resolve({});
      });
      child.on("close", () => {
        signal.removeEventListener("abort", onAbort);
        resolve({});
      });
    });
  }
}
