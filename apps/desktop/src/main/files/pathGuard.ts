import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface PathGuardOptions {
  allowHomeRoot?: boolean;
  platform?: NodeJS.Platform;
  homedir?: string;
  tmpdir?: string;
  /** Skip realpathSync (only for synthetic cross-platform path tests on another OS). */
  skipRealpath?: boolean;
}

export interface PathGuardResult {
  ok: boolean;
  resolved: string;
  realPath?: string;
  reason?: string;
}

const PROTECTED_SYSTEM_PATHS_UNIX = [
  "/",
  "/etc",
  "/private/etc",
  "/usr",
  "/bin",
  "/sbin",
  "/lib",
  "/lib64",
  "/boot",
  "/var",
  "/private/var",
  "/proc",
  "/sys",
  "/dev",
  "/root",
  "/system",
  "/library",
  "/applications",
  "/volumes",
];

const PROTECTED_SYSTEM_PATHS_WIN = [
  "c:/windows",
  "c:/program files",
  "c:/program files (x86)",
  "c:/programdata",
  "c:/system volume information",
  "c:/$recycle.bin",
];

/**
 * Sensitive directory path fragments (forward-slash, lowercase) blocked on
 * macOS, Windows, and Linux: browser profiles, SSH/GPG/cloud keys, keychains,
 * password-manager vaults, and crypto wallets.
 */
const BLOCKED_PATH_FRAGMENTS: Array<{ label: string; pattern: RegExp }> = [
  // SSH, GPG, and cloud/developer credential directories
  { label: "SSH keys", pattern: /(^|\/)\.ssh(\/|$)/i },
  { label: "GPG keys", pattern: /(^|\/)\.gnupg(\/|$)/i },
  { label: "AWS credentials", pattern: /(^|\/)\.aws(\/|$)/i },
  { label: "Kubernetes config", pattern: /(^|\/)\.kube(\/|$)/i },
  { label: "Docker credentials", pattern: /(^|\/)\.docker(\/|$)/i },
  { label: "Azure credentials", pattern: /(^|\/)\.azure(\/|$)/i },
  { label: "Google Cloud credentials", pattern: /(^|\/)\.config\/gcloud(\/|$)/i },
  { label: "GitHub CLI credentials", pattern: /(^|\/)\.config\/gh(\/|$)/i },

  // Browser profiles (macOS, Linux, Windows)
  { label: "browser profile (Chrome)", pattern: /(^|\/)(google\/chrome|google-chrome|chromium)(\/|$)/i },
  { label: "browser profile (Brave)", pattern: /(^|\/)bravesoftware(\/|$)/i },
  { label: "browser profile (Edge)", pattern: /(^|\/)(microsoft\/edge|microsoft-edge)(\/|$)/i },
  { label: "browser profile (Firefox)", pattern: /(^|\/)(\.mozilla\/firefox|mozilla\/firefox|application support\/firefox)(\/|$)/i },
  { label: "browser profile (Safari)", pattern: /(^|\/)library\/safari(\/|$)/i },
  { label: "browser profile (Arc/Opera/Vivaldi)", pattern: /(^|\/)(application support\/arc|opera software|\.config\/opera|\.config\/vivaldi|vivaldi\/user data)(\/|$)/i },
  { label: "SayDone browser profile", pattern: /(^|\/)saydone\/browser-profile(\/|$)/i },

  // OS keychains & credential stores
  { label: "macOS Keychain", pattern: /(^|\/)library\/keychains(\/|$)/i },
  { label: "Linux keyring", pattern: /(^|\/)\.local\/share\/keyrings(\/|$)/i },
  { label: "Windows credential store", pattern: /(^|\/)appdata\/(roaming|local)\/microsoft\/(protect|credentials|vault)(\/|$)/i },

  // Password managers
  { label: "password manager (1Password)", pattern: /(^|\/)(1password|agilebits)(\/|$)/i },
  { label: "password manager (Bitwarden)", pattern: /(^|\/)bitwarden(\/|$)/i },
  { label: "password manager (KeePass)", pattern: /(^|\/)keepass(xc)?(\/|$)/i },
  { label: "password manager (Dashlane/LastPass/Enpass/NordPass)", pattern: /(^|\/)(dashlane|lastpass|enpass|nordpass)(\/|$)/i },

  // Crypto wallets
  { label: "crypto wallet (Bitcoin)", pattern: /(^|\/)(\.bitcoin|application support\/bitcoin|appdata\/roaming\/bitcoin)(\/|$)/i },
  { label: "crypto wallet (Ethereum keystore)", pattern: /(^|\/)(\.ethereum|ethereum\/keystore)(\/|$)/i },
  { label: "crypto wallet (Electrum)", pattern: /(^|\/)(\.electrum|electrum\/wallets)(\/|$)/i },
  { label: "crypto wallet (Exodus)", pattern: /(^|\/)(exodus\/exodus\.wallet|application support\/exodus|appdata\/roaming\/exodus)(\/|$)/i },
  { label: "crypto wallet (Solana)", pattern: /(^|\/)\.config\/solana(\/|$)/i },
  { label: "crypto wallet (Ledger/Trezor/Atomic/MetaMask)", pattern: /(^|\/)(ledger live|trezor|atomic\/local storage|metamask)(\/|$)/i },
];

/**
 * Sensitive filenames / extensions blocked anywhere on disk.
 */
const BLOCKED_FILENAME_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: "environment secrets file (.env)", pattern: /^\.env(\..+)?$/i },
  { label: "private key file", pattern: /^(id_rsa|id_ed25519|id_ecdsa|id_dsa)(\.pub)?$/i },
  { label: "private key/certificate", pattern: /\.(pem|key|p12|pfx|jks|ppk|asc)$/i },
  { label: "password-manager database", pattern: /\.(kdbx|kdb|1pux|opvault|agilekeychain|keychain|keychain-db)$/i },
  { label: "crypto wallet file", pattern: /^wallet\.dat$/i },
  { label: "credential file", pattern: /^(\.npmrc|\.netrc|\.pypirc|\.git-credentials|\.pgpass|\.my\.cnf|credentials\.json|credentials\.toml|service[-_]?account.*\.json|client[-_]?secret.*\.json|secrets\.(json|ya?ml|toml))$/i },
  { label: "browser login/cookie database", pattern: /^(login data|cookies|web data|key4\.db|logins\.json|cookies\.sqlite)$/i },
];

function toPosixLower(p: string): string {
  return p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase() || "/";
}

/**
 * Resolves symlinks even when the leaf file does not exist yet by walking up to
 * the nearest existing ancestor directory and resolving its realpath.
 */
function resolveRealPath(absPath: string): string {
  const pending: string[] = [];
  let cursor = absPath;

  for (let depth = 0; depth < 64; depth++) {
    try {
      const real = fs.realpathSync.native(cursor);
      return pending.length > 0 ? path.join(real, ...pending.reverse()) : real;
    } catch {
      const parent = path.dirname(cursor);
      if (parent === cursor) break;
      pending.push(path.basename(cursor));
      cursor = parent;
    }
  }
  return absPath;
}

function checkNormalizedPath(
  normalizedLower: string,
  opts: {
    allowHomeRoot: boolean;
    homeLower: string;
    tmpLower: string;
    platform: NodeJS.Platform;
    displayPath: string;
  },
): string | null {
  const isUserTempPath =
    normalizedLower === opts.tmpLower ||
    normalizedLower.startsWith(opts.tmpLower + "/") ||
    normalizedLower.startsWith("/private" + opts.tmpLower + "/") ||
    /^\/(private\/)?var\/folders\//.test(normalizedLower) ||
    /^[a-z]:\/users\/[^/]+\/appdata\/local\/temp(\/|$)/.test(normalizedLower);

  // 1. System directories
  if (!isUserTempPath) {
    const sysList =
      opts.platform === "win32" || /^[a-z]:\//.test(normalizedLower)
        ? PROTECTED_SYSTEM_PATHS_WIN
        : PROTECTED_SYSTEM_PATHS_UNIX;

    for (const sys of sysList) {
      if (
        normalizedLower === sys ||
        (sys !== "/" && normalizedLower.startsWith(sys + "/"))
      ) {
        return "Blocked access to protected system path: " + opts.displayPath;
      }
    }
    // Windows drive root (e.g. C:/)
    if (/^[a-z]:\/?$/.test(normalizedLower)) {
      return "Blocked access to protected drive root: " + opts.displayPath;
    }
  }

  // 2. Home root check for mutating operations
  if (!opts.allowHomeRoot && normalizedLower === opts.homeLower) {
    return "Blocked mutating or deleting the entire user home directory.";
  }

  // 3. Sensitive directories (browser profiles, SSH/GPG, keychains, password managers, crypto wallets)
  for (const rule of BLOCKED_PATH_FRAGMENTS) {
    if (rule.pattern.test(normalizedLower)) {
      return "Blocked access to sensitive " + rule.label + ": " + opts.displayPath;
    }
  }

  // 4. Sensitive filenames (check every segment after the root)
  const segments = normalizedLower.split("/").filter(Boolean);
  for (const seg of segments) {
    for (const rule of BLOCKED_FILENAME_PATTERNS) {
      if (rule.pattern.test(seg)) {
        return "Blocked access to sensitive " + rule.label + ": " + opts.displayPath;
      }
    }
  }

  return null;
}

/**
 * Validates a filesystem path after expanding ~, resolving .. and symlinks,
 * and enforcing cross-platform (macOS, Windows, Linux) safety rules.
 */
/**
 * A name without a folder belongs to the user's Documents, never to wherever the app was started.
 * "Downloads/a.pdf" and other folders of the home directory stay under it.
 */
function baseForRelativePath(relative: string, homeDir: string): string {
  if (path.isAbsolute(relative)) return homeDir;
  const [first, ...rest] = relative.replace(/^\.[\\/]/, "").split(/[\\/]/);
  const documents = path.join(homeDir, "Documents");
  const inHome = rest.length > 0 && fs.existsSync(path.join(homeDir, first));
  return !inHome && fs.existsSync(documents) ? documents : homeDir;
}

export function validateSafeFilePath(
  rawPath: string,
  options?: PathGuardOptions,
): PathGuardResult {
  const trimmed = rawPath.trim();
  if (!trimmed) {
    return { ok: false, resolved: "", reason: "Empty filesystem path." };
  }

  if (trimmed.includes("\0")) {
    return { ok: false, resolved: trimmed, reason: "Blocked null byte in filesystem path." };
  }

  // Reject explicit parent-directory traversal segments before resolution
  if (/(^|[\\/])\.\.([\\/]|$)/.test(trimmed)) {
    return {
      ok: false,
      resolved: trimmed,
      reason: "Blocked path traversal segment ('..') in filesystem path.",
    };
  }

  const platform = options?.platform ?? process.platform;
  const homeDir = options?.homedir ?? os.homedir();
  const tmpDir = options?.tmpdir ?? os.tmpdir();

  // A Windows path checked on another OS. On Windows itself, links, junctions and short names
  // (PROGRA~1) must be resolved like anywhere else.
  const isSyntheticWin = process.platform !== "win32" && /^[a-zA-Z]:[\\/]/.test(trimmed);
  const expanded =
    trimmed === "~"
      ? homeDir
      : trimmed.startsWith("~/") || trimmed.startsWith("~\\")
        ? path.join(homeDir, trimmed.slice(2))
        : trimmed;

  const resolved = isSyntheticWin
    ? expanded.replace(/\//g, "\\")
    : path.resolve(baseForRelativePath(expanded, homeDir), expanded);

  const realPath =
    options?.skipRealpath || isSyntheticWin
      ? resolved
      : resolveRealPath(resolved);

  const homeLower = toPosixLower(options?.skipRealpath ? homeDir : resolveRealPath(homeDir));
  const tmpLower = toPosixLower(options?.skipRealpath ? tmpDir : resolveRealPath(tmpDir));
  const allowHomeRoot = Boolean(options?.allowHomeRoot);

  // On Windows "/etc/hosts" resolves to "C:\\etc\\hosts", so check the path as written too.
  if ((platform === "win32" || process.platform === "win32") && trimmed.startsWith("/")) {
    const rawErr = checkNormalizedPath(toPosixLower(trimmed), {
      allowHomeRoot,
      homeLower,
      tmpLower,
      platform: "linux",
      displayPath: trimmed,
    });
    if (rawErr) return { ok: false, resolved, realPath, reason: rawErr };
  }

  // Check both the logical resolved path AND the symlink-resolved real path
  const logicalErr = checkNormalizedPath(toPosixLower(resolved), {
    allowHomeRoot,
    homeLower,
    tmpLower,
    platform,
    displayPath: resolved,
  });
  if (logicalErr) {
    return { ok: false, resolved, realPath, reason: logicalErr };
  }

  if (realPath !== resolved) {
    const realErr = checkNormalizedPath(toPosixLower(realPath), {
      allowHomeRoot,
      homeLower,
      tmpLower,
      platform,
      displayPath: resolved + " -> " + realPath,
    });
    if (realErr) {
      return { ok: false, resolved, realPath, reason: realErr };
    }
  }

  return { ok: true, resolved, realPath };
}
