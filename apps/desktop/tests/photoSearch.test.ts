import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { translateRussianQuery, tokenize } from "../src/main/photos/photoVocabulary";
import type { PhotoIndexRecord } from "../src/shared/photoTypes";
import { NativeOsEngine } from "../src/main/os/engine";
import {
  cleanupLegacyFaceRecognitionData,
  detectSelfie,
  float32ToBase64,
  l2Normalize,
  PhotoEngine,
  parsePhotoQuery,
  PHOTO_MODEL_LICENSES,
  PHOTO_SEARCH_TOOLS,
  searchPhotoIndex,
  type DetectedFace,
  type PhotoModelProvider,
  type ZeroShotVisualSummary,
} from "../src/main/photos";

async function createSolidJpeg(filePath: string, rgb: { r: number; g: number; b: number }, w = 320, h = 240) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  await sharp({
    create: { width: w, height: h, channels: 3, background: rgb },
  })
    .jpeg({ quality: 85 })
    .toFile(filePath);
}

/** Deterministic mock model provider for fast unit & invariant testing */
class MockPhotoModels implements PhotoModelProvider {
  constructor(public readonly cacheDir?: string) {}

  async embedImage(imagePath: string): Promise<Float32Array> {
    const name = path.basename(imagePath).toLowerCase();
    const vec = new Float32Array(8);
    if (name.includes("red_car")) vec[0] = 1;
    else if (name.includes("receipt")) vec[1] = 1;
    else if (name.includes("selfie")) vec[2] = 1;
    else if (name.includes("document")) vec[3] = 1;
    else vec[4] = 1;
    return l2Normalize(vec);
  }

  async embedTexts(texts: string[]): Promise<Float32Array[]> {
    return texts.map((t) => {
      const low = t.toLowerCase();
      const vec = new Float32Array(8);
      if (low.includes("red car") || low.includes("красн") || low.includes("машин")) vec[0] = 1;
      else if (low.includes("receipt") || low.includes("чек")) vec[1] = 1;
      else if (low.includes("selfie") || low.includes("селфи")) vec[2] = 1;
      else if (low.includes("document") || low.includes("документ")) vec[3] = 1;
      else vec[4] = 1;
      return l2Normalize(vec);
    });
  }

  async summarizeVisualEmbedding(imageVec: Float32Array): Promise<ZeroShotVisualSummary> {
    if (imageVec[0] > 0.5) {
      return { tags: ["red car", "car"], shortDescription: "Photo showing red car", visualSelfieMargin: -0.04, isLikelyTextOrDocument: false };
    }
    if (imageVec[1] > 0.5) {
      return { tags: ["receipt", "document"], shortDescription: "Photo showing paper receipt", visualSelfieMargin: -0.05, isLikelyTextOrDocument: true };
    }
    if (imageVec[2] > 0.5) {
      return { tags: ["selfie", "portrait"], shortDescription: "Photo showing close-up selfie", visualSelfieMargin: 0.04, isLikelyTextOrDocument: false };
    }
    return { tags: ["document"], shortDescription: "Photo showing photographed document", visualSelfieMargin: -0.03, isLikelyTextOrDocument: true };
  }

  async detectFaces(imagePath: string): Promise<DetectedFace[]> {
    const name = path.basename(imagePath).toLowerCase();
    if (name.includes("selfie")) {
      return [
        {
          box: { x: 80, y: 30, width: 160, height: 160 },
          score: 0.96,
          landmarks: [
            [125, 85],
            [195, 85],
            [160, 118],
            [135, 148],
            [185, 148],
          ],
        },
      ];
    }
    return [];
  }

  async extractVisibleText(imagePath: string): Promise<string> {
    const name = path.basename(imagePath).toLowerCase();
    if (name.includes("receipt")) return "SUPERMARKET RECEIPT TOTAL 42.50 EUR MARCH 2026";
    if (name.includes("document")) return "ДОГОВОР АРЕНДЫ № 145";
    return "";
  }
}

describe("SayDone photo search and selfie detection", () => {
  let tmpRoot: string;
  let photosDir: string;
  let dataDir: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "saydone-photos-test-"));
    photosDir = path.join(tmpRoot, "Pictures");
    dataDir = path.join(tmpRoot, "appdata");
    fs.mkdirSync(photosDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it("verifies all configured model weights allow commercial use and free redistribution", () => {
    expect(PHOTO_MODEL_LICENSES.length).toBe(3);
    for (const m of PHOTO_MODEL_LICENSES) {
      expect(m.commercialUseAllowed).toBe(true);
      expect(["MIT", "Apache-2.0"]).toContain(m.weightLicense);
      expect(m.name.toLowerCase()).not.toContain("insightface");
    }
  });

  it("indexes folders incrementally, and skips unchanged photos and guarded folders", async () => {
    await createSolidJpeg(path.join(photosDir, "red_car.jpg"), { r: 210, g: 30, b: 30 });
    await createSolidJpeg(path.join(photosDir, "receipt_march.jpg"), { r: 245, g: 245, b: 245 });
    await createSolidJpeg(path.join(photosDir, "selfie_anna.jpg"), { r: 220, g: 180, b: 150 });
    // Guarded folder inside Pictures must be skipped
    await createSolidJpeg(path.join(photosDir, ".ssh", "secret_key_photo.jpg"), { r: 10, g: 10, b: 10 });
    await createSolidJpeg(path.join(photosDir, "passwords", "vault.jpg"), { r: 10, g: 10, b: 10 });

    // Set mtime of receipt_march.jpg to March 15, 2026
    const marchDate = new Date("2026-03-15T12:00:00Z");
    fs.utimesSync(path.join(photosDir, "receipt_march.jpg"), marchDate, marchDate);

    const models = new MockPhotoModels();
    const engine = new PhotoEngine({ dataDir, models });

    const first = await engine.indexFolders(photosDir);
    expect(first.indexedNewOrUpdated).toBe(3);
    expect(first.skippedUnchanged).toBe(0);
    expect(first.skippedGuarded).toBeGreaterThanOrEqual(2);
    // Thumbnails generated locally
    const recs = engine.getRecords();
    expect(recs.every((r) => r.thumbnailPath && fs.existsSync(r.thumbnailPath))).toBe(true);

    // Second run is incremental and skips unchanged photos
    const second = await engine.indexFolders(photosDir);
    expect(second.indexedNewOrUpdated).toBe(0);
    expect(second.skippedUnchanged).toBe(3);

    // Russian and English search
    const redCarRu = await engine.search({ query: "фото с красной машиной" });
    expect(redCarRu.hits[0]?.fileName).toBe("red_car.jpg");

    const receiptMarchEn = await engine.search({ query: "receipts from March" });
    expect(receiptMarchEn.parsedFilters.month).toBe(3);
    expect(receiptMarchEn.hits.map((h) => h.fileName)).toContain("receipt_march.jpg");

    // Selfie check
    const selfieCheck = await engine.checkSelfie(path.join(photosDir, "selfie_anna.jpg"));
    expect(selfieCheck.ok).toBe(true);
    expect(selfieCheck.verdict?.status).toBe("selfie");
  });

  it("detectSelfie returns selfie, not_selfie, and honest not_sure on conflicting/ambiguous cues", () => {
    const baseFace: DetectedFace = {
      box: { x: 200, y: 80, width: 320, height: 320 },
      score: 0.95,
      landmarks: [
        [290, 190],
        [430, 190],
        [360, 260],
        [310, 320],
        [410, 320],
      ],
    };

    const clearSelfie = detectSelfie({
      exif: {
        dateTaken: null, cameraMake: "Apple", cameraModel: "iPhone 16",
        lensModel: "iPhone 16 front TrueDepth camera", focalLengthMm: 2.7, focalLength35mm: 23,
        isFrontCamera: true, orientation: 1, width: 800, height: 1000,
      },
      faces: [baseFace],
      visualSelfieMargin: 0.03,
    });
    expect(clearSelfie.status).toBe("selfie");

    const clearNotSelfie = detectSelfie({
      exif: {
        dateTaken: null, cameraMake: "Canon", cameraModel: "EOS R6",
        lensModel: "RF 85mm f/2", focalLengthMm: 85, focalLength35mm: 85,
        isFrontCamera: false, orientation: 1, width: 1200, height: 800,
      },
      faces: [],
      visualSelfieMargin: -0.05,
    });
    expect(clearNotSelfie.status).toBe("not_selfie");

    // Conflicting metadata (rear camera EXIF + large close-up face + positive visual selfie margin) -> honest not_sure
    const ambiguous = detectSelfie({
      exif: {
        dateTaken: null, cameraMake: "Apple", cameraModel: "iPhone 16",
        lensModel: "iPhone 16 back camera", focalLengthMm: 6.8, focalLength35mm: 24,
        isFrontCamera: false, orientation: 1, width: 800, height: 1000,
      },
      faces: [baseFace],
      visualSelfieMargin: 0.025,
    });
    expect(ambiguous.status).toBe("not_sure");
  });

  it("erases everything an older version stored about faces and leaves photos alone", async () => {
    const cacheDir = path.join(tmpRoot, "models");
    fs.mkdirSync(cacheDir, { recursive: true });
    const photo = path.join(photosDir, "selfie.jpg");
    await createSolidJpeg(photo, { r: 200, g: 160, b: 140 });
    const photoBefore = fs.readFileSync(photo);

    const vault = path.join(dataDir, "face-vault.enc.json");
    const vaultTmp = `${vault}.tmp.4242`;
    const model = path.join(cacheDir, "face_recognition_sface_2021dec.onnx");
    for (const f of [vault, vaultTmp, model, `${model}.tmp.7`]) fs.writeFileSync(f, "old face data");
    // Things that must survive, including user files with similar names.
    const keep = [
      path.join(dataDir, "photo-index.json"),
      path.join(dataDir, "face-vault.enc.json.jpg"),
      path.join(cacheDir, "face_detection_yunet_2023mar.onnx"),
      path.join(photosDir, "face-vault.enc.json"),
    ];
    for (const f of keep) fs.writeFileSync(f, "{}");

    new PhotoEngine({ dataDir, models: new MockPhotoModels(cacheDir) });

    for (const f of [vault, vaultTmp, model, `${model}.tmp.7`]) expect(fs.existsSync(f)).toBe(false);
    for (const f of keep) expect(fs.readFileSync(f, "utf8")).toBe("{}");
    expect(fs.readFileSync(photo).equals(photoBefore)).toBe(true);
    // Running again, or on a fresh computer, does nothing.
    expect(cleanupLegacyFaceRecognitionData(dataDir, cacheDir)).toEqual({ removed: [], failed: [] });
    expect(cleanupLegacyFaceRecognitionData(path.join(tmpRoot, "absent"))).toEqual({ removed: [], failed: [] });
  });

  it("overwrites the old vault before deleting it, but never writes through links", () => {
    const vault = path.join(dataDir, "face-vault.enc.json");
    fs.writeFileSync(vault, "secret".repeat(20_000));
    const size = fs.statSync(vault).size;
    const fd = fs.openSync(vault, "r"); // Still readable through this handle after unlink on Linux and macOS.
    try {
      if (process.platform !== "win32") {
        cleanupLegacyFaceRecognitionData(dataDir);
        const after = Buffer.alloc(size);
        expect(fs.readSync(fd, after, 0, size, 0)).toBe(size);
        expect(after.every((b) => b === 0)).toBe(true);
        expect(fs.existsSync(vault)).toBe(false);
      }
    } finally {
      fs.closeSync(fd);
    }
    if (process.platform === "win32") return;

    const photo = path.join(photosDir, "holiday.jpg");
    fs.writeFileSync(photo, "photo bytes");
    fs.symlinkSync(photo, vault);
    fs.linkSync(photo, `${vault}.tmp.1`);
    cleanupLegacyFaceRecognitionData(dataDir);
    expect(fs.readdirSync(dataDir)).toEqual([]);
    expect(fs.readFileSync(photo, "utf8")).toBe("photo bytes");
  });

  it("offers no tool that recognises, names or finds people", async () => {
    expect(PHOTO_SEARCH_TOOLS.map((t) => t.name)).toEqual([
      "photo_index_status",
      "photo_index_folder",
      "photo_search",
      "photo_check_selfie",
    ]);
    const osEngine = new NativeOsEngine({ photoEngine: new PhotoEngine({ dataDir, models: new MockPhotoModels() }) });
    for (const tool of ["photo_name_person", "photo_find_person", "photo_delete_person", "photo_delete_all_faces"]) {
      const res = await osEngine.dispatch({ id: "c", tool, payload: { personName: "Anna" } }, { approvedByUser: true });
      expect(res.status).not.toBe("success");
    }
  });

  it("says so instead of failing photo by photo when this computer cannot read photos", async () => {
    await createSolidJpeg(path.join(photosDir, "a.jpg"), { r: 1, g: 2, b: 3 });
    const models = Object.assign(new MockPhotoModels(), { unavailableReason: "Not on this computer." });
    const progress = await new PhotoEngine({ dataDir, models }).indexFolders(photosDir);
    expect(progress).toMatchObject({ state: "error", lastError: "Not on this computer.", processed: 0 });
  });

  it("indexes photos again when they were indexed by an older version", async () => {
    await createSolidJpeg(path.join(photosDir, "red_car.jpg"), { r: 210, g: 30, b: 30 });
    await new PhotoEngine({ dataDir, models: new MockPhotoModels() }).indexFolders(photosDir);
    const indexPath = path.join(dataDir, "photo-index.json");
    const stored = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    for (const rec of Object.values<PhotoIndexRecord>(stored.records)) delete rec.indexVersion;
    fs.writeFileSync(indexPath, JSON.stringify(stored));

    const engine = new PhotoEngine({ dataDir, models: new MockPhotoModels() });
    expect((await engine.indexFolders(photosDir)).indexedNewOrUpdated).toBe(1);
    expect((await engine.indexFolders(photosDir)).indexedNewOrUpdated).toBe(0);
  });
});

/** Text vectors are chosen by the test, so each rule can be checked on its own. */
class ScriptedModels extends MockPhotoModels {
  public prompts: string[] = [];
  constructor(private readonly vectorFor: (text: string) => number[]) {
    super();
  }
  override async embedTexts(texts: string[]): Promise<Float32Array[]> {
    this.prompts.push(...texts);
    return texts.map((t) => l2Normalize(this.vectorFor(t)));
  }
}

function record(fileName: string, patch: Partial<PhotoIndexRecord> & { vector?: number[] } = {}): PhotoIndexRecord {
  const { vector = [0, 0, 0, 1], ...rest } = patch;
  return {
    id: fileName,
    filePath: path.resolve(path.sep, "photos", fileName),
    fileName,
    folderPath: path.resolve(path.sep, "photos"),
    mtimeMs: 0,
    sizeBytes: 1,
    thumbnailPath: null,
    exif: {
      dateTaken: "2026-05-10T10:00:00.000Z", cameraMake: null, cameraModel: null, lensModel: null, focalLengthMm: null,
      focalLength35mm: null, isFrontCamera: null, orientation: null, width: 100, height: 100,
    },
    shortDescription: "",
    tags: ["building"],
    visibleText: "",
    selfie: {
      status: "not_selfie", confidence: 1, reasons: [],
      signals: {
        frontCameraExif: null, cameraHint: null, faceCount: 0, largestFaceAreaRatio: 0, faceCenteredScore: 0,
        frontalPoseScore: 0, visualSelfieMargin: null,
      },
    },
    imageEmbeddingB64: float32ToBase64(l2Normalize(vector)),
    indexedAt: "",
    indexingMs: 0,
    descriptionSource: "local",
    ...rest,
  };
}

describe("photo search rules", () => {
  const names = async (records: PhotoIndexRecord[], query: string, models: PhotoModelProvider) =>
    (await searchPhotoIndex(records, { query }, models)).hits.map((h) => h.fileName).sort();
  const noVisual = () => new ScriptedModels(() => [0, 0, 1, 0]);

  it("translates known Russian words by whole word and refuses to half-translate", () => {
    const ru = (q: string) => translateRussianQuery(tokenize(q));
    expect(ru("солнечные панели на крыше")).toBe("solar panels on roof");
    expect(ru("красную машину")).toBe("red car");
    expect(ru("вилочный погрузчик на складе")).toBe("forklift on warehouse");
    expect(ru("город")).toBe("city");
    expect(ru("горы")).toBe("mountain");
    expect(ru("красный бумеранг")).toBeNull();
  });

  it("understands dates, selfies and filler in both languages", () => {
    expect(parsePhotoQuery({ query: "чеки за май 2026 года" })).toMatchObject({
      month: 5, year: 2026, documentKinds: ["receipt"], keywords: [],
    });
    expect(parsePhotoQuery({ query: "photos of receipts from March" })).toMatchObject({
      month: 3, documentKinds: ["receipt"], keywords: [],
    });
    expect(parsePhotoQuery({ query: "мартини" }).month).toBeNull();
    expect(parsePhotoQuery({ query: "не селфи" })).toMatchObject({ selfieFilter: "not_selfie", cleanedSemanticQuery: "" });
    expect(parsePhotoQuery({ query: "селфи на пляже" })).toMatchObject({ selfieFilter: "selfie", keywords: ["пляже"] });
    expect(parsePhotoQuery({ query: "вывеска с надписью пекарня" })).toMatchObject({ textOnly: true, keywords: ["пекарня"] });
  });

  it("returns solar panels but not a glass roof that looks more like a glass roof", async () => {
    const models = new ScriptedModels((t) =>
      /solar/.test(t) ? [1, 0, 0, 0] : /glass|skylight|greenhouse/.test(t) ? [0.6, 0.8, 0, 0] : [0, 0, 1, 0],
    );
    const photos = [record("a.jpg", { vector: [1, 0.1, 0, 0] }), record("b.jpg", { vector: [0.7, 0.7, 0, 0] }), record("c.jpg")];
    expect(await names(photos, "solar panels", models)).toEqual(["a.jpg"]);
    expect(await names(photos, "солнечные панели", models)).toEqual(["a.jpg"]);
  });

  it("does not return a blue car for a red one", async () => {
    const models = new ScriptedModels((t) =>
      /red car/.test(t) ? [1, 0, 0, 0] : /blue car/.test(t) ? [0.5, 0.85, 0, 0] : [0, 0, 1, 0],
    );
    const photos = [record("r.jpg", { vector: [1, 0.1, 0, 0] }), record("b.jpg", { vector: [0.6, 0.8, 0, 0] })];
    expect(await names(photos, "red car", models)).toEqual(["r.jpg"]);
    expect(await names(photos, "красная машина", models)).toEqual(["r.jpg"]);
  });

  it("returns nothing when no photo stands out", async () => {
    expect(await names([record("a.jpg"), record("b.jpg")], "forklift", new ScriptedModels(() => [0, 0, 0.1, 1]))).toEqual([]);
  });

  it("tells receipts, invoices and contracts apart by their text", async () => {
    const paper = (name: string, visibleText: string) => record(name, { tags: ["document"], visibleText });
    const photos = [
      paper("r.jpg", "КАССОВЫЙ ЧЕК № 4\nИТОГО К ОПЛАТЕ 100"),
      paper("i.jpg", "INVOICE No 7\nBill to: Example\nAmount due 100"),
      paper("c.jpg", "ДОГОВОР АРЕНДЫ\nЗаказчик обязуется"),
      paper("l.jpg", "Dear colleagues, the office is closed on Friday"),
      paper("blank.jpg", ""),
      record("car.jpg", { visibleText: "RECEIPT PRINTERS LTD" }),
    ];
    expect(await names(photos, "чеки", noVisual())).toEqual(["r.jpg"]);
    expect(await names(photos, "invoices", noVisual())).toEqual(["i.jpg"]);
    expect(await names(photos, "договоры", noVisual())).toEqual(["c.jpg"]);
    expect(await names(photos, "documents I photographed", noVisual())).toEqual(["c.jpg", "i.jpg", "l.jpg"]);
    expect(await names(photos, "договор аренды", noVisual())).toEqual(["c.jpg"]);
  });

  it("finds words written in a photo, forgiving endings and one misread letter but not digits", async () => {
    const photos = [record("s.jpg", { visibleText: "СКЛАД 3 excavatar" }), record("n.jpg", { visibleText: "SN 48213" })];
    expect(await names(photos, "надпись склада", noVisual())).toEqual(["s.jpg"]);
    expect(await names(photos, "text excavator", noVisual())).toEqual(["s.jpg"]);
    expect(await names(photos, "text 48213", noVisual())).toEqual(["n.jpg"]);
    expect(await names(photos, "text 48214", noVisual())).toEqual([]);
  });

  it("uses the caller's English wording for what a photo shows", async () => {
    const models = new ScriptedModels((t) => (/boomerang/.test(t) ? [1, 0, 0, 0] : [0, 0, 1, 0]));
    const res = await searchPhotoIndex(
      [record("a.jpg", { vector: [1, 0, 0, 0] })],
      { query: "красный бумеранг", queryEnglish: "red boomerang" },
      models,
    );
    expect(res.hits).toHaveLength(1);
    expect(models.prompts).toContain("a photo of a red boomerang");
  });

  it("keeps a folder filter inside that folder", async () => {
    const inside = record("a.jpg", { visibleText: "склад" });
    const sibling = { ...inside, filePath: path.resolve(path.sep, "photos-old", "a.jpg") };
    const res = await searchPhotoIndex(
      [inside, sibling],
      { query: "text склад", folder: path.resolve(path.sep, "photos") },
      noVisual(),
    );
    expect(res.hits.map((h) => h.filePath)).toEqual([inside.filePath]);
  });
});
