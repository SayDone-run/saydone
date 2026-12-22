import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type * as Ort from "onnxruntime-node";
import sharp from "sharp";
import type { PhotoModelLicenseInfo } from "../../shared/photoTypes";
import { importEsm } from "../esmImport";

export interface DetectedFace {
  box: { x: number; y: number; width: number; height: number };
  score: number;
  /** 5 anonymous facial geometry landmarks for selfie framing only (no embeddings or identity). */
  landmarks: [
    [number, number],
    [number, number],
    [number, number],
    [number, number],
    [number, number],
  ];
}

export interface ZeroShotVisualSummary {
  tags: string[];
  shortDescription: string;
  visualSelfieMargin: number;
  isLikelyTextOrDocument: boolean;
}

export interface PhotoModelProvider {
  /** Folder where SayDone keeps its downloaded models, if any. */
  readonly cacheDir?: string;
  /** Why photos cannot be read on this computer, or null when they can. */
  readonly unavailableReason?: string | null;
  embedImage(imagePath: string): Promise<Float32Array>;
  embedTexts(texts: string[]): Promise<Float32Array[]>;
  summarizeVisualEmbedding(imageVec: Float32Array): Promise<ZeroShotVisualSummary>;
  detectFaces(imagePath: string): Promise<DetectedFace[]>;
  /** "page" for documents, "scattered" for signs, labels and plates somewhere in a scene. */
  extractVisibleText(imagePath: string, layout: "page" | "scattered"): Promise<string>;
  dispose?(): Promise<void>;
}

export const PHOTO_MODEL_LICENSES: PhotoModelLicenseInfo[] = [
  {
    id: "siglip2-base-patch16-224-q8",
    name: "Google SigLIP 2 Base Patch16-224 (ONNX q8)",
    purpose: "Finds photos by what they show, in English and Russian",
    weightLicense: "Apache-2.0",
    commercialUseAllowed: true,
    approxDownloadMb: 378,
    sourceUrl: "https://huggingface.co/onnx-community/siglip2-base-patch16-224-ONNX",
    localOnly: true,
  },
  {
    id: "yunet-2023mar",
    name: "OpenCV Zoo YuNet (face_detection_yunet_2023mar.onnx)",
    purpose: "Notices whether there is a face and how large it is, only to tell selfies apart",
    weightLicense: "MIT",
    commercialUseAllowed: true,
    approxDownloadMb: 0.23,
    sourceUrl: "https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet",
    localOnly: true,
  },
  {
    id: "tesseract-eng-rus",
    name: "Tesseract.js + tessdata_fast (eng + rus)",
    purpose: "Reads text on documents, receipts, labels and signs",
    weightLicense: "Apache-2.0",
    commercialUseAllowed: true,
    approxDownloadMb: 10,
    sourceUrl: "https://github.com/tesseract-ocr/tessdata_fast",
    localOnly: true,
  },
];

const YUNET_URL =
  "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx";
const SIGLIP2_MODEL_ID = "onnx-community/siglip2-base-patch16-224-ONNX";

interface ConceptDef {
  tag: string;
  prompt: string;
  description: string;
  kind?: "selfie_pos" | "selfie_neg" | "document" | "general";
}

const ZERO_SHOT_CONCEPTS: ConceptDef[] = [
  // Vehicles & colours
  { tag: "car", prompt: "a photo of a car or automobile", description: "car", kind: "general" },
  { tag: "red car", prompt: "a photo of a red car", description: "red car", kind: "general" },
  { tag: "blue car", prompt: "a photo of a blue car", description: "blue car", kind: "general" },
  { tag: "truck", prompt: "a photo of a delivery van, truck, or commercial vehicle", description: "commercial vehicle", kind: "general" },
  // Solar, buildings & architecture (including confusers)
  { tag: "solar panels", prompt: "a photo of photovoltaic solar panels installed on a roof or ground", description: "solar panels", kind: "general" },
  { tag: "window", prompt: "a photo of glass windows on a building facade", description: "building windows", kind: "general" },
  { tag: "skylight", prompt: "a photo of a glass skylight or conservatory glass roof", description: "glass skylight or glass roof", kind: "general" },
  { tag: "building", prompt: "a photo of a building, warehouse, or commercial facade", description: "building", kind: "general" },
  // Equipment & products
  { tag: "equipment", prompt: "a photo of industrial equipment, power tools, or machinery", description: "equipment or machinery", kind: "general" },
  { tag: "product", prompt: "a product photo of a packaged item, bottle, box, or gadget", description: "product item", kind: "general" },
  // Documents & receipts
  { tag: "receipt", prompt: "a photo of a paper store receipt or bill", description: "paper receipt", kind: "document" },
  { tag: "document", prompt: "a photograph of a printed paper document or contract page", description: "photographed document", kind: "document" },
  { tag: "invoice", prompt: "a photo of an invoice or financial form with text", description: "invoice or form", kind: "document" },
  { tag: "screenshot", prompt: "a computer or phone screenshot with text and UI", description: "screenshot", kind: "document" },
  // People, scenes & everyday
  { tag: "person", prompt: "a photo of a person", description: "person", kind: "general" },
  { tag: "portrait", prompt: "a portrait photograph of a person", description: "portrait", kind: "general" },
  { tag: "group", prompt: "a group photo of several people together", description: "group of people", kind: "selfie_neg" },
  { tag: "pet", prompt: "a photo of a cat or dog pet", description: "pet", kind: "general" },
  { tag: "food", prompt: "a photo of food or a meal on a plate", description: "food", kind: "general" },
  { tag: "nature", prompt: "a photo of nature, mountains, trees, or landscape", description: "nature landscape", kind: "selfie_neg" },
  { tag: "beach", prompt: "a photo of a beach, ocean, or sea", description: "beach or sea", kind: "selfie_neg" },
  { tag: "city", prompt: "a photo of a city street or buildings", description: "city street", kind: "selfie_neg" },
  { tag: "indoor", prompt: "an indoor photo inside a room or office", description: "indoor scene", kind: "general" },
  { tag: "laptop", prompt: "a photo of a laptop computer or desk workspace", description: "workspace", kind: "general" },
  // Selfie vs non-selfie visual prompts
  {
    tag: "selfie",
    prompt: "a close-up front-camera selfie photo taken at arm's length by the person holding the phone",
    description: "close-up selfie",
    kind: "selfie_pos",
  },
  {
    tag: "mirror selfie",
    prompt: "a mirror selfie photograph of a person holding a smartphone",
    description: "mirror selfie",
    kind: "selfie_pos",
  },
  {
    tag: "distant photo",
    prompt: "a photo taken from far away by another photographer showing full body or scenery",
    description: "distant scene",
    kind: "selfie_neg",
  },
];

export function l2Normalize(vec: Float32Array | number[]): Float32Array {
  const out = new Float32Array(vec.length);
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) sumSq += vec[i] * vec[i];
  const norm = Math.sqrt(sumSq) || 1;
  for (let i = 0; i < vec.length; i++) out[i] = vec[i] / norm;
  return out;
}

export function cosineSimilarity(a: Float32Array | number[], b: Float32Array | number[]): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export function float32ToBase64(vec: Float32Array): string {
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength).toString("base64");
}

export function base64ToFloat32(b64: string): Float32Array {
  const buf = Buffer.from(b64, "base64");
  const ab = new ArrayBuffer(buf.byteLength);
  new Uint8Array(ab).set(buf);
  return new Float32Array(ab);
}

function iou(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
}

/** Loaded on first use: it has no Intel Mac build, and a missing native library must not stop the app from starting. */
const loadRuntime = (): Promise<typeof Ort> => import("onnxruntime-node");

interface OcrBlock {
  paragraphs: Array<{ lines: Array<{ words: Array<{ text: string; confidence: number }> }> }>;
}

/** Leaves, bricks and shadows are often "read" as random letters, so uncertain words are dropped. */
export function confidentLines(blocks: OcrBlock[], minConfidence: number): string[] {
  return blocks
    .flatMap((b) => b.paragraphs)
    .flatMap((p) => p.lines)
    .map((line) =>
      line.words
        .filter((w) => w.confidence >= minConfidence && /[\p{L}\p{N}]/u.test(w.text))
        .map((w) => w.text)
        .join(" "),
    )
    // A lone letter or digit is almost always a shadow or an edge.
    .filter((line) => /[\p{L}\p{N}]{2}/u.test(line));
}

export class LocalPhotoModels implements PhotoModelProvider {
  public readonly cacheDir: string;
  public readonly unavailableReason =
    process.platform === "darwin" && process.arch === "x64"
      ? "Photo search needs a Mac with Apple silicon."
      : null;
  private siglipInitPromise: Promise<void> | null = null;
  private processor: any = null;
  private tokenizer: any = null;
  private visionModel: any = null;
  private textModel: any = null;
  private rawImageCtor: any = null;
  private conceptEmbeds: Float32Array[] | null = null;

  private yunetSession: Ort.InferenceSession | null = null;
  private ocrWorker: any = null;

  constructor(cacheDir?: string) {
    this.cacheDir =
      cacheDir ?? path.join(os.homedir(), ".cache", "saydone-photo-models");
  }

  private async downloadIfMissing(url: string, filename: string): Promise<string> {
    fs.mkdirSync(this.cacheDir, { recursive: true });
    const dest = path.join(this.cacheDir, filename);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 1024) {
      return dest;
    }
    const resp = await fetch(url, { redirect: "follow" });
    if (!resp.ok) {
      throw new Error(`Failed to download model ${filename}: HTTP ${resp.status}`);
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    const tmp = `${dest}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, dest);
    return dest;
  }

  private async ensureSiglip(): Promise<void> {
    if (this.visionModel && this.textModel) return;
    if (!this.siglipInitPromise) {
      this.siglipInitPromise = (async () => {
        const tf = await importEsm<typeof import("@huggingface/transformers")>("@huggingface/transformers");
        tf.env.cacheDir = path.join(this.cacheDir, "hf");
        const [processor, tokenizer, visionModel, textModel] = await Promise.all([
          tf.AutoProcessor.from_pretrained(SIGLIP2_MODEL_ID),
          tf.AutoTokenizer.from_pretrained(SIGLIP2_MODEL_ID),
          tf.SiglipVisionModel.from_pretrained(SIGLIP2_MODEL_ID, { dtype: "q8" }),
          tf.SiglipTextModel.from_pretrained(SIGLIP2_MODEL_ID, { dtype: "q8" }),
        ]);
        this.processor = processor;
        this.tokenizer = tokenizer;
        this.visionModel = visionModel;
        this.textModel = textModel;
        this.rawImageCtor = tf.RawImage;
      })().catch((err) => {
        this.siglipInitPromise = null;
        throw err;
      });
    }
    await this.siglipInitPromise;
  }

  public async embedImage(imagePath: string): Promise<Float32Array> {
    await this.ensureSiglip();
    const { data, info } = await sharp(imagePath, { failOn: "none" })
      .rotate()
      // The model expects the whole picture squeezed to a square; cropping would lose things near the edges.
      .resize({ width: 224, height: 224, fit: "fill" })
      .flatten({ background: "#ffffff" })
      .toColourspace("srgb")
      .raw()
      .toBuffer({ resolveWithObject: true });

    const rawImg = new this.rawImageCtor(
      new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
      info.width,
      info.height,
      3,
    );
    const inputs = await this.processor(rawImg);
    const out = await this.visionModel(inputs);
    return l2Normalize(out.pooler_output.data as Float32Array);
  }

  public async embedTexts(texts: string[]): Promise<Float32Array[]> {
    if (texts.length === 0) return [];
    await this.ensureSiglip();
    const inputs = this.tokenizer(texts, {
      padding: "max_length",
      max_length: 64,
      truncation: true,
    });
    const out = await this.textModel(inputs);
    const flat = out.pooler_output.data as Float32Array;
    const dim = out.pooler_output.dims[1] as number;
    const result: Float32Array[] = [];
    for (let i = 0; i < texts.length; i++) {
      result.push(l2Normalize(flat.subarray(i * dim, (i + 1) * dim)));
    }
    return result;
  }

  public async summarizeVisualEmbedding(
    imageVec: Float32Array,
  ): Promise<ZeroShotVisualSummary> {
    if (!this.conceptEmbeds) {
      this.conceptEmbeds = await this.embedTexts(ZERO_SHOT_CONCEPTS.map((c) => c.prompt));
    }
    const scored = ZERO_SHOT_CONCEPTS.map((c, idx) => ({
      concept: c,
      score: cosineSimilarity(imageVec, this.conceptEmbeds![idx]),
    }));

    const generalScored = scored
      .filter((s) => s.concept.kind !== "selfie_neg" || s.concept.tag === "group" || s.concept.tag === "nature" || s.concept.tag === "beach" || s.concept.tag === "city")
      .sort((a, b) => b.score - a.score);

    const topTags = generalScored
      .filter((s) => s.score >= 0.04)
      .slice(0, 4)
      .map((s) => s.concept.tag);

    const topDescriptions = generalScored
      .slice(0, 2)
      .map((s) => s.concept.description);

    const selfiePosMax = Math.max(
      ...scored.filter((s) => s.concept.kind === "selfie_pos").map((s) => s.score),
    );
    const selfieNegMax = Math.max(
      ...scored.filter((s) => s.concept.kind === "selfie_neg").map((s) => s.score),
    );
    const docMax = Math.max(
      ...scored.filter((s) => s.concept.kind === "document").map((s) => s.score),
    );
    const nonDocMax = Math.max(
      ...scored.filter((s) => s.concept.kind !== "document").map((s) => s.score),
    );

    return {
      tags: topTags.length > 0 ? topTags : [generalScored[0]?.concept.tag ?? "photo"],
      shortDescription:
        topDescriptions.length > 0 ? `Photo showing ${topDescriptions.join(", ")}` : "Local photograph",
      visualSelfieMargin: selfiePosMax - selfieNegMax,
      isLikelyTextOrDocument: docMax >= nonDocMax - 0.015 || docMax >= 0.085,
    };
  }

  private async ensureYuNet(): Promise<Ort.InferenceSession> {
    if (this.yunetSession) return this.yunetSession;
    const modelPath = await this.downloadIfMissing(YUNET_URL, "face_detection_yunet_2023mar.onnx");
    const ort = await loadRuntime();
    this.yunetSession = await ort.InferenceSession.create(modelPath, {
      executionProviders: ["cpu"],
      logSeverityLevel: 3,
    });
    return this.yunetSession;
  }

  public async detectFaces(imagePath: string): Promise<DetectedFace[]> {
    const session = await this.ensureYuNet();
    const inputSize = 640;

    const baseImg = sharp(imagePath, { failOn: "none" }).rotate();
    const meta = await baseImg.metadata();
    const origW = meta.width ?? 0;
    const origH = meta.height ?? 0;
    if (origW <= 0 || origH <= 0) return [];

    const scale = Math.min(inputSize / origW, inputSize / origH);
    const newW = Math.max(1, Math.round(origW * scale));
    const newH = Math.max(1, Math.round(origH * scale));

    const { data } = await baseImg
      .resize({ width: newW, height: newH, fit: "fill" })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const planeSize = inputSize * inputSize;
    const tensorData = new Float32Array(3 * planeSize);
    for (let y = 0; y < newH; y++) {
      for (let x = 0; x < newW; x++) {
        const srcIdx = (y * newW + x) * 3;
        const dstIdx = y * inputSize + x;
        tensorData[dstIdx] = data[srcIdx + 2];
        tensorData[planeSize + dstIdx] = data[srcIdx + 1];
        tensorData[2 * planeSize + dstIdx] = data[srcIdx];
      }
    }

    const ort = await loadRuntime();
    const inputTensor = new ort.Tensor("float32", tensorData, [1, 3, inputSize, inputSize]);
    const outputs = await session.run({ input: inputTensor });

    const scoreThreshold = 0.65;
    const candidates: DetectedFace[] = [];

    for (const stride of [8, 16, 32] as const) {
      const cls = outputs[`cls_${stride}`].data as Float32Array;
      const obj = outputs[`obj_${stride}`].data as Float32Array;
      const bbox = outputs[`bbox_${stride}`].data as Float32Array;
      const kps = outputs[`kps_${stride}`].data as Float32Array;
      const cols = inputSize / stride;
      const rows = inputSize / stride;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const clsScore = Math.min(1, Math.max(0, cls[idx]));
          const objScore = Math.min(1, Math.max(0, obj[idx]));
          const score = Math.sqrt(clsScore * objScore);
          if (score < scoreThreshold) continue;

          const bBase = idx * 4;
          const cx = (c + bbox[bBase]) * stride;
          const cy = (r + bbox[bBase + 1]) * stride;
          const bw = Math.exp(bbox[bBase + 2]) * stride;
          const bh = Math.exp(bbox[bBase + 3]) * stride;

          const x1 = Math.max(0, (cx - bw / 2) / scale);
          const y1 = Math.max(0, (cy - bh / 2) / scale);
          const w = Math.min(origW - x1, bw / scale);
          const h = Math.min(origH - y1, bh / scale);
          if (w < 8 || h < 8) continue;

          const kBase = idx * 10;
          const lms: [number, number][] = [];
          for (let k = 0; k < 5; k++) {
            const lx = ((c + kps[kBase + k * 2]) * stride) / scale;
            const ly = ((r + kps[kBase + k * 2 + 1]) * stride) / scale;
            lms.push([lx, ly]);
          }

          candidates.push({
            box: { x: x1, y: y1, width: w, height: h },
            score,
            landmarks: lms as DetectedFace["landmarks"],
          });
        }
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const kept: DetectedFace[] = [];
    for (const cand of candidates) {
      if (kept.every((k) => iou(k.box, cand.box) < 0.3)) {
        kept.push(cand);
      }
    }
    return kept;
  }

  public async extractVisibleText(imagePath: string, layout: "page" | "scattered"): Promise<string> {
    try {
      if (!this.ocrWorker) {
        const { createWorker } = await importEsm<typeof import("tesseract.js")>("tesseract.js");
        const tessCache = path.join(this.cacheDir, "tessdata");
        fs.mkdirSync(tessCache, { recursive: true });
        this.ocrWorker = await createWorker(["eng", "rus"], 1, {
          cachePath: tessCache,
          logger: () => {},
        });
      }
      const toPng = (enlargeSmall: boolean): Promise<Buffer> =>
        sharp(imagePath, { failOn: "none" })
          .rotate()
          .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: !enlargeSmall })
          .greyscale()
          .png()
          .toBuffer();

      // Papers are rarely photographed straight, so slight tilt is corrected first.
      const read = async (pageSegMode: "3" | "11", minConfidence: number): Promise<string[]> => {
        await this.ocrWorker.setParameters({ tessedit_pageseg_mode: pageSegMode });
        // Enlarging helps small print, but makes the sparse pass many times slower without finding more.
        const res = await this.ocrWorker.recognize(await toPng(pageSegMode === "3"), { rotateAuto: true }, { text: false, blocks: true });
        return confidentLines(res?.data?.blocks ?? [], minConfidence);
      };
      // 3 = automatic page layout, 11 = sparse text in any order. The second pass finds what the first one skipped.
      const lines = await read("3", layout === "page" ? 60 : 70);
      if (layout === "scattered" || lines.join(" ").split(" ").length < 8) {
        const seen = new Set(lines.join(" ").toLowerCase().split(" "));
        for (const line of await read("11", 70)) {
          const fresh = line.split(" ").filter((w) => !seen.has(w.toLowerCase()));
          if (fresh.length > 0) lines.push(fresh.join(" "));
        }
      }
      return lines.join("\n").slice(0, 4000);
    } catch {
      return "";
    }
  }

  public async dispose(): Promise<void> {
    if (this.ocrWorker) {
      try {
        await this.ocrWorker.terminate();
      } catch {
        // ignore
      }
      this.ocrWorker = null;
    }
  }
}
