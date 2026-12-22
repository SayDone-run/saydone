export { findLibreOfficeBinary, convertWithLibreOffice } from "./libreoffice";
export { inspectOoxmlFeatures, type OoxmlFeatureReport } from "./ooxmlInspector";
export { FilePasswordVault, decryptOfficeBufferIfNeeded, redactPasswordFields } from "./passwordGuard";
export {
  getExtendedReadFormat,
  getHonestGapMessage,
  readExtendedDocument,
  createPptxDocument,
  editPptxInPlace,
  type ExtendedReadFormat,
  type CreatePptxPayload,
} from "./officeFormats";
export {
  IMAGE_EXTENSIONS,
  convertImageFile,
  imagesToPdf,
  pdfToImages,
  manipulatePdf,
  resizeAndCompress,
} from "./imageAndPdfOps";
export { runLocalOcr, normalizeOcrLanguages, SUPPORTED_OCR_LANGUAGES, type OcrOptions, type OcrResult } from "./ocrEngine";
export { convertFile, type ConvertFileOptions, type ConvertFileResult } from "./converter";
