export interface PhotoExifMetadata {
  dateTaken: string | null;
  cameraMake: string | null;
  cameraModel: string | null;
  lensModel: string | null;
  width: number | null;
  height: number | null;
  orientation: number | null;
  isFrontCamera: boolean | null;
  focalLengthMm: number | null;
  focalLengthIn35mm: number | null;
}

export type SelfieStatus = "selfie" | "not_selfie" | "not_sure";

export interface SelfieVerdict {
  status: SelfieStatus;
  confidence: number;
  reasons: string[];
  faceCount: number;
  largestFaceAreaRatio: number;
  frontCameraExif: boolean | null;
}

export interface PhotoIndexRecord {
  id: string;
  filePath: string;
  fileName: string;
  folder: string;
  sizeBytes: number;
  mtimeMs: number;
  thumbnailPath: string | null;
  exif: PhotoExifMetadata;
  shortDescription: string;
  tags: string[];
  visibleText: string;
  selfie: SelfieVerdict;
  /** Base64-encoded Float32Array (L2-normalized SigLIP 2 image embedding, 768 dims). */
  imageEmbeddingB64: string;
  indexedAt: string;
  indexingMs: number;
  descriptionSource: "local" | "cloud_approved";
}

export type PhotoIndexState = "idle" | "indexing" | "paused" | "stopping" | "error";

export interface PhotoIndexProgress {
  state: PhotoIndexState;
  totalDiscovered: number;
  processed: number;
  indexedNewOrUpdated: number;
  skippedUnchanged: number;
  skippedGuarded: number;
  failed: number;
  currentFile: string | null;
  lastError: string | null;
  avgMsPerPhoto: number | null;
}

export interface PhotoSearchQuery {
  query: string;
  folder?: string;
  selfieFilter?: "any" | "selfie" | "not_selfie";
  month?: number; // 1-12
  year?: number;
  limit?: number;
  minScore?: number;
}

export interface PhotoSearchHit {
  filePath: string;
  fileName: string;
  thumbnailPath: string | null;
  dateTaken: string | null;
  shortDescription: string;
  tags: string[];
  visibleTextSnippet: string;
  selfie: SelfieVerdict;
  score: number;
  matchReasons: string[];
}

export interface PhotoSearchResponse {
  query: string;
  parsedFilters: {
    month: number | null;
    year: number | null;
    selfieFilter: "any" | "selfie" | "not_selfie";
    wantsDocumentOrReceipt: boolean;
  };
  totalIndexed: number;
  hits: PhotoSearchHit[];
}

export interface CloudDescriptionConsent {
  enabled: boolean;
  approvedPhotoCount: number;
  consentedAt: string | null;
  provider: string | null;
}

export interface PhotoModelLicenseInfo {
  id: string;
  name: string;
  purpose: string;
  weightLicense: string;
  commercialUseAllowed: boolean;
  approxDownloadMb: number;
  sourceUrl: string;
  localOnly: true;
}

export interface PhotoEngineSnapshot {
  folders: string[];
  totalIndexed: number;
  progress: PhotoIndexProgress;
  cloudDescriptions: CloudDescriptionConsent;
  models: PhotoModelLicenseInfo[];
}

export interface SayDonePhotosBridge {
  getSnapshot: () => Promise<PhotoEngineSnapshot>;
  pickFolder: () => Promise<{ canceled: boolean; path?: string }>;
  addFolder: (folderPath: string) => Promise<{ ok: boolean; error?: string; snapshot: PhotoEngineSnapshot }>;
  removeFolder: (folderPath: string) => Promise<{ ok: boolean; snapshot: PhotoEngineSnapshot }>;
  startIndexing: (folderPath?: string) => Promise<{ ok: boolean; error?: string }>;
  pauseIndexing: () => Promise<{ ok: boolean }>;
  resumeIndexing: () => Promise<{ ok: boolean }>;
  stopIndexing: () => Promise<{ ok: boolean }>;
  search: (query: PhotoSearchQuery) => Promise<PhotoSearchResponse>;
  onProgress: (listener: (progress: PhotoIndexProgress) => void) => () => void;
}
