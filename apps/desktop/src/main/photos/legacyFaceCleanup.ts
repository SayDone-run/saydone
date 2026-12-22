import fs from "node:fs";
import path from "node:path";

/**
 * An early build could store an encrypted face vault and a face model.
 * SayDone no longer has that feature, so whatever it stored is erased on start.
 * Only these exact file names, directly inside SayDone's own two folders, are ever touched.
 */
const LEGACY_VAULT_RE = /^face-vault\.enc\.json(?:\.tmp\.\d+)?$/;
const LEGACY_MODEL_RE = /^face_recognition_sface_2021dec\.onnx(?:\.tmp\.\d+)?$/;

export interface LegacyFaceCleanupReceipt {
  removed: string[];
  failed: string[];
}

function overwriteWithZeros(filePath: string, size: number): void {
  const noFollow = fs.constants.O_NOFOLLOW ?? 0;
  const fd = fs.openSync(filePath, fs.constants.O_WRONLY | noFollow);
  try {
    const zeros = Buffer.alloc(64 * 1024);
    for (let offset = 0; offset < size; ) {
      offset += fs.writeSync(fd, zeros, 0, Math.min(zeros.length, size - offset), offset);
    }
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function eraseMatching(
  dir: string,
  pattern: RegExp,
  overwrite: boolean,
  receipt: LegacyFaceCleanupReceipt,
): void {
  let names: string[];
  try {
    names = fs.readdirSync(dir).filter((name) => pattern.test(name));
  } catch {
    return; // Folder does not exist yet: nothing was ever stored there.
  }
  for (const name of names) {
    const filePath = path.join(dir, name);
    try {
      const st = fs.lstatSync(filePath);
      if (st.isDirectory()) continue;
      // A link (symbolic or hard) may share its content with some other file, so only the name is removed.
      if (overwrite && st.isFile() && st.nlink === 1) {
        try {
          overwriteWithZeros(filePath, st.size);
        } catch {
          // Read-only file: removing it is still better than leaving it.
        }
      }
      fs.unlinkSync(filePath);
      receipt.removed.push(filePath);
    } catch {
      receipt.failed.push(filePath);
    }
  }
}

export function cleanupLegacyFaceRecognitionData(
  dataDir: string,
  modelCacheDir?: string,
): LegacyFaceCleanupReceipt {
  const receipt: LegacyFaceCleanupReceipt = { removed: [], failed: [] };
  eraseMatching(dataDir, LEGACY_VAULT_RE, true, receipt);
  if (modelCacheDir) eraseMatching(modelCacheDir, LEGACY_MODEL_RE, false, receipt);
  return receipt;
}
