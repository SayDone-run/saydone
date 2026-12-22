import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createWorker } from "tesseract.js";
import { PDFParse } from "pdf-parse";
import { IMAGE_EXTENSIONS } from "./imageAndPdfOps";

const LANG_ALIASES: Record<string, string> = {
  en: "eng",
  eng: "eng",
  english: "eng",
  ru: "rus",
  rus: "rus",
  russian: "rus",
  uk: "ukr",
  ukr: "ukr",
  ukrainian: "ukr",
  de: "deu",
  deu: "deu",
  german: "deu",
  lv: "lav",
  lav: "lav",
  latvian: "lav",
  ar: "ara",
  ara: "ara",
  arabic: "ara",
};

export const SUPPORTED_OCR_LANGUAGES = ["eng", "rus", "ukr", "deu", "lav", "ara"] as const;

export function normalizeOcrLanguages(raw?: string | string[]): string {
  if (!raw) return "eng";
  const parts = (Array.isArray(raw) ? raw : String(raw).split(/[+,\s]+/))
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return "eng";

  const mapped: string[] = [];
  for (const p of parts) {
    const code = LANG_ALIASES[p];
    if (!code) {
      throw new Error(
        'Unsupported OCR language "' +
          p +
          '". Supported languages: English (eng), Russian (rus), Ukrainian (ukr), German (deu), Latvian (lav), Arabic (ara).',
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
  cacheDir: string;
  warning?: string;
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

  // The language files are downloaded once. Without the internet the reader would wait forever.
  let failed: (reason: Error) => void = () => undefined;
  const failure = new Promise<never>((_, reject) => (failed = reject));
  failure.catch(() => undefined);
  const noLanguage = () =>
    new Error(`Could not load the reading language (${langSpec}). Connect to the internet once so it can be downloaded, then try again.`);
  const timer = setTimeout(() => failed(noLanguage()), 90_000);
  const starting = createWorker(langSpec, 1, {
    cachePath: cacheDir,
    logger: () => {},
    errorHandler: () => failed(noLanguage()),
  });
  const worker = await Promise.race([starting, failure])
    .catch((err: unknown) => {
      void starting.then((w) => w.terminate()).catch(() => undefined);
      throw err;
    })
    .finally(() => clearTimeout(timer));

  try {
    const pageTexts: string[] = [];
    const confidences: number[] = [];
    const lowConfWords = new Set<string>();

    if (ext === ".pdf") {
      const buf = await fs.readFile(options.sourcePath);
      const parser = new PDFParse({
        data: buf,
        ...(options.password ? { password: options.password } : {}),
      });
      try {
        const info = await parser.getInfo();
        const total = info.total ?? 0;
        const first = Math.max(1, Math.min(total, Math.floor(options.startPage ?? 1)));
        const last = Math.max(first, Math.min(total, Math.floor(options.endPage ?? Math.min(total, first + 19))));

        for (let p = first; p <= last; p++) {
          checkAborted(options.signal);
          const shot = await parser.getScreenshot({ partial: [p], scale: 2.0, imageBuffer: true, imageDataUrl: false });
          const rawImg = shot.pages?.[0]?.data;
          if (!rawImg) continue;

          const res = await worker.recognize(Buffer.from(rawImg));
          pageTexts.push("--- Page " + p + " ---\n" + (res.data.text ?? "").trim());
          confidences.push(Number(res.data.confidence ?? 0));

          const words = (res.data as unknown as { words?: Array<{ text: string; confidence: number }> }).words ?? [];
          for (const w of words) {
            if (w.confidence < 65 && w.text.trim().length > 1 && lowConfWords.size < 25) {
              lowConfWords.add(w.text.trim());
            }
          }
        }
      } finally {
        await parser.destroy().catch(() => {});
      }
    } else {
      checkAborted(options.signal);
      const res = await worker.recognize(options.sourcePath);
      pageTexts.push((res.data.text ?? "").trim());
      confidences.push(Number(res.data.confidence ?? 0));

      const words = (res.data as unknown as { words?: Array<{ text: string; confidence: number }> }).words ?? [];
      for (const w of words) {
        if (w.confidence < 65 && w.text.trim().length > 1 && lowConfWords.size < 25) {
          lowConfWords.add(w.text.trim());
        }
      }
    }

    const avgConf =
      confidences.length > 0
        ? Math.round((confidences.reduce((a, b) => a + b, 0) / confidences.length) * 10) / 10
        : 0;
    const text = pageTexts.join("\n\n").trim();
    const lowConfidence = avgConf < 70 || text.length === 0;

    return {
      path: options.sourcePath,
      languages: langSpec,
      text,
      confidence: avgConf,
      lowConfidence,
      lowConfidenceWords: Array.from(lowConfWords),
      pagesProcessed: pageTexts.length,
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
  } finally {
    await worker.terminate().catch(() => {});
  }
}
