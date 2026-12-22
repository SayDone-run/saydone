import path from "node:path";
import { isOle2EncryptedContainer } from "../documentReaders";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const officeCrypto = require("officecrypto-tool") as {
  isEncrypted: (input: Buffer) => boolean;
  decrypt: (input: Buffer, options: { password: string }) => Promise<Buffer>;
};

interface StoredSecret {
  password: string;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes, in-memory only, never persisted

/**
 * In-memory, one-time-use password vault for user-supplied document passwords.
 * Passwords are NEVER persisted to disk, NEVER logged, and NEVER sent to the LLM.
 * SayDone never attempts to crack or brute-force encrypted files.
 */
export class FilePasswordVault {
  private readonly entries = new Map<string, StoredSecret>();

  private normalizeKey(filePath: string): string {
    return path.resolve(filePath);
  }

  public supplyPassword(filePath: string, password: string, ttlMs = DEFAULT_TTL_MS): void {
    if (!password) {
      throw new Error("Empty password supplied.");
    }
    this.entries.set(this.normalizeKey(filePath), {
      password,
      expiresAt: Date.now() + ttlMs,
    });
  }

  public consumePassword(filePath: string, explicitPassword?: string): string | undefined {
    if (explicitPassword && explicitPassword.length > 0) {
      return explicitPassword;
    }
    const key = this.normalizeKey(filePath);
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key); // one-time use
    if (Date.now() > entry.expiresAt) return undefined;
    return entry.password;
  }

  public clearAll(): void {
    this.entries.clear();
  }
}

/**
 * Redacts any password fields from payloads before they reach confirm cards,
 * logs, undo history, or model tool outputs.
 */
export function redactPasswordFields(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (/password|passphrase|secret/i.test(k)) {
      out[k] = "[REDACTED]";
    } else {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Decrypts a password-protected OOXML Office buffer in memory using ONLY the
 * password explicitly supplied by the user for this file.
 */
export async function decryptOfficeBufferIfNeeded(
  buf: Buffer,
  filePath: string,
  password?: string,
): Promise<{ buffer: Buffer; wasEncrypted: boolean }> {
  let encrypted = false;
  try {
    encrypted = officeCrypto.isEncrypted(buf);
  } catch {
    encrypted = isOle2EncryptedContainer(buf);
  }

  if (!encrypted) {
    return { buffer: buf, wasEncrypted: false };
  }

  if (!password) {
    throw new Error(
      "Password-protected file: " +
        path.basename(filePath) +
        ". Supply the password for this file to open it (SayDone never cracks passwords and never stores or sends your password to any AI model).",
    );
  }

  try {
    const decrypted = await officeCrypto.decrypt(buf, { password });
    return { buffer: decrypted, wasEncrypted: true };
  } catch {
    throw new Error(
      "Could not decrypt " +
        path.basename(filePath) +
        ": incorrect password or unsupported encryption algorithm.",
    );
  }
}
