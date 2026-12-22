export type SelfieStatus = "selfie" | "not_selfie" | "not_sure";

export interface SelfieSignals {
  frontCameraExif: boolean | null;
  cameraHint: string | null;
  faceCount: number;
  largestFaceAreaRatio: number;
  faceCenteredScore: number;
  frontalPoseScore: number;
  visualSelfieMargin: number | null;
}

export interface SelfieVerdict {
  status: SelfieStatus;
  confidence: number; // 0..1
  reasons: string[];
  signals: SelfieSignals;
}

export interface PhotoExifMetadata {
  dateTaken: string | null; // ISO-8601
  cameraMake: string | null;
  cameraModel: string | null;
  lensModel: string | null;
  focalLengthMm: number | null;
  focalLength35mm: number | null;
  isFrontCamera: boolean | null;
  orientation: number | null;
  width: number;
  height: number;
}

export interface PhotoIndexRecord {
  id: string;
  filePath: string;
  fileName: string;
  folderPath: string;
  mtimeMs: number;
  sizeBytes: number;
  thumbnailPath: string | null;
  exif: PhotoExifMetadata;
  shortDescription: string;
  tags: string[];
  visibleText: string;
  selfie: SelfieVerdict;
  /** Whole-image content embedding for search (base64 Float32Array). */
  imageEmbeddingB64: string | null;
  /** Photos indexed by an older version are indexed again. */
  indexVersion?: number;
  indexedAt: string;
  indexingMs: number;
  descriptionSource: "local" | "cloud";
}

export type PhotoIndexingState = "idle" | "running" | "paused" | "stopping" | "error";

export interface PhotoIndexProgress {
  state: PhotoIndexingState;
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
  /** The same search in English, when the caller can translate it. Used only for what the photo shows. */
  queryEnglish?: string;
  folder?: string;
  selfieFilter?: "any" | "selfie" | "not_selfie";
  month?: number; // 1..12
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
  /** Photos read by an older version, which should be read again. */
  outdatedCount: number;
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
