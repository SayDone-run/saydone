import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const MAC_CANDIDATES = [
  "/Applications/LibreOffice.app/Contents/MacOS/soffice",
  "/opt/homebrew/bin/soffice",
  "/usr/local/bin/soffice",
];

const WIN_CANDIDATES = [
  "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
  "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
];

const LINUX_CANDIDATES = [
  "/usr/bin/soffice",
  "/usr/bin/libreoffice",
  "/usr/local/bin/soffice",
  "/snap/bin/libreoffice",
];

/**
 * Detects a locally installed LibreOffice binary across Linux, macOS, and Windows.
 * Set SAYDONE_LIBREOFFICE_BIN="none" in tests to verify the no-LibreOffice fallback path.
 */
export function findLibreOfficeBinary(platform: NodeJS.Platform = process.platform): string | null {
  const envBin = process.env.SAYDONE_LIBREOFFICE_BIN?.trim();
  if (envBin) {
    if (envBin.toLowerCase() === "none") return null;
    if (fsSync.existsSync(envBin)) return envBin;
  }

  const candidates =
    platform === "darwin"
      ? MAC_CANDIDATES
      : platform === "win32"
        ? WIN_CANDIDATES
        : LINUX_CANDIDATES;

  for (const c of candidates) {
    try {
      if (fsSync.existsSync(c)) return c;
    } catch {
      // continue
    }
  }
  return null;
}

/**
 * Minimal LibreOffice registrymodifications.xcu that disables macro execution
 * inside the isolated headless user profile so untrusted files can never run macros.
 */
const SAFE_PROFILE_XCU = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">',
  '  <item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>',
  '  <item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>',
  "</oor:items>",
].join("\n");

export interface LibreOfficeConvertOptions {
  sourcePath: string;
  targetFormat: string; // e.g. "pdf", "docx", "xlsx", "odt", "rtf", "html", "pptx"
  destinationPath: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  platform?: NodeJS.Platform;
}

/**
 * Converts a document using locally installed LibreOffice in headless mode with:
 * - isolated temporary user profile
 * - macros disabled
 * - hard timeout
 * - immediate child-process kill on AbortSignal
 */
export async function convertWithLibreOffice(
  options: LibreOfficeConvertOptions,
): Promise<{ path: string; binary: string }> {
  const binary = findLibreOfficeBinary(options.platform);
  if (!binary) {
    throw new Error(
      "LibreOffice is not installed on this computer. Install free LibreOffice (libreoffice.org) to enable high-fidelity conversions for legacy Office (.doc/.xls/.ppt), OpenDocument (.odt/.ods/.odp), and Office-to-PDF.",
    );
  }

  if (options.signal?.aborted) {
    const err = new Error("Aborted");
    err.name = "AbortError";
    throw err;
  }

  const runId = crypto.randomBytes(6).toString("hex");
  const workDir = path.join(os.tmpdir(), "saydone-lo-" + runId);
  const profileDir = path.join(workDir, "profile");
  const outDir = path.join(workDir, "out");
  const timeoutMs = Math.max(5000, Math.min(180000, options.timeoutMs ?? 60000));

  try {
    await fs.mkdir(path.join(profileDir, "user"), { recursive: true, mode: 0o700 });
    await fs.mkdir(outDir, { recursive: true, mode: 0o700 });
    await fs.writeFile(
      path.join(profileDir, "user", "registrymodifications.xcu"),
      SAFE_PROFILE_XCU,
      "utf8",
    );

    const profileUrl =
      "file://" +
      (process.platform === "win32"
        ? "/" + profileDir.replace(/\\/g, "/")
        : profileDir);

    const args = [
      "-env:UserInstallation=" + profileUrl,
      "--headless",
      "--nologo",
      "--nodefault",
      "--nofirststartwizard",
      "--norestore",
      "--nolockcheck",
      "--convert-to",
      options.targetFormat,
      "--outdir",
      outDir,
      options.sourcePath,
    ];

    await new Promise<void>((resolve, reject) => {
      const child = spawn(binary, args, {
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          HOME: profileDir,
          SAL_USE_VCLPLUGIN: "svp",
        },
      });

      let stderr = "";
      let finished = false;

      const cleanup = () => {
        clearTimeout(timer);
        if (options.signal) {
          options.signal.removeEventListener("abort", onAbort);
        }
      };

      const killChild = () => {
        try {
          child.kill("SIGTERM");
          setTimeout(() => {
            try {
              child.kill("SIGKILL");
            } catch {
              // already dead
            }
          }, 1500).unref();
        } catch {
          // ignore
        }
      };

      const onAbort = () => {
        if (finished) return;
        finished = true;
        cleanup();
        killChild();
        const err = new Error("Aborted");
        err.name = "AbortError";
        reject(err);
      };

      if (options.signal) {
        options.signal.addEventListener("abort", onAbort, { once: true });
      }

      const timer = setTimeout(() => {
        if (finished) return;
        finished = true;
        cleanup();
        killChild();
        reject(new Error("LibreOffice conversion timed out after " + Math.round(timeoutMs / 1000) + "s."));
      }, timeoutMs);

      child.stderr.on("data", (d) => {
        stderr += d.toString();
      });

      child.on("error", (err) => {
        if (finished) return;
        finished = true;
        cleanup();
        reject(new Error("Failed to launch LibreOffice: " + err.message));
      });

      child.on("close", (code) => {
        if (finished) return;
        finished = true;
        cleanup();
        if (code === 0) {
          resolve();
        } else {
          reject(
            new Error(
              "LibreOffice exited with code " +
                String(code) +
                (stderr.trim() ? ": " + stderr.trim().slice(0, 300) : ""),
            ),
          );
        }
      });
    });

    const outFiles = await fs.readdir(outDir);
    if (outFiles.length === 0) {
      throw new Error("LibreOffice finished without producing an output file.");
    }

    const produced = path.join(outDir, outFiles[0]);
    await fs.mkdir(path.dirname(options.destinationPath), { recursive: true });
    try {
      await fs.rename(produced, options.destinationPath);
    } catch {
      await fs.copyFile(produced, options.destinationPath);
    }
    return { path: options.destinationPath, binary };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
