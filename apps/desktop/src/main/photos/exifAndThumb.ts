import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import exifr from "exifr";
import sharp from "sharp";
import type { PhotoExifMetadata } from "../../shared/photoTypes";

export const SUPPORTED_PHOTO_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".heic",
  ".heif",
  ".tif",
  ".tiff",
  ".bmp",
  ".avif",
]);

export function isSupportedPhotoFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return SUPPORTED_PHOTO_EXTENSIONS.has(ext);
}

const FRONT_CAMERA_PATTERNS = [
  /\bfront\b/i,
  /\btruedepth\b/i,
  /\bselfie\b/i,
  /\bfacetime\b/i,
  /\bfront[-_\s]?facing\b/i,
  /\buser[-_\s]?facing\b/i,
];

const REAR_CAMERA_PATTERNS = [
  /\bback\b/i,
  /\brear\b/i,
  /\bmain\s+camera\b/i,
  /\btelephoto\b/i,
  /\bultra\s*wide\b/i,
  /\bdual\s+back\b/i,
  /\btriple\s+back\b/i,
];

export function inferFrontCameraFromExif(raw: {
  lensModel?: string | null;
  cameraModel?: string | null;
  cameraMake?: string | null;
  software?: string | null;
  userComment?: string | null;
}): boolean | null {
  const haystack = [raw.lensModel, raw.cameraModel, raw.software, raw.userComment]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ");
  if (!haystack) return null;
  if (FRONT_CAMERA_PATTERNS.some((re) => re.test(haystack))) return true;
  if (REAR_CAMERA_PATTERNS.some((re) => re.test(haystack))) return false;
  return null;
}

function toIsoDate(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string") {
    const normalized = value.replace(/^(\d{4}):(\d{2}):(\d{2})/, "$1-$2-$3");
    const d = new Date(normalized);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return null;
}

function cleanString(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const trimmed = v.replace(/\0/g, "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toFiniteNumber(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function extractPhotoExif(filePath: string): Promise<PhotoExifMetadata> {
  let width = 0;
  let height = 0;
  let orientation: number | null = null;

  try {
    const meta = await sharp(filePath, { failOn: "none" }).metadata();
    orientation = typeof meta.orientation === "number" ? meta.orientation : null;
    const rawW = meta.width ?? 0;
    const rawH = meta.height ?? 0;
    if (orientation && orientation >= 5 && orientation <= 8) {
      width = rawH;
      height = rawW;
    } else {
      width = rawW;
      height = rawH;
    }
  } catch {
    // Fallback below
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = (await exifr.parse(filePath, {
      pick: [
        "DateTimeOriginal",
        "CreateDate",
        "ModifyDate",
        "Make",
        "Model",
        "LensModel",
        "LensMake",
        "FocalLength",
        "FocalLengthIn35mmFormat",
        "Orientation",
        "Software",
        "UserComment",
        "ImageDescription",
      ],
    })) as Record<string, unknown> | null;
  } catch {
    parsed = null;
  }

  let dateTaken =
    toIsoDate(parsed?.DateTimeOriginal) ??
    toIsoDate(parsed?.CreateDate) ??
    toIsoDate(parsed?.ModifyDate);

  if (!dateTaken) {
    try {
      const st = fs.statSync(filePath);
      dateTaken = new Date(st.mtimeMs).toISOString();
    } catch {
      dateTaken = null;
    }
  }

  const cameraMake = cleanString(parsed?.Make);
  const cameraModel = cleanString(parsed?.Model);
  const lensModel = cleanString(parsed?.LensModel);
  const focalLengthMm = toFiniteNumber(parsed?.FocalLength);
  const focalLength35mm = toFiniteNumber(parsed?.FocalLengthIn35mmFormat);
  const isFrontCamera = inferFrontCameraFromExif({
    lensModel,
    cameraModel,
    cameraMake,
    software: cleanString(parsed?.Software),
    userComment: cleanString(parsed?.UserComment) ?? cleanString(parsed?.ImageDescription),
  });

  return {
    dateTaken,
    cameraMake,
    cameraModel,
    lensModel,
    focalLengthMm,
    focalLength35mm,
    isFrontCamera,
    orientation,
    width,
    height,
  };
}

export async function generateLocalThumbnail(
  filePath: string,
  thumbsDir: string,
  maxEdge = 320,
): Promise<string | null> {
  try {
    fs.mkdirSync(thumbsDir, { recursive: true, mode: 0o700 });
    const hash = crypto.createHash("sha256").update(path.resolve(filePath)).digest("hex").slice(0, 24);
    const outPath = path.join(thumbsDir, `${hash}.jpg`);
    await sharp(filePath, { failOn: "none" })
      .rotate()
      .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 78, mozjpeg: true })
      .toFile(outPath);
    return outPath;
  } catch {
    return null;
  }
}
