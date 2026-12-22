import fs from "node:fs/promises";
import JSZip from "jszip";

export interface OoxmlFeatureReport {
  isOoxmlZip: boolean;
  hasMacros: boolean;
  hasCharts: boolean;
  hasComments: boolean;
  hasTrackedChanges: boolean;
  features: string[];
}

/**
 * Inspects an OOXML file (.docx/.docm/.dotx/.xlsx/.xlsm/.xltx/.pptx/.pptm/.ppsx)
 * for macros, charts, comments, and tracked changes so edits/conversions can
 * preserve them or warn the user before saving if a library would drop them.
 */
export async function inspectOoxmlFeatures(filePathOrBuf: string | Buffer): Promise<OoxmlFeatureReport> {
  const empty: OoxmlFeatureReport = {
    isOoxmlZip: false,
    hasMacros: false,
    hasCharts: false,
    hasComments: false,
    hasTrackedChanges: false,
    features: [],
  };

  let buf: Buffer;
  try {
    buf = typeof filePathOrBuf === "string" ? await fs.readFile(filePathOrBuf) : filePathOrBuf;
  } catch {
    return empty;
  }

  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    return empty;
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buf);
  } catch {
    return empty;
  }

  const names = Object.keys(zip.files);
  const hasMacros = names.some((n) => /vbaProject\.bin$/i.test(n) || /vbaData\.xml$/i.test(n));
  const hasCharts = names.some((n) => /(^|\/)charts\/chart\d+\.xml$/i.test(n));
  const hasComments = names.some((n) => /(^|\/)comments\d*\.xml$/i.test(n) || /(^|\/)threadedComments\//i.test(n));

  let hasTrackedChanges = false;
  const wordDoc = zip.file("word/document.xml");
  if (wordDoc) {
    try {
      const xml = await wordDoc.async("string");
      if (/<w:(ins|del)\b/.test(xml)) {
        hasTrackedChanges = true;
      }
    } catch {
      // ignore
    }
  }

  const features: string[] = [];
  if (hasMacros) features.push("macros (VBA)");
  if (hasCharts) features.push("charts");
  if (hasComments) features.push("comments");
  if (hasTrackedChanges) features.push("tracked changes");

  return {
    isOoxmlZip: true,
    hasMacros,
    hasCharts,
    hasComments,
    hasTrackedChanges,
    features,
  };
}
