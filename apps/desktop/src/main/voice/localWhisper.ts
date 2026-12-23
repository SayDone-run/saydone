import fs from "node:fs";
import path from "node:path";
import { importEsm } from "../esmImport";

/**
 * Speech recognition on this computer, without internet or a key.
 * The model (openai/whisper-small, Apache-2.0) comes with the installer.
 */
const MODEL = "whisper-small";
const RATE = 16_000;
/** <|startoftranscript|>: the model's next word after it is the language it hears. */
const START_TOKEN = 50_258;

function modelsDir(): string | null {
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const candidates = [
    process.env.SAYDONE_SPEECH_MODELS,
    resources && path.join(resources, "speech-model"),
    path.resolve(__dirname, "../../../speech-model"),
  ];
  return candidates.find((d) => d && fs.existsSync(path.join(d, MODEL, "onnx", "decoder_model_merged_quantized.onnx"))) ?? null;
}

export function localSpeechAvailable(): boolean {
  return modelsDir() !== null;
}

/** Reads a 16-bit PCM WAV into 16 kHz mono samples. Null when the sound is in another format. */
export function wavToSamples(bytes: Uint8Array): Float32Array | null {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buf.length < 44 || buf.toString("latin1", 0, 4) !== "RIFF" || buf.toString("latin1", 8, 12) !== "WAVE") return null;
  let channels = 0;
  let rate = 0;
  for (let at = 12; at + 8 <= buf.length; ) {
    const id = buf.toString("latin1", at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === "fmt ") {
      if (buf.readUInt16LE(body) !== 1 || buf.readUInt16LE(body + 14) !== 16) return null;
      channels = buf.readUInt16LE(body + 2);
      rate = buf.readUInt32LE(body + 4);
    } else if (id === "data") {
      if (!channels || !rate) return null;
      const frames = Math.floor(Math.min(size, buf.length - body) / 2 / channels);
      const mono = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += buf.readInt16LE(body + (i * channels + c) * 2);
        mono[i] = sum / channels / 32_768;
      }
      if (rate === RATE) return mono;
      const out = new Float32Array(Math.floor((frames * RATE) / rate));
      for (let i = 0; i < out.length; i++) {
        const pos = (i * rate) / RATE;
        const left = Math.floor(pos);
        out[i] = mono[left] + ((mono[left + 1] ?? mono[left]) - mono[left]) * (pos - left);
      }
      return out;
    }
    at = body + size + (size % 2);
  }
  return null;
}

interface Recognizer {
  (audio: Float32Array, options: Record<string, unknown>): Promise<{ text: string } | Array<{ text: string }>>;
  processor: (audio: Float32Array) => Promise<{ input_features: unknown }>;
  model: ((input: Record<string, unknown>) => Promise<{ logits: { data: Float32Array; dims: number[] } }>) & {
    generation_config: { lang_to_id?: Record<string, number> };
  };
}

let loading: Promise<{ run: Recognizer; tf: typeof import("@huggingface/transformers") }> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function load() {
  loading ??= (async () => {
    const dir = modelsDir();
    if (!dir) throw new Error("The offline speech model is missing. Reinstall SayDone.");
    const tf = await importEsm<typeof import("@huggingface/transformers")>("@huggingface/transformers");
    tf.env.allowLocalModels = true;
    tf.env.localModelPath = dir;
    const run = (await tf.pipeline("automatic-speech-recognition", MODEL, {
      dtype: "q8",
      device: "cpu",
      local_files_only: true,
    })) as unknown as Recognizer;
    return { run, tf };
  })().catch((err) => {
    loading = null;
    throw err;
  });
  return loading;
}

/** Loads the model ahead of the first phrase. */
export function warmUpLocalSpeech(): void {
  if (localSpeechAvailable()) void load().catch(() => undefined);
}

async function hearLanguage(samples: Float32Array): Promise<string> {
  const { run, tf } = await load();
  const { input_features } = await run.processor(samples.subarray(0, 30 * RATE));
  const start = new tf.Tensor("int64", BigInt64Array.from([BigInt(START_TOKEN)]), [1, 1]);
  const { logits } = await run.model({ input_features, decoder_input_ids: start });
  const last = logits.data.subarray(logits.data.length - logits.dims[logits.dims.length - 1]);
  let best = "<|en|>";
  let score = -Infinity;
  for (const [token, id] of Object.entries(run.model.generation_config.lang_to_id ?? {})) {
    if (last[id] > score) [best, score] = [token, last[id]];
  }
  return best.replace(/[<|>]/g, "");
}

/** The model hears at most 30 seconds at once: longer speech is cut at its quietest moments, never inside a word. */
export function splitAtPauses(samples: Float32Array): Float32Array[] {
  const pieces: Float32Array[] = [];
  const step = RATE / 50;
  let from = 0;
  while (samples.length - from > 28 * RATE) {
    let cut = from + 28 * RATE;
    let quietest = Infinity;
    for (let at = from + 14 * RATE; at + step * 10 <= from + 28 * RATE; at += step) {
      let energy = 0;
      for (let i = at; i < at + step * 10; i += 4) energy += samples[i] * samples[i];
      if (energy < quietest) [quietest, cut] = [energy, at + step * 5];
    }
    pieces.push(samples.subarray(from, cut));
    from = cut;
  }
  pieces.push(samples.subarray(from));
  return pieces;
}

/** Speech models sometimes repeat one word or phrase without end; one copy is what was said. */
export function dropLoops(text: string): string {
  return text.replace(/(.{2,60}?)\1{5,}\S*/gu, (_all, once: string) => once.replace(/[\s,-]+$/, ""));
}

export function transcribeLocally(samples: Float32Array, language: string, signal?: AbortSignal): Promise<string> {
  const job = queue.then(async () => {
    // A newer recording replaced this one while it waited.
    if (signal?.aborted) throw new Error("Aborted");
    const { run } = await load();
    const wanted = language.split("-")[0].toLowerCase();
    // The model has its own name for Javanese and does not tell Cantonese from Chinese.
    const lang = wanted && wanted !== "auto" ? (({ jv: "jw", yue: "zh" }) as Record<string, string>)[wanted] ?? wanted : await hearLanguage(samples);
    const texts: string[] = [];
    for (const piece of splitAtPauses(samples)) {
      if (signal?.aborted) throw new Error("Aborted");
      // Nobody says more than about 12 word pieces a second, so a model that starts repeating itself is cut short.
      const max_new_tokens = Math.min(440, 20 + Math.ceil((piece.length / RATE) * 12));
      const out = await run(piece, { language: lang, task: "transcribe", max_new_tokens });
      texts.push(dropLoops(Array.isArray(out) ? out.map((o) => o.text).join(" ") : out.text));
    }
    return texts.join(" ").replace(/\s+/g, " ").trim();
  });
  queue = job.catch(() => undefined);
  return job;
}
