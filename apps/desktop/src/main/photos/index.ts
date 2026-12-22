export {
  SUPPORTED_PHOTO_EXTENSIONS,
  isSupportedPhotoFile,
  inferFrontCameraFromExif,
  extractPhotoExif,
  generateLocalThumbnail,
} from "./exifAndThumb";
export {
  PHOTO_MODEL_LICENSES,
  LocalPhotoModels,
  l2Normalize,
  cosineSimilarity,
  float32ToBase64,
  base64ToFloat32,
  type DetectedFace,
  type ZeroShotVisualSummary,
  type PhotoModelProvider,
} from "./localModels";
export { detectSelfie, type SelfieDetectionInput } from "./selfieDetector";
export {
  FaceVault,
  FACE_CONSENT_VERSION,
  FACE_MEMORY_EXPLANATION,
  DEFAULT_FACE_THRESHOLDS,
  type FaceMatchThresholds,
  type StoredPhotoFaceEntry,
} from "./faceVault";
export { parsePhotoQuery, searchPhotoIndex, type ParsedPhotoQuery } from "./photoSearch";
export { PhotoEngine, type PhotoEngineOptions } from "./photoIndex";
export { PHOTO_SEARCH_TOOLS } from "./toolDefinitions";
export { PHOTO_TOOLS, inspectPhotoToolRisk, executePhotoTool } from "./photoTools";
export { registerPhotoIpc } from "./ipc";
