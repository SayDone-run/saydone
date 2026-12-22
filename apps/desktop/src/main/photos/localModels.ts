import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as ort from "onnxruntime-node";
import sharp from "sharp";
import type { PhotoModelLicenseInfo } from "../../shared/photoTypes";

export interface DetectedFace {
  box: { x: number; y: number; width: number; height: number };
  score: number;
  /** 5 facial landmarks: rightEye, leftEye, nose, rightMouth, leftMouth (original image coords) */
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
  embedImage(imagePath: string): Promise<Float32Array>;
  embedTexts(texts: string[]): Promise<Float32Array[]>;
  summarizeVisualEmbedding(imageVec: Float32Array): Promise<ZeroShotVisualSummary>;
  detectFaces(imagePath: string): Promise<DetectedFace[]>;
  extractFaceEmbedding(imagePath: string, face: DetectedFace): Promise<Float32Array>;
  extractVisibleText(imagePath: string): Promise<string>;
  dispose?(): Promise<void>;
}

export const PHOTO_MODEL_LICENSES: PhotoModelLicenseInfo[] = [
  {
    id: "siglip2-base-patch16-224-q8",
    name: "Google SigLIP 2 Base Patch16-224 (ONNX q8)",
    purpose: "Local multilingual (RU/EN) image-text search, zero-shot tags, visual selfie evidence",
    weightLicense: "Apache-2.0",
    commercialUseAllowed: true,
    approxDownloadMb: 378,
    sourceUrl: "https://huggingface.co/onnx-community/siglip2-base-patch16-224-ONNX",
    localOnly: true,
  },
  {
    id: "yunet-2023mar",
    name: "OpenCV Zoo YuNet (face_detection_yunet_2023mar.onnx)",
    purpose: "Local face bounding-box & 5-landmark geometry for selfie detection and face cropping (no biometric vectors)",
    weightLicense: "MIT",
    commercialUseAllowed: true,
    approxDownloadMb: 0.23,
    sourceUrl: "https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet",
    localOnly: true,
  },
  {
    id: "sface-2021dec",
    name: "OpenCV Zoo SFace (face_recognition_sface_2021dec.onnx)",
    purpose: "Local 128-dim face embeddings (ONLY downloaded/used when Face Memory is explicitly enabled)",
    weightLicense: "Apache-2.0",
    commercialUseAllowed: true,
    approxDownloadMb: 38.7,
    sourceUrl: "https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface",
    localOnly: true,
  },
  {
    id: "tesseract-eng-rus",
    name: "Tesseract.js + tessdata_fast (eng + rus)",
    purpose: "Local OCR for visible text on receipts, documents, invoices, and signs (RU/EN)",
    weightLicense: "Apache-2.0",
    commercialUseAllowed: true,
    approxDownloadMb: 4.5,
    sourceUrl: "https://github.com/tesseract-ocr/tessdata_fast",
    localOnly: true,
  },
];

const YUNET_URL =
  "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx";
const SFACE_URL =
  "https://github.com/opencv/opencv_zoo/raw/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx";
const SIGLIP2_MODEL_ID = "onnx-community/siglip2-base-patch16-224-ONNX";

// Standard ArcFace/SFace 112x112 5-landmark reference coordinates
const SFACE_REF_LANDMARKS: [number, number][] = [
  [38.2946, 51.6963],
  [73.5318, 51.5014],
  [56.0252, 71.7366],
  [41.5493, 92.3655],
  [70.7299, 92.2041],
];

interface ConceptDef {
  tag: string;
  prompt: string;
  description: string;
  kind?: "selfie_pos" | "selfie_neg" | "document" | "general";
}

const ZERO_SHOT_CONCEPTS: ConceptDef[] = [
  // General objects & scenes
  { tag: "car", prompt: "a photo of a car or automobile", description: "car", kind: "general" },
  { tag: "red car", prompt: "a photo of a red car", description: "red car", kind: "general" },
  { tag: "blue car", prompt: "a photo of a blue car", description: "blue car", kind: "general" },
  { tag: "receipt", prompt: "a photo of a paper store receipt or bill", description: "paper receipt", kind: "document" },
  { tag: "document", prompt: "a photograph of a printed paper document or contract page", description: "photographed document", kind: "document" },
  { tag: "invoice", prompt: "a photo of an invoice or financial form with text", description: "invoice or form", kind: "document" },
  { tag: "screenshot", prompt: "a computer or phone screenshot with text and UI", description: "screenshot", kind: "document" },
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
  {
    tag: "object photo",
    prompt: "a photo of an object, vehicle, building, or document with no selfie",
    description: "object or scene",
    kind: "selfie_neg",
  },
];

export function l2Normalize(vec: ArrayLike<number>): Float32Array {
  const out = new Float32Array(vec.length);
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = vec[i] ?? 0;
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq) || 1;
  for (let i = 0; i < vec.length; i++) {
    out[i] = (vec[i] ?? 0) / norm;
  }
  return out;
}

export function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    na += va * va;
    nb += vb * vb;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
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

/**
 * Computes 2D similarity transform (scale + rotation + translation) mapping srcPoints -> dstPoints
 * using closed-form Umeyama least-squares. Returns [a, b, tx, ty] where:
 *   x' = a*x - b*y + tx
 *   y' = b*x + a*y + ty
 */
function estimateSimilarityTransform(
  src: [number, number][],
  dst: [number, number][],
): [number, number, number, number] {
  const n = src.length;
  let sx = 0, sy = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    sx += src[i][0]; sy += src[i][1];
    dx += dst[i][0]; dy += dst[i][1];
  }
  sx /= n; sy /= n; dx /= n; dy /= n;

  let denom = 0;
  let numA = 0;
  let numB = 0;
  for (let i = 0; i < n; i++) {
    const x = src[i][0] - sx;
    const y = src[i][1] - sy;
    const u = dst[i][0] - dx;
    const v = dst[i][1] - dy;
    denom += x * x + y * y;
    numA += x * u + y * v;
    numB += x * v - y * u;
  }
  const safeDenom = denom > 1e-6 ? denom : 1;
  const a = numA / safeDenom;
  const b = numB / safeDenom;
  const tx = dx - (a * sx - b * sy);
  const ty = dy - (b * sx + a * sy);
  return [a, b, tx, ty];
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

export class LocalPhotoModels implements PhotoModelProvider {
  private readonly cacheDir: string;
  private siglipInitPromise: Promise<void> | null = null;
  private processor: any = null;
  private tokenizer: any = null;
  private visionModel: any = null;
  private textModel: any = null;
  private rawImageCtor: any = null;
  private conceptEmbeds: Float32Array[] | null = null;

  private yunetSession: ort.InferenceSession | null = null;
  private sfaceSession: ort.InferenceSession | null = null;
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
        const tf = await import("@huggingface/transformers");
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
      .resize({ width: 224, height: 224, fit: "cover" })
      .removeAlpha()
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

  private async ensureYuNet(): Promise<ort.InferenceSession> {
    if (this.yunetSession) return this.yunetSession;
    const modelPath = await this.downloadIfMissing(YUNET_URL, "face_detection_yunet_2023mar.onnx");
    this.yunetSession = await ort.InferenceSession.create(modelPath, {
      executionProviders: ["cpu"],
      logSeverityLevel: 3,
    });
    return this.yunetSession;
  }

  private async ensureSFace(): Promise<ort.InferenceSession> {
    if (this.sfaceSession) return this.sfaceSession;
    const modelPath = await this.downloadIfMissing(SFACE_URL, "face_recognition_sface_2021dec.onnx");
    this.sfaceSession = await ort.InferenceSession.create(modelPath, {
      executionProviders: ["cpu"],
      logSeverityLevel: 3,
    });
    return this.sfaceSession;
  }

  public async detectFaces(imagePath: string): Promise<DetectedFace[]> {
    const session = await this.ensureYuNet();
    const inputSize = 640;

    // Rotate according to EXIF so coordinates match displayed image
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

    // Build [1, 3, 640, 640] BGR float32 tensor (zero-padded bottom/right)
    const planeSize = inputSize * inputSize;
    const tensorData = new Float32Array(3 * planeSize);
    for (let y = 0; y < newH; y++) {
      for (let x = 0; x < newW; x++) {
        const srcIdx = (y * newW + x) * 3;
        const dstIdx = y * inputSize + x;
        // BGR order for OpenCV YuNet
        tensorData[dstIdx] = data[srcIdx + 2];
        tensorData[planeSize + dstIdx] = data[srcIdx + 1];
        tensorData[2 * planeSize + dstIdx] = data[srcIdx];
      }
    }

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

    // Non-Maximum Suppression (IoU 0.3)
    candidates.sort((a, b) => b.score - a.score);
    const kept: DetectedFace[] = [];
    for (const cand of candidates) {
      if (kept.every((k) => iou(k.box, cand.box) < 0.3)) {
        kept.push(cand);
      }
    }
    return kept;
  }

  public async extractFaceEmbedding(
    imagePath: string,
    face: DetectedFace,
  ): Promise<Float32Array> {
    const session = await this.ensureSFace();
    const { data, info } = await sharp(imagePath, { failOn: "none" })
      .rotate()
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const srcW = info.width;
    const srcH = info.height;

    // Similarity transform mapping face.landmarks -> SFACE_REF_LANDMARKS (112x112)
    const [a, b, tx, ty] = estimateSimilarityTransform(face.landmarks, SFACE_REF_LANDMARKS);
    // Invert affine transform to sample source pixels for each (u, v) in 112x112
    const det = a * a + b * b || 1e-6;
    const invA = a / det;
    const invB = b / det;

    const outSize = 112;
    const plane = outSize * outSize;
    const tensorData = new Float32Array(3 * plane);

    for (let v = 0; v < outSize; v++) {
      for (let u = 0; u < outSize; u++) {
        const du = u - tx;
        const dv = v - ty;
        const sx = invA * du + invB * dv;
        const sy = -invB * du + invA * dv;

        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const fx = sx - x0;
        const fy = sy - y0;

        const sampleChannel = (ch: number): number => {
          const clampX = (xx: number) => Math.max(0, Math.min(srcW - 1, xx));
          const clampY = (yy: number) => Math.max(0, Math.min(srcH - 1, yy));
          const p00 = data[(clampY(y0) * srcW + clampX(x0)) * 3 + ch];
          const p10 = data[(clampY(y0) * srcW + clampX(x0 + 1)) * 3 + ch];
          const p01 = data[(clampY(y0 + 1) * srcW + clampX(x0)) * 3 + ch];
          const p11 = data[(clampY(y0 + 1) * srcW + clampX(x0 + 1)) * 3 + ch];
          const top = p00 * (1 - fx) + p10 * fx;
          const bot = p01 * (1 - fx) + p11 * fx;
          return top * (1 - fy) + bot * fy;
        };

        const dstIdx = v * outSize + u;
        // BGR order for OpenCV SFace
        tensorData[dstIdx] = sampleChannel(2);
        tensorData[plane + dstIdx] = sampleChannel(1);
        tensorData[2 * plane + dstIdx] = sampleChannel(0);
      }
    }

    const inputTensor = new ort.Tensor("float32", tensorData, [1, 3, outSize, outSize]);
    const outputs = await session.run({ data: inputTensor });
    const rawVec = outputs.fc1.data as Float32Array;
    return l2Normalize(rawVec);
  }

  public async extractVisibleText(imagePath: string): Promise<string> {
    try {
      if (!this.ocrWorker) {
        const { createWorker } = await import("tesseract.js");
        const tessCache = path.join(this.cacheDir, "tessdata");
        fs.mkdirSync(tessCache, { recursive: true });
        this.ocrWorker = await createWorker(["eng", "rus"], 1, {
          cachePath: tessCache,
          logger: () => {},
        });
      }
      // Convert to clean PNG buffer (handles HEIC/WebP/EXIF rotation uniformly)
      const pngBuf = await sharp(imagePath, { failOn: "none" })
        .rotate()
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .png()
        .toBuffer();

      const res = await this.ocrWorker.recognize(pngBuf);
      const raw = String(res?.data?.text ?? "")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      return raw.slice(0, 4000);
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
