import zlib from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import {
  buildProviderRequest,
  checkVisionModelSupport,
} from "../src/main/llm/provider";
import { NativeOsEngine } from "../src/main/os/engine";
import {
  checkSensitiveSurface,
  maskPngRegions,
} from "../src/main/os/sensitiveSurface";
import {
  mapVisionCoordsToScreen,
  RealScreenVisionService,
  type CapturedWindowInfo,
  type ScreenCaptureProvider,
} from "../src/main/vision/screenVision";

// Helper: build a real 8-bit RGBA PNG of width x height filled with (r, g, b, a)
function makeSolidPng(width: number, height: number, rgba: [number, number, number, number]): Buffer {
  const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const t = Buffer.from(type, "ascii");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA

  const stride = width * 4;
  const raw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + stride)] = 0;
    for (let x = 0; x < width; x++) {
      const off = y * (1 + stride) + 1 + x * 4;
      raw[off] = rgba[0];
      raw[off + 1] = rgba[1];
      raw[off + 2] = rgba[2];
      raw[off + 3] = rgba[3];
    }
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([PNG_SIG, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}

// Helper: decode filter-0 RGBA PNG pixel at (x, y)
function readPngPixel(png: Buffer, width: number, x: number, y: number): [number, number, number, number] {
  const idats: Buffer[] = [];
  let offset = 8;
  while (offset + 8 <= png.length) {
    const len = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("ascii");
    const data = png.subarray(offset + 8, offset + 8 + len);
    if (type === "IDAT") idats.push(data);
    if (type === "IEND") break;
    offset += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idats));
  const stride = width * 4;
  const off = y * (1 + stride) + 1 + x * 4;
  return [raw[off], raw[off + 1], raw[off + 2], raw[off + 3]];
}

describe("Sensitive-surface fail-closed guard & PNG password masking", () => {
  it("blocks banking, crypto wallet, payment, password manager, login/password, 2FA, and unknown windows", () => {
    const cases = [
      { appName: "Firefox", windowTitle: "Chase Bank — Online Banking" },
      { appName: "MetaMask", windowTitle: "MetaMask Wallet — Seed Phrase" },
      { appName: "Chromium", windowTitle: "Stripe Checkout — Credit Card Payment" },
      { appName: "1Password", windowTitle: "1Password — Unlock Vault" },
      { appName: "KeePassXC", windowTitle: "KeePassXC — Database" },
      { appName: "polkit-gnome", windowTitle: "Authentication Required — Enter Password" },
      { appName: "Authy", windowTitle: "Authy — 2FA Verification Code" },
      { appName: "", windowTitle: "" },
    ];
    for (const c of cases) {
      const res = checkSensitiveSurface(c);
      expect(res.blocked, JSON.stringify(c)).toBe(true);
    }
    expect(checkSensitiveSurface(null).blocked).toBe(true);
    expect(checkSensitiveSurface({ appName: "Mousepad", windowTitle: "notes.txt", hasUnmaskablePasswordField: true }).blocked).toBe(true);
  });

  it("allows ordinary non-sensitive native apps", () => {
    expect(checkSensitiveSurface({ appName: "xfce4-terminal", windowTitle: "SayDone Test Terminal" }).blocked).toBe(false);
    expect(checkSensitiveSurface({ appName: "Wish", windowTitle: "SayDone Note Pad" }).blocked).toBe(false);
  });

  it("genuinely blacks out password rectangles in PNG bytes and reports exact measured count", () => {
    const redPng = makeSolidPng(20, 20, [220, 40, 40, 255]);

    const none = maskPngRegions(redPng, []);
    expect(none.maskedCount).toBe(0);
    expect(readPngPixel(none.buffer, 20, 5, 5)).toEqual([220, 40, 40, 255]);

    const masked = maskPngRegions(redPng, [{ x: 4, y: 4, width: 6, height: 6 }]);
    expect(masked.maskedCount).toBe(1);
    expect(readPngPixel(masked.buffer, 20, 5, 5)).toEqual([0, 0, 0, 255]);
    expect(readPngPixel(masked.buffer, 20, 9, 9)).toEqual([0, 0, 0, 255]);
    expect(readPngPixel(masked.buffer, 20, 0, 0)).toEqual([220, 40, 40, 255]);
    expect(readPngPixel(masked.buffer, 20, 15, 15)).toEqual([220, 40, 40, 255]);
  });
});

describe("Vision coordinate mapping across display scale and multiple monitors", () => {
  it("maps active-window coordinates with 2x Retina scale and downscaled capture", () => {
    const mapped = mapVisionCoordsToScreen({
      imagePoint: { x: 400, y: 200 },
      imageBox: { x: 350, y: 180, width: 100, height: 40 },
      imageWidth: 800,
      imageHeight: 400,
      captureBounds: { x: 100, y: 50, width: 1600, height: 800 },
      scaleFactor: 2,
      boundsSpace: "logical",
    });
    expect(mapped.logicalPoint).toEqual({ x: 900, y: 450 });
    expect(mapped.physicalPoint).toEqual({ x: 1800, y: 900 });
    expect(mapped.logicalBox).toEqual({ x: 800, y: 410, width: 200, height: 80 });
  });

  it("maps secondary monitor with negative coordinates accurately", () => {
    const mapped = mapVisionCoordsToScreen({
      imagePoint: { x: 720, y: 450 },
      imageWidth: 1440,
      imageHeight: 900,
      captureBounds: { x: -1440, y: -100, width: 1440, height: 900 },
      scaleFactor: 1.5,
      boundsSpace: "logical",
    });
    expect(mapped.logicalPoint).toEqual({ x: -720, y: 350 });
    expect(mapped.physicalPoint).toEqual({ x: -1080, y: 525 });
  });

  it("maps X11 physical window bounds cleanly", () => {
    const mapped = mapVisionCoordsToScreen({
      imagePoint: { x: 250, y: 160 },
      imageWidth: 500,
      imageHeight: 320,
      captureBounds: { x: 210, y: 208, width: 500, height: 320 },
      scaleFactor: 1,
      boundsSpace: "physical",
    });
    expect(mapped.physicalPoint).toEqual({ x: 460, y: 368 });
    expect(mapped.logicalPoint).toEqual({ x: 460, y: 368 });
  });
});

describe("Multimodal provider formatting & vision model capability check", () => {
  it("flags text-only models honestly and allows multimodal models", () => {
    expect(checkVisionModelSupport("gemini", "gemini-3.1-flash-lite").supported).toBe(true);
    expect(checkVisionModelSupport("gemini", "gemini-4-hydrogen").supported).toBe(true);
    expect(checkVisionModelSupport("ollama", "qwen2.5vl:7b").supported).toBe(true);
    expect(checkVisionModelSupport("ollama", "qwen2.5:7b").supported).toBe(false);
    expect(checkVisionModelSupport("groq", "llama-3.3-70b-versatile").supported).toBe(false);
    expect(checkVisionModelSupport("openrouter", "deepseek/deepseek-r1:free").supported).toBe(false);
  });

  it("formats multimodal image messages for Gemini/OpenAI, Anthropic, and Ollama", () => {
    const msg = {
      role: "user" as const,
      content: [
        { type: "text" as const, text: "Describe this window" },
        { type: "image_url" as const, image_url: { url: "data:image/png;base64,AAAA" } },
      ],
    };

    const geminiReq = buildProviderRequest({
      config: { provider: "gemini", model: "gemini-3.1-flash-lite", hasStoredKey: true },
      apiKey: "test-key",
      toneMode: "direct",
      messages: [msg],
    });
    expect(geminiReq.body.messages).toBeDefined();

    const anthropicReq = buildProviderRequest({
      config: { provider: "anthropic", model: "claude-sonnet-4-5", hasStoredKey: true },
      apiKey: "test-key",
      toneMode: "direct",
      messages: [msg],
    });
    const antMsgs = anthropicReq.body.messages as Array<{ content: Array<{ type: string; source?: { data: string } }> }>;
    expect(antMsgs[0].content[1].type).toBe("image");
    expect(antMsgs[0].content[1].source?.data).toBe("AAAA");

    const ollamaReq = buildProviderRequest({
      config: { provider: "ollama", model: "qwen2.5vl:7b", hasStoredKey: false },
      toneMode: "direct",
      messages: [msg],
    });
    const olMsgs = ollamaReq.body.messages as Array<{ content: string; images?: string[] }>;
    expect(olMsgs[1].images).toEqual(["AAAA"]);
  });
});

describe("RealScreenVisionService & NativeOsEngine Tier 3 integration", () => {
  const safeWindow: CapturedWindowInfo = {
    id: "1001",
    appName: "Wish",
    windowTitle: "SayDone Note Pad",
    wmClass: "wish.Wish",
    bounds: { x: 200, y: 150, width: 500, height: 320 },
    scaleFactor: 1,
  };

  it("refuses sensitive windows BEFORE capturing or sending any bytes to the model", async () => {
    const captureSpy = vi.fn();
    const visionSpy = vi.fn();
    const provider: ScreenCaptureProvider = {
      getActiveWindow: async () => ({
        ...safeWindow,
        appName: "BankApp",
        windowTitle: "Online Banking — Wire Transfer",
      }),
      captureActiveWindow: captureSpy,
    };

    const service = new RealScreenVisionService({
      captureProvider: provider,
      getLlmConfig: () => ({
        config: { provider: "gemini", model: "gemini-3.1-flash-lite", hasStoredKey: true },
        apiKey: "test-key",
        toneMode: "direct",
      }),
      runVisionFn: visionSpy,
    });

    const engine = new NativeOsEngine({ visionAdapter: service });
    const res = await engine.dispatch({
      id: "v1",
      tool: "screen_vision_inspect",
      payload: { prompt: "Read the balance" },
    });

    expect(res.status).toBe("blocked");
    expect(captureSpy).not.toHaveBeenCalled();
    expect(visionSpy).not.toHaveBeenCalled();
  });

  it("reports maskedFields: 0 when no password fields exist and maps coordinates accurately", async () => {
    const png = makeSolidPng(500, 320, [240, 240, 240, 255]);
    const provider: ScreenCaptureProvider = {
      getActiveWindow: async () => safeWindow,
      captureActiveWindow: async () => ({
        png,
        imageWidth: 500,
        imageHeight: 320,
        captureBounds: safeWindow.bounds,
        boundsSpace: "physical",
        scaleFactor: 1,
        scope: "window",
        activeWindow: safeWindow,
        passwordFieldBounds: [],
      }),
    };

    const service = new RealScreenVisionService({
      captureProvider: provider,
      getLlmConfig: () => ({
        config: { provider: "gemini", model: "gemini-3.1-flash-lite", hasStoredKey: true },
        apiKey: "test-key",
        toneMode: "direct",
      }),
      runVisionFn: async () => ({
        text: JSON.stringify({
          description: "Note Pad with Save Note button",
          targetFound: true,
          targetLabel: "Save Note",
          targetPoint: { x: 500, y: 875 },
          confidence: 0.96,
        }),
        model: "gemini-3.1-flash-lite",
        provider: "gemini",
      }),
    });

    const engine = new NativeOsEngine({
      visionAdapter: service,
      nativeUiAdapter: {
        platform: "linux",
        backend: "mock",
        isAvailable: async () => ({ available: false, backend: "mock", platform: "linux", capabilities: { windowInfo: false, accessibilityTree: false, inputControl: false } }),
        getActiveWindow: async () => null,
        listWindows: async () => [],
        focusWindow: async () => null,
        getElementTree: async () => { throw new Error("mock"); },
        clickElement: async () => { throw new Error("mock"); },
        clickPoint: async () => {},
        drag: async () => {},
        typeText: async () => {},
        scroll: async () => {},
        pressHotkey: async () => {},
      },
    });
    const res = await engine.dispatch({
      id: "v2",
      tool: "screen_vision_click",
      payload: { target: "Save Note", expectedWindow: "Note Pad" },
    });

    expect(res.status).toBe("executed");
    const out = res.output as { maskedFields: number; suggestedPoint: { x: number; y: number } };
    expect(out.maskedFields).toBe(0);
    expect(out.suggestedPoint).toEqual({ x: 450, y: 430 });
  });

  it("rejects wrong active window and pauses on confirm for Send/Delete vision targets", async () => {
    const png = makeSolidPng(500, 320, [240, 240, 240, 255]);
    const provider: ScreenCaptureProvider = {
      getActiveWindow: async () => safeWindow,
      captureActiveWindow: async () => ({
        png,
        imageWidth: 500,
        imageHeight: 320,
        captureBounds: safeWindow.bounds,
        boundsSpace: "physical",
        scaleFactor: 1,
        scope: "window",
        activeWindow: safeWindow,
      }),
    };

    const service = new RealScreenVisionService({
      captureProvider: provider,
      getLlmConfig: () => ({
        config: { provider: "gemini", model: "gemini-3.1-flash-lite", hasStoredKey: true },
        apiKey: "test-key",
        toneMode: "direct",
      }),
      runVisionFn: async () => ({
        text: JSON.stringify({
          description: "Dialog with Delete button",
          targetFound: true,
          targetLabel: "Delete Note",
          targetPoint: { x: 100, y: 100 },
        }),
        model: "gemini-3.1-flash-lite",
        provider: "gemini",
      }),
    });

    const engine = new NativeOsEngine({ visionAdapter: service });

    const wrongWin = await engine.dispatch({
      id: "v3",
      tool: "screen_vision_inspect",
      payload: { prompt: "Inspect", expectedWindow: "Calculator" },
    });
    expect(wrongWin.status).toBe("error");
    expect(wrongWin.error).toMatch(/Wrong active window/i);

    const confirmRes = await engine.dispatch({
      id: "v4",
      tool: "screen_vision_click",
      payload: { target: "Delete Note" },
    });
    expect(confirmRes.status).toBe("needs_confirm");
  });

  it("refuses unsupported text-only models clearly without capturing", async () => {
    const captureSpy = vi.fn();
    const service = new RealScreenVisionService({
      captureProvider: {
        getActiveWindow: async () => safeWindow,
        captureActiveWindow: captureSpy,
      },
      getLlmConfig: () => ({
        config: { provider: "groq", model: "llama-3.3-70b-versatile", hasStoredKey: true },
        apiKey: "test-key",
        toneMode: "direct",
      }),
    });
    const engine = new NativeOsEngine({ visionAdapter: service });
    const res = await engine.dispatch({
      id: "v5",
      tool: "screen_vision_inspect",
      payload: { prompt: "What is on screen?" },
    });
    expect(res.status).toBe("error");
    expect(res.error).toMatch(/does not support image analysis/i);
    expect(captureSpy).not.toHaveBeenCalled();
  });
});
