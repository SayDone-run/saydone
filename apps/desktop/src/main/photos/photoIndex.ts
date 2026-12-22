import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import type {
  CloudDescriptionConsent,
  FaceConsentInput,
  FaceDeletionReceipt,
  FaceMemoryStatus,
  FaceSearchResponse,
  NamedPersonSummary,
  PhotoEngineSnapshot,
  PhotoIndexProgress,
  PhotoIndexRecord,
  PhotoSearchQuery,
  PhotoSearchResponse,
  SelfieVerdict,
} from "../../shared/photoTypes";
import { validateSafeFilePath } from "../files/pathGuard";
import type { SecretCryptoBackend } from "../mcp/secretStore";
import { extractPhotoExif, generateLocalThumbnail, isSupportedPhotoFile } from "./exifAndThumb";
import { FaceVault } from "./faceVault";
import {
  float32ToBase64,
  LocalPhotoModels,
  PHOTO_MODEL_LICENSES,
  type PhotoModelProvider,
} from "./localModels";
import { searchPhotoIndex } from "./photoSearch";
import { detectSelfie } from "./selfieDetector";

interface PersistedPhotoIndex {
  version: 1;
  folders: string[];
  cloudDescriptions: CloudDescriptionConsent;
  records: Record<string, PhotoIndexRecord>; // keyed by resolved filePath
}

export interface PhotoEngineOptions {
  dataDir: string;
  cryptoBackend: SecretCryptoBackend;
  models?: PhotoModelProvider;
  /** Always run OCR on all photos (default: run OCR on likely documents/receipts/screenshots or images with text) */
  alwaysRunOcr?: boolean;
  onProgress?: (progress: PhotoIndexProgress) => void;
}

const DEFAULT_PROGRESS: PhotoIndexProgress = {
  state: "idle",
  totalDiscovered: 0,
  processed: 0,
  indexedNewOrUpdated: 0,
  skippedUnchanged: 0,
  skippedGuarded: 0,
  failed: 0,
  currentFile: null,
  lastError: null,
  avgMsPerPhoto: null,
};

export class PhotoEngine {
  private readonly dataDir: string;
  private readonly indexPath: string;
  private readonly thumbsDir: string;
  private readonly models: PhotoModelProvider;
  private readonly alwaysRunOcr: boolean;
  private readonly onProgressCb?: (progress: PhotoIndexProgress) => void;

  public readonly faceVault: FaceVault;

  private folders: string[] = [];
  private records: Record<string, PhotoIndexRecord> = {};
  private cloudDescriptions: CloudDescriptionConsent = {
    enabled: false,
    approvedPhotoCount: 0,
    consentedAt: null,
    provider: null,
  };

  private progress: PhotoIndexProgress = { ...DEFAULT_PROGRESS };
  private abortController: AbortController | null = null;
  private paused = false;
  private resumeWaiters: Array<() => void> = [];
  private indexingPromise: Promise<PhotoIndexProgress> | null = null;

  constructor(options: PhotoEngineOptions) {
    this.dataDir = options.dataDir;
    this.indexPath = path.join(this.dataDir, "photo-index.json");
    this.thumbsDir = path.join(this.dataDir, "thumbs");
    this.models = options.models ?? new LocalPhotoModels();
    this.alwaysRunOcr = options.alwaysRunOcr ?? false;
    this.onProgressCb = options.onProgress;

    this.faceVault = new FaceVault(
      path.join(this.dataDir, "face-vault.enc.json"),
      options.cryptoBackend,
    );
    this.loadIndex();
  }

  public getSnapshot(): PhotoEngineSnapshot {
    return {
      folders: [...this.folders],
      totalIndexed: Object.keys(this.records).length,
      progress: { ...this.progress },
      faceMemory: this.faceVault.getStatus(),
      cloudDescriptions: { ...this.cloudDescriptions },
      models: PHOTO_MODEL_LICENSES,
    };
  }

  public getRecords(): PhotoIndexRecord[] {
    return Object.values(this.records);
  }

  public addFolder(rawFolderPath: string): { ok: boolean; error?: string; snapshot: PhotoEngineSnapshot } {
    const check = validateSafeFilePath(rawFolderPath, { allowHomeRoot: false });
    if (!check.ok) {
      return {
        ok: false,
        error: check.reason ?? "Folder is blocked by path guard.",
        snapshot: this.getSnapshot(),
      };
    }
    if (!fs.existsSync(check.resolved) || !fs.statSync(check.resolved).isDirectory()) {
      return {
        ok: false,
        error: `Folder does not exist or is not a directory: ${check.resolved}`,
        snapshot: this.getSnapshot(),
      };
    }
    if (!this.folders.includes(check.resolved)) {
      this.folders.push(check.resolved);
      this.saveIndex();
    }
    return { ok: true, snapshot: this.getSnapshot() };
  }

  public removeFolder(rawFolderPath: string): { ok: boolean; snapshot: PhotoEngineSnapshot } {
    const resolved = path.resolve(rawFolderPath);
    this.folders = this.folders.filter((f) => f !== resolved);
    for (const [filePath, rec] of Object.entries(this.records)) {
      if (rec.folderPath === resolved || filePath.startsWith(resolved + path.sep)) {
        delete this.records[filePath];
        this.faceVault.removePhotoFaces(filePath);
      }
    }
    this.saveIndex();
    return { ok: true, snapshot: this.getSnapshot() };
  }

  /**
   * Optional cloud description consent: OFF by default.
   * Requires explicit user consent specifying the exact number of photos before any photo leaves the computer.
   */
  public setCloudDescriptionConsent(input: {
    enabled: boolean;
    approvedPhotoCount: number;
    provider?: string | null;
  }): CloudDescriptionConsent {
    if (!input.enabled || input.approvedPhotoCount <= 0) {
      this.cloudDescriptions = {
        enabled: false,
        approvedPhotoCount: 0,
        consentedAt: null,
        provider: null,
      };
    } else {
      this.cloudDescriptions = {
        enabled: true,
        approvedPhotoCount: Math.floor(input.approvedPhotoCount),
        consentedAt: new Date().toISOString(),
        provider: input.provider ?? null,
      };
    }
    this.saveIndex();
    return { ...this.cloudDescriptions };
  }

  public pauseIndexing(): { ok: boolean } {
    if (this.progress.state === "running") {
      this.paused = true;
      this.updateProgress({ state: "paused" });
      return { ok: true };
    }
    return { ok: false };
  }

  public resumeIndexing(): { ok: boolean } {
    if (this.paused) {
      this.paused = false;
      this.updateProgress({ state: "running" });
      const waiters = this.resumeWaiters.splice(0);
      for (const w of waiters) w();
      return { ok: true };
    }
    return { ok: false };
  }

  public stopIndexing(): { ok: boolean } {
    if (this.abortController) {
      this.paused = false;
      this.updateProgress({ state: "stopping" });
      const waiters = this.resumeWaiters.splice(0);
      for (const w of waiters) w();
      this.abortController.abort();
      return { ok: true };
    }
    return { ok: false };
  }

  private async waitIfPaused(signal: AbortSignal): Promise<void> {
    while (this.paused && !signal.aborted) {
      await new Promise<void>((resolve) => {
        this.resumeWaiters.push(resolve);
      });
    }
  }

  private discoverPhotos(
    targetFolders: string[],
  ): { files: Array<{ filePath: string; folderPath: string }>; skippedGuarded: number } {
    const discovered: Array<{ filePath: string; folderPath: string }> = [];
    let skippedGuarded = 0;

    const walk = (dir: string, rootFolder: string, depth: number) => {
      if (depth > 12) return;
      const dirCheck = validateSafeFilePath(dir, { allowHomeRoot: false });
      if (!dirCheck.ok) {
        skippedGuarded++;
        return;
      }
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      const GUARDED_PHOTO_DIR_RE = /^(?:passwords?|keychains?|wallets?|secrets?|credentials?|1password|bitwarden|keepass|gnupg|ssh|aws|kube|seed[-_\s]?phrases?|recovery[-_\s]?keys?)$/i;
      for (const entry of entries) {
        if (entry.name.startsWith(".") || (entry.isDirectory() && GUARDED_PHOTO_DIR_RE.test(entry.name))) {
          skippedGuarded++;
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          walk(full, rootFolder, depth + 1);
        } else if (entry.isFile() && isSupportedPhotoFile(full)) {
          const fCheck = validateSafeFilePath(full, { allowHomeRoot: false });
          if (!fCheck.ok) {
            skippedGuarded++;
            continue;
          }
          discovered.push({ filePath: fCheck.resolved, folderPath: rootFolder });
        }
      }
    };

    for (const folder of targetFolders) {
      const check = validateSafeFilePath(folder, { allowHomeRoot: false });
      if (!check.ok) {
        skippedGuarded++;
        continue;
      }
      if (fs.existsSync(check.resolved) && fs.statSync(check.resolved).isDirectory()) {
        walk(check.resolved, check.resolved, 0);
      }
    }

    return { files: discovered, skippedGuarded };
  }

  /**
   * Runs incremental, pausable, stoppable indexing across registered folders (or a single specified folder).
   */
  public async indexFolders(specificFolder?: string): Promise<PhotoIndexProgress> {
    if (this.indexingPromise) {
      return this.indexingPromise;
    }

    const targets = specificFolder
      ? [path.resolve(specificFolder)]
      : [...this.folders];

    if (specificFolder) {
      const addRes = this.addFolder(specificFolder);
      if (!addRes.ok) {
        this.updateProgress({ ...DEFAULT_PROGRESS, state: "error", lastError: addRes.error ?? "Invalid folder" });
        return { ...this.progress };
      }
    }

    this.abortController = new AbortController();
    this.paused = false;
    const signal = this.abortController.signal;

    const run = async (): Promise<PhotoIndexProgress> => {
      const { files, skippedGuarded } = this.discoverPhotos(targets);
      const discoveredSet = new Set(files.map((f) => f.filePath));

      // Prune deleted files within target folders
      for (const existingPath of Object.keys(this.records)) {
        const inTarget = targets.some(
          (t) => existingPath === t || existingPath.startsWith(t + path.sep),
        );
        if (inTarget && !discoveredSet.has(existingPath)) {
          delete this.records[existingPath];
          this.faceVault.removePhotoFaces(existingPath);
        }
      }

      this.updateProgress({
        state: "running",
        totalDiscovered: files.length,
        processed: 0,
        indexedNewOrUpdated: 0,
        skippedUnchanged: 0,
        skippedGuarded,
        failed: 0,
        currentFile: null,
        lastError: null,
        avgMsPerPhoto: null,
      });

      let totalIndexMs = 0;
      let newlyTimedCount = 0;

      for (const item of files) {
        if (signal.aborted) break;
        await this.waitIfPaused(signal);
        if (signal.aborted) break;

        this.updateProgress({ currentFile: item.filePath });

        try {
          const st = fs.statSync(item.filePath);
          const existing = this.records[item.filePath];
          const unchanged =
            existing &&
            existing.mtimeMs === st.mtimeMs &&
            existing.sizeBytes === st.size;

          // If photo itself is unchanged, check if face memory was newly turned ON and needs face vectors
          if (unchanged) {
            if (this.faceVault.isEnabled() && !this.faceVault.hasPhotoFaces(item.filePath)) {
              await this.indexFaceVectorsForPhoto(item.filePath);
            }
            this.updateProgress({
              processed: this.progress.processed + 1,
              skippedUnchanged: this.progress.skippedUnchanged + 1,
            });
            continue;
          }

          const t0 = performance.now();
          const record = await this.indexSinglePhoto(item.filePath, item.folderPath, st.mtimeMs, st.size);
          const elapsed = Math.round(performance.now() - t0);
          record.indexingMs = elapsed;

          this.records[item.filePath] = record;
          totalIndexMs += elapsed;
          newlyTimedCount++;

          this.updateProgress({
            processed: this.progress.processed + 1,
            indexedNewOrUpdated: this.progress.indexedNewOrUpdated + 1,
            avgMsPerPhoto: Math.round(totalIndexMs / newlyTimedCount),
          });

          // Persist incrementally every 5 photos so pause/stop never loses work
          if (newlyTimedCount % 5 === 0) {
            this.saveIndex();
          }
        } catch (err) {
          this.updateProgress({
            processed: this.progress.processed + 1,
            failed: this.progress.failed + 1,
            lastError: err instanceof Error ? err.message : String(err),
          });
        }
      }

      this.saveIndex();
      this.updateProgress({
        state: "idle",
        currentFile: null,
      });
      return { ...this.progress };
    };

    this.indexingPromise = run().finally(() => {
      this.abortController = null;
      this.paused = false;
      this.indexingPromise = null;
    });

    return this.indexingPromise;
  }

  private async indexSinglePhoto(
    filePath: string,
    folderPath: string,
    mtimeMs: number,
    sizeBytes: number,
  ): Promise<PhotoIndexRecord> {
    const [exif, thumbnailPath, imageVec, faces] = await Promise.all([
      extractPhotoExif(filePath),
      generateLocalThumbnail(filePath, this.thumbsDir),
      this.models.embedImage(filePath),
      this.models.detectFaces(filePath),
    ]);

    const visualSummary = await this.models.summarizeVisualEmbedding(imageVec);
    const selfie = detectSelfie({
      exif,
      faces,
      visualSelfieMargin: visualSummary.visualSelfieMargin,
    });

    let visibleText = "";
    if (this.alwaysRunOcr || visualSummary.isLikelyTextOrDocument) {
      visibleText = await this.models.extractVisibleText(filePath);
    }

    // ONLY create biometric face vectors if Face Memory is explicitly enabled + OS encrypted!
    if (this.faceVault.isEnabled() && faces.length > 0) {
      const faceEntries = [];
      for (const face of faces) {
        const vec = await this.models.extractFaceEmbedding(filePath, face);
        faceEntries.push({ box: face.box, embedding: vec });
      }
      this.faceVault.setPhotoFaces(filePath, faceEntries);
    }

    const id = crypto.createHash("sha256").update(filePath).digest("hex").slice(0, 16);

    return {
      id,
      filePath,
      fileName: path.basename(filePath),
      folderPath,
      mtimeMs,
      sizeBytes,
      thumbnailPath,
      exif,
      shortDescription: visualSummary.shortDescription,
      tags: visualSummary.tags,
      visibleText,
      selfie,
      imageEmbeddingB64: float32ToBase64(imageVec),
      indexedAt: new Date().toISOString(),
      indexingMs: 0,
      descriptionSource: "local",
    };
  }

  private async indexFaceVectorsForPhoto(filePath: string): Promise<void> {
    if (!this.faceVault.isEnabled()) return;
    const faces = await this.models.detectFaces(filePath);
    if (faces.length === 0) {
      this.faceVault.setPhotoFaces(filePath, []);
      return;
    }
    const faceEntries = [];
    for (const face of faces) {
      const vec = await this.models.extractFaceEmbedding(filePath, face);
      faceEntries.push({ box: face.box, embedding: vec });
    }
    this.faceVault.setPhotoFaces(filePath, faceEntries);
  }

  public async search(query: PhotoSearchQuery): Promise<PhotoSearchResponse> {
    return searchPhotoIndex(Object.values(this.records), query, this.models);
  }

  /**
   * Checks whether a specific photo is a selfie ("selfie" | "not_selfie" | "not_sure").
   * Works completely WITHOUT face memory and creates ZERO face vectors.
   */
  public async checkSelfie(rawPhotoPath: string): Promise<{ ok: boolean; error?: string; verdict?: SelfieVerdict }> {
    const check = validateSafeFilePath(rawPhotoPath, { allowHomeRoot: false });
    if (!check.ok) {
      return { ok: false, error: check.reason ?? "Photo path is blocked by path guard." };
    }
    if (!fs.existsSync(check.resolved)) {
      return { ok: false, error: `Photo not found: ${check.resolved}` };
    }

    const existing = this.records[check.resolved];
    if (existing) {
      return { ok: true, verdict: existing.selfie };
    }

    const [exif, imageVec, faces] = await Promise.all([
      extractPhotoExif(check.resolved),
      this.models.embedImage(check.resolved),
      this.models.detectFaces(check.resolved),
    ]);
    const visualSummary = await this.models.summarizeVisualEmbedding(imageVec);
    const verdict = detectSelfie({
      exif,
      faces,
      visualSelfieMargin: visualSummary.visualSelfieMargin,
    });
    return { ok: true, verdict };
  }

  public enableFaceMemory(
    input: FaceConsentInput,
  ): { ok: boolean; error?: string; status: FaceMemoryStatus } {
    return this.faceVault.enableFaceMemory(input);
  }

  public disableFaceMemory(): { ok: boolean; status: FaceMemoryStatus } {
    return this.faceVault.disableFaceMemory();
  }

  /**
   * Names a person from one of the user's own photos ("this is Anna").
   * Refuses if face memory is OFF or OS key-store encryption is unavailable.
   */
  public async namePersonFromPhoto(
    rawPhotoPath: string,
    personName: string,
    faceIndex = 0,
  ): Promise<{ ok: boolean; error?: string; person?: NamedPersonSummary }> {
    if (!this.faceVault.isEnabled()) {
      return {
        ok: false,
        error:
          "Face memory is OFF (or OS key-store encryption is unavailable). Enable Face Memory with personal-use consent in Settings → Photos first.",
      };
    }
    const check = validateSafeFilePath(rawPhotoPath, { allowHomeRoot: false });
    if (!check.ok) {
      return { ok: false, error: check.reason ?? "Photo path is blocked by path guard." };
    }
    if (!fs.existsSync(check.resolved)) {
      return { ok: false, error: `Photo not found: ${check.resolved}` };
    }

    const faces = await this.models.detectFaces(check.resolved);
    if (faces.length === 0) {
      return { ok: false, error: "No face detected in that photo." };
    }
    // Sort largest face first so faceIndex=0 picks the main subject
    faces.sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height);
    const chosen = faces[Math.max(0, Math.min(faces.length - 1, faceIndex))];
    const embedding = await this.models.extractFaceEmbedding(check.resolved, chosen);

    return this.faceVault.addPersonSample({
      personName,
      photoPath: check.resolved,
      embedding,
      box: chosen.box,
    });
  }

  public async findPhotosByPerson(personName: string): Promise<FaceSearchResponse> {
    if (!this.faceVault.isEnabled()) {
      return this.faceVault.findPhotosByPerson(personName, () => ({
        thumbnailPath: null,
        dateTaken: null,
      }));
    }

    // Lazily ensure all currently indexed photos have encrypted face vectors in FaceVault
    for (const rec of Object.values(this.records)) {
      if (!this.faceVault.hasPhotoFaces(rec.filePath) && fs.existsSync(rec.filePath)) {
        try {
          await this.indexFaceVectorsForPhoto(rec.filePath);
        } catch {
          // skip unreadable photo
        }
      }
    }

    return this.faceVault.findPhotosByPerson(personName, (filePath) => {
      const rec = this.records[filePath];
      return {
        thumbnailPath: rec?.thumbnailPath ?? null,
        dateTaken: rec?.exif.dateTaken ?? null,
      };
    });
  }

  public deletePerson(personIdOrName: string): FaceDeletionReceipt {
    return this.faceVault.deletePerson(personIdOrName);
  }

  public deleteAllFaceData(): FaceDeletionReceipt {
    return this.faceVault.deleteAllFaceData();
  }

  public async dispose(): Promise<void> {
    this.stopIndexing();
    await this.models.dispose?.();
  }

  private updateProgress(patch: Partial<PhotoIndexProgress>): void {
    this.progress = { ...this.progress, ...patch };
    this.onProgressCb?.({ ...this.progress });
  }

  private loadIndex(): void {
    try {
      if (!fs.existsSync(this.indexPath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.indexPath, "utf8")) as PersistedPhotoIndex;
      if (!parsed || parsed.version !== 1) return;
      if (Array.isArray(parsed.folders)) this.folders = parsed.folders;
      if (parsed.cloudDescriptions) this.cloudDescriptions = parsed.cloudDescriptions;
      if (parsed.records && typeof parsed.records === "object") this.records = parsed.records;
    } catch {
      this.records = {};
    }
  }

  private saveIndex(): void {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
      const data: PersistedPhotoIndex = {
        version: 1,
        folders: this.folders,
        cloudDescriptions: this.cloudDescriptions,
        records: this.records,
      };
      const tmp = `${this.indexPath}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(data), { encoding: "utf8", mode: 0o600 });
      fs.renameSync(tmp, this.indexPath);
    } catch {
      // ignore sandbox write failures
    }
  }
}
