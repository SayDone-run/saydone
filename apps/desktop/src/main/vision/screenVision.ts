import { spawn } from "node:child_process";
import type {
  BoundingBox,
  ProviderConfig,
  ProviderId,
  ToneMode,
} from "../../shared/types";
import {
  checkVisionModelSupport,
  runVisionCompletion,
  type VisionCompletionOptions,
  type VisionCompletionResult,
} from "../llm/provider";
import {
  checkSensitiveSurface,
  getPngDimensions,
  maskPngRegions,
} from "../os/sensitiveSurface";

export interface CapturedWindowInfo {
  id?: string;
  appName: string;
  windowTitle: string;
  wmClass?: string;
  pid?: number;
  bounds: BoundingBox;
  scaleFactor?: number;
}

export interface ScreenCaptureResult {
  png: Buffer;
  imageWidth: number;
  imageHeight: number;
  /** Bounds of the captured region in screen coordinates (logical DIP or X11 physical). */
  captureBounds: BoundingBox;
  boundsSpace?: "logical" | "physical";
  scaleFactor: number;
  scope: "window" | "display";
  activeWindow: CapturedWindowInfo;
  /** Password field bounding boxes in image-pixel coordinates (relative to the captured PNG). */
  passwordFieldBounds?: BoundingBox[];
  /** True when a sensitive password prompt is detected whose bounds cannot be determined. */
  hasUnmaskablePasswordField?: boolean;
}

export interface ScreenCaptureProvider {
  getActiveWindow(signal?: AbortSignal): Promise<CapturedWindowInfo | null>;
  captureActiveWindow(options?: {
    expectedWindow?: string;
    signal?: AbortSignal;
  }): Promise<ScreenCaptureResult>;
}

export interface VisionElement {
  label: string;
  role?: string;
  point?: { x: number; y: number };
  physicalPoint?: { x: number; y: number };
  box?: BoundingBox;
}

export interface VisionAnalysisOutput {
  summary: string;
  description: string;
  activeWindow: CapturedWindowInfo;
  scope: "window" | "display";
  imageSize: { width: number; height: number };
  captureBounds: BoundingBox;
  scaleFactor: number;
  maskedFields: number;
  elements: VisionElement[];
  targetFound?: boolean;
  targetLabel?: string;
  suggestedPoint?: { x: number; y: number };
  suggestedPhysicalPoint?: { x: number; y: number };
  suggestedBox?: BoundingBox;
  confidence?: number;
  model: string;
  provider: ProviderId;
}

export interface MapVisionCoordsInput {
  imagePoint: { x: number; y: number };
  imageBox?: BoundingBox;
  imageWidth: number;
  imageHeight: number;
  captureBounds: BoundingBox;
  scaleFactor?: number;
  boundsSpace?: "logical" | "physical";
  /** "image_pixels" (0..imageWidth, 0..imageHeight) or "normalized_1000" (0..1000). */
  coordSpace?: "image_pixels" | "normalized_1000";
}

export interface MappedVisionCoords {
  logicalPoint: { x: number; y: number };
  physicalPoint: { x: number; y: number };
  logicalBox?: BoundingBox;
  physicalBox?: BoundingBox;
}

/**
 * Maps coordinates returned by a vision model in image-pixel space to screen coordinates,
 * accurately accounting for active-window offsets, multi-monitor origins (including negative
 * secondary monitor coordinates), downscaled thumbnails, and display DPI scale factors.
 */
export function mapVisionCoordsToScreen(input: MapVisionCoordsInput): MappedVisionCoords {
  const { imagePoint, imageBox, imageWidth, imageHeight, captureBounds } = input;
  const scaleFactor = input.scaleFactor && input.scaleFactor > 0 ? input.scaleFactor : 1;
  const space = input.boundsSpace ?? "logical";

  if (imageWidth <= 0 || imageHeight <= 0) {
    throw new Error(`Invalid image dimensions: ${imageWidth}x${imageHeight}`);
  }
  if (captureBounds.width <= 0 || captureBounds.height <= 0) {
    throw new Error(`Invalid capture bounds: ${captureBounds.width}x${captureBounds.height}`);
  }

  const refW = input.coordSpace === "normalized_1000" ? 1000 : imageWidth;
  const refH = input.coordSpace === "normalized_1000" ? 1000 : imageHeight;
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const ix = clamp(imagePoint.x, 0, refW);
  const iy = clamp(imagePoint.y, 0, refH);

  const mappedX = captureBounds.x + (ix / refW) * captureBounds.width;
  const mappedY = captureBounds.y + (iy / refH) * captureBounds.height;

  const logicalPoint =
    space === "logical"
      ? { x: Math.round(mappedX), y: Math.round(mappedY) }
      : { x: Math.round(mappedX / scaleFactor), y: Math.round(mappedY / scaleFactor) };

  const physicalPoint =
    space === "physical"
      ? { x: Math.round(mappedX), y: Math.round(mappedY) }
      : { x: Math.round(mappedX * scaleFactor), y: Math.round(mappedY * scaleFactor) };

  let logicalBox: BoundingBox | undefined;
  let physicalBox: BoundingBox | undefined;
  if (imageBox && imageBox.width > 0 && imageBox.height > 0) {
    const bx = clamp(imageBox.x, 0, refW);
    const by = clamp(imageBox.y, 0, refH);
    const bw = clamp(imageBox.width, 1, refW - bx);
    const bh = clamp(imageBox.height, 1, refH - by);

    const mx = captureBounds.x + (bx / refW) * captureBounds.width;
    const my = captureBounds.y + (by / refH) * captureBounds.height;
    const mw = (bw / refW) * captureBounds.width;
    const mh = (bh / refH) * captureBounds.height;

    if (space === "logical") {
      logicalBox = {
        x: Math.round(mx),
        y: Math.round(my),
        width: Math.max(1, Math.round(mw)),
        height: Math.max(1, Math.round(mh)),
      };
      physicalBox = {
        x: Math.round(mx * scaleFactor),
        y: Math.round(my * scaleFactor),
        width: Math.max(1, Math.round(mw * scaleFactor)),
        height: Math.max(1, Math.round(mh * scaleFactor)),
      };
    } else {
      physicalBox = {
        x: Math.round(mx),
        y: Math.round(my),
        width: Math.max(1, Math.round(mw)),
        height: Math.max(1, Math.round(mh)),
      };
      logicalBox = {
        x: Math.round(mx / scaleFactor),
        y: Math.round(my / scaleFactor),
        width: Math.max(1, Math.round(mw / scaleFactor)),
        height: Math.max(1, Math.round(mh / scaleFactor)),
      };
    }
  }

  return { logicalPoint, physicalPoint, logicalBox, physicalBox };
}

/**
 * Checks whether the active window matches an expected app or window title filter.
 */
export function matchesExpectedWindow(
  active: CapturedWindowInfo,
  expectedWindow?: string,
): boolean {
  const needle = (expectedWindow ?? "").trim().toLowerCase();
  if (!needle) return true;
  const hay = [active.windowTitle, active.appName, active.wmClass ?? ""]
    .join(" ")
    .toLowerCase();
  return hay.includes(needle);
}

function runAbortableProcess(
  file: string,
  args: string[],
  options?: { signal?: AbortSignal; timeoutMs?: number; binary?: boolean },
): Promise<{ stdout: Buffer; stderr: string }> {
  const timeoutMs = options?.timeoutMs ?? 10000;
  return new Promise((resolve, reject) => {
    if (options?.signal?.aborted) {
      reject(new Error("Aborted by user stop."));
      return;
    }
    const child = spawn(file, args, { stdio: ["ignore", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    let stderr = "";
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      options?.signal?.removeEventListener("abort", onAbort);
    };

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (err) reject(err);
      else resolve({ stdout: Buffer.concat(chunks), stderr });
    };

    const onAbort = () => {
      try {
        child.kill("SIGTERM");
      } catch {
        // ignore
      }
      finish(new Error("Aborted by user stop."));
    };

    const timer = setTimeout(() => {
      try {
        child.kill("SIGTERM");
      } catch {
        // ignore
      }
      finish(new Error(`${file} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    options?.signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout.on("data", (d: Buffer) => chunks.push(d));
    child.stderr.on("data", (d: Buffer) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (err) => finish(err));
    child.on("close", (code) => {
      if (code === 0) finish();
      else finish(new Error(stderr.trim() || `${file} exited with code ${code}`));
    });
  });
}

/**
 * Linux X11 active-window capture provider using xdotool, xprop, and ffmpeg x11grab.
 * Captures only the active window's exact bounds as an in-memory PNG buffer.
 */
export class LinuxX11CaptureProvider implements ScreenCaptureProvider {
  private display: string;
  private getPasswordBounds?: (
    win: CapturedWindowInfo,
    signal?: AbortSignal,
  ) => Promise<{ bounds: BoundingBox[]; hasUnmaskable?: boolean }>;

  constructor(options?: {
    display?: string;
    getPasswordBounds?: (
      win: CapturedWindowInfo,
      signal?: AbortSignal,
    ) => Promise<{ bounds: BoundingBox[]; hasUnmaskable?: boolean }>;
  }) {
    this.display = options?.display ?? process.env.DISPLAY ?? ":0";
    this.getPasswordBounds = options?.getPasswordBounds;
  }

  public async getActiveWindow(signal?: AbortSignal): Promise<CapturedWindowInfo | null> {
    try {
      const idRes = await runAbortableProcess("xdotool", ["getactivewindow"], {
        signal,
        timeoutMs: 4000,
      });
      const winId = idRes.stdout.toString("utf8").trim();
      if (!winId) return null;

      const [nameRes, geomRes, xpropRes] = await Promise.all([
        runAbortableProcess("xdotool", ["getwindowname", winId], { signal, timeoutMs: 4000 }).catch(
          () => ({ stdout: Buffer.alloc(0), stderr: "" }),
        ),
        runAbortableProcess("xdotool", ["getwindowgeometry", "--shell", winId], {
          signal,
          timeoutMs: 4000,
        }),
        runAbortableProcess("xprop", ["-id", winId, "WM_CLASS", "_NET_WM_PID"], {
          signal,
          timeoutMs: 4000,
        }).catch(() => ({ stdout: Buffer.alloc(0), stderr: "" })),
      ]);

      const title = nameRes.stdout.toString("utf8").trim();
      const geomText = geomRes.stdout.toString("utf8");
      const num = (key: string): number => {
        const m = geomText.match(new RegExp(`^${key}=(-?\\d+)`, "m"));
        return m ? Number(m[1]) : 0;
      };
      const bounds: BoundingBox = {
        x: Math.max(0, num("X")),
        y: Math.max(0, num("Y")),
        width: Math.max(1, num("WIDTH")),
        height: Math.max(1, num("HEIGHT")),
      };

      const xpropText = xpropRes.stdout.toString("utf8");
      const wmClassMatch = xpropText.match(/WM_CLASS\(STRING\)\s*=\s*"([^"]+)"(?:,\s*"([^"]+)")?/);
      const wmClass = wmClassMatch ? [wmClassMatch[1], wmClassMatch[2]].filter(Boolean).join(".") : "";
      const appName = wmClassMatch?.[2] || wmClassMatch?.[1] || title;
      const pidMatch = xpropText.match(/_NET_WM_PID\(CARDINAL\)\s*=\s*(\d+)/);
      const pid = pidMatch ? Number(pidMatch[1]) : undefined;

      return {
        id: winId,
        appName,
        windowTitle: title,
        wmClass,
        pid,
        bounds,
        scaleFactor: 1,
      };
    } catch {
      return null;
    }
  }

  public async captureActiveWindow(options?: {
    expectedWindow?: string;
    signal?: AbortSignal;
  }): Promise<ScreenCaptureResult> {
    const active = await this.getActiveWindow(options?.signal);
    if (!active) {
      throw new Error(
        "Blocked (fail-closed): cannot determine the active X11 window before capturing.",
      );
    }

    if (options?.expectedWindow && !matchesExpectedWindow(active, options.expectedWindow)) {
      throw new Error(
        `Wrong active window: expected "${options.expectedWindow}", but active window is "${active.windowTitle || active.appName}".`,
      );
    }

    // Fail-closed sensitive-surface check BEFORE invoking ffmpeg / touching pixels
    const sens = checkSensitiveSurface({
      appName: active.appName,
      windowTitle: active.windowTitle,
      wmClass: active.wmClass,
    });
    if (sens.blocked) {
      throw new Error(sens.reason ?? "Blocked (fail-closed): sensitive surface detected.");
    }

    // Query optional AT-SPI password field bounds relative to the active window
    let passwordFieldBounds: BoundingBox[] = [];
    let hasUnmaskablePasswordField = false;
    if (this.getPasswordBounds) {
      const pw = await this.getPasswordBounds(active, options?.signal).catch(() => ({
        bounds: [] as BoundingBox[],
        hasUnmaskable: false,
      }));
      passwordFieldBounds = pw.bounds.map((b) => ({
        x: b.x - active.bounds.x,
        y: b.y - active.bounds.y,
        width: b.width,
        height: b.height,
      }));
      hasUnmaskablePasswordField = Boolean(pw.hasUnmaskable);
    }

    if (hasUnmaskablePasswordField) {
      throw new Error(
        "Blocked (fail-closed): password field detected on active window whose bounds cannot be masked.",
      );
    }

    let x = Math.max(0, Math.round(active.bounds.x));
    let y = Math.max(0, Math.round(active.bounds.y));
    let w = Math.max(16, Math.round(active.bounds.width));
    let h = Math.max(16, Math.round(active.bounds.height));
    try {
      const dg = await runAbortableProcess("xdotool", ["getdisplaygeometry"], {
        signal: options?.signal,
        timeoutMs: 3000,
      });
      const parts = dg.stdout.toString("utf8").trim().split(/\s+/).map(Number);
      if (parts.length >= 2 && parts[0] > 0 && parts[1] > 0) {
        const [screenW, screenH] = parts;
        x = Math.min(x, Math.max(0, screenW - 16));
        y = Math.min(y, Math.max(0, screenH - 16));
        w = Math.max(16, Math.min(w, screenW - x));
        h = Math.max(16, Math.min(h, screenH - y));
      }
    } catch {
      // fall back to unclamped bounds if getdisplaygeometry unavailable
    }
    const disp = process.env.DISPLAY ?? this.display;

    const { stdout: png } = await runAbortableProcess(
      "ffmpeg",
      [
        "-loglevel",
        "error",
        "-f",
        "x11grab",
        "-video_size",
        `${w}x${h}`,
        "-i",
        `${disp}+${x},${y}`,
        "-frames:v",
        "1",
        "-f",
        "image2pipe",
        "-vcodec",
        "png",
        "-",
      ],
      { signal: options?.signal, timeoutMs: 8000, binary: true },
    );

    const dims = getPngDimensions(png);
    if (!dims) {
      throw new Error("Screen capture returned invalid PNG data.");
    }

    return {
      png,
      imageWidth: dims.width,
      imageHeight: dims.height,
      captureBounds: { x, y, width: w, height: h },
      boundsSpace: "physical",
      scaleFactor: active.scaleFactor ?? 1,
      scope: "window",
      activeWindow: active,
      passwordFieldBounds,
      hasUnmaskablePasswordField,
    };
  }
}

interface RawVisionJson {
  description?: string;
  summary?: string;
  targetFound?: boolean;
  targetLabel?: string;
  targetPoint?: { x?: number; y?: number };
  targetBox?: { x?: number; y?: number; width?: number; height?: number };
  confidence?: number;
  elements?: Array<{
    label?: string;
    role?: string;
    point?: { x?: number; y?: number };
    box?: { x?: number; y?: number; width?: number; height?: number };
  }>;
}

function parseVisionJson(rawText: string): RawVisionJson {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
      if (parsed && typeof parsed === "object") {
        return parsed as RawVisionJson;
      }
    } catch {
      // fall through to plain-text description
    }
  }
  return { description: trimmed.slice(0, 1000) };
}

export class RealScreenVisionService {
  private captureProvider: ScreenCaptureProvider;
  private getLlmConfig: () => {
    config: ProviderConfig;
    apiKey?: string;
    toneMode: ToneMode;
  };
  private getMaskPasswordFields: () => boolean;
  private runVisionFn: (options: VisionCompletionOptions) => Promise<VisionCompletionResult>;

  constructor(options: {
    captureProvider: ScreenCaptureProvider;
    getLlmConfig: () => {
      config: ProviderConfig;
      apiKey?: string;
      toneMode: ToneMode;
    };
    getMaskPasswordFields?: () => boolean;
    runVisionFn?: (options: VisionCompletionOptions) => Promise<VisionCompletionResult>;
  }) {
    this.captureProvider = options.captureProvider;
    this.getLlmConfig = options.getLlmConfig;
    this.getMaskPasswordFields = options.getMaskPasswordFields ?? (() => true);
    this.runVisionFn = options.runVisionFn ?? runVisionCompletion;
  }

  public async captureAndAnalyze(
    prompt: string,
    options?: {
      mode?: "inspect" | "locate";
      target?: string;
      expectedWindow?: string;
      signal?: AbortSignal;
    },
  ): Promise<VisionAnalysisOutput> {
    const mode = options?.mode ?? "inspect";
    const maxAttempts = mode === "locate" ? 2 : 1;
    let lastResult: VisionAnalysisOutput | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const result = await this.captureAndAnalyzeOnce(prompt, options);
      lastResult = result;
      if (mode !== "locate") return result;
      if (result.suggestedPoint) return result;
      // If model explicitly said targetFound: false with high confidence, don't waste a retry
      if (result.targetFound === false && (result.confidence ?? 0) >= 0.8) {
        return result;
      }
      if (attempt < maxAttempts && !options?.signal?.aborted) {
        continue;
      }
    }
    return lastResult!;
  }

  private async captureAndAnalyzeOnce(
    prompt: string,
    options?: {
      mode?: "inspect" | "locate";
      target?: string;
      expectedWindow?: string;
      signal?: AbortSignal;
    },
  ): Promise<VisionAnalysisOutput> {
    if (options?.signal?.aborted) {
      throw new Error("Aborted by user stop.");
    }

    const { config, apiKey, toneMode } = this.getLlmConfig();

    // 1. Verify selected model supports images BEFORE capturing/sending
    const modelCheck = checkVisionModelSupport(config.provider, config.model);
    if (!modelCheck.supported) {
      throw new Error(modelCheck.reason ?? `Model ${config.model} does not support image analysis.`);
    }

    // 2. Pre-capture active-window & fail-closed sensitive-surface check
    const activeBefore = await this.captureProvider.getActiveWindow(options?.signal);
    const preSens = checkSensitiveSurface(
      activeBefore
        ? {
            appName: activeBefore.appName,
            windowTitle: activeBefore.windowTitle,
            wmClass: activeBefore.wmClass,
          }
        : null,
    );
    if (preSens.blocked) {
      throw new Error(preSens.reason ?? "Blocked (fail-closed): sensitive surface detected.");
    }
    if (options?.expectedWindow && activeBefore && !matchesExpectedWindow(activeBefore, options.expectedWindow)) {
      throw new Error(
        `Wrong active window: expected "${options.expectedWindow}", but active window is "${activeBefore.windowTitle || activeBefore.appName}".`,
      );
    }

    // 3. Capture real screen/window PNG
    const capture = await this.captureProvider.captureActiveWindow({
      expectedWindow: options?.expectedWindow,
      signal: options?.signal,
    });

    if (options?.signal?.aborted) {
      throw new Error("Aborted by user stop.");
    }

    // 4. Re-verify captured window metadata (fail-closed)
    const postSens = checkSensitiveSurface({
      appName: capture.activeWindow.appName,
      windowTitle: capture.activeWindow.windowTitle,
      wmClass: capture.activeWindow.wmClass,
      hasUnmaskablePasswordField: capture.hasUnmaskablePasswordField,
    });
    if (postSens.blocked) {
      throw new Error(postSens.reason ?? "Blocked (fail-closed): sensitive surface detected.");
    }

    // 5. Mask detected password fields in actual PNG bytes and report exact measured count
    let imagePng = capture.png;
    let maskedFields = 0;
    if (
      this.getMaskPasswordFields() &&
      capture.passwordFieldBounds &&
      capture.passwordFieldBounds.length > 0
    ) {
      const masked = maskPngRegions(capture.png, capture.passwordFieldBounds);
      imagePng = masked.buffer;
      maskedFields = masked.maskedCount;
    }

    // 6. Build structured prompt for the multimodal model
    const mode = options?.mode ?? "inspect";
    const targetDesc = options?.target ?? prompt;
    const visionPrompt =
      mode === "locate"
        ? [
            `Active window: "${capture.activeWindow.windowTitle || capture.activeWindow.appName}" (${capture.imageWidth}x${capture.imageHeight}px).`,
            `Locate the UI element matching: "${targetDesc}".`,
            `Reply ONLY with compact JSON: {"targetFound":true|false,"targetLabel":"visible label","targetPoint":{"x":0..1000,"y":0..1000},"confidence":0.0-1.0,"description":"brief 5-word summary"}`,
            `Use normalized 0..1000 integers (0=left/top edge, 1000=right/bottom edge) at the center of the element.`,
            `If not visible, set targetFound:false and omit targetPoint.`,
          ].join("\n")
        : [
            `Image dimensions: ${capture.imageWidth}x${capture.imageHeight} pixels.`,
            `Active window: "${capture.activeWindow.windowTitle || capture.activeWindow.appName}" (${capture.scope} capture).`,
            `User question: ${prompt}`,
            `Return ONLY valid JSON with this schema:`,
            `{"description":"concise factual description answering the question based ONLY on what is visibly shown","elements":[{"label":"...","role":"button|input|menu|text|other","point":{"x":number,"y":number}}]}`,
            `Coordinates MUST be normalized 0..1000 integers (0=left/top edge, 1000=right/bottom edge of the screenshot).`,
          ].join("\n");

    const completion = await this.runVisionFn({
      config,
      apiKey,
      toneMode,
      prompt: visionPrompt,
      imageBase64: imagePng.toString("base64"),
      mimeType: "image/png",
      signal: options?.signal,
    });

    const parsed = parseVisionJson(completion.text);
    const description =
      (parsed.description ?? parsed.summary ?? completion.text).trim() ||
      "Screen analyzed.";

    const elements: VisionElement[] = [];
    if (Array.isArray(parsed.elements)) {
      for (const el of parsed.elements.slice(0, 25)) {
        if (!el || typeof el.label !== "string") continue;
        let mappedPoint: { x: number; y: number } | undefined;
        let mappedPhys: { x: number; y: number } | undefined;
        let mappedBox: BoundingBox | undefined;
        if (el.point && typeof el.point.x === "number" && typeof el.point.y === "number") {
          const m = mapVisionCoordsToScreen({
            imagePoint: { x: el.point.x, y: el.point.y },
            imageBox:
              el.box &&
              typeof el.box.x === "number" &&
              typeof el.box.y === "number" &&
              typeof el.box.width === "number" &&
              typeof el.box.height === "number"
                ? { x: el.box.x, y: el.box.y, width: el.box.width, height: el.box.height }
                : undefined,
            imageWidth: capture.imageWidth,
            imageHeight: capture.imageHeight,
            captureBounds: capture.captureBounds,
            scaleFactor: capture.scaleFactor,
            boundsSpace: capture.boundsSpace,
            coordSpace: "normalized_1000",
          });
          mappedPoint = m.logicalPoint;
          mappedPhys = m.physicalPoint;
          mappedBox = m.logicalBox;
        }
        elements.push({
          label: el.label,
          role: el.role,
          point: mappedPoint,
          physicalPoint: mappedPhys,
          box: mappedBox,
        });
      }
    }

    let suggestedPoint: { x: number; y: number } | undefined;
    let suggestedPhysicalPoint: { x: number; y: number } | undefined;
    let suggestedBox: BoundingBox | undefined;

    const rawTargetPoint =
      parsed.targetPoint &&
      typeof parsed.targetPoint.x === "number" &&
      typeof parsed.targetPoint.y === "number"
        ? { x: parsed.targetPoint.x, y: parsed.targetPoint.y }
        : parsed.targetBox &&
            typeof parsed.targetBox.x === "number" &&
            typeof parsed.targetBox.y === "number" &&
            typeof parsed.targetBox.width === "number" &&
            typeof parsed.targetBox.height === "number"
          ? {
              x: parsed.targetBox.x + parsed.targetBox.width / 2,
              y: parsed.targetBox.y + parsed.targetBox.height / 2,
            }
          : Array.isArray(parsed.elements)
            ? (() => {
                const needle = (options?.target ?? prompt).toLowerCase();
                const hit = parsed.elements.find(
                  (e) =>
                    e &&
                    typeof e.label === "string" &&
                    e.point &&
                    typeof e.point.x === "number" &&
                    typeof e.point.y === "number" &&
                    (e.label.toLowerCase().includes(needle) || needle.includes(e.label.toLowerCase())),
                );
                return hit?.point ? { x: hit.point.x!, y: hit.point.y! } : null;
              })()
            : null;

    if (parsed.targetFound !== false && rawTargetPoint) {
      const mapped = mapVisionCoordsToScreen({
        imagePoint: rawTargetPoint,
        imageBox:
          parsed.targetBox &&
          typeof parsed.targetBox.x === "number" &&
          typeof parsed.targetBox.y === "number" &&
          typeof parsed.targetBox.width === "number" &&
          typeof parsed.targetBox.height === "number"
            ? {
                x: parsed.targetBox.x,
                y: parsed.targetBox.y,
                width: parsed.targetBox.width,
                height: parsed.targetBox.height,
              }
            : undefined,
        imageWidth: capture.imageWidth,
        imageHeight: capture.imageHeight,
        captureBounds: capture.captureBounds,
        scaleFactor: capture.scaleFactor,
        boundsSpace: capture.boundsSpace,
        coordSpace: "normalized_1000",
      });
      suggestedPoint = mapped.logicalPoint;
      suggestedPhysicalPoint = mapped.physicalPoint;
      suggestedBox = mapped.logicalBox;
    }

    return {
      summary: description,
      description,
      activeWindow: capture.activeWindow,
      scope: capture.scope,
      imageSize: { width: capture.imageWidth, height: capture.imageHeight },
      captureBounds: capture.captureBounds,
      scaleFactor: capture.scaleFactor,
      maskedFields,
      elements,
      targetFound: parsed.targetFound,
      targetLabel: parsed.targetLabel,
      suggestedPoint,
      suggestedPhysicalPoint,
      suggestedBox,
      confidence: typeof parsed.confidence === "number" ? parsed.confidence : undefined,
      model: completion.model,
      provider: config.provider,
    };
  }
}
