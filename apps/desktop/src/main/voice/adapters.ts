import { execFile, spawn } from "node:child_process";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { quotePowerShell } from "../os/shellQuote";
import { localSpeechAvailable, transcribeLocally, wavToSamples } from "./localWhisper";
import { type CloudSpeechId, isSpeaking, speakOnline, transcribeOnline } from "./cloudSpeech";
import type { SttAdapter, TtsAdapter } from "./pipeline";

const execFileAsync = promisify(execFile);

export interface WhisperSttOptions {
  apiKey?: string;
  /** Which service the key belongs to. */
  service?: CloudSpeechId;
  localModelPath?: string;
  fetchImpl?: typeof fetch;
}

function findExecutable(name: string, extraPaths: string[]): string {
  for (const p of extraPaths) {
    if (fsSync.existsSync(p)) return p;
  }
  return name;
}

function findLocalWhisperModel(explicit?: string): string | undefined {
  const candidates = [
    explicit,
    process.env.SAYDONE_WHISPER_MODEL,
    path.join(os.homedir(), ".local", "share", "saydone", "ggml-base.bin"),
    path.join(os.homedir(), ".local", "share", "saydone", "ggml-tiny.bin"),
    "/opt/homebrew/share/whisper-cpp/ggml-base.bin",
    "/opt/homebrew/share/whisper-cpp/ggml-tiny.bin",
    "/usr/local/share/whisper-cpp/ggml-base.bin",
    "/usr/local/share/whisper-cpp/ggml-tiny.bin",
  ].filter((v): v is string => Boolean(v));
  return candidates.find((p) => fsSync.existsSync(p));
}

/**
 * Real STT Adapter:
 * 1. Uses the chosen online service when its key is saved.
 * 2. Without a key or without internet, uses the speech model that comes with the app.
 * 3. Falls back to an installed Whisper program (whisper-cli / whisper).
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
    signal?: AbortSignal,
  ): Promise<string> {
    const samples = localSpeechAvailable() ? wavToSamples(audioChunk) : null;
    if (this.opts.apiKey) {
      try {
        return await transcribeOnline(this.opts.service ?? "openai", audioChunk, language, mimeType, {
          apiKey: this.opts.apiKey,
          signal,
          fetchImpl: this.opts.fetchImpl,
        });
      } catch (err) {
        // No internet, or the service refused: the computer can still do it.
        if (signal?.aborted || !samples) throw err;
      }
    }
    if (samples) return transcribeLocally(samples, language, signal);
    return this.transcribeWithProgram(audioChunk, language, mimeType, signal);
  }

  /** Uses whisper-cli (whisper-cpp) or whisper, if the person has installed one. */
  private async transcribeWithProgram(audioChunk: Uint8Array, language: string, mimeType: string, signal?: AbortSignal): Promise<string> {
    const isWav = mimeType.includes("wav");
    const ext = isWav ? "wav" : mimeType.includes("mp3") ? "mp3" : "webm";
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tmpInput = path.join(os.tmpdir(), `saydone-stt-${stamp}.${ext}`);
    const tmpWav = path.join(os.tmpdir(), `saydone-stt-${stamp}-16k.wav`);
    await fs.writeFile(tmpInput, audioChunk);
    try {
      let whisperInput = tmpInput;
      if (!isWav) {
        const ffmpegBin = findExecutable("ffmpeg", [
          "/opt/homebrew/bin/ffmpeg",
          "/usr/local/bin/ffmpeg",
          "/usr/bin/ffmpeg",
        ]);
        try {
          await execFileAsync(
            ffmpegBin,
            ["-y", "-i", tmpInput, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", tmpWav],
            { timeout: 15000, signal },
          );
          whisperInput = tmpWav;
        } catch {
          // If ffmpeg is not installed, pass original file through
        }
      }

      const whisperBin = findExecutable("whisper-cli", [
        "/opt/homebrew/bin/whisper-cli",
        "/usr/local/bin/whisper-cli",
        "/usr/bin/whisper-cli",
      ]);
      const modelPath = findLocalWhisperModel(this.opts.localModelPath);
      const args: string[] = [];
      if (modelPath) args.push("-m", modelPath);
      args.push("-f", whisperInput, "-nt", "-np");
      if (language && language !== "auto") {
        args.push("-l", language);
      } else {
        args.push("-l", "auto");
      }

      const { stdout } = await execFileAsync(whisperBin, args, { timeout: 30000, signal });
      return stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("["))
        .join(" ")
        .trim();
    } catch (cliErr) {
      if (signal?.aborted) throw cliErr;
      try {
        const { stdout } = await execFileAsync(
          "whisper",
          [tmpInput, "--output_format", "txt", "--fp16", "False"],
          { timeout: 30000, signal },
        );
        return stdout.trim();
      } catch {
        throw cliErr;
      }
    } finally {
      await fs.unlink(tmpInput).catch(() => {});
      await fs.unlink(tmpWav).catch(() => {});
    }
  }
}

export interface SystemTtsOptions {
  apiKey?: string;
  /** Which service the key belongs to. */
  service?: CloudSpeechId;
  platform?: NodeJS.Platform;
  fetchImpl?: typeof fetch;
}

/**
 * Real TTS Adapter with instant AbortSignal barge-in cancellation:
 * - Uses the chosen online service when its key is saved (returns base64 sound for renderer playback).
 * - Otherwise, or when that service refuses, speaks locally via macOS `say`, Windows SpeechSynthesizer, or Linux `espeak-ng`/`spd-say`.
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

    const service = this.opts.service ?? "openai";
    if (this.opts.apiKey && isSpeaking(service)) {
      try {
        return {
          audioBase64: await speakOnline(service, clean, voiceSlug, {
            apiKey: this.opts.apiKey,
            signal,
            fetchImpl: this.opts.fetchImpl,
          }),
        };
      } catch {
        // No internet, or the free limit is used up: the computer answers with its own voice.
        if (signal.aborted) return {};
      }
    }

    const platform = this.opts.platform ?? process.platform;
    return new Promise((resolve) => {
      if (signal.aborted) return resolve({});

      // A voice of another language reads Russian letter by letter or not at all.
      const lang = /[а-яё]/i.test(clean) ? (/[іїєґ]/i.test(clean) ? "uk" : "ru") : "";
      const safeDarwinText = clean.startsWith("-") ? ` ${clean}` : clean;
      const [cmd, args] =
        platform === "darwin"
          ? lang
            ? // The first voice of that language which the Mac has; without one, the voice chosen in the system.
              ["sh", ["-c", `v=$(say -v '?' | sed -n 's/  *${lang}_.*//p' | head -1); if [ -n "$v" ]; then exec say -v "$v" -- "$0"; else exec say -- "$0"; fi`, clean]]
            : ["say", [safeDarwinText]]
          : platform === "win32"
            ? [
                "powershell.exe",
                [
                  "-NoProfile",
                  "-Command",
                  `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $v = $s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq '${lang}' } | Select-Object -First 1; if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }; $s.Speak(${quotePowerShell(clean)})`,
                ],
              ]
            : ["espeak-ng", [...(lang ? ["-v", lang] : []), "--", clean]];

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
