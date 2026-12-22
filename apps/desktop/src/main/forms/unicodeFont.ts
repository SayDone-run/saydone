import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";

let cachedFontBytes: Uint8Array | null = null;
let cachedFontPath: string | null = null;

function getCandidateFontPaths(): string[] {
  const candidates: string[] = [];
  // 1. Bundled asset relative to compiled dist/main/forms or src/main/forms
  candidates.push(
    path.resolve(__dirname, "../../../assets/fonts/DejaVuSans.ttf"),
    path.resolve(__dirname, "../../../../assets/fonts/DejaVuSans.ttf"),
    path.resolve(process.cwd(), "assets/fonts/DejaVuSans.ttf"),
    path.resolve(process.cwd(), "apps/desktop/assets/fonts/DejaVuSans.ttf"),
  );
  // 2. Packaged Electron resourcesPath
  const resPath = (process as unknown as { resourcesPath?: string }).resourcesPath;
  if (resPath) {
    candidates.push(path.join(resPath, "assets/fonts/DejaVuSans.ttf"));
  }
  // 3. System fallbacks (Linux, macOS, Windows)
  candidates.push(
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSans.ttf",
    "/Library/Fonts/Arial Unicode.ttf",
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    "C:\\Windows\\Fonts\\arial.ttf",
    "C:\\Windows\\Fonts\\segoeui.ttf",
  );
  return candidates;
}

export async function loadUnicodeFontBytes(): Promise<{ bytes: Uint8Array; fontPath: string }> {
  if (cachedFontBytes && cachedFontPath) {
    return { bytes: cachedFontBytes, fontPath: cachedFontPath };
  }
  for (const p of getCandidateFontPaths()) {
    if (fsSync.existsSync(p)) {
      const buf = await fs.readFile(p);
      cachedFontBytes = new Uint8Array(buf);
      cachedFontPath = p;
      return { bytes: cachedFontBytes, fontPath: cachedFontPath };
    }
  }
  throw new Error(
    "Unicode TrueType font (DejaVuSans.ttf) not found. Ensure apps/desktop/assets/fonts/DejaVuSans.ttf is bundled.",
  );
}

// ---------- Arabic Contextual Shaping + RTL Visual Order for pdf-lib ----------
// Presentation Forms-B: [isolated, final, initial, medial] (null if non-joining on left)
const ARABIC_FORMS: Record<number, [number, number, number | null, number | null]> = {
  0x0621: [0xfe80, 0xfe80, null, null], // HAMZA
  0x0622: [0xfe81, 0xfe82, null, null], // ALEF WITH MADDA
  0x0623: [0xfe83, 0xfe84, null, null], // ALEF WITH HAMZA ABOVE
  0x0624: [0xfe85, 0xfe86, null, null], // WAW WITH HAMZA
  0x0625: [0xfe87, 0xfe88, null, null], // ALEF WITH HAMZA BELOW
  0x0626: [0xfe89, 0xfe8a, 0xfe8b, 0xfe8c], // YEH WITH HAMZA
  0x0627: [0xfe8d, 0xfe8e, null, null], // ALEF
  0x0628: [0xfe8f, 0xfe90, 0xfe91, 0xfe92], // BEH
  0x0629: [0xfe93, 0xfe94, null, null], // TEH MARBUTA
  0x062a: [0xfe95, 0xfe96, 0xfe97, 0xfe98], // TEH
  0x062b: [0xfe99, 0xfe9a, 0xfe9b, 0xfe9c], // THEH
  0x062c: [0xfe9d, 0xfe9e, 0xfe9f, 0xfea0], // JEEM
  0x062d: [0xfea1, 0xfea2, 0xfea3, 0xfea4], // HAH
  0x062e: [0xfea5, 0xfea6, 0xfea7, 0xfea8], // KHAH
  0x062f: [0xfea9, 0xfeaa, null, null], // DAL
  0x0630: [0xfeab, 0xfeac, null, null], // THAL
  0x0631: [0xfead, 0xfeae, null, null], // REH
  0x0632: [0xfeaf, 0xfeb0, null, null], // ZAIN
  0x0633: [0xfeb1, 0xfeb2, 0xfeb3, 0xfeb4], // SEEN
  0x0634: [0xfeb5, 0xfeb6, 0xfeb7, 0xfeb8], // SHEEN
  0x0635: [0xfeb9, 0xfeba, 0xfebb, 0xfebc], // SAD
  0x0636: [0xfebd, 0xfebe, 0xfebf, 0xfec0], // DAD
  0x0637: [0xfec1, 0xfec2, 0xfec3, 0xfec4], // TAH
  0x0638: [0xfec5, 0xfec6, 0xfec7, 0xfec8], // ZAH
  0x0639: [0xfec9, 0xfeca, 0xfecb, 0xfecc], // AIN
  0x063a: [0xfecd, 0xfece, 0xfecf, 0xfed0], // GHAIN
  0x0641: [0xfed1, 0xfed2, 0xfed3, 0xfed4], // FEH
  0x0642: [0xfed5, 0xfed6, 0xfed7, 0xfed8], // QAF
  0x0643: [0xfed9, 0xfeda, 0xfedb, 0xfedc], // KAF
  0x0644: [0xfedd, 0xfede, 0xfedf, 0xfee0], // LAM
  0x0645: [0xfee1, 0xfee2, 0xfee3, 0xfee4], // MEEM
  0x0646: [0xfee5, 0xfee6, 0xfee7, 0xfee8], // NOON
  0x0647: [0xfee9, 0xfeea, 0xfeeb, 0xfeec], // HEH
  0x0648: [0xfeed, 0xfeee, null, null], // WAW
  0x0649: [0xfeef, 0xfef0, null, null], // ALEF MAKSURA
  0x064a: [0xfef1, 0xfef2, 0xfef3, 0xfef4], // YEH
};

const LAM_ALEF_LIGATURES: Record<number, [number, number]> = {
  0x0622: [0xfef5, 0xfef6],
  0x0623: [0xfef7, 0xfef8],
  0x0625: [0xfef9, 0xfefa],
  0x0627: [0xfefb, 0xfefc],
};

export function containsArabic(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

/**
 * Shapes Arabic contextual forms and reverses RTL visual order for pdf-lib
 * while preserving embedded Latin/digit runs in LTR order.
 */
export function shapeTextForPdf(text: string): string {
  if (!containsArabic(text)) return text;

  const chars = Array.from(text);
  const shaped: string[] = [];

  for (let i = 0; i < chars.length; i++) {
    const code = chars[i].charCodeAt(0);
    const form = ARABIC_FORMS[code];
    if (!form) {
      shaped.push(chars[i]);
      continue;
    }

    const prevCode = i > 0 ? chars[i - 1].charCodeAt(0) : 0;
    const prevForm = ARABIC_FORMS[prevCode];
    const joinPrev = Boolean(prevForm && prevForm[2] !== null);

    // Check LAM + ALEF ligature
    if (code === 0x0644 && i + 1 < chars.length) {
      const nextCode = chars[i + 1].charCodeAt(0);
      const lig = LAM_ALEF_LIGATURES[nextCode];
      if (lig) {
        shaped.push(String.fromCharCode(joinPrev ? lig[1] : lig[0]));
        i++;
        continue;
      }
    }

    const nextCode = i + 1 < chars.length ? chars[i + 1].charCodeAt(0) : 0;
    const joinNext = Boolean(ARABIC_FORMS[nextCode]) && form[2] !== null;

    let outCode: number;
    if (joinPrev && joinNext && form[3] !== null) outCode = form[3];
    else if (joinNext && form[2] !== null) outCode = form[2];
    else if (joinPrev) outCode = form[1];
    else outCode = form[0];

    shaped.push(String.fromCharCode(outCode));
  }

  // Visually reverse ONLY contiguous Arabic runs (keeping Latin, Cyrillic & digits LTR).
  // If the entire string is predominantly Arabic (starts with Arabic), also reverse top-level runs.
  const joined = shaped.join("");
  const arabicRunRe = /[\u0600-\u06FF\uFE70-\uFEFF]+(?:\s+[\u0600-\u06FF\uFE70-\uFEFF]+)*/g;
  const startsWithArabic = /^\s*[\u0600-\u06FF\uFE70-\uFEFF]/.test(joined);
  if (!startsWithArabic) {
    return joined.replace(arabicRunRe, (run) => Array.from(run).reverse().join(""));
  }
  const tokens = joined.match(/[\u0600-\u06FF\uFE70-\uFEFF]+(?:\s+[\u0600-\u06FF\uFE70-\uFEFF]+)*|[^\u0600-\u06FF\uFE70-\uFEFF]+/g) ?? [joined];
  return tokens
    .reverse()
    .map((tok) => (/^[\u0600-\u06FF\uFE70-\uFEFF]/.test(tok) ? Array.from(tok).reverse().join("") : tok))
    .join("");
}
