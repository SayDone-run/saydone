import fs from "node:fs/promises";
import path from "node:path";
import sharp, { type Sharp } from "sharp";
import { degrees, PDFDocument } from "pdf-lib";
import { PDFParse } from "pdf-parse";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const bmpJs = require("bmp-js") as {
  decode: (buf: Buffer) => { data: Buffer; width: number; height: number };
  encode: (img: { data: Buffer; width: number; height: number }) => { data: Buffer };
};

export const IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".tiff",
  ".tif",
  ".bmp",
  ".gif",
  ".svg",
  ".heic",
  ".heif",
  ".avif",
]);

const MAX_IMAGE_PIXELS = 100_000_000; // 100 MP safety limit so huge images don't freeze the app

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error("Aborted");
    err.name = "AbortError";
    throw err;
  }
}

/**
 * Loads any supported image (including BMP via bmp-js and SVG/HEIC/AVIF/PNG/JPG/WebP/TIFF/GIF via sharp)
 * into a sharp pipeline.
 */
async function loadImageToSharp(sourcePath: string): Promise<Sharp> {
  const ext = path.extname(sourcePath).toLowerCase();
  const buf = await fs.readFile(sourcePath);

  if (ext === ".bmp") {
    const decoded = bmpJs.decode(buf);
    // bmp-js decodes ABGR -> convert to RGBA for sharp
    const rgba = Buffer.allocUnsafe(decoded.width * decoded.height * 4);
    for (let i = 0; i < decoded.data.length; i += 4) {
      rgba[i] = decoded.data[i + 3];     // R
      rgba[i + 1] = decoded.data[i + 2]; // G
      rgba[i + 2] = decoded.data[i + 1]; // B
      rgba[i + 3] = 255;                 // A (24-bit BMPs have 0 in alpha byte)
    }
    return sharp(rgba, {
      raw: { width: decoded.width, height: decoded.height, channels: 4 },
      limitInputPixels: MAX_IMAGE_PIXELS,
    });
  }

  return sharp(buf, { limitInputPixels: MAX_IMAGE_PIXELS, animated: ext === ".gif" || ext === ".webp" });
}

async function encodeSharpToFormat(
  pipeline: Sharp,
  targetExt: string,
  quality?: number,
): Promise<{ buffer: Buffer; losses: string[] }> {
  const ext = targetExt.toLowerCase();
  const losses: string[] = [];
  const q = typeof quality === "number" ? Math.max(1, Math.min(100, Math.round(quality))) : 85;

  if (ext === ".svg") {
    throw new Error(
      "Converting raster images to vector .svg is not supported (bitmap-to-vector tracing is not bundled). Supported image outputs: .png, .jpg, .webp, .tiff, .bmp, .gif, .avif, .heic.",
    );
  }

  if (ext === ".png") {
    return { buffer: await pipeline.png({ compressionLevel: 9 }).toBuffer(), losses };
  }
  if (ext === ".jpg" || ext === ".jpeg") {
    losses.push("JPEG is lossy and flattens transparency onto a white background.");
    return {
      buffer: await pipeline.flatten({ background: { r: 255, g: 255, b: 255 } }).jpeg({ quality: q, mozjpeg: true }).toBuffer(),
      losses,
    };
  }
  if (ext === ".webp") {
    return { buffer: await pipeline.webp({ quality: q }).toBuffer(), losses };
  }
  if (ext === ".tiff" || ext === ".tif") {
    return { buffer: await pipeline.tiff({ quality: q }).toBuffer(), losses };
  }
  if (ext === ".gif") {
    losses.push("GIF is limited to 256 colors per frame.");
    return { buffer: await pipeline.gif().toBuffer(), losses };
  }
  if (ext === ".avif") {
    return { buffer: await pipeline.avif({ quality: q }).toBuffer(), losses };
  }
  if (ext === ".heic" || ext === ".heif") {
    try {
      const buffer = await pipeline.heif({ compression: "hevc", quality: q }).toBuffer();
      return { buffer, losses };
    } catch {
      try {
        // Fallback to AV1-in-HEIF if HEVC encoder is not compiled into libvips on this OS
        const buffer = await pipeline.heif({ compression: "av1", quality: q }).toBuffer();
        losses.push("Encoded HEIF container using AV1 compression (HEVC encoder not present in local libvips).");
        return { buffer, losses };
      } catch (err) {
        throw new Error(
          "HEIC/HEIF encoding is not available in this system's libvips build. Convert to .avif, .webp, .jpg, or .png instead. (" +
            (err instanceof Error ? err.message : String(err)) +
            ")",
        );
      }
    }
  }
  if (ext === ".bmp") {
    losses.push("BMP is uncompressed and flattens transparency onto a white background.");
    const { data, info } = await pipeline
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    // sharp RGBA -> bmp-js ABGR
    const abgr = Buffer.allocUnsafe(data.length);
    for (let i = 0; i < data.length; i += 4) {
      abgr[i] = 255;
      abgr[i + 1] = data[i + 2]; // B
      abgr[i + 2] = data[i + 1]; // G
      abgr[i + 3] = data[i];     // R
    }
    const encoded = bmpJs.encode({ data: abgr, width: info.width, height: info.height });
    return { buffer: Buffer.from(encoded.data), losses };
  }

  throw new Error(
    'Unsupported target image format "' + ext + '". Supported image outputs: .png, .jpg, .webp, .tiff, .bmp, .gif, .avif, .heic.',
  );
}

export async function convertImageFile(
  sourcePath: string,
  destinationPath: string,
  options?: { quality?: number; signal?: AbortSignal },
): Promise<{
  source: string;
  destination: string;
  originalBytes: number;
  resultBytes: number;
  width?: number;
  height?: number;
  losses: string[];
}> {
  checkAborted(options?.signal);
  const srcStat = await fs.stat(sourcePath);
  const srcExt = path.extname(sourcePath).toLowerCase();
  const dstExt = path.extname(destinationPath).toLowerCase();

  const pipeline = await loadImageToSharp(sourcePath);
  const meta = await pipeline.metadata();
  const { buffer, losses } = await encodeSharpToFormat(pipeline, dstExt, options?.quality);

  if (srcExt === ".svg") {
    losses.push("Vector SVG was rasterized into pixels.");
  }
  if ((srcExt === ".gif" || srcExt === ".webp") && (meta.pages ?? 1) > 1 && dstExt !== ".gif" && dstExt !== ".webp") {
    losses.push("Animated image was flattened to its first frame.");
  }

  checkAborted(options?.signal);
  await fs.mkdir(path.dirname(destinationPath), { recursive: true });
  await fs.writeFile(destinationPath, buffer);

  return {
    source: sourcePath,
    destination: destinationPath,
    originalBytes: srcStat.size,
    resultBytes: buffer.length,
    width: meta.width,
    height: meta.height,
    losses,
  };
}

const PAGE_SIZES: Record<string, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
};

export interface ImagesToPdfOptions {
  imagePaths: string[];
  destinationPath: string;
  pageSize?: "A4" | "Letter" | "Legal" | "Fit";
  orientation?: "portrait" | "landscape" | "auto";
  marginPt?: number;
  signal?: AbortSignal;
}

/**
 * Packs one or more images into a single PDF in exact given order, with page size,
 * orientation, and margins using pdf-lib (MIT) + sharp (Apache-2.0).
 */
export async function imagesToPdf(options: ImagesToPdfOptions): Promise<{
  destination: string;
  pageCount: number;
  resultBytes: number;
}> {
  if (!options.imagePaths.length) {
    throw new Error("Provide at least one image path.");
  }

  const pdfDoc = await PDFDocument.create();
  const sizeKey = (options.pageSize ?? "A4").toLowerCase();
  const orient = (options.orientation ?? "auto").toLowerCase();
  const margin = Math.max(0, Math.min(144, Number(options.marginPt ?? 24)));

  for (const imgPath of options.imagePaths) {
    checkAborted(options.signal);
    const pipeline = await loadImageToSharp(imgPath);
    const ext = path.extname(imgPath).toLowerCase();
    const isJpeg = ext === ".jpg" || ext === ".jpeg";

    // Normalize into JPEG or PNG for pdf-lib embedding
    const embedded = isJpeg
      ? await pdfDoc.embedJpg(await pipeline.rotate().jpeg({ quality: 90 }).toBuffer())
      : await pdfDoc.embedPng(await pipeline.rotate().png().toBuffer());

    const imgW = embedded.width;
    const imgH = embedded.height;

    let pageW: number;
    let pageH: number;
    if (sizeKey === "fit") {
      pageW = imgW + margin * 2;
      pageH = imgH + margin * 2;
    } else {
      const [baseW, baseH] = PAGE_SIZES[sizeKey] ?? PAGE_SIZES.a4;
      const useLandscape =
        orient === "landscape" || (orient === "auto" && imgW > imgH);
      pageW = useLandscape ? baseH : baseW;
      pageH = useLandscape ? baseW : baseH;
    }

    const page = pdfDoc.addPage([pageW, pageH]);
    const availW = Math.max(10, pageW - margin * 2);
    const availH = Math.max(10, pageH - margin * 2);
    const scale = Math.min(availW / imgW, availH / imgH, 1);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;

    page.drawImage(embedded, { x, y, width: drawW, height: drawH });
  }

  checkAborted(options.signal);
  const bytes = await pdfDoc.save({ useObjectStreams: true });
  await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
  await fs.writeFile(options.destinationPath, bytes);

  return {
    destination: options.destinationPath,
    pageCount: pdfDoc.getPageCount(),
    resultBytes: bytes.length,
  };
}

/**
 * Renders PDF pages to PNG, JPG, or WebP images using pdfjs-dist (via pdf-parse v2, Apache-2.0)
 * + sharp (Apache-2.0). Zero Ghostscript or MuPDF!
 */
export async function pdfToImages(options: {
  sourcePath: string;
  outputDir: string;
  format?: "png" | "jpg" | "webp";
  scale?: number;
  startPage?: number;
  endPage?: number;
  password?: string;
  signal?: AbortSignal;
}): Promise<{ outputDir: string; files: string[]; pageCount: number }> {
  checkAborted(options.signal);
  const buf = await fs.readFile(options.sourcePath);
  const fmt = (options.format ?? "png").toLowerCase();
  const ext = fmt === "jpeg" ? "jpg" : fmt;
  if (ext !== "png" && ext !== "jpg" && ext !== "webp") {
    throw new Error('PDF to images supports "png", "jpg", or "webp" output.');
  }

  const parser = new PDFParse({
    data: buf,
    ...(options.password ? { password: options.password } : {}),
  });

  try {
    const info = await parser.getInfo();
    const totalPages = info.total ?? 0;
    if (totalPages === 0) {
      throw new Error("PDF has no pages.");
    }

    const first = Math.max(1, Math.min(totalPages, Math.floor(options.startPage ?? 1)));
    const last = Math.max(first, Math.min(totalPages, Math.floor(options.endPage ?? Math.min(totalPages, first + 49))));
    const scale = Math.max(0.5, Math.min(3.0, Number(options.scale ?? 1.5)));
    const stem = path.basename(options.sourcePath, path.extname(options.sourcePath));
    await fs.mkdir(options.outputDir, { recursive: true });

    const files: string[] = [];
    for (let pageNum = first; pageNum <= last; pageNum++) {
      checkAborted(options.signal);
      const shot = await parser.getScreenshot({ partial: [pageNum], scale, imageBuffer: true, imageDataUrl: false });
      const pageImg = shot.pages?.[0];
      if (!pageImg?.data) continue;

      const outName = stem + "-page-" + String(pageNum).padStart(3, "0") + "." + ext;
      const outPath = path.join(options.outputDir, outName);
      if (ext === "png") {
        await fs.writeFile(outPath, pageImg.data);
      } else {
        const { buffer } = await encodeSharpToFormat(sharp(Buffer.from(pageImg.data)), "." + ext, 88);
        await fs.writeFile(outPath, buffer);
      }
      files.push(outPath);
    }

    return { outputDir: options.outputDir, files, pageCount: files.length };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

function parsePageRanges(spec: string, totalPages: number): number[][] {
  const groups: number[][] = [];
  for (const part of spec.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) throw new Error('Invalid page range "' + part + '". Use format like "1-2,3,4-6".');
    const a = parseInt(m[1], 10);
    const b = m[2] ? parseInt(m[2], 10) : a;
    if (a < 1 || b < a || b > totalPages) {
      throw new Error("Page range " + part + " is out of bounds (PDF has " + totalPages + " pages).");
    }
    const indices: number[] = [];
    for (let p = a; p <= b; p++) indices.push(p - 1);
    groups.push(indices);
  }
  return groups;
}

export async function manipulatePdf(options: {
  operation: "merge" | "split" | "rotate" | "reorder";
  sourcePath?: string;
  sourcePaths?: string[];
  destinationPath?: string;
  outputDir?: string;
  ranges?: string;
  pagesPerFile?: number;
  angle?: number;
  pages?: number[];
  order?: number[];
  signal?: AbortSignal;
}): Promise<{ operation: string; outputs: string[]; pageCount?: number }> {
  checkAborted(options.signal);

  if (options.operation === "merge") {
    const sources = options.sourcePaths ?? [];
    if (sources.length < 2) throw new Error("PDF merge requires at least 2 source PDF paths.");
    if (!options.destinationPath) throw new Error("PDF merge requires destinationPath.");

    const merged = await PDFDocument.create();
    for (const sp of sources) {
      checkAborted(options.signal);
      const srcDoc = await PDFDocument.load(await fs.readFile(sp));
      const copied = await merged.copyPages(srcDoc, srcDoc.getPageIndices());
      for (const page of copied) merged.addPage(page);
    }
    const bytes = await merged.save({ useObjectStreams: true });
    await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
    await fs.writeFile(options.destinationPath, bytes);
    return { operation: "merge", outputs: [options.destinationPath], pageCount: merged.getPageCount() };
  }

  if (!options.sourcePath) throw new Error("PDF " + options.operation + " requires sourcePath.");
  const srcDoc = await PDFDocument.load(await fs.readFile(options.sourcePath));
  const total = srcDoc.getPageCount();

  if (options.operation === "split") {
    const outDir = options.outputDir || path.dirname(options.sourcePath);
    await fs.mkdir(outDir, { recursive: true });
    const stem = path.basename(options.sourcePath, path.extname(options.sourcePath));

    let groups: number[][];
    if (options.ranges) {
      groups = parsePageRanges(options.ranges, total);
    } else {
      const chunk = Math.max(1, Math.floor(options.pagesPerFile ?? 1));
      groups = [];
      for (let i = 0; i < total; i += chunk) {
        const g: number[] = [];
        for (let j = i; j < Math.min(total, i + chunk); j++) g.push(j);
        groups.push(g);
      }
    }

    const outputs: string[] = [];
    for (let idx = 0; idx < groups.length; idx++) {
      checkAborted(options.signal);
      const partDoc = await PDFDocument.create();
      const copied = await partDoc.copyPages(srcDoc, groups[idx]);
      for (const p of copied) partDoc.addPage(p);
      const outPath = path.join(outDir, stem + "-part-" + (idx + 1) + ".pdf");
      await fs.writeFile(outPath, await partDoc.save({ useObjectStreams: true }));
      outputs.push(outPath);
    }
    return { operation: "split", outputs, pageCount: total };
  }

  if (options.operation === "rotate") {
    if (!options.destinationPath) throw new Error("PDF rotate requires destinationPath.");
    const angle = Number(options.angle ?? 90);
    if (![90, 180, 270, -90, -180, -270].includes(angle)) {
      throw new Error("PDF rotate angle must be a multiple of 90 (90, 180, 270).");
    }
    const targetIndices =
      Array.isArray(options.pages) && options.pages.length > 0
        ? options.pages.map((p) => {
            if (p < 1 || p > total) throw new Error("Page " + p + " is out of bounds (1.." + total + ").");
            return p - 1;
          })
        : srcDoc.getPageIndices();

    for (const i of targetIndices) {
      checkAborted(options.signal);
      const page = srcDoc.getPage(i);
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + angle + 360) % 360));
    }
    await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
    await fs.writeFile(options.destinationPath, await srcDoc.save({ useObjectStreams: true }));
    return { operation: "rotate", outputs: [options.destinationPath], pageCount: total };
  }

  if (options.operation === "reorder") {
    if (!options.destinationPath) throw new Error("PDF reorder requires destinationPath.");
    const order = options.order ?? [];
    if (order.length === 0) throw new Error("PDF reorder requires 1-based 'order' array, e.g. [3, 1, 2].");
    const indices = order.map((p) => {
      if (p < 1 || p > total) throw new Error("Page " + p + " is out of bounds (1.." + total + ").");
      return p - 1;
    });
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(srcDoc, indices);
    for (const p of copied) outDoc.addPage(p);
    await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
    await fs.writeFile(options.destinationPath, await outDoc.save({ useObjectStreams: true }));
    return { operation: "reorder", outputs: [options.destinationPath], pageCount: outDoc.getPageCount() };
  }

  throw new Error("Unsupported PDF operation: " + options.operation);
}

export interface ResizeCompressOptions {
  sourcePath: string;
  destinationPath: string;
  width?: number;
  height?: number;
  scale?: number;
  quality?: number;
  maxSizeMb?: number;
  maxSizeBytes?: number;
  signal?: AbortSignal;
}

/**
 * Resizes and/or compresses images and PDFs smaller or larger, including
 * "make it under N MB" with exact size reporting and honest target-met status.
 */
export async function resizeAndCompress(options: ResizeCompressOptions): Promise<{
  source: string;
  destination: string;
  originalBytes: number;
  resultBytes: number;
  targetBytes?: number;
  targetMet?: boolean;
  width?: number;
  height?: number;
  losses: string[];
  note?: string;
}> {
  checkAborted(options.signal);
  const srcStat = await fs.stat(options.sourcePath);
  const srcExt = path.extname(options.sourcePath).toLowerCase();
  const dstExt = path.extname(options.destinationPath).toLowerCase() || srcExt;
  const targetBytes =
    typeof options.maxSizeBytes === "number" && options.maxSizeBytes > 0
      ? Math.floor(options.maxSizeBytes)
      : typeof options.maxSizeMb === "number" && options.maxSizeMb > 0
        ? Math.floor(options.maxSizeMb * 1024 * 1024)
        : undefined;

  // PDF resize / compress
  if (srcExt === ".pdf") {
    const rawPdf = await fs.readFile(options.sourcePath);
    const losses: string[] = [];

    // Pass 1: lossless pdf-lib object-stream re-serialization
    const doc = await PDFDocument.load(rawPdf);
    doc.setTitle("");
    doc.setProducer("");
    doc.setCreator("");
    let bestBytes = Buffer.from(await doc.save({ useObjectStreams: true }));

    if (!targetBytes || bestBytes.length <= targetBytes) {
      await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
      await fs.writeFile(options.destinationPath, bestBytes);
      return {
        source: options.sourcePath,
        destination: options.destinationPath,
        originalBytes: srcStat.size,
        resultBytes: bestBytes.length,
        ...(targetBytes ? { targetBytes, targetMet: bestBytes.length <= targetBytes } : {}),
        losses,
      };
    }

    // Pass 2: rasterize pages & tune JPEG quality/scale to hit targetBytes
    losses.push("Pages were rasterized to JPEG to reduce file size; selectable text was flattened into images.");
    const parser = new PDFParse({ data: rawPdf });
    try {
      const info = await parser.getInfo();
      const totalPages = info.total ?? 0;
      const attempts: Array<{ scale: number; quality: number }> = [
        { scale: 1.25, quality: 72 },
        { scale: 1.0, quality: 55 },
        { scale: 0.85, quality: 40 },
        { scale: 0.7, quality: 28 },
      ];

      for (const att of attempts) {
        checkAborted(options.signal);
        const rebuilt = await PDFDocument.create();
        for (let p = 1; p <= totalPages; p++) {
          checkAborted(options.signal);
          const shot = await parser.getScreenshot({ partial: [p], scale: att.scale, imageBuffer: true, imageDataUrl: false });
          const rawImg = shot.pages?.[0]?.data;
          if (!rawImg) continue;
          const jpgBuf = await sharp(Buffer.from(rawImg))
            .flatten({ background: { r: 255, g: 255, b: 255 } })
            .jpeg({ quality: att.quality, mozjpeg: true })
            .toBuffer();
          const img = await rebuilt.embedJpg(jpgBuf);
          const page = rebuilt.addPage([img.width, img.height]);
          page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
        }
        const candidate = Buffer.from(await rebuilt.save({ useObjectStreams: true }));
        if (candidate.length < bestBytes.length) {
          bestBytes = candidate;
        }
        if (bestBytes.length <= targetBytes) break;
      }
    } finally {
      await parser.destroy().catch(() => {});
    }

    await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
    await fs.writeFile(options.destinationPath, bestBytes);
    const targetMet = bestBytes.length <= targetBytes;
    return {
      source: options.sourcePath,
      destination: options.destinationPath,
      originalBytes: srcStat.size,
      resultBytes: bestBytes.length,
      targetBytes,
      targetMet,
      losses,
      ...(!targetMet
        ? {
            note:
              "Could not reach target of " +
              targetBytes +
              " bytes without making pages unreadable; smallest achievable size was " +
              bestBytes.length +
              " bytes.",
          }
        : {}),
    };
  }

  // Image resize / compress
  if (!IMAGE_EXTENSIONS.has(srcExt)) {
    throw new Error("Resize/compress supports images and PDFs, not " + srcExt + ".");
  }

  const basePipe = await loadImageToSharp(options.sourcePath);
  const meta = await basePipe.metadata();
  const origW = meta.width ?? 1000;
  const origH = meta.height ?? 1000;

  let targetW = options.width ? Math.max(1, Math.round(options.width)) : undefined;
  let targetH = options.height ? Math.max(1, Math.round(options.height)) : undefined;
  if (!targetW && !targetH && typeof options.scale === "number" && options.scale > 0) {
    targetW = Math.max(1, Math.round(origW * options.scale));
    targetH = Math.max(1, Math.round(origH * options.scale));
  }

  const renderOnce = async (w?: number, h?: number, q?: number) => {
    const p = await loadImageToSharp(options.sourcePath);
    if (w || h) {
      p.resize({ width: w, height: h, fit: "inside", withoutEnlargement: false });
    }
    return encodeSharpToFormat(p, dstExt, q);
  };

  if (!targetBytes) {
    const { buffer, losses } = await renderOnce(targetW, targetH, options.quality);
    const outMeta = await sharp(buffer).metadata().catch(() => ({ width: targetW ?? origW, height: targetH ?? origH }));
    await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
    await fs.writeFile(options.destinationPath, buffer);
    return {
      source: options.sourcePath,
      destination: options.destinationPath,
      originalBytes: srcStat.size,
      resultBytes: buffer.length,
      width: outMeta.width,
      height: outMeta.height,
      losses,
    };
  }

  // Iterative compression to meet targetBytes ("make it under N MB")
  const qualities = dstExt === ".png" || dstExt === ".bmp" ? [85] : [85, 70, 55, 40, 28, 18];
  const scales = [1.0, 0.8, 0.65, 0.5, 0.35, 0.25];
  let bestBuf: Buffer | null = null;
  let bestLosses: string[] = [];
  let bestW = targetW ?? origW;
  let bestH = targetH ?? origH;

  outer: for (const sc of scales) {
    const w = Math.max(32, Math.round((targetW ?? origW) * sc));
    const h = Math.max(32, Math.round((targetH ?? origH) * sc));
    for (const q of qualities) {
      checkAborted(options.signal);
      const { buffer, losses } = await renderOnce(w, h, q);
      if (!bestBuf || buffer.length < bestBuf.length) {
        bestBuf = buffer;
        bestLosses = losses;
        bestW = w;
        bestH = h;
      }
      if (buffer.length <= targetBytes) {
        bestBuf = buffer;
        bestLosses = losses;
        bestW = w;
        bestH = h;
        break outer;
      }
    }
  }

  if (!bestBuf) throw new Error("Failed to compress image.");
  await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
  await fs.writeFile(options.destinationPath, bestBuf);
  const targetMet = bestBuf.length <= targetBytes;

  return {
    source: options.sourcePath,
    destination: options.destinationPath,
    originalBytes: srcStat.size,
    resultBytes: bestBuf.length,
    targetBytes,
    targetMet,
    width: bestW,
    height: bestH,
    losses: bestLosses,
    ...(!targetMet
      ? {
          note:
            "Could not reach target of " +
            targetBytes +
            " bytes in " +
            dstExt +
            " format; smallest achievable size was " +
            bestBuf.length +
            " bytes. Try converting to .jpg or .webp for much smaller file size.",
        }
      : {}),
  };
}
