import { readDocument } from "../files/documentReaders";

export interface MedicalMeasurement {
  testName: string;
  value: string; // exact verbatim string, never rounded
  unit: string; // exact verbatim unit
  referenceRange?: string;
  flag?: string;
  sourceLine: number;
  exactQuote: string;
}

export interface MedicalDocumentResult {
  ok: boolean;
  sourcePath: string;
  disclaimer: string;
  measurements: MedicalMeasurement[];
  sections: Array<{ heading: string; lineStart: number; excerpt: string }>;
  rawTextExcerpt: string;
  truncated: boolean;
}

export const MEDICAL_DISCLAIMER =
  "Informational extraction, summary, and organisation only — NOT a medical diagnosis, clinical interpretation, or treatment advice. Always review original lab reports with a qualified healthcare professional.";

const UNIT_PATTERN =
  "(?:g\\/dL|g\\/L|mg\\/dL|mmol\\/L|umol\\/L|µmol\\/L|mIU\\/L|IU\\/L|U\\/L|ng\\/mL|pg\\/mL|ug\\/L|µg\\/L|10\\^9\\/L|10\\^12\\/L|x10\\^9\\/L|K\\/uL|M\\/uL|%|mmHg|bpm|°C|°F|mL\\/min\\/1\\.73m2|fL|pg|г\\/л|г\\/дл|ммоль\\/л|мкмоль\\/л|мг\\/дл|Ед\\/л|мМЕ\\/л|нг\\/мл)";

const LAB_LINE_RE = new RegExp(
  "^([A-Za-zА-Яа-яЁё0-9\\s().,/+-]{2,55}?)\\s*(?:[:|\\t]|\\s{2,})\\s*([<>]?\\d+(?:[.,]\\d+)?)\\s*(" +
    UNIT_PATTERN +
    ")(?:\\s+\\(?([\\d.,]+\\s*[-–]\\s*[\\d.,]+|<\\s*[\\d.,]+|>\\s*[\\d.,]+)\\)?)?(?:\\s+\\[?(H|L|HIGH|LOW|NORMAL|ВЫСОКИЙ|НИЗКИЙ|НОРМА|\\*)\\]?)?$",
  "iu",
);

export async function readMedicalDocument(filePath: string): Promise<MedicalDocumentResult> {
  const doc = await readDocument(filePath, { maxChars: 120000 });
  const lines = doc.content.split(/\r?\n/);
  const measurements: MedicalMeasurement[] = [];
  const sections: Array<{ heading: string; lineStart: number; excerpt: string }> = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) continue;

    // Detect section headings
    if (/^(?:[A-ZА-ЯЁ][A-ZА-ЯЁ\s/&-]{3,50}|(?:Complete Blood Count|Metabolic Panel|Lipid Panel|Thyroid|Urinalysis|Общий анализ крови|Биохимия|Липидный профиль).*):?$/u.test(raw)) {
      sections.push({
        heading: raw.replace(/:$/, ""),
        lineStart: i + 1,
        excerpt: lines.slice(i, i + 4).join(" | ").slice(0, 240),
      });
    }

    const m = raw.match(LAB_LINE_RE);
    if (m) {
      measurements.push({
        testName: m[1].trim(),
        value: m[2].trim(), // exact verbatim value
        unit: m[3].trim(),  // exact verbatim unit
        referenceRange: m[4]?.trim(),
        flag: m[5]?.trim(),
        sourceLine: i + 1,
        exactQuote: raw,
      });
    }
  }

  return {
    ok: true,
    sourcePath: filePath,
    disclaimer: MEDICAL_DISCLAIMER,
    measurements,
    sections,
    rawTextExcerpt: doc.content.slice(0, 8000),
    truncated: doc.hasMore || doc.content.length > 8000,
  };
}
