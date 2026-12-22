import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import type {
  CloudDescriptionConsent,
  PhotoEngineSnapshot,
  PhotoIndexProgress,
  PhotoIndexRecord,
  PhotoSearchQuery,
  PhotoSearchResponse,
  SelfieVerdict,
} from "../../shared/photoTypes";
import { validateSafeFilePath } from "../files/pathGuard";
import { extractPhotoExif, generateLocalThumbnail, isSupportedPhotoFile } from "./exifAndThumb";
import { cleanupLegacyFaceRecognitionData } from "./legacyFaceCleanup";
import {
  float32ToBase64,
  LocalPhotoModels,
  PHOTO_MODEL_LICENSES,
  type PhotoModelProvider,
} from "./localModels";
import { searchPhotoIndex } from "./photoSearch";
import { detectSelfie } from "./selfieDetector";

/** Raise when stored vectors or text are produced differently, so photos are indexed again. */
const INDEX_VERSION = 2;

interface PersistedPhotoIndex {
  version: 1;
  folders: string[];
  cloudDescriptions: CloudDescriptionConsent;
  records: Record<string, PhotoIndexRecord>; // keyed by resolved filePath
}

export interface PhotoEngineOptions {
  dataDir: string;
  models?: PhotoModelProvider;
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
  private readonly onProgressCb?: (progress: PhotoIndexProgress) => void;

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
    this.onProgressCb = options.onProgress;

    const cleanup = cleanupLegacyFaceRecognitionData(this.dataDir, this.models.cacheDir);
    if (cleanup.failed.length > 0) {
      // Retried on every start until it succeeds.
      console.warn(`[photos] Could not erase ${cleanup.failed.length} file(s) left by an older version; will retry on next start.`);
    }
    this.loadIndex();
  }

  public getSnapshot(): PhotoEngineSnapshot {
    return {
      folders: [...this.folders],
      totalIndexed: Object.keys(this.records).length,
      outdatedCount: Object.values(this.records).filter((r) => r.indexVersion !== INDEX_VERSION).length,
      progress: { ...this.progress },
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

    if (this.models.unavailableReason) {
      this.updateProgress({ ...DEFAULT_PROGRESS, state: "error", lastError: this.models.unavailableReason });
      return { ...this.progress };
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
            existing.indexVersion === INDEX_VERSION &&
            existing.mtimeMs === st.mtimeMs &&
            existing.sizeBytes === st.size;

          if (unchanged) {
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

    const visibleText = await this.models.extractVisibleText(
      filePath,
      visualSummary.isLikelyTextOrDocument ? "page" : "scattered",
    );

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
      indexVersion: INDEX_VERSION,
      indexedAt: new Date().toISOString(),
      indexingMs: 0,
      descriptionSource: "local",
    };
  }

  public async search(query: PhotoSearchQuery): Promise<PhotoSearchResponse> {
    return searchPhotoIndex(Object.values(this.records), query, this.models);
  }

  /**
   * Checks whether a specific photo is a selfie ("selfie" | "not_selfie" | "not_sure").
   * Uses only anonymous face presence, size and position; nobody is identified.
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
