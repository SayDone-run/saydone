import type {
  PhotoIndexRecord,
  PhotoSearchHit,
  PhotoSearchQuery,
  PhotoSearchResponse,
} from "../../shared/photoTypes";
import { base64ToFloat32, cosineSimilarity, type PhotoModelProvider } from "./localModels";

const MONTH_PATTERNS: Array<{ month: number; patterns: RegExp[] }> = [
  { month: 1, patterns: [/\bjanuary\b/i, /\bjan\b/i, /январ[ьяею]/i] },
  { month: 2, patterns: [/\bfebruary\b/i, /\bfeb\b/i, /феврал[ьяею]/i] },
  { month: 3, patterns: [/\bmarch\b/i, /\bmar\b/i, /март[аеу]?/i] },
  { month: 4, patterns: [/\bapril\b/i, /\bapr\b/i, /апрел[ьяею]/i] },
  { month: 5, patterns: [/\bmay\b/i, /ма[йяею]\b/i] },
  { month: 6, patterns: [/\bjune\b/i, /\bjun\b/i, /июн[ьяею]/i] },
  { month: 7, patterns: [/\bjuly\b/i, /\bjul\b/i, /июл[ьяею]/i] },
  { month: 8, patterns: [/\baugust\b/i, /\baug\b/i, /август[аеу]?/i] },
  { month: 9, patterns: [/\bseptember\b/i, /\bsep\b/i, /\bsept\b/i, /сентябр[ьяею]/i] },
  { month: 10, patterns: [/\boctober\b/i, /\boct\b/i, /октябр[ьяею]/i] },
  { month: 11, patterns: [/\bnovember\b/i, /\bnov\b/i, /ноябр[ьяею]/i] },
  { month: 12, patterns: [/\bdecember\b/i, /\bdec\b/i, /декабр[ьяею]/i] },
];

const SELFIE_POSITIVE_RE = /(?:\bselfies?\b|селфи)/i;
const SELFIE_NEGATIVE_RE = /(?:\bnot\s+selfies?\b|\bnon[-\s]?selfies?\b|не\s+селфи|без\s+селфи)/i;

const RU_TO_EN_VISUAL_GLOSS: Array<[RegExp, string]> = [
  [/красн[а-яё]*/gi, "red"],
  [/син[а-яё]*/gi, "blue"],
  [/зелен[а-яё]*/gi, "green"],
  [/бел[а-яё]*/gi, "white"],
  [/черн[а-яё]*/gi, "black"],
  [/желт[а-яё]*/gi, "yellow"],
  [/машин[а-яё]*|автомобил[а-яё]*|тачк[а-яё]*/gi, "car"],
  [/чек[а-яё]*|квитанц[а-яё]*/gi, "paper store receipt"],
  [/документ[а-яё]*|договор[а-яё]*|контракт[а-яё]*/gi, "printed paper document contract"],
  [/сч[её]т[а-яё]*|инвойс[а-яё]*/gi, "invoice form"],
  [/скриншот[а-яё]*/gi, "screenshot"],
  [/селфи/gi, "selfie"],
  [/портрет[а-яё]*/gi, "portrait"],
  [/природ[а-яё]*|гор[а-яё]*|лес[а-яё]*|озер[а-яё]*/gi, "nature mountain lake"],
  [/пляж[а-яё]*|мор[а-яё]*/gi, "beach ocean"],
  [/ед[а-яё]*|ужин[а-яё]*|обед[а-яё]*|кофе/gi, "food meal"],
  [/кот[а-яё]*|кошк[а-яё]*/gi, "cat pet"],
  [/собак[а-яё]*|п[её]с[а-яё]*/gi, "dog pet"],
  [/офис[а-яё]*|ноутбук[а-яё]*/gi, "office laptop workspace"],
];

function buildEnglishVisualGloss(query: string): string | null {
  if (!/[\u0400-\u04FF]/.test(query)) return null;
  const matched: string[] = [];
  for (const [re, en] of RU_TO_EN_VISUAL_GLOSS) {
    re.lastIndex = 0;
    if (re.test(query)) matched.push(en);
  }
  if (matched.length === 0) return null;
  return matched.join(" ");
}

const RECEIPT_ONLY_RE = /(?:receipts?|bills?|чек(?:и|ов|ах|ам)?|квитанц\w*)/i;
const CONTRACT_DOC_RE = /(?:documents?|contracts?|agreements?|документ\w*|договор\w*|контракт\w*)/i;
const DOC_OR_RECEIPT_RE =
  /(?:receipts?|invoices?|bills?|documents?|contracts?|forms?|scans?|screenshots?|чек(?:и|ов|ах|ам)?|квитанц\w*|сч[её]т\w*|документ\w*|договор\w*|бланк\w*|скриншот\w*)/i;

const OCR_RECEIPT_RE =
  /(?:receipt|кассов|чек|итого\s+к\s+оплате|total\s+paid|subtotal|cashier|change\s+due|покупка|оплата\s+картой|н[дд]с|vat\s+\d)/i;
const OCR_DOC_RE =
  /(?:agreement|contract|договор|document|заказчик|исполнитель|landlord|tenant|invoice|party\s+a|party\s+b|article\s+\d|clause\s+\d|подпись|signature)/i;

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function textMatchesKeyword(haystack: string, kw: string): boolean {
  if (kw.length <= 4) {
    const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegex(kw)}(?:$|[^\\p{L}\\p{N}])`, "iu");
    return re.test(haystack);
  }
  return haystack.includes(kw);
}

export interface ParsedPhotoQuery {
  cleanedSemanticQuery: string;
  month: number | null;
  year: number | null;
  selfieFilter: "any" | "selfie" | "not_selfie";
  wantsDocumentOrReceipt: boolean;
  keywords: string[];
}

export function parsePhotoQuery(input: PhotoSearchQuery): ParsedPhotoQuery {
  const raw = (input.query ?? "").trim();
  let month: number | null = input.month ?? null;
  let year: number | null = input.year ?? null;
  let selfieFilter: "any" | "selfie" | "not_selfie" = input.selfieFilter ?? "any";

  if (month === null) {
    for (const entry of MONTH_PATTERNS) {
      if (entry.patterns.some((re) => re.test(raw))) {
        month = entry.month;
        break;
      }
    }
  }

  if (year === null) {
    const ym = raw.match(/\b(20[0-3]\d|199\d)\b/);
    if (ym) year = Number(ym[1]);
  }

  if (selfieFilter === "any") {
    if (SELFIE_NEGATIVE_RE.test(raw)) {
      selfieFilter = "not_selfie";
    } else if (SELFIE_POSITIVE_RE.test(raw)) {
      selfieFilter = "selfie";
    }
  }

  const wantsDocumentOrReceipt = DOC_OR_RECEIPT_RE.test(raw);

  // Strip filler date/photo prepositions for cleaner semantic prompt
  const cleaned = raw
    .replace(/\b(?:photos?|pictures?|images?|with|from|in|of|the|a|an|my|i|photographed|took|that|which)\b/gi, " ")
    .replace(/(?:^|\s)(?:фото(?:графии|графий|к)?|снимк(?:и|ов)?|картинк(?:и|ок)?|с|со|из|за|в|во|на|мои|я|сфоткал|сфотографировал|которые|который)(?=\s|$)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const keywords = raw
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 2)
    .filter(
      (w) =>
        ![
          "photo", "photos", "picture", "pictures", "image", "images", "with", "from", "the", "and",
          "photographed", "took", "that", "which",
          "фото", "фотографии", "снимки", "за", "из", "на", "где", "это", "мои", "все", "покажи", "найди",
          "которые", "сфоткал", "сфотографировал",
        ].includes(w),
    );

  return {
    cleanedSemanticQuery: cleaned || raw,
    month,
    year,
    selfieFilter,
    wantsDocumentOrReceipt,
    keywords,
  };
}

function recordMatchesDate(record: PhotoIndexRecord, month: number | null, year: number | null): boolean {
  if (month === null && year === null) return true;
  if (!record.exif.dateTaken) return false;
  const d = new Date(record.exif.dateTaken);
  if (Number.isNaN(d.getTime())) return false;
  if (year !== null && d.getUTCFullYear() !== year) return false;
  if (month !== null && d.getUTCMonth() + 1 !== month) return false;
  return true;
}

export async function searchPhotoIndex(
  records: PhotoIndexRecord[],
  queryInput: PhotoSearchQuery,
  models: PhotoModelProvider,
): Promise<PhotoSearchResponse> {
  const parsed = parsePhotoQuery(queryInput);
  const limit = Math.max(1, Math.min(100, queryInput.limit ?? 20));
  const minScore = queryInput.minScore ?? 0.035;

  // Filter by folder, date, selfie first
  const candidates = records.filter((rec) => {
    if (queryInput.folder && !rec.filePath.startsWith(queryInput.folder)) {
      return false;
    }
    if (!recordMatchesDate(rec, parsed.month, parsed.year)) {
      return false;
    }
    if (parsed.selfieFilter === "selfie" && rec.selfie.status !== "selfie") {
      return false;
    }
    if (parsed.selfieFilter === "not_selfie" && rec.selfie.status !== "not_selfie") {
      return false;
    }
    return true;
  });

  if (candidates.length === 0) {
    return {
      query: queryInput.query,
      parsedFilters: {
        month: parsed.month,
        year: parsed.year,
        selfieFilter: parsed.selfieFilter,
        wantsDocumentOrReceipt: parsed.wantsDocumentOrReceipt,
      },
      totalIndexed: records.length,
      hits: [],
    };
  }

  // Compute semantic text embedding once for the query (plus SigLIP-style "a photo of ..." prompt & EN gloss for Cyrillic)
  const enGloss = buildEnglishVisualGloss(queryInput.query);
  const semanticPrompts: string[] = [];
  if (enGloss) {
    semanticPrompts.push(`a photo of ${enGloss}`);
    semanticPrompts.push(enGloss);
  } else {
    const rawTrimmed = queryInput.query.trim();
    const cleaned = parsed.cleanedSemanticQuery;
    semanticPrompts.push(rawTrimmed);
    if (cleaned && cleaned !== rawTrimmed) {
      semanticPrompts.push(cleaned);
    }
    if (cleaned && !/^a\s+photo\s+of\b/i.test(cleaned)) {
      semanticPrompts.push(`a photo of ${cleaned}`);
    }
  }
  const textVecs = await models.embedTexts(semanticPrompts);
  const wantsReceiptOnly = RECEIPT_ONLY_RE.test(queryInput.query) && !CONTRACT_DOC_RE.test(queryInput.query);
  const wantsContractDocOnly = CONTRACT_DOC_RE.test(queryInput.query) && !RECEIPT_ONLY_RE.test(queryInput.query);

  // Add English gloss tokens for metadata/tag matching on Cyrillic queries
  const effectiveKeywords = [...parsed.keywords];
  if (enGloss) {
    for (const tok of enGloss.toLowerCase().split(/\s+/)) {
      if (tok.length >= 2 && !effectiveKeywords.includes(tok)) {
        effectiveKeywords.push(tok);
      }
    }
  }

  const scoredHits: PhotoSearchHit[] = [];

  for (const rec of candidates) {
    const matchReasons: string[] = [];
    const ocrLower = rec.visibleText.toLowerCase();
    const primaryTag = rec.tags[0]?.toLowerCase() ?? "";
    const hasDocTag = rec.tags.some((t) =>
      ["receipt", "document", "invoice", "screenshot"].includes(t),
    );
    const hasMeaningfulOcr = rec.visibleText.trim().length >= 15;
    const ocrLooksReceipt = OCR_RECEIPT_RE.test(ocrLower);
    const ocrLooksDoc = OCR_DOC_RE.test(ocrLower);

    // Exclude clear receipts when user specifically asks for photographed documents/contracts,
    // and exclude clear non-receipt documents when user specifically asks for receipts.
    if (wantsContractDocOnly) {
      const isClearReceipt =
        (ocrLooksReceipt && !ocrLooksDoc) ||
        (primaryTag === "receipt" && !ocrLooksDoc);
      if (isClearReceipt) continue;
      // Non-document photos (e.g. portraits, cars, nature) without doc tag or readable text shouldn't leak in
      if (!hasDocTag && !hasMeaningfulOcr) continue;
    } else if (wantsReceiptOnly) {
      const isClearNonReceiptDoc = ocrLooksDoc && !ocrLooksReceipt;
      if (isClearNonReceiptDoc) continue;
      if (!hasDocTag && !hasMeaningfulOcr) continue;
    }

    // 1. Semantic image-text similarity (SigLIP 2)
    let semanticScore = 0;
    if (rec.imageEmbeddingB64 && textVecs.length > 0) {
      const imgVec = base64ToFloat32(rec.imageEmbeddingB64);
      for (const tv of textVecs) {
        const sim = cosineSimilarity(imgVec, tv);
        if (sim > semanticScore) semanticScore = sim;
      }
      if (semanticScore >= 0.05) {
        matchReasons.push(`visual similarity (${semanticScore.toFixed(3)})`);
      }
    }

    // 2. OCR visible text & metadata lexical boost (word-boundary aware for short keywords)
    const metaLower = `${rec.fileName} ${rec.shortDescription} ${rec.tags.join(" ")}`.toLowerCase();
    let lexicalBoost = 0;
    let ocrHits = 0;
    let metaHits = 0;

    for (const kw of effectiveKeywords) {
      if (textMatchesKeyword(ocrLower, kw)) ocrHits++;
      if (textMatchesKeyword(metaLower, kw)) metaHits++;
    }

    // Exact phrase boost against primary description / top tag (helps "red car" beat "blue car")
    const phraseTarget = (enGloss || parsed.cleanedSemanticQuery).toLowerCase().trim();
    if (phraseTarget.length >= 3 && rec.tags[0]?.toLowerCase() === phraseTarget) {
      lexicalBoost += 0.06;
      matchReasons.push("primary visual tag match");
    }

    if (ocrHits > 0) {
      lexicalBoost += Math.min(0.14, ocrHits * 0.06);
      matchReasons.push("visible text (OCR) match");
    }
    if (metaHits > 0) {
      lexicalBoost += Math.min(0.08, metaHits * 0.035);
      matchReasons.push("tags/description match");
    }

    // 3. Document / receipt structural boost when user specifically asks for receipts or photographed documents
    if (parsed.wantsDocumentOrReceipt) {
      if (wantsReceiptOnly && ocrLooksReceipt) {
        lexicalBoost += 0.09;
        matchReasons.push("receipt OCR keywords");
      } else if (wantsContractDocOnly && ocrLooksDoc) {
        lexicalBoost += 0.09;
        matchReasons.push("document/contract OCR keywords");
      } else if (hasDocTag) {
        lexicalBoost += 0.04;
        matchReasons.push("document/receipt visual tag");
      }
      if (hasMeaningfulOcr) {
        lexicalBoost += 0.025;
        if (!matchReasons.includes("visible text (OCR) match")) {
          matchReasons.push("contains readable text");
        }
      }
    }

    if (parsed.month !== null || parsed.year !== null) {
      matchReasons.push("date filter match");
    }
    if (parsed.selfieFilter !== "any") {
      matchReasons.push(`selfie filter: ${rec.selfie.status}`);
    }

    const totalScore = semanticScore + lexicalBoost;

    // Pure filter queries (e.g. "all selfies" or "photos from March" with no other content) pass even with low semantic score
    const isFilterOnlyQuery =
      parsed.keywords.length === 0 ||
      (parsed.selfieFilter !== "any" && parsed.keywords.length <= 2);

    if (totalScore >= minScore || isFilterOnlyQuery) {
      scoredHits.push({
        filePath: rec.filePath,
        fileName: rec.fileName,
        thumbnailPath: rec.thumbnailPath,
        dateTaken: rec.exif.dateTaken,
        shortDescription: rec.shortDescription,
        tags: rec.tags,
        visibleTextSnippet: rec.visibleText.slice(0, 220),
        selfie: rec.selfie,
        score: Number(totalScore.toFixed(4)),
        matchReasons,
      });
    }
  }

  scoredHits.sort((a, b) => b.score - a.score);

  return {
    query: queryInput.query,
    parsedFilters: {
      month: parsed.month,
      year: parsed.year,
      selfieFilter: parsed.selfieFilter,
      wantsDocumentOrReceipt: parsed.wantsDocumentOrReceipt,
    },
    totalIndexed: records.length,
    hits: scoredHits.slice(0, limit),
  };
}
