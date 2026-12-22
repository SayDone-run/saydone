import path from "node:path";
import type {
  PhotoIndexRecord,
  PhotoSearchHit,
  PhotoSearchQuery,
  PhotoSearchResponse,
} from "../../shared/photoTypes";
import { base64ToFloat32, cosineSimilarity, type PhotoModelProvider } from "./localModels";
import {
  COLOURS,
  LOOKALIKES,
  REFERENCE_CONCEPTS_EN,
  REFERENCE_CONCEPTS_RU,
  tokenize,
  translateRussianQuery,
  wordStem,
} from "./photoVocabulary";

const MONTH_WORDS: RegExp[] = [
  /^(?:january|jan|январ[ьяею])$/,
  /^(?:february|feb|феврал[ьяею])$/,
  /^(?:march|mar|март[аеу]?)$/,
  /^(?:april|apr|апрел[ьяею])$/,
  /^(?:may|ма[йяею])$/,
  /^(?:june|jun|июн[ьяею])$/,
  /^(?:july|jul|июл[ьяею])$/,
  /^(?:august|aug|август[аеу]?)$/,
  /^(?:september|sept?|сентябр[ьяею])$/,
  /^(?:october|oct|октябр[ьяею])$/,
  /^(?:november|nov|ноябр[ьяею])$/,
  /^(?:december|dec|декабр[ьяею])$/,
];
const YEAR_RE = /^(?:20[0-3]\d|199\d)$/;
const SELFIE_WORD_RE = /^(?:selfies?|селфи)$/;
const NOT_WORD_RE = /^(?:not|non|no|without|не|без)$/;

/** Words that say "find me photos" rather than what is in them. */
const FILLER_RE = new RegExp(
  "^(?:photos?|pictures?|pics?|images?|snapshots?|find|show|search|me|my|mine|all|any|i|we|you|please|the|a|an|that|which|" +
    "photographed|took|taken|made|where|is|are|there|" +
    "фото|фотк\\p{L}*|фотограф\\p{L}*|снимк\\p{L}*|снимок|картинк\\p{L}*|изображени\\p{L}*|найди|найти|покажи|показать|" +
    "мне|мои|мой|моих|моя|все|всё|всех|я|где|есть|это|этот|которы\\p{L}*|пожалуйста|сфоткал\\p{L}*|сфотографировал\\p{L}*|снял\\p{L}*|" +
    "год|года|году|г)$",
  "u",
);
/** "with the text X", "надпись X": look only at text in the photo. */
const TEXT_INTENT_RE = /^(?:text|words?|says?|saying|reads?|written|inscription|текст\p{L}*|надпис\p{L}*|написан\p{L}*|слов(?:о|а|ом|ами))$/u;
const LINK_RE = /^(?:of|with|from|in|on|at|and|for|by|to|next|under|above|на|в|во|с|со|из|за|у|и|от|по|для|под|над|возле|около|рядом|о|об)$/;

/** With a text search these only name the thing that carries the text. */
const TEXT_CARRIER_RE = /^(?:signs?|labels?|plates?|stickers?|вывеск\p{L}*|табличк\p{L}*|этикетк\p{L}*|наклейк\p{L}*)$/u;

type DocumentKind = "receipt" | "invoice" | "contract" | "document" | "screenshot";
const DOCUMENT_KIND_WORDS: Array<[DocumentKind, RegExp]> = [
  ["receipt", /^(?:receipts?|bills?|чек(?:и|ов|ах|ам|а|у|ом|е)?|квитанц\p{L}*)$/u],
  ["invoice", /^(?:invoices?|инвойс\p{L}*|сч[её]т(?:а|ов|у|ом|ах|ам|е)?|накладн\p{L}*)$/u],
  ["contract", /^(?:contracts?|agreements?|договор\p{L}*|контракт\p{L}*|соглашени\p{L}*)$/u],
  ["screenshot", /^(?:screenshots?|скриншот\p{L}*)$/u],
  ["document", /^(?:documents?|docs?|papers?|paperwork|scans?|forms?|документ\p{L}*|бумаг\p{L}*|бланк\p{L}*|скан\p{L}*)$/u],
];
const DOCUMENT_KIND_TEXT: Record<"receipt" | "invoice" | "contract", RegExp> = {
  receipt: /(?:receipt|cashier|change\s+due|total\s+paid|subtotal|кассов|кассир|(?<!\p{L})чек(?!\p{L})|итого\s+к\s+оплате|оплата\s+картой|спасибо\s+за\s+покупку|квитанци)/iu,
  invoice: /(?:invoice|bill\s+to|due\s+date|сч[её]т[\s-]*(?:на\s+оплату|фактура|№)|накладная|плательщик|поставщик)/iu,
  contract: /(?:agreement|contract|landlord|tenant|hereby|party\s+[ab]|clause\s+\d|договор|соглашение|заказчик|исполнитель|арендатор|стороны)/iu,
};

export interface ParsedPhotoQuery {
  cleanedSemanticQuery: string;
  month: number | null;
  year: number | null;
  selfieFilter: "any" | "selfie" | "not_selfie";
  wantsDocumentOrReceipt: boolean;
  documentKinds: DocumentKind[];
  textOnly: boolean;
  /** Meaningful words without filler, dates and document-kind words. */
  keywords: string[];
}

export function parsePhotoQuery(input: PhotoSearchQuery): ParsedPhotoQuery {
  const raw = (input.query ?? "").trim();
  const tokens = tokenize(raw);
  let month: number | null = input.month ?? null;
  let year: number | null = input.year ?? null;
  let selfieFilter = input.selfieFilter ?? "any";
  let textOnly = false;
  const documentKinds: DocumentKind[] = [];
  const semantic: string[] = [];
  const keywords: string[] = [];

  tokens.forEach((token, i) => {
    const monthIndex = MONTH_WORDS.findIndex((re) => re.test(token));
    if (monthIndex >= 0) {
      month ??= monthIndex + 1;
      return;
    }
    // A bare year is a date; next to "text" or a number sign it is something to read in the photo.
    if (YEAR_RE.test(token) && !textOnly) {
      year ??= Number(token);
      return;
    }
    if (SELFIE_WORD_RE.test(token)) {
      if (selfieFilter === "any") selfieFilter = NOT_WORD_RE.test(tokens[i - 1] ?? "") ? "not_selfie" : "selfie";
      return;
    }
    if (NOT_WORD_RE.test(token) && SELFIE_WORD_RE.test(tokens[i + 1] ?? "")) return;
    if (TEXT_INTENT_RE.test(token)) {
      textOnly = true;
      return;
    }
    if (FILLER_RE.test(token)) return;
    semantic.push(token);
    const kind = DOCUMENT_KIND_WORDS.find(([, re]) => re.test(token))?.[0];
    if (kind) documentKinds.push(kind);
    else if (!LINK_RE.test(token)) keywords.push(token);
  });

  if (textOnly) {
    const words = keywords.filter((kw) => !TEXT_CARRIER_RE.test(kw));
    if (words.length > 0) keywords.splice(0, keywords.length, ...words);
  }

  // Link words left hanging at either end ("from", "за") carry no meaning.
  while (semantic.length > 0 && LINK_RE.test(semantic[0])) semantic.shift();
  while (semantic.length > 0 && LINK_RE.test(semantic[semantic.length - 1])) semantic.pop();

  return {
    cleanedSemanticQuery: semantic.join(" "),
    month,
    year,
    selfieFilter,
    wantsDocumentOrReceipt: documentKinds.length > 0,
    documentKinds,
    textOnly,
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

function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const restA = a.slice(i);
  const restB = b.slice(i);
  return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1);
}

/** Whole words only; endings are ignored, and one misread letter is forgiven in long words (never in numbers). */
function textHasWord(textTokens: string[], word: string): boolean {
  if (/\d/.test(word)) return textTokens.includes(word);
  const stem = wordStem(word);
  return textTokens.some((t) => {
    if (t === word) return true;
    if (stem.length < 3) return false;
    const tStem = wordStem(t);
    return tStem === stem || (stem.length >= 6 && withinOneEdit(tStem, stem));
  });
}

/** Per-photo match strength: how far the query stands out from ordinary things, in standard deviations. */
const MIN_STANDOUT = 2.4;
const MIN_MARGIN = 0.03;
/** Weak visual matches are dropped when another photo matches much better. */
const RELATIVE_STANDOUT = 0.6;
/** Shades overlap (navy and black, orange and red), so another colour must win clearly to rule a photo out. */
const COLOUR_TOLERANCE = 0.015;

interface VisualQuery {
  target: Float32Array;
  reference: Float32Array[];
  lookalikes: Float32Array[];
  otherColours: Float32Array[];
}

const referenceCache = new WeakMap<PhotoModelProvider, Map<string, Promise<Float32Array[]>>>();

function embedReference(models: PhotoModelProvider, lang: "en" | "ru"): Promise<Float32Array[]> {
  let byLang = referenceCache.get(models);
  if (!byLang) {
    byLang = new Map();
    referenceCache.set(models, byLang);
  }
  let pending = byLang.get(lang);
  if (!pending) {
    const concepts = lang === "en" ? REFERENCE_CONCEPTS_EN : REFERENCE_CONCEPTS_RU;
    pending = models.embedTexts(concepts.map((c) => `a photo of ${c}`));
    pending.catch(() => byLang.delete(lang));
    byLang.set(lang, pending);
  }
  return pending;
}

/** The model was trained on captions, and "a red car" matches noticeably better than "red car". */
function withArticle(text: string): string {
  const firstPart = text.split(/ (?:of|on|in|with|and|under|above|for|next) /)[0];
  if (/^(?:an?|the)\s/.test(text) || (/s$/.test(firstPart) && !/ss$/.test(firstPart))) return text;
  return `${/^[aeiou]/.test(text) ? "an" : "a"} ${text}`;
}

async function buildVisualQuery(text: string, models: PhotoModelProvider): Promise<VisualQuery | null> {
  if (!text) return null;
  const lower = text.toLowerCase();
  const isCyrillic = /[\u0400-\u04FF]/.test(lower);
  const translated = isCyrillic ? translateRussianQuery(tokenize(lower)) : null;
  const wording = translated ?? lower;
  const english = !/[\u0400-\u04FF]/.test(wording);

  const lookalikes: string[] = [];
  const otherColours: string[] = [];
  if (english) {
    const normalized = wording.replace(/\bgray\b/g, "grey");
    const colours = COLOURS.filter((c) => new RegExp(`\\b${c}\\b`).test(normalized));
    if (colours.length === 1) {
      for (const other of COLOURS) {
        if (other !== colours[0]) otherColours.push(normalized.replace(new RegExp(`\\b${colours[0]}\\b`), other));
      }
    }
    for (const group of LOOKALIKES) {
      if (group.wanted.test(normalized)) {
        lookalikes.push(...group.others.filter((o) => !tokenize(o).every((w) => normalized.includes(w))));
      }
    }
  }

  const [reference, [target, ...vecs]] = await Promise.all([
    embedReference(models, english ? "en" : "ru"),
    models.embedTexts(
      [wording, ...lookalikes, ...otherColours].map((t) => `a photo of ${english ? withArticle(t) : t}`),
    ),
  ]);
  return {
    target,
    reference,
    lookalikes: vecs.slice(0, lookalikes.length),
    otherColours: vecs.slice(lookalikes.length),
  };
}

function standout(image: Float32Array, query: VisualQuery): { z: number; margin: number; beatsRivals: boolean } {
  const target = cosineSimilarity(image, query.target);
  const ref = query.reference.map((r) => cosineSimilarity(image, r));
  const mean = ref.reduce((a, b) => a + b, 0) / Math.max(1, ref.length);
  const variance = ref.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, ref.length);
  const sd = Math.max(0.005, Math.sqrt(variance));
  const beatsRivals =
    query.lookalikes.every((r) => cosineSimilarity(image, r) <= target) &&
    query.otherColours.every((r) => cosineSimilarity(image, r) <= target + COLOUR_TOLERANCE);
  return { z: (target - mean) / sd, margin: target - mean, beatsRivals };
}

/** What kind of paper or screen this is, judged by its text first and by its look second. */
function documentKindsOf(rec: PhotoIndexRecord): Set<DocumentKind> {
  const kinds = new Set<DocumentKind>();
  const looksLikeDocument = ["receipt", "document", "invoice", "screenshot"].includes(rec.tags[0] ?? "");
  if (!looksLikeDocument) return kinds;
  // The heading decides when several kinds are mentioned (a receipt may say "contract").
  let best: { kind: DocumentKind; at: number } | null = null;
  for (const kind of ["receipt", "invoice", "contract"] as const) {
    const at = rec.visibleText.search(DOCUMENT_KIND_TEXT[kind]);
    if (at >= 0 && (!best || at < best.at)) best = { kind, at };
  }
  if (best) {
    kinds.add(best.kind);
    if (best.kind !== "receipt") kinds.add("document");
  } else if (rec.tags[0] === "screenshot") {
    kinds.add("screenshot");
  } else if (rec.visibleText.trim().length >= 15) {
    kinds.add("document");
  }
  return kinds;
}

export async function searchPhotoIndex(
  records: PhotoIndexRecord[],
  queryInput: PhotoSearchQuery,
  models: PhotoModelProvider,
): Promise<PhotoSearchResponse> {
  const parsed = parsePhotoQuery(queryInput);
  const limit = Math.max(1, Math.min(100, queryInput.limit ?? 20));
  const response = (hits: PhotoSearchHit[]): PhotoSearchResponse => ({
    query: queryInput.query,
    parsedFilters: {
      month: parsed.month,
      year: parsed.year,
      selfieFilter: parsed.selfieFilter,
      wantsDocumentOrReceipt: parsed.wantsDocumentOrReceipt,
    },
    totalIndexed: records.length,
    hits,
  });

  const candidates = records.filter(
    (rec) =>
      (!queryInput.folder || isInsideFolder(rec.filePath, queryInput.folder)) &&
      recordMatchesDate(rec, parsed.month, parsed.year) &&
      (parsed.selfieFilter === "any" || rec.selfie.status === parsed.selfieFilter),
  );
  if (candidates.length === 0) return response([]);

  const filterOnly = parsed.cleanedSemanticQuery === "" && !parsed.textOnly;
  const wantsDocuments = parsed.documentKinds.length > 0;
  const wording = queryInput.queryEnglish
    ? parsePhotoQuery({ query: queryInput.queryEnglish }).cleanedSemanticQuery
    : parsed.cleanedSemanticQuery;
  const visual = filterOnly || parsed.textOnly || wantsDocuments ? null : await buildVisualQuery(wording, models);

  interface Match {
    rec: PhotoIndexRecord;
    score: number;
    reasons: string[];
    z: number;
    /** Found by its text, file name or document kind, so the visual cut-off does not apply. */
    firm: boolean;
    allWords: boolean;
  }
  const matches: Match[] = [];

  for (const rec of candidates) {
    const reasons: string[] = [];
    let score = 0;
    let firm = filterOnly;
    let z = 0;

    const textTokens = tokenize(rec.visibleText);
    const wordHits = parsed.keywords.filter((kw) => textHasWord(textTokens, kw)).length;
    const allWords = parsed.keywords.length > 0 && wordHits === parsed.keywords.length;
    if (allWords) {
      firm = true;
      score += parsed.textOnly || wantsDocuments ? 0.6 : 0.2;
      reasons.push("text in the photo");
    } else if (wordHits > 0) {
      score += 0.1 * (wordHits / parsed.keywords.length);
    }

    if (wantsDocuments) {
      const kinds = documentKindsOf(rec);
      if (!parsed.documentKinds.some((k) => kinds.has(k))) continue;
      firm = true;
      score += 0.4;
      reasons.push("document type");
    } else {
      const nameTokens = tokenize(rec.fileName.replace(/\.[^.]+$/, ""));
      if (parsed.keywords.length > 0 && parsed.keywords.every((kw) => textHasWord(nameTokens, kw))) {
        firm = true;
        score += 0.3;
        reasons.push("file name");
      }
    }

    if (visual && rec.imageEmbeddingB64) {
      const s = standout(base64ToFloat32(rec.imageEmbeddingB64), visual);
      if (s.z >= MIN_STANDOUT && s.margin >= MIN_MARGIN && s.beatsRivals) {
        z = s.z;
        score += Math.min(0.6, s.z / 12);
        reasons.push("what the photo shows");
      }
    }

    if (!firm && z === 0) continue;
    if (parsed.month !== null || parsed.year !== null) reasons.push("date");
    if (parsed.selfieFilter !== "any") reasons.push(parsed.selfieFilter === "selfie" ? "selfie" : "not a selfie");
    if (queryInput.minScore !== undefined && score < queryInput.minScore) continue;
    matches.push({ rec, score, reasons, z, firm, allWords });
  }

  const bestZ = Math.max(0, ...matches.map((m) => m.z));
  // "lease agreement": when some documents contain the extra words, the others are not what was asked for.
  const onlyAllWords = wantsDocuments && matches.some((m) => m.allWords);
  const hits = matches
    .filter((m) => (onlyAllWords ? m.allWords : m.firm || m.z >= bestZ * RELATIVE_STANDOUT))
    .sort((a, b) => b.score - a.score || (b.rec.exif.dateTaken ?? "").localeCompare(a.rec.exif.dateTaken ?? ""))
    .slice(0, limit)
    .map(({ rec, score, reasons }) => ({
      filePath: rec.filePath,
      fileName: rec.fileName,
      thumbnailPath: rec.thumbnailPath,
      dateTaken: rec.exif.dateTaken,
      shortDescription: rec.shortDescription,
      tags: rec.tags,
      visibleTextSnippet: rec.visibleText.slice(0, 220),
      selfie: rec.selfie,
      score: Number(score.toFixed(4)),
      matchReasons: reasons,
    }));
  return response(hits);
}

function isInsideFolder(filePath: string, folder: string): boolean {
  const base = path.resolve(folder);
  return filePath === base || filePath.startsWith(base.endsWith(path.sep) ? base : base + path.sep);
}
