import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SecretCryptoBackend } from "../src/main/mcp/secretStore";
import { NativeOsEngine } from "../src/main/os/engine";
import {
  detectSelfie,
  FaceVault,
  l2Normalize,
  PhotoEngine,
  PHOTO_MODEL_LICENSES,
  type DetectedFace,
  type PhotoModelProvider,
  type ZeroShotVisualSummary,
} from "../src/main/photos";

function createMockOsCrypto(available = true): SecretCryptoBackend {
  const key = crypto.createHash("sha256").update("saydone-test-os-keystore").digest();
  return {
    isEncryptionAvailable: () => available,
    encryptString: (plainText: string) => {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
      const enc = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return Buffer.concat([iv, tag, enc]);
    },
    decryptString: (encrypted: Buffer) => {
      const iv = encrypted.subarray(0, 12);
      const tag = encrypted.subarray(12, 28);
      const data = encrypted.subarray(28);
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
    },
  };
}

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
  public faceEmbeddingCalls = 0;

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
    if (name.includes("selfie") || name.includes("anna") || name.includes("boris") || name.includes("uncertain")) {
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

  async extractFaceEmbedding(imagePath: string): Promise<Float32Array> {
    this.faceEmbeddingCalls++;
    const name = path.basename(imagePath).toLowerCase();
    const vec = new Float32Array(128);
    if (name.includes("anna")) {
      vec[0] = 0.95;
      vec[1] = 0.31;
    } else if (name.includes("uncertain")) {
      // Cosine similarity ~0.46 with Anna (between uncertain 0.38 and confident 0.55)
      vec[0] = 0.49;
      vec[2] = 0.87;
    } else if (name.includes("boris")) {
      vec[5] = 1.0;
    } else {
      vec[10] = 1.0;
    }
    return l2Normalize(vec);
  }

  async extractVisibleText(imagePath: string): Promise<string> {
    const name = path.basename(imagePath).toLowerCase();
    if (name.includes("receipt")) return "SUPERMARKET RECEIPT TOTAL 42.50 EUR MARCH 2026";
    if (name.includes("document")) return "ДОГОВОР АРЕНДЫ № 145";
    return "";
  }
}

describe("SayDone Photo Search, Selfie Detection & Encrypted Face Memory", () => {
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
    expect(PHOTO_MODEL_LICENSES.length).toBeGreaterThanOrEqual(4);
    for (const m of PHOTO_MODEL_LICENSES) {
      expect(m.commercialUseAllowed).toBe(true);
      expect(["MIT", "Apache-2.0"]).toContain(m.weightLicense);
      expect(m.name.toLowerCase()).not.toContain("insightface");
    }
  });

  it("indexes folders incrementally, skips unchanged & guarded folders, and creates ZERO face vectors when face memory is OFF", async () => {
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
    const engine = new PhotoEngine({
      dataDir,
      cryptoBackend: createMockOsCrypto(true),
      models,
    });

    // Face memory must be OFF by default
    expect(engine.faceVault.isEnabled()).toBe(false);

    const first = await engine.indexFolders(photosDir);
    expect(first.indexedNewOrUpdated).toBe(3);
    expect(first.skippedUnchanged).toBe(0);
    expect(first.skippedGuarded).toBeGreaterThanOrEqual(2);
    // Zero biometric face vectors created while face memory is OFF!
    expect(models.faceEmbeddingCalls).toBe(0);
    expect(fs.existsSync(path.join(dataDir, "face-vault.enc.json"))).toBe(false);

    // Thumbnails generated locally
    const recs = engine.getRecords();
    expect(recs.every((r) => r.thumbnailPath && fs.existsSync(r.thumbnailPath))).toBe(true);

    // Second run is incremental and skips unchanged photos
    const second = await engine.indexFolders(photosDir);
    expect(second.indexedNewOrUpdated).toBe(0);
    expect(second.skippedUnchanged).toBe(3);

    // Bilingual RU & EN search works without face memory
    const redCarRu = await engine.search({ query: "фото с красной машиной" });
    expect(redCarRu.hits[0]?.fileName).toBe("red_car.jpg");

    const receiptMarchEn = await engine.search({ query: "receipts from March" });
    expect(receiptMarchEn.parsedFilters.month).toBe(3);
    expect(receiptMarchEn.hits.map((h) => h.fileName)).toContain("receipt_march.jpg");

    // Selfie check works without face memory and creates zero face vectors
    const selfieCheck = await engine.checkSelfie(path.join(photosDir, "selfie_anna.jpg"));
    expect(selfieCheck.ok).toBe(true);
    expect(selfieCheck.verdict?.status).toBe("selfie");
    expect(models.faceEmbeddingCalls).toBe(0);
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

  it("enforces face memory OFF by default, blocks business use, refuses without OS key-store encryption, encrypts on disk, separates uncertain matches, and verifies deletion", async () => {
    const vaultPath = path.join(dataDir, "face-vault.enc.json");

    // 1. Refuse enabling when OS encryption is unavailable (never plain text!)
    const vaultNoCrypto = new FaceVault(vaultPath, createMockOsCrypto(false));
    const noEncRes = vaultNoCrypto.enableFaceMemory({
      usageScope: "personal_only",
      personalUseConfirmed: true,
      lawfulInJurisdictionConfirmed: true,
    });
    expect(noEncRes.ok).toBe(false);
    expect(noEncRes.error).toMatch(/safeStorage|plain text/i);
    expect(fs.existsSync(vaultPath)).toBe(false);

    // 2. With OS encryption available: block business use and incomplete consent
    const models = new MockPhotoModels();
    const engine = new PhotoEngine({
      dataDir,
      cryptoBackend: createMockOsCrypto(true),
      models,
    });

    const bizRes = engine.enableFaceMemory({
      usageScope: "business",
      personalUseConfirmed: true,
      lawfulInJurisdictionConfirmed: true,
    });
    expect(bizRes.ok).toBe(false);
    expect(bizRes.error).toMatch(/business.*blocked/i);

    const missingLawful = engine.enableFaceMemory({
      usageScope: "personal_only",
      personalUseConfirmed: true,
      lawfulInJurisdictionConfirmed: false,
    });
    expect(missingLawful.ok).toBe(false);

    // 3. Explicit personal-only consent enables Face Memory
    const okRes = engine.enableFaceMemory({
      usageScope: "personal_only",
      personalUseConfirmed: true,
      lawfulInJurisdictionConfirmed: true,
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.status.enabled).toBe(true);

    // Index photos with Anna, uncertain lookalike, and Boris
    const anna1 = path.join(photosDir, "anna_1.jpg");
    const anna2 = path.join(photosDir, "anna_2.jpg");
    const uncertain1 = path.join(photosDir, "uncertain_lookalike.jpg");
    const boris1 = path.join(photosDir, "boris_1.jpg");
    await Promise.all([
      createSolidJpeg(anna1, { r: 200, g: 160, b: 140 }),
      createSolidJpeg(anna2, { r: 210, g: 165, b: 145 }),
      createSolidJpeg(uncertain1, { r: 195, g: 155, b: 135 }),
      createSolidJpeg(boris1, { r: 150, g: 150, b: 170 }),
    ]);

    await engine.indexFolders(photosDir);

    // Name Anna from one of her photos
    const named = await engine.namePersonFromPhoto(anna1, "Anna");
    expect(named.ok).toBe(true);
    expect(named.person?.name).toBe("Anna");

    // Verify vault file on disk is strictly encrypted (no plaintext name or vector numbers)
    const rawDisk = fs.readFileSync(vaultPath, "utf8");
    expect(rawDisk).toContain("enc:");
    expect(rawDisk).not.toContain("Anna");
    expect(rawDisk).not.toContain("anna_1.jpg");

    // Search for Anna: confident matches separate from uncertain matches, Boris excluded
    const found = await engine.findPhotosByPerson("Anna");
    expect(found.ok).toBe(true);
    expect(found.confidentMatches.map((m) => m.fileName).sort()).toEqual(["anna_1.jpg", "anna_2.jpg"]);
    expect(found.uncertainMatches.map((m) => m.fileName)).toEqual(["uncertain_lookalike.jpg"]);
    expect([...found.confidentMatches, ...found.uncertainMatches].map((m) => m.fileName)).not.toContain("boris_1.jpg");

    // Delete one person -> verified erased
    const delPerson = engine.deletePerson("Anna");
    expect(delPerson.ok).toBe(true);
    expect(delPerson.verifiedErased).toBe(true);
    expect(engine.faceVault.getStatus().namedPeopleCount).toBe(0);

    // Re-add Boris then delete ALL face data -> verified erased, file unlinked, consent reset
    await engine.namePersonFromPhoto(boris1, "Boris");
    const delAll = engine.deleteAllFaceData();
    expect(delAll.ok).toBe(true);
    expect(delAll.verifiedErased).toBe(true);
    expect(fs.existsSync(vaultPath)).toBe(false);
    expect(engine.faceVault.isEnabled()).toBe(false);
  });

  it("gates face deletion behind NativeOsEngine Confirm Guard", async () => {
    const engine = new PhotoEngine({
      dataDir,
      cryptoBackend: createMockOsCrypto(true),
      models: new MockPhotoModels(),
    });
    const osEngine = new NativeOsEngine({ photoEngine: engine });

    const res = await osEngine.dispatch({
      id: "call_1",
      tool: "photo_delete_all_faces",
      payload: {},
    });
    expect(res.status).toBe("needs_confirm");
  });
});
