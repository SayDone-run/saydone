import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  FaceConsentInput,
  FaceConsentRecord,
  FaceDeletionReceipt,
  FaceMemoryStatus,
  FacePhotoMatch,
  FaceSearchResponse,
  NamedPersonSummary,
} from "../../shared/photoTypes";
import type { SecretCryptoBackend } from "../mcp/secretStore";
import { cosineSimilarity } from "./localModels";

export const FACE_CONSENT_VERSION = "2026-12-personal-only-v1";

export const FACE_MEMORY_EXPLANATION =
  "Face memory is OFF by default. It creates encrypted mathematical face vectors on THIS computer only so you can name people in your own personal photos and find their photos later. " +
  "Face vectors are encrypted with your operating system key store, never leave this computer, and are never sent to any AI model, cloud service, MCP extension, or log. " +
  "Personal use only: business, commercial, or workplace use is blocked because biometric privacy laws (GDPR Art. 9, UK GDPR, Illinois BIPA, Texas CUBI, Washington RCW 19.375) require per-person written/explicit consent and legal review. " +
  "Only enable this if you use it strictly for your own personal photos and it is lawful in your region. You can delete one person or all face data in one action at any time.";

export interface StoredPhotoFaceEntry {
  box: { x: number; y: number; width: number; height: number };
  embedding: number[]; // 128-dim L2-normalized vector (decrypted only in memory; always encrypted on disk)
}

interface StoredPersonRecord {
  id: string;
  name: string;
  embeddings: number[][];
  samplePhotoPaths: string[];
  createdAt: string;
  updatedAt: string;
}

interface VaultPlainPayload {
  people: StoredPersonRecord[];
  photoFaces: Record<string, StoredPhotoFaceEntry[]>; // keyed by resolved filePath
}

interface VaultDiskEnvelope {
  version: 1;
  consent: FaceConsentRecord | null;
  /** Encrypted JSON payload ("enc:<base64>"). Plaintext is NEVER written to disk. */
  encryptedPayload: string | null;
}

export interface FaceMatchThresholds {
  confident: number;
  uncertain: number;
}

/**
 * Calibrated for OpenCV SFace (128-dim L2-normalized cosine similarity):
 *  - OpenCV reference same-person threshold is 0.363.
 *  - We use >= 0.42 for confident matches and [0.32, 0.42) for uncertain matches shown separately.
 */
export const DEFAULT_FACE_THRESHOLDS: FaceMatchThresholds = {
  confident: 0.55,
  uncertain: 0.38,
};

export interface PhotoMetadataLookup {
  thumbnailPath: string | null;
  dateTaken: string | null;
}

export class FaceVault {
  private readonly filePath: string;
  private readonly cryptoBackend: SecretCryptoBackend;
  private readonly thresholds: FaceMatchThresholds;

  private consent: FaceConsentRecord | null = null;
  private payload: VaultPlainPayload = { people: [], photoFaces: {} };

  constructor(
    filePath: string,
    cryptoBackend: SecretCryptoBackend,
    thresholds: FaceMatchThresholds = DEFAULT_FACE_THRESHOLDS,
  ) {
    this.filePath = filePath;
    this.cryptoBackend = cryptoBackend;
    this.thresholds = thresholds;
    this.load();
  }

  public isEncryptionAvailable(): boolean {
    try {
      return Boolean(this.cryptoBackend.isEncryptionAvailable());
    } catch {
      return false;
    }
  }

  public isEnabled(): boolean {
    return Boolean(this.consent?.enabled && this.isEncryptionAvailable());
  }

  public getStatus(): FaceMemoryStatus {
    const encryptionAvailable = this.isEncryptionAvailable();
    const enabled = Boolean(this.consent?.enabled && encryptionAvailable);
    const namedPeople: NamedPersonSummary[] = this.payload.people.map((p) => ({
      id: p.id,
      name: p.name,
      sampleCount: p.embeddings.length,
      samplePhotoPaths: [...p.samplePhotoPaths],
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));

    return {
      enabled,
      encryptionAvailable,
      businessUseBlocked: true,
      consent: this.consent ? { ...this.consent } : null,
      namedPeopleCount: namedPeople.length,
      indexedFacePhotosCount: Object.keys(this.payload.photoFaces).length,
      namedPeople,
      vaultEncryptedOnDisk: this.verifyDiskIsEncryptedOnly(),
      notice: FACE_MEMORY_EXPLANATION,
    };
  }

  /**
   * Explicitly enables face memory after strict personal-only consent & OS key-store check.
   * Refuses business/commercial use and refuses when OS key-store encryption is unavailable.
   */
  public enableFaceMemory(
    input: FaceConsentInput,
  ): { ok: boolean; error?: string; status: FaceMemoryStatus } {
    if (input.usageScope === "business") {
      return {
        ok: false,
        error:
          "Face memory for business, commercial, or workplace use is blocked. Biometric laws (GDPR Art. 9, UK GDPR, Illinois BIPA, Texas CUBI, Washington RCW 19.375) require per-person explicit/written consent and legal review.",
        status: this.getStatus(),
      };
    }

    if (!input.personalUseConfirmed) {
      return {
        ok: false,
        error:
          "You must explicitly confirm that face memory will only be used on your own personal photos.",
        status: this.getStatus(),
      };
    }

    if (!input.lawfulInJurisdictionConfirmed) {
      return {
        ok: false,
        error:
          "You must confirm that local personal face search is permitted under the laws of your region. Where regional law is unclear, keep face memory off.",
        status: this.getStatus(),
      };
    }

    if (!this.isEncryptionAvailable()) {
      return {
        ok: false,
        error:
          "OS key-store encryption (Electron safeStorage) is unavailable on this system. SayDone refuses to store face vectors in plain text.",
        status: this.getStatus(),
      };
    }

    this.consent = {
      enabled: true,
      usageScope: "personal_only",
      personalUseConfirmed: true,
      lawfulInJurisdictionConfirmed: true,
      consentedAt: new Date().toISOString(),
      consentVersion: FACE_CONSENT_VERSION,
    };
    this.save();
    return { ok: true, status: this.getStatus() };
  }

  public disableFaceMemory(): { ok: boolean; status: FaceMemoryStatus } {
    if (this.consent) {
      this.consent = { ...this.consent, enabled: false };
      this.save();
    }
    return { ok: true, status: this.getStatus() };
  }

  /**
   * Stores encrypted face vectors for an indexed photo. Refuses if face memory is OFF or encryption unavailable.
   */
  public setPhotoFaces(
    resolvedPhotoPath: string,
    faces: Array<{ box: { x: number; y: number; width: number; height: number }; embedding: Float32Array | number[] }>,
  ): { ok: boolean; error?: string } {
    if (!this.isEnabled()) {
      return { ok: false, error: "Face memory is disabled or OS encryption is unavailable." };
    }
    if (faces.length === 0) {
      delete this.payload.photoFaces[resolvedPhotoPath];
    } else {
      this.payload.photoFaces[resolvedPhotoPath] = faces.map((f) => ({
        box: { ...f.box },
        embedding: Array.from(f.embedding),
      }));
    }
    this.save();
    return { ok: true };
  }

  public removePhotoFaces(resolvedPhotoPath: string): void {
    if (resolvedPhotoPath in this.payload.photoFaces) {
      delete this.payload.photoFaces[resolvedPhotoPath];
      if (this.isEncryptionAvailable()) {
        this.save();
      }
    }
  }

  public hasPhotoFaces(resolvedPhotoPath: string): boolean {
    return resolvedPhotoPath in this.payload.photoFaces;
  }

  /**
   * Names a person from one of the user's own photos using an extracted face embedding.
   * Refuses if face memory is off or OS encryption is unavailable.
   */
  public addPersonSample(input: {
    personName: string;
    photoPath: string;
    embedding: Float32Array | number[];
    box: { x: number; y: number; width: number; height: number };
  }): { ok: boolean; error?: string; person?: NamedPersonSummary } {
    if (!this.isEnabled()) {
      return {
        ok: false,
        error:
          "Face memory is OFF (or OS key-store encryption is unavailable). Enable Face Memory with personal-use consent in Settings → Photos first.",
      };
    }

    const cleanName = input.personName.trim();
    if (!cleanName || cleanName.length > 80) {
      return { ok: false, error: "Please provide a valid person name (1–80 characters)." };
    }

    const now = new Date().toISOString();
    const vec = Array.from(input.embedding);
    const existing = this.payload.people.find(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase(),
    );

    let target: StoredPersonRecord;
    if (existing) {
      existing.embeddings.push(vec);
      if (!existing.samplePhotoPaths.includes(input.photoPath)) {
        existing.samplePhotoPaths.push(input.photoPath);
      }
      existing.updatedAt = now;
      target = existing;
    } else {
      target = {
        id: `person_${crypto.randomBytes(8).toString("hex")}`,
        name: cleanName,
        embeddings: [vec],
        samplePhotoPaths: [input.photoPath],
        createdAt: now,
        updatedAt: now,
      };
      this.payload.people.push(target);
    }

    // Also ensure this photo's face is present in photoFaces so searching immediately includes it
    const existingPhotoFaces = this.payload.photoFaces[input.photoPath] ?? [];
    const alreadyPresent = existingPhotoFaces.some(
      (ef) => cosineSimilarity(ef.embedding, vec) > 0.99,
    );
    if (!alreadyPresent) {
      this.payload.photoFaces[input.photoPath] = [
        ...existingPhotoFaces,
        { box: { ...input.box }, embedding: vec },
      ];
    }

    this.save();
    return {
      ok: true,
      person: {
        id: target.id,
        name: target.name,
        sampleCount: target.embeddings.length,
        samplePhotoPaths: [...target.samplePhotoPaths],
        createdAt: target.createdAt,
        updatedAt: target.updatedAt,
      },
    };
  }

  /**
   * Finds photos matching a named person. Separates confident matches from uncertain matches.
   * Never returns raw face vectors.
   */
  public findPhotosByPerson(
    personName: string,
    lookupMeta: (filePath: string) => PhotoMetadataLookup,
  ): FaceSearchResponse {
    if (!this.isEnabled()) {
      return {
        ok: false,
        error: "Face memory is OFF. Enable Face Memory with explicit personal-use consent first.",
        personName,
        confidentMatches: [],
        uncertainMatches: [],
        thresholds: { ...this.thresholds },
      };
    }

    const cleanName = personName.trim();
    const person = this.payload.people.find(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase() || p.id === cleanName,
    );
    if (!person) {
      return {
        ok: false,
        error: `No named person "${cleanName}" found in local face memory.`,
        personName: cleanName,
        confidentMatches: [],
        uncertainMatches: [],
        thresholds: { ...this.thresholds },
      };
    }

    const confidentMatches: FacePhotoMatch[] = [];
    const uncertainMatches: FacePhotoMatch[] = [];

    for (const [photoPath, faces] of Object.entries(this.payload.photoFaces)) {
      let bestSim = -1;
      let bestBox: { x: number; y: number; width: number; height: number } | null = null;

      for (const face of faces) {
        for (const proto of person.embeddings) {
          const sim = cosineSimilarity(face.embedding, proto);
          if (sim > bestSim) {
            bestSim = sim;
            bestBox = face.box;
          }
        }
      }

      if (bestBox && bestSim >= this.thresholds.uncertain) {
        const meta = lookupMeta(photoPath);
        const match: FacePhotoMatch = {
          filePath: photoPath,
          fileName: path.basename(photoPath),
          thumbnailPath: meta.thumbnailPath,
          dateTaken: meta.dateTaken,
          similarity: Number(bestSim.toFixed(4)),
          faceBox: { ...bestBox },
        };
        if (bestSim >= this.thresholds.confident) {
          confidentMatches.push(match);
        } else {
          uncertainMatches.push(match);
        }
      }
    }

    confidentMatches.sort((a, b) => b.similarity - a.similarity);
    uncertainMatches.sort((a, b) => b.similarity - a.similarity);

    return {
      ok: true,
      personName: person.name,
      confidentMatches,
      uncertainMatches,
      thresholds: { ...this.thresholds },
    };
  }

  /**
   * Deletes one named person's templates in a single action and verifies erasure in memory and on disk.
   */
  public deletePerson(personIdOrName: string): FaceDeletionReceipt {
    const query = personIdOrName.trim().toLowerCase();
    const idx = this.payload.people.findIndex(
      (p) => p.id.toLowerCase() === query || p.name.toLowerCase() === query,
    );
    if (idx === -1) {
      return {
        ok: false,
        scope: "person",
        removedPeopleCount: 0,
        removedVectorsCount: 0,
        verifiedErased: false,
        verifiedAt: new Date().toISOString(),
        error: `Person "${personIdOrName}" not found.`,
      };
    }

    const [removed] = this.payload.people.splice(idx, 1);
    const removedVectorsCount = removed.embeddings.length;
    // Zero out in-memory embedding arrays before discarding
    for (const vec of removed.embeddings) vec.fill(0);

    if (this.isEncryptionAvailable()) {
      this.save();
    }

    // Re-read from disk to verify erasure
    const verified = this.verifyPersonErased(removed.id, removed.name);
    return {
      ok: verified,
      scope: "person",
      deletedPersonName: removed.name,
      removedPeopleCount: 1,
      removedVectorsCount,
      verifiedErased: verified,
      verifiedAt: new Date().toISOString(),
      ...(verified ? {} : { error: "Post-delete verification failed." }),
    };
  }

  /**
   * Deletes ALL named people, ALL photo face vectors, resets consent to OFF, overwrites and unlinks the vault file,
   * and verifies complete erasure.
   */
  public deleteAllFaceData(): FaceDeletionReceipt {
    const removedPeopleCount = this.payload.people.length;
    let removedVectorsCount = 0;
    for (const p of this.payload.people) {
      removedVectorsCount += p.embeddings.length;
      for (const vec of p.embeddings) vec.fill(0);
    }
    for (const faces of Object.values(this.payload.photoFaces)) {
      removedVectorsCount += faces.length;
      for (const f of faces) f.embedding.fill(0);
    }

    this.payload = { people: [], photoFaces: {} };
    this.consent = null;

    try {
      if (fs.existsSync(this.filePath)) {
        const size = fs.statSync(this.filePath).size;
        if (size > 0) {
          // Overwrite with zeros before unlinking
          fs.writeFileSync(this.filePath, Buffer.alloc(size, 0));
        }
        fs.unlinkSync(this.filePath);
      }
    } catch (err) {
      return {
        ok: false,
        scope: "all",
        removedPeopleCount,
        removedVectorsCount,
        verifiedErased: false,
        verifiedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
      };
    }

    const fileGone = !fs.existsSync(this.filePath);
    const memEmpty =
      this.payload.people.length === 0 &&
      Object.keys(this.payload.photoFaces).length === 0 &&
      this.consent === null;

    return {
      ok: fileGone && memEmpty,
      scope: "all",
      removedPeopleCount,
      removedVectorsCount,
      verifiedErased: fileGone && memEmpty,
      verifiedAt: new Date().toISOString(),
    };
  }

  private verifyPersonErased(id: string, name: string): boolean {
    if (this.payload.people.some((p) => p.id === id || p.name.toLowerCase() === name.toLowerCase())) {
      return false;
    }
    if (!fs.existsSync(this.filePath)) return true;
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      // Raw disk content must never contain plaintext person name or vectors
      if (raw.includes(id)) return false;
      const env = JSON.parse(raw) as VaultDiskEnvelope;
      if (!env.encryptedPayload) return true;
      if (!env.encryptedPayload.startsWith("enc:")) return false;
      if (!this.isEncryptionAvailable()) return true;
      const decrypted = JSON.parse(
        this.cryptoBackend.decryptString(Buffer.from(env.encryptedPayload.slice(4), "base64")),
      ) as VaultPlainPayload;
      return !decrypted.people.some(
        (p) => p.id === id || p.name.toLowerCase() === name.toLowerCase(),
      );
    } catch {
      return false;
    }
  }

  private verifyDiskIsEncryptedOnly(): boolean {
    if (!fs.existsSync(this.filePath)) return true;
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      const env = JSON.parse(raw) as VaultDiskEnvelope;
      if (env.encryptedPayload === null) return true;
      return typeof env.encryptedPayload === "string" && env.encryptedPayload.startsWith("enc:");
    } catch {
      return false;
    }
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const env = JSON.parse(fs.readFileSync(this.filePath, "utf8")) as VaultDiskEnvelope;
      if (!env || env.version !== 1) return;
      this.consent = env.consent ?? null;
      if (env.encryptedPayload && env.encryptedPayload.startsWith("enc:")) {
        if (!this.isEncryptionAvailable()) {
          // Refuse to decrypt without OS key store; keep empty in memory
          this.payload = { people: [], photoFaces: {} };
          return;
        }
        const plain = this.cryptoBackend.decryptString(
          Buffer.from(env.encryptedPayload.slice(4), "base64"),
        );
        const parsed = JSON.parse(plain) as VaultPlainPayload;
        if (parsed && Array.isArray(parsed.people) && typeof parsed.photoFaces === "object") {
          this.payload = parsed;
        }
      }
    } catch {
      this.payload = { people: [], photoFaces: {} };
    }
  }

  private save(): void {
    if (!this.isEncryptionAvailable()) {
      throw new Error(
        "Refusing to persist face vault: OS key-store encryption (safeStorage) is unavailable.",
      );
    }
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
    const serialized = JSON.stringify(this.payload);
    const encBuf = this.cryptoBackend.encryptString(serialized);
    const envelope: VaultDiskEnvelope = {
      version: 1,
      consent: this.consent,
      encryptedPayload: `enc:${encBuf.toString("base64")}`,
    };
    const tmp = `${this.filePath}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(envelope, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    fs.renameSync(tmp, this.filePath);
    if (process.platform !== "win32") {
      try {
        fs.chmodSync(this.filePath, 0o600);
      } catch {
        // ignore
      }
    }
  }
}
