import fs from "node:fs";
import path from "node:path";

export interface SecretCryptoBackend {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

/**
 * Default fallback when running outside Electron (e.g. unit tests) — callers in Electron
 * always pass Electron's `safeStorage`.
 */
const NOOP_CRYPTO_BACKEND: SecretCryptoBackend = {
  isEncryptionAvailable: () => false,
  encryptString: (s: string) => Buffer.from(s, "utf8"),
  decryptString: (b: Buffer) => b.toString("utf8"),
};

/**
 * Encrypted key-value secret store for MCP server credentials and local MCP host tokens.
 * Values are encrypted via Electron `safeStorage` when available and stored in a 0600 file.
 */
export class McpSecretStore {
  private filePath: string;
  private cryptoBackend: SecretCryptoBackend;
  private data: Record<string, string> = {};

  constructor(filePath: string, cryptoBackend?: SecretCryptoBackend) {
    this.filePath = filePath;
    this.cryptoBackend = cryptoBackend ?? NOOP_CRYPTO_BACKEND;
    this.load();
  }

  public set(key: string, value: string): void {
    const trimmed = value.trim();
    if (!trimmed) {
      delete this.data[key];
      this.save();
      return;
    }
    if (this.cryptoBackend.isEncryptionAvailable()) {
      this.data[key] = `enc:${this.cryptoBackend.encryptString(trimmed).toString("base64")}`;
    } else {
      this.data[key] = `b64:${Buffer.from(trimmed, "utf8").toString("base64")}`;
    }
    this.save();
  }

  public get(key: string): string | undefined {
    const raw = this.data[key];
    if (!raw) return undefined;
    try {
      if (raw.startsWith("enc:")) {
        if (!this.cryptoBackend.isEncryptionAvailable()) return undefined;
        return this.cryptoBackend.decryptString(Buffer.from(raw.slice(4), "base64"));
      }
      if (raw.startsWith("b64:")) {
        return Buffer.from(raw.slice(4), "base64").toString("utf8");
      }
      // Legacy plain base64 compatibility
      const buf = Buffer.from(raw, "base64");
      return this.cryptoBackend.isEncryptionAvailable()
        ? this.cryptoBackend.decryptString(buf)
        : buf.toString("utf8");
    } catch {
      return undefined;
    }
  }

  public has(key: string): boolean {
    return Boolean(this.data[key]);
  }

  public delete(key: string): void {
    if (key in this.data) {
      delete this.data[key];
      this.save();
    }
  }

  public deletePrefix(prefix: string): void {
    let changed = false;
    for (const k of Object.keys(this.data)) {
      if (k.startsWith(prefix)) {
        delete this.data[k];
        changed = true;
      }
    }
    if (changed) this.save();
  }

  /**
   * Returns all decrypted secret values currently stored, solely for redaction checks.
   */
  public getAllSecretValues(): string[] {
    const vals: string[] = [];
    for (const key of Object.keys(this.data)) {
      const v = this.get(key);
      if (v && v.length >= 4) vals.push(v);
    }
    return vals;
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf8")) as Record<string, string>;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        this.data = parsed;
      }
    } catch {
      this.data = {};
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
      fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), {
        encoding: "utf8",
        mode: 0o600,
      });
      if (process.platform !== "win32") {
        try {
          fs.chmodSync(this.filePath, 0o600);
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore write failures in restricted sandboxes
    }
  }
}
