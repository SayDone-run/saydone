import zlib from "node:zlib";
import type { BoundingBox } from "../../shared/types";

export type SensitiveSurfaceCategory =
  | "banking"
  | "crypto"
  | "payment"
  | "password"
  | "password_manager"
  | "two_fa"
  | "unknown_surface";

export interface SensitiveSurfaceInfo {
  appName?: string;
  windowTitle?: string;
  wmClass?: string;
  url?: string;
  /** Set true if a sensitive/password prompt is detected whose bounds cannot be determined. */
  hasUnmaskablePasswordField?: boolean;
}

export interface SensitiveSurfaceCheck {
  blocked: boolean;
  category?: SensitiveSurfaceCategory;
  reason?: string;
}

const PASSWORD_MANAGER_PATTERNS: RegExp[] = [
  /\b1password\b/i,
  /\bbitwarden\b/i,
  /\bkeepass(?:xc|x|2)?\b/i,
  /\blastpass\b/i,
  /\bdashlane\b/i,
  /\bnordpass\b/i,
  /\bproton\s*pass\b/i,
  /\bkeychain\s*access\b/i,
  /\bgnome[-\s]?keyring\b/i,
  /\bseahorse\b/i,
  /\bkwallet(?:manager)?\b/i,
  /\bpasswords?\s*(?:&|and)?\s*keys\b/i,
  /\bpassword\s*manager\b/i,
  /\bvault\s*unlock\b/i,
];

const BANKING_PATTERNS: RegExp[] = [
  /\b(online[-\s]?bank(?:ing)?|e-?bank(?:ing)?|i-?bank(?:ing)?|netbank(?:ing)?|mobile\s*bank(?:ing)?)\b/i,
  /\b(chase\s*bank|bank\s*of\s*america|wells\s*fargo|citibank|hsbc|barclays|revolut|wise\s*(?:business|account|transfer)?|swedbank|seb\s*bank|luminor|citadele|privat24|monobank|n26|mercury\s*bank|charles\s*schwab|fidelity|vanguard|interactive\s*brokers|ibkr)\b/i,
  /\b(bank\s*account|wire\s*transfer|iban\s*transfer|swift\s*transfer|checking\s*account|savings\s*account)\b/i,
  // JavaScript's \b only knows Latin letters, so Cyrillic needs its own boundaries.
  /(?<!\p{L})(?:банковск|(?:онлайн|интернет|мобильн\p{L}*|інтернет|мобільн\p{L}*)[-\s]?банк)/iu,
  /(?<!\p{L})(?:сбербанк|сбер\s*онлайн|т-?банк|тинькофф|втб|альфа-?банк|газпромбанк|райффайзен|приватбанк|приват24|монобанк|ощадбанк|беларусбанк|приорбанк|белинвестбанк|каспи)(?!\p{L})/iu,
];

const CRYPTO_WALLET_PATTERNS: RegExp[] = [
  /\b(metamask|phantom\s*wallet|ledger\s*live|trezor\s*suite|exodus\s*wallet|electrum|rabby\s*wallet|trust\s*wallet|coinbase\s*wallet|argent\s*wallet|safe\s*wallet|keplr|rainbow\s*wallet)\b/i,
  /\b(binance|coinbase|kraken|okx|bybit|kucoin)\b/i,
  /\b(seed\s*phrase|recovery\s*phrase|secret\s*recovery|private\s*key|hardware\s*wallet|crypto\s*wallet|mnemonic\s*phrase)\b/i,
];

const PAYMENT_PATTERNS: RegExp[] = [
  /\b(stripe\s*checkout|paypal\s*checkout|apple\s*pay|google\s*pay|credit\s*card|debit\s*card|card\s*number|cvv|cvc|security\s*code|billing\s*details|payment\s*method|checkout\s*payment|pay\s*now)\b/i,
  /(?<!\p{L})(?:оплата\s*(?:картой|заказа|карткою)|данные\s*карты|номер\s*(?:карты|картки)|дані\s*картки|срок\s*действия\s*карты)(?!\p{L})/iu,
];

const TWO_FA_PATTERNS: RegExp[] = [
  /\b(2fa|mfa|totp|two[-\s]?factor|multi[-\s]?factor|authenticator|authy|yubico|yubikey|passkey|webauthn|one[-\s]?time\s*(?:code|password)|verification\s*code|security\s*key|recovery\s*codes?)\b/i,
  /(?<!\p{L})(?:двухфакторн|двофакторн|код\s*(?:подтверждения|підтвердження|из\s*(?:смс|sms))|одноразов\p{L}*\s*(?:код|пароль))/iu,
];

const PASSWORD_SURFACE_PATTERNS: RegExp[] = [
  /\b(enter\s*(?:your\s*)?password|master\s*password|unlock\s*(?:keyring|vault|wallet|database)|password\s*prompt|authentication\s*required|polkit|pinentry|sudo\s*password|change\s*password|reset\s*password)\b/i,
  /\b(sign\s*in|log\s*in|login\s*screen|authenticate)\b/iu,
  /(?<!\p{L})(?:(?:введите|введіть|смена|изменить|змінити|сбросить|восстановление|новый)\s*парол|мастер-?пароль|вход\s*в\s*(?:аккаунт|систему|личный\s*кабинет)|вхід\s*(?:в|до)\s*(?:акаунт|облікового))/iu,
];

/**
 * Fail-closed sensitive-surface guard for both screen capture and native OS control.
 * Refuses banking, crypto wallet, payment, password, password-manager, and 2FA surfaces,
 * and refuses when the active window/app cannot be identified.
 */
export function checkSensitiveSurface(
  info: SensitiveSurfaceInfo | null | undefined,
): SensitiveSurfaceCheck {
  if (!info) {
    return {
      blocked: true,
      category: "unknown_surface",
      reason:
        "Blocked (fail-closed): cannot determine the active app or window before capturing or acting.",
    };
  }

  const appName = (info.appName ?? "").trim();
  const windowTitle = (info.windowTitle ?? "").trim();
  const wmClass = (info.wmClass ?? "").trim();
  const url = (info.url ?? "").trim();
  const combined = [appName, windowTitle, wmClass, url].filter(Boolean).join(" | ");

  if (!combined) {
    return {
      blocked: true,
      category: "unknown_surface",
      reason:
        "Blocked (fail-closed): active window identity is empty and cannot be verified as non-sensitive.",
    };
  }

  if (info.hasUnmaskablePasswordField) {
    return {
      blocked: true,
      category: "password",
      reason:
        "Blocked (fail-closed): password field detected on screen whose bounds could not be reliably masked.",
    };
  }

  if (PASSWORD_MANAGER_PATTERNS.some((re) => re.test(combined))) {
    return {
      blocked: true,
      category: "password_manager",
      reason: `Blocked (fail-closed): cannot capture or control password manager surface ("${windowTitle || appName}").`,
    };
  }

  if (TWO_FA_PATTERNS.some((re) => re.test(combined))) {
    return {
      blocked: true,
      category: "two_fa",
      reason: `Blocked (fail-closed): cannot capture or control 2FA / OTP / authenticator surface ("${windowTitle || appName}").`,
    };
  }

  if (BANKING_PATTERNS.some((re) => re.test(combined))) {
    return {
      blocked: true,
      category: "banking",
      reason: `Blocked (fail-closed): cannot capture or control banking surface ("${windowTitle || appName}").`,
    };
  }

  if (CRYPTO_WALLET_PATTERNS.some((re) => re.test(combined))) {
    return {
      blocked: true,
      category: "crypto",
      reason: `Blocked (fail-closed): cannot capture or control crypto wallet or exchange surface ("${windowTitle || appName}").`,
    };
  }

  if (PAYMENT_PATTERNS.some((re) => re.test(combined))) {
    return {
      blocked: true,
      category: "payment",
      reason: `Blocked (fail-closed): cannot capture or control payment or card-entry surface ("${windowTitle || appName}").`,
    };
  }

  if (PASSWORD_SURFACE_PATTERNS.some((re) => re.test(combined))) {
    return {
      blocked: true,
      category: "password",
      reason: `Blocked (fail-closed): cannot capture or control password / login surface ("${windowTitle || appName}").`,
    };
  }

  return { blocked: false };
}

// ---------------------------------------------------------------------------
// Minimal PNG parser & opaque pixel masker (8-bit RGB & RGBA PNGs)
// Used to genuinely black out detected password fields before any screenshot
// leaves the machine, with an exact measured maskedCount.
// ---------------------------------------------------------------------------

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function getPngDimensions(png: Buffer): { width: number; height: number } | null {
  if (png.length < 24 || !png.subarray(0, 8).equals(PNG_SIG)) return null;
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (!width || !height) return null;
  return { width, height };
}

/**
 * Draws opaque black rectangles over the specified image-pixel regions of an 8-bit
 * RGB or RGBA PNG buffer. Returns the modified PNG buffer and the exact count of
 * regions that overlapped the image and were masked.
 */
export function maskPngRegions(
  png: Buffer,
  regions: BoundingBox[],
): { buffer: Buffer; maskedCount: number; width: number; height: number } {
  if (png.length < 33 || !png.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error("Invalid PNG buffer");
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks: Buffer[] = [];

  let offset = 8;
  while (offset + 8 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > png.length) break;
    const data = png.subarray(dataStart, dataEnd);

    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }

  if (!width || !height) {
    throw new Error("PNG missing valid IHDR chunk");
  }

  const clampedRegions: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
  for (const r of regions) {
    const x0 = Math.max(0, Math.floor(r.x));
    const y0 = Math.max(0, Math.floor(r.y));
    const x1 = Math.min(width, Math.ceil(r.x + r.width));
    const y1 = Math.min(height, Math.ceil(r.y + r.height));
    if (x1 > x0 && y1 > y0) {
      clampedRegions.push({ x0, y0, x1, y1 });
    }
  }

  if (clampedRegions.length === 0) {
    return { buffer: png, maskedCount: 0, width, height };
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0) {
    throw new Error(
      `Blocked (fail-closed): cannot mask password fields in unsupported PNG format (bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlace}).`,
    );
  }

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const expectedLen = height * (1 + stride);
  if (raw.length < expectedLen) {
    throw new Error("Corrupted PNG image data");
  }

  // Unfilter scanlines into flat pixel buffer
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (1 + stride)];
    const srcRow = y * (1 + stride) + 1;
    const dstRow = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[srcRow + i];
      const a = i >= bpp ? pixels[dstRow + i - bpp] : 0;
      const b = y > 0 ? pixels[dstRow - stride + i] : 0;
      const c = y > 0 && i >= bpp ? pixels[dstRow - stride + i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (x + paethPredictor(a, b, c)) & 0xff;
      pixels[dstRow + i] = val;
    }
  }

  // Paint opaque black rectangles over every detected sensitive/password field
  for (const reg of clampedRegions) {
    for (let y = reg.y0; y < reg.y1; y++) {
      const rowStart = y * stride;
      for (let x = reg.x0; x < reg.x1; x++) {
        const px = rowStart + x * bpp;
        pixels[px] = 0;
        pixels[px + 1] = 0;
        pixels[px + 2] = 0;
        if (bpp === 4) pixels[px + 3] = 255;
      }
    }
  }

  // Re-encode with filter=0 per scanline
  const outRaw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    outRaw[y * (1 + stride)] = 0;
    pixels.copy(outRaw, y * (1 + stride) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(outRaw, { level: 6 });

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const outPng = Buffer.concat([
    PNG_SIG,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);

  return {
    buffer: outPng,
    maskedCount: clampedRegions.length,
    width,
    height,
  };
}
