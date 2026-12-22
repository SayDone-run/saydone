import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { createWorker, type Worker } from "tesseract.js";
import { PDFParse } from "pdf-parse";
import { IMAGE_EXTENSIONS } from "./imageAndPdfOps";

const LANG_ALIASES: Record<string, string> = {};
for (const [code, names] of Object.entries({
  eng: "en english", rus: "ru russian", ukr: "uk ukrainian", deu: "de german", lav: "lv latvian", ara: "ar arabic",
  spa: "es spanish", fra: "fr french", ita: "it italian", por: "pt portuguese", pol: "pl polish", nld: "nl dutch",
  tur: "tr turkish", lit: "lt lithuanian", est: "et estonian", ces: "cs czech", chi_sim: "zh chinese",
  jpn: "ja japanese", kor: "ko korean", hin: "hi hindi",
})) {
  for (const name of [code, ...names.split(" ")]) LANG_ALIASES[name] = code;
}

export const SUPPORTED_OCR_LANGUAGES = [...new Set(Object.values(LANG_ALIASES))];

/** When nobody named a language: English and the language of this computer. */
function defaultLanguages(): string {
  const own = LANG_ALIASES[Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2).toLowerCase()];
  return own && own !== "eng" ? `eng+${own}` : "eng";
}

export function normalizeOcrLanguages(raw?: string | string[]): string {
  if (!raw) return defaultLanguages();
  const parts = (Array.isArray(raw) ? raw : String(raw).split(/[+,\s]+/))
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return defaultLanguages();

  const mapped: string[] = [];
  for (const p of parts) {
    const code = LANG_ALIASES[p];
    if (!code) {
      throw new Error(
        'Unsupported OCR language "' +
          p +
          '". Supported languages: ' + SUPPORTED_OCR_LANGUAGES.join(", ") + ".",
      );
    }
    if (!mapped.includes(code)) mapped.push(code);
  }
  return mapped.join("+");
}

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error("Aborted");
    err.name = "AbortError";
    throw err;
  }
}

export interface OcrOptions {
  sourcePath: string;
  languages?: string | string[];
  startPage?: number;
  endPage?: number;
  /** Exactly these pages of a PDF, instead of a range. */
  pages?: number[];
  password?: string;
  cacheDir?: string;
  signal?: AbortSignal;
}

export interface OcrResult {
  path: string;
  languages: string;
  text: string;
  confidence: number;
  lowConfidence: boolean;
  lowConfidenceWords: string[];
  pagesProcessed: number;
  /** Text by page number; an image is page 1. */
  pages: Array<{ page: number; text: string; confidence: number }>;
  cacheDir: string;
  warning?: string;
}

const IDLE_MS = 60_000;
const PAGE_MS = 45_000;
const TOO_UNCLEAR = "This page is too unclear to read: it took too long.";
const MAX_WORKERS = Math.max(1, Math.min(4, os.cpus().length - 1));

/** Readers stay ready for a minute, so that the next page or document does not wait for the start again. */
class ReaderPool {
  private free: Worker[] = [];
  private waiting: Array<{ resolve: (w: Worker) => void; reject: (e: unknown) => void }> = [];
  private count = 0;
  private timer: NodeJS.Timeout | undefined;

  constructor(private langSpec: string, private cacheDir: string, private onEmpty: () => void) {}

  public async use<T>(job: (w: Worker) => Promise<T>): Promise<T> {
    clearTimeout(this.timer);
    const worker = await this.take();
    let broken = false;
    let limit: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        job(worker),
        new Promise<never>((_, reject) => {
          limit = setTimeout(() => reject(new Error(TOO_UNCLEAR)), PAGE_MS);
        }),
      ]);
    } catch (err) {
      broken = true;
      throw err;
    } finally {
      clearTimeout(limit);
      if (broken) {
        this.count--;
        void worker.terminate().catch(() => undefined);
        // Whoever waited for this reader gets a new one.
        const next = this.waiting.shift();
        if (next) this.start().then(next.resolve, next.reject);
      } else {
        const next = this.waiting.shift();
        if (next) next.resolve(worker);
        else this.free.push(worker);
      }
      if (this.free.length === this.count) this.closeLater();
    }
  }

  private async take(): Promise<Worker> {
    const ready = this.free.pop();
    if (ready) return ready;
    if (this.count < MAX_WORKERS) return this.start();
    return new Promise((resolve, reject) => this.waiting.push({ resolve, reject }));
  }

  private closeLater(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.count -= this.free.length;
      for (const w of this.free.splice(0)) void w.terminate().catch(() => undefined);
      this.onEmpty();
    }, IDLE_MS);
    this.timer.unref();
  }

  private async start(): Promise<Worker> {
    this.count++;
    // The language files are downloaded once. Without the internet the reader would wait forever.
    let failed: (reason: Error) => void = () => undefined;
    const failure = new Promise<never>((_, reject) => (failed = reject));
    failure.catch(() => undefined);
    const noLanguage = () =>
      new Error(`Could not load the reading language (${this.langSpec}). Connect to the internet once so it can be downloaded, then try again.`);
    const timer = setTimeout(() => failed(noLanguage()), 90_000);
    const starting = createWorker(this.langSpec, 1, {
      cachePath: this.cacheDir,
      logger: () => {},
      errorHandler: () => failed(noLanguage()),
    });
    try {
      return await Promise.race([starting, failure]);
    } catch (err) {
      this.count--;
      void starting.then((w) => w.terminate()).catch(() => undefined);
      for (const w of this.waiting.splice(0)) w.reject(err);
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

const pools = new Map<string, ReaderPool>();

function poolFor(langSpec: string, cacheDir: string): ReaderPool {
  const key = `${langSpec}|${cacheDir}`;
  const pool = pools.get(key) ?? new ReaderPool(langSpec, cacheDir, () => pools.delete(key));
  pools.set(key, pool);
  return pool;
}

interface PageReading {
  text: string;
  confidence: number;
  doubtful: string[];
}

/** Grey, without specks, and with letters large enough to read. Stretching the contrast is left out: on a grainy scan it makes thousands of dots that take minutes to read. */
async function cleanPicture(source: string | Buffer): Promise<Buffer> {
  const upright = await sharp(source, { failOn: "none" }).rotate().flatten({ background: "#fff" }).greyscale().toBuffer({ resolveWithObject: true });
  const long = Math.max(upright.info.width, upright.info.height);
  const target = long < 2200 ? Math.min(2200, long * 2) : Math.min(long, 3600);
  const scale = target / long;
  return sharp(upright.data)
    .resize({ width: Math.max(1, Math.round(upright.info.width * scale)), kernel: "cubic" })
    .median(3)
    .withMetadata({ density: 300 })
    .png({ compressionLevel: 1 })
    .toBuffer();
}

async function readPicture(pool: ReaderPool, source: string | Buffer, signal?: AbortSignal): Promise<PageReading> {
  const picture = await cleanPicture(source);
  const read = async (angle: number): Promise<PageReading> => {
    const input = angle ? await sharp(picture).rotate(angle).png({ compressionLevel: 1 }).toBuffer() : picture;
    checkAborted(signal);
    const { data } = await pool.use((w) => w.recognize(input, { rotateAuto: true }, { text: true, blocks: true }));
    const words = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)));
    return {
      text: (data.text ?? "").trim(),
      confidence: Number(data.confidence ?? 0),
      doubtful: words.filter((w) => w.confidence < 65 && /[\p{L}\p{N}]/u.test(w.text) && w.text.trim().length > 1).map((w) => w.text.trim()),
    };
  };
  const first = await read(0);
  if (first.confidence >= 65 || !first.text) return first;
  // Poorly read: the page may lie on its side or upside down.
  const turned = await Promise.all([90, 270, 180].map(read));
  return [first, ...turned].reduce((best, r) => (r.confidence > best.confidence + 5 ? r : best));
}

/**
 * Runs local OCR via tesseract.js (Apache-2.0) on images or scanned PDFs.
 * Language data (.traineddata.gz) is downloaded once on request and cached locally.
 * Flags low-confidence text instead of silently guessing.
 */
export async function runLocalOcr(options: OcrOptions): Promise<OcrResult> {
  checkAborted(options.signal);
  const ext = path.extname(options.sourcePath).toLowerCase();
  if (ext !== ".pdf" && !IMAGE_EXTENSIONS.has(ext)) {
    throw new Error(
      'OCR supports scanned PDFs and images (.png, .jpg, .webp, .tiff, .bmp, .gif, .heic, .avif), not "' + ext + '".',
    );
  }

  const langSpec = normalizeOcrLanguages(options.languages);
  const cacheDir =
    options.cacheDir ?? path.join(os.homedir(), ".cache", "saydone", "tessdata");
  await fs.mkdir(cacheDir, { recursive: true });

  const pool = poolFor(langSpec, cacheDir);
  const pages: Array<{ page: number } & PageReading> = [];

  if (ext === ".pdf") {
    const parser = new PDFParse({
      data: await fs.readFile(options.sourcePath),
      ...(options.password ? { password: options.password } : {}),
    });
    try {
      const total = (await parser.getInfo()).total ?? 0;
      const first = Math.max(1, Math.min(total, Math.floor(options.startPage ?? 1)));
      const last = Math.max(first, Math.min(total, Math.floor(options.endPage ?? first + 19)));
      const wanted = options.pages ?? Array.from({ length: last - first + 1 }, (_, i) => first + i);
      let next = 0;
      // Pages are drawn one at a time and read side by side.
      let drawing: Promise<unknown> = Promise.resolve();
      await Promise.all(
        Array.from({ length: Math.min(MAX_WORKERS, wanted.length) }, async () => {
          while (next < wanted.length) {
            checkAborted(options.signal);
            const page = wanted[next++];
            const drawn = drawing.then(() => parser.getScreenshot({ partial: [page], desiredWidth: 2000, imageBuffer: true, imageDataUrl: false }));
            drawing = drawn.catch(() => undefined);
            const picture = (await drawn).pages?.[0]?.data;
            if (!picture) continue;
            const reading = await readPicture(pool, Buffer.from(picture), options.signal).catch((err: Error) => {
              // One hopeless page must not lose the others.
              if (err.message !== TOO_UNCLEAR) throw err;
              return { text: "", confidence: 0, doubtful: [] };
            });
            pages.push({ page, ...reading });
          }
        }),
      );
      pages.sort((x, y) => x.page - y.page);
    } finally {
      await parser.destroy().catch(() => {});
    }
  } else {
    pages.push({ page: 1, ...(await readPicture(pool, options.sourcePath, options.signal)) });
  }

  const avgConf = pages.length ? Math.round((pages.reduce((sum, p) => sum + p.confidence, 0) / pages.length) * 10) / 10 : 0;
  const text = pages.map((p) => (ext === ".pdf" ? `--- Page ${p.page} ---\n${p.text}` : p.text)).join("\n\n").trim();
  // A misread number does more harm than a misread word, so numbers come first.
  const doubtful = [...new Set(pages.flatMap((p) => p.doubtful))].sort((x, y) => Number(/\d/.test(y)) - Number(/\d/.test(x)));
  const lowConfidence = avgConf < 70 || pages.every((p) => !p.text);

  return {
    path: options.sourcePath,
    languages: langSpec,
    text,
    confidence: avgConf,
    lowConfidence,
    lowConfidenceWords: doubtful.slice(0, 25),
    pagesProcessed: pages.length,
    pages: pages.map(({ page, text: t, confidence }) => ({ page, text: t, confidence })),
    cacheDir,
    ...(lowConfidence
      ? {
          warning:
            "Low OCR confidence (" +
            avgConf +
            "%). Some words may be misread — verify the text against the original scan rather than relying on guesses.",
        }
      : {}),
  };
}
