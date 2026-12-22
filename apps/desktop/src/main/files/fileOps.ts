import fsSync from "node:fs";
import { quotePowerShell } from "../os/shellQuote";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { GuardrailSettings } from "../../shared/types";
import type { CommandRunner } from "../os/engine";
import { DEFAULT_GUARDRAILS, type ConfirmEvaluation } from "../os/confirmGuard";
import { FileUndoManager, type UndoRecord } from "./backupUndo";
import { extractSearchableText, readDocument } from "./documentReaders";
import {
  createDocument,
  editDocument,
  type CreateDocumentPayload,
  type EditDocumentPayload,
} from "./documentWriters";
import { validateSafeFilePath } from "./pathGuard";
import {
  convertFile,
  FilePasswordVault,
  imagesToPdf,
  manipulatePdf,
  pdfToImages,
  redactPasswordFields,
  resizeAndCompress,
  runLocalOcr,
} from "./convert";

export const FILE_TOOLS = new Set([
  "fs_list",
  "fs_search",
  "fs_search_content",
  "fs_read_preview",
  "fs_read_document",
  "fs_create_document",
  "fs_edit_document",
  "fs_rename",
  "fs_copy",
  "fs_move",
  "fs_mkdir",
  "fs_open",
  "fs_organize",
  "fs_delete",
  "fs_undo",
  "fs_convert",
  "fs_images_to_pdf",
  "fs_pdf_to_images",
  "fs_pdf_ops",
  "fs_resize_compress",
  "fs_ocr",
]);

export const UNTRUSTED_FILE_OUTPUT_TOOLS = new Set([
  "doc_ask_whole",
  "fs_read_document",
  "fs_read_preview",
  "fs_search",
  "fs_search_content",
  "fs_ocr",
]);

const ORGANIZE_CATEGORIES: Record<string, string[]> = {
  Documents: [".pdf", ".doc", ".docx", ".txt", ".md", ".rtf", ".xls", ".xlsx", ".csv", ".ppt", ".pptx"],
  Images: [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".heic"],
  Audio: [".mp3", ".wav", ".m4a", ".flac", ".ogg"],
  Video: [".mp4", ".mov", ".mkv", ".webm"],
  Archives: [".zip", ".tar", ".gz", ".7z", ".rar", ".dmg", ".deb", ".AppImage"],
  Code: [".ts", ".tsx", ".js", ".jsx", ".py", ".go", ".rs", ".json", ".yml", ".yaml", ".sh"],
};

const EXECUTABLE_OPEN_EXTS = new Set([
  ".sh",
  ".bash",
  ".zsh",
  ".bat",
  ".cmd",
  ".ps1",
  ".exe",
  ".msi",
  ".app",
  ".command",
  ".vbs",
  ".com",
  ".scr",
]);

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error("Aborted");
    err.name = "AbortError";
    throw err;
  }
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.lstat(p);
    return true;
  } catch {
    return false;
  }
}

function detectExcelPreservationRisksSync(filePath: string): string[] {
  try {
    const buf = fsSync.readFileSync(filePath);
    if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) return [];
    const found: string[] = [];
    if (buf.includes("vbaProject.bin")) found.push("VBA macros (vbaProject.bin)");
    if (buf.includes("charts/chart")) found.push("embedded charts");
    if (buf.includes("comments1.xml") || buf.includes("threadedComments/")) found.push("comments");
    return found;
  } catch {
    return [];
  }
}

function pathExistsSync(p: string): boolean {
  try {
    fsSync.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function normalizeMoveItems(payload: Record<string, unknown>): Array<{ source: string; destination: string }> {
  if (Array.isArray(payload.items)) {
    return payload.items
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === "object"))
      .map((it) => ({
        source: String(it.source ?? it.from ?? "").trim(),
        destination: String(it.destination ?? it.to ?? "").trim(),
      }))
      .filter((it) => it.source && it.destination);
  }
  const source = String(payload.source ?? payload.from ?? payload.path ?? "").trim();
  const destination = String(payload.destination ?? payload.to ?? payload.newPath ?? "").trim();
  if (source && destination) {
    return [{ source, destination }];
  }
  return [];
}

function normalizeDeletePaths(payload: Record<string, unknown>): string[] {
  if (Array.isArray(payload.paths)) {
    return payload.paths.map((p) => String(p ?? "").trim()).filter(Boolean);
  }
  const single = String(payload.path ?? "").trim();
  return single ? [single] : [];
}

/**
 * Inspects a file tool call for hard-blocked paths (symlink-resolved) and
 * confirmation requirements (overwrites, bulk moves, deletes, executable opens).
 */
export function inspectFileToolRisk(
  toolRaw: string,
  payload: Record<string, unknown>,
  guardrails: GuardrailSettings = DEFAULT_GUARDRAILS,
): { evaluation: ConfirmEvaluation; confirmDetails?: Record<string, unknown> } | null {
  const tool = toolRaw.trim().toLowerCase();
  if (!FILE_TOOLS.has(tool)) return null;

  const isReadOnly =
    tool === "fs_list" ||
    tool === "fs_search" ||
    tool === "fs_search_content" ||
    tool === "fs_read_preview" ||
    tool === "fs_read_document" ||
    tool === "fs_open" ||
    tool === "fs_undo" ||
    tool === "fs_ocr";

  // Collect all candidate paths from the payload and validate every single one
  const pathsToValidate: string[] = [];
  if (typeof payload.path === "string" && payload.path.trim()) pathsToValidate.push(payload.path);
  if (typeof payload.source === "string" && payload.source.trim()) pathsToValidate.push(payload.source);
  if (typeof payload.destination === "string" && payload.destination.trim()) pathsToValidate.push(payload.destination);
  if (typeof payload.from === "string" && payload.from.trim()) pathsToValidate.push(payload.from);
  if (typeof payload.to === "string" && payload.to.trim()) pathsToValidate.push(payload.to);
  if (typeof payload.newPath === "string" && payload.newPath.trim()) pathsToValidate.push(payload.newPath);
  if (typeof payload.sourcePath === "string" && payload.sourcePath.trim()) pathsToValidate.push(payload.sourcePath);
  if (typeof payload.destinationPath === "string" && payload.destinationPath.trim()) pathsToValidate.push(payload.destinationPath);
  if (typeof payload.outputDir === "string" && payload.outputDir.trim()) pathsToValidate.push(payload.outputDir);
  if (typeof payload.basePath === "string" && payload.basePath.trim()) pathsToValidate.push(payload.basePath);
  if (typeof payload.extractAttachmentsDir === "string" && payload.extractAttachmentsDir.trim()) pathsToValidate.push(payload.extractAttachmentsDir);
  for (const arrKey of ["imagePaths", "sourcePaths"] as const) {
    if (Array.isArray(payload[arrKey])) {
      for (const p of payload[arrKey] as unknown[]) {
        if (typeof p === "string" && p.trim()) pathsToValidate.push(p);
      }
    }
  }
  if (Array.isArray(payload.folders)) {
    const base = typeof payload.basePath === "string" && payload.basePath.trim() ? payload.basePath.trim() : "";
    for (const f of payload.folders) {
      if (typeof f === "string" && f.trim()) {
        pathsToValidate.push(base ? path.join(base, f.trim()) : f.trim());
      }
    }
  }
  if (Array.isArray(payload.paths)) {
    for (const p of payload.paths) {
      if (typeof p === "string" && p.trim()) pathsToValidate.push(p);
    }
  }
  if (Array.isArray(payload.items)) {
    for (const it of payload.items) {
      if (it && typeof it === "object") {
        const rec = it as Record<string, unknown>;
        if (typeof rec.source === "string" && rec.source.trim()) pathsToValidate.push(rec.source);
        if (typeof rec.from === "string" && rec.from.trim()) pathsToValidate.push(rec.from);
        if (typeof rec.destination === "string" && rec.destination.trim()) pathsToValidate.push(rec.destination);
        if (typeof rec.to === "string" && rec.to.trim()) pathsToValidate.push(rec.to);
      }
    }
  }

  for (const raw of pathsToValidate) {
    const check = validateSafeFilePath(raw, { allowHomeRoot: isReadOnly });
    if (!check.ok) {
      return {
        evaluation: {
          requiresConfirm: true,
          hardBlocked: true,
          risk: "critical",
          category: "delete",
          reason: check.reason ?? "Blocked unsafe filesystem path.",
        },
      };
    }
  }

  // Delete always requires confirmation with exact paths
  if (tool === "fs_delete") {
    const targets = normalizeDeletePaths(payload).map((p) => validateSafeFilePath(p).resolved);
    return {
      evaluation: {
        requiresConfirm: guardrails.alwaysConfirmDelete,
        hardBlocked: false,
        risk: "high",
        category: "delete",
        reason: `Move to trash / delete ${targets.length} item(s): ${targets.join(", ")}`,
      },
      confirmDetails: { paths: targets },
    };
  }

  // Organize (bulk move) requires confirmation when not dryRun
  if (tool === "fs_organize" && !payload.dryRun) {
    const dir = validateSafeFilePath(String(payload.path ?? "")).resolved;
    const plannedMoves: string[] = [];
    try {
      const entries = fsSync.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || entry.name.startsWith(".")) continue;
        const ext = path.extname(entry.name).toLowerCase();
        const cat =
          Object.entries(ORGANIZE_CATEGORIES).find(([, exts]) => exts.includes(ext))?.[0] ?? "Other";
        plannedMoves.push(`${path.join(dir, entry.name)} -> ${path.join(dir, cat, entry.name)}`);
      }
    } catch {
      // let execution report missing directory
    }
    if (plannedMoves.length > 0) {
      return {
        evaluation: {
          requiresConfirm: true,
          hardBlocked: false,
          risk: "medium",
          category: "delete",
          reason: `Bulk move ${plannedMoves.length} file(s) inside ${dir} requires confirmation.`,
        },
        confirmDetails: {
          folder: dir,
          moveCount: plannedMoves.length,
          paths: plannedMoves.slice(0, 15),
        },
      };
    }
  }

  // Move: bulk move (>1 item) OR overwriting existing destination requires confirmation
  if (tool === "fs_move") {
    const items = normalizeMoveItems(payload).map((it) => {
      const src = validateSafeFilePath(it.source).resolved;
      let dst = validateSafeFilePath(it.destination).resolved;
      try {
        if (fsSync.statSync(dst).isDirectory()) {
          dst = path.join(dst, path.basename(src));
        }
      } catch {
        // destination does not exist yet
      }
      return { source: src, destination: dst };
    });
    const overwrites = items.filter((it) => pathExistsSync(it.destination)).map((it) => it.destination);
    if (items.length > 1 || overwrites.length > 0) {
      const reason =
        overwrites.length > 0
          ? `Moving will overwrite existing file(s): ${overwrites.join(", ")}`
          : `Bulk move of ${items.length} items requires confirmation.`;
      return {
        evaluation: {
          requiresConfirm: true,
          hardBlocked: false,
          risk: overwrites.length > 0 ? "high" : "medium",
          category: "delete",
          reason,
        },
        confirmDetails: {
          moves: items.map((it) => `${it.source} -> ${it.destination}`),
          ...(overwrites.length > 0 ? { willOverwrite: overwrites } : {}),
        },
      };
    }
  }

  // Rename / Copy: overwriting an existing destination requires confirmation
  if (tool === "fs_rename" || tool === "fs_copy") {
    const src = String(payload.source ?? payload.from ?? payload.path ?? "").trim();
    const dstRaw =
      tool === "fs_rename" && typeof payload.newName === "string" && payload.newName.trim() && src
        ? path.join(path.dirname(validateSafeFilePath(src).resolved), payload.newName.trim())
        : String(payload.destination ?? payload.to ?? payload.newPath ?? "").trim();

    if (dstRaw) {
      const dstCheck = validateSafeFilePath(dstRaw);
      if (!dstCheck.ok) {
        return {
          evaluation: {
            requiresConfirm: true,
            hardBlocked: true,
            risk: "critical",
            category: "delete",
            reason: dstCheck.reason ?? "Blocked unsafe destination path.",
          },
        };
      }
      if (pathExistsSync(dstCheck.resolved)) {
        return {
          evaluation: {
            requiresConfirm: true,
            hardBlocked: false,
            risk: "high",
            category: "delete",
            reason: `${tool === "fs_rename" ? "Renaming" : "Copying"} will overwrite existing file: ${dstCheck.resolved}`,
          },
          confirmDetails: {
            source: src ? validateSafeFilePath(src).resolved : src,
            willOverwrite: dstCheck.resolved,
          },
        };
      }
    }
  }

  // Create document: overwriting an existing file requires confirmation
  if (tool === "fs_create_document" && typeof payload.path === "string" && payload.path.trim()) {
    const resolved = validateSafeFilePath(payload.path).resolved;
    if (pathExistsSync(resolved)) {
      return {
        evaluation: {
          requiresConfirm: true,
          hardBlocked: false,
          risk: "high",
          category: "delete",
          reason: `Creating document will overwrite existing file: ${resolved}`,
        },
        confirmDetails: { willOverwrite: resolved },
      };
    }
  }

  // Edit Excel workbook: warn & confirm before saving if macros, charts, or comments would be dropped by ExcelJS
  if (tool === "fs_edit_document" && typeof payload.path === "string" && payload.path.trim()) {
    const resolved = validateSafeFilePath(payload.path).resolved;
    const ext = path.extname(resolved).toLowerCase();
    if ((ext === ".xlsx" || ext === ".xlsm" || ext === ".xltx") && pathExistsSync(resolved)) {
      const risks = detectExcelPreservationRisksSync(resolved);
      if (risks.length > 0) {
        return {
          evaluation: {
            requiresConfirm: true,
            hardBlocked: false,
            risk: "high",
            category: "delete",
            reason: "Editing " + path.basename(resolved) + " may drop " + risks.join(", ") + " on save. Approve to save anyway (backup kept for undo) or cancel to keep the original untouched.",
          },
          confirmDetails: redactPasswordFields({ path: resolved, mayLose: risks }),
        };
      }
    }
  }

  // Conversion, PDF ops, images-to-PDF, resize/compress: never overwrite an existing file without confirmation
  if (tool === "fs_convert" || tool === "fs_images_to_pdf" || tool === "fs_pdf_ops" || tool === "fs_resize_compress") {
    const dstRaw = String(payload.destination ?? payload.destinationPath ?? "").trim();
    if (dstRaw) {
      const dstResolved = validateSafeFilePath(dstRaw).resolved;
      if (pathExistsSync(dstResolved)) {
        return {
          evaluation: {
            requiresConfirm: true,
            hardBlocked: false,
            risk: "high",
            category: "delete",
            reason: "Operation will overwrite existing file: " + dstResolved,
          },
          confirmDetails: redactPasswordFields({ willOverwrite: dstResolved }),
        };
      }
    }
  }

  // Edit document: full overwrite requires confirmation (append/replace/set_cells keep backup & undo)
  if (tool === "fs_edit_document" && String(payload.mode ?? "").toLowerCase() === "overwrite") {
    const resolved = validateSafeFilePath(String(payload.path ?? "")).resolved;
    return {
      evaluation: {
        requiresConfirm: true,
        hardBlocked: false,
        risk: "high",
        category: "delete",
        reason: `Overwriting entire file requires confirmation: ${resolved}`,
      },
      confirmDetails: { willOverwrite: resolved },
    };
  }

  // Opening an executable/script requires confirmation
  if (tool === "fs_open" && typeof payload.path === "string" && payload.path.trim()) {
    const resolved = validateSafeFilePath(payload.path).resolved;
    const ext = path.extname(resolved).toLowerCase();
    if (EXECUTABLE_OPEN_EXTS.has(ext)) {
      return {
        evaluation: {
          requiresConfirm: true,
          hardBlocked: false,
          risk: "high",
          category: "shell_mutate",
          reason: `Opening executable/script file requires confirmation: ${resolved}`,
        },
        confirmDetails: { path: resolved },
      };
    }
  }

  return null;
}

/**
 * Moves a file or directory to the OS system trash where possible.
 * Falls back cleanly across Electron, Linux FreeDesktop Trash, macOS Finder, and Windows Recycle Bin.
 */
async function moveToSystemTrash(
  targetPath: string,
  platform: NodeJS.Platform,
  runCmd: CommandRunner,
): Promise<{ trashed: boolean; method: string }> {
  // 1. Try Electron shell.trashItem when running inside Electron main process
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const electron = require("electron") as { shell?: { trashItem?: (p: string) => Promise<void> } };
    if (electron?.shell?.trashItem) {
      await electron.shell.trashItem(targetPath);
      return { trashed: true, method: "electron-trash" };
    }
  } catch {
    // Not in Electron (e.g. Node / Vitest); use OS-native trash below
  }

  if (platform === "darwin") {
    const safe = targetPath.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    await runCmd("osascript", ["-e", `tell application "Finder" to delete POSIX file "${safe}"`]);
    return { trashed: true, method: "macos-finder-trash" };
  }

  if (platform === "win32") {
    const safe = quotePowerShell(targetPath);
    await runCmd("powershell.exe", [
      "-NoProfile",
      "-Command",
      `Add-Type -AssemblyName Microsoft.VisualBasic; if (Test-Path -LiteralPath ${safe} -PathType Container) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory(${safe}, 'OnlyErrorDialogs', 'SendToRecycleBin') } else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile(${safe}, 'OnlyErrorDialogs', 'SendToRecycleBin') }`,
    ]);
    return { trashed: true, method: "windows-recycle-bin" };
  }

  // Linux: try gio trash, then FreeDesktop Trash specification (~/.local/share/Trash)
  try {
    await runCmd("gio", ["trash", targetPath]);
    return { trashed: true, method: "linux-gio-trash" };
  } catch {
    // Manual FreeDesktop Trash fallback (works in headless Linux containers without gvfs/dbus)
    const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
    const trashFiles = path.join(xdgData, "Trash", "files");
    const trashInfo = path.join(xdgData, "Trash", "info");
    await fs.mkdir(trashFiles, { recursive: true });
    await fs.mkdir(trashInfo, { recursive: true });

    const baseName = path.basename(targetPath);
    let destName = baseName;
    let counter = 1;
    while (await pathExists(path.join(trashFiles, destName))) {
      const ext = path.extname(baseName);
      const stem = ext ? baseName.slice(0, -ext.length) : baseName;
      destName = `${stem}.${counter++}${ext}`;
    }

    const destFile = path.join(trashFiles, destName);
    const infoFile = path.join(trashInfo, `${destName}.trashinfo`);
    const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "");
    await fs.writeFile(
      infoFile,
      `[Trash Info]\nPath=${encodeURI(targetPath)}\nDeletionDate=${nowIso}\n`,
      "utf8",
    );
    try {
      await fs.rename(targetPath, destFile);
    } catch {
      // Cross-device rename fallback
      await fs.cp(targetPath, destFile, { recursive: true });
      await fs.rm(targetPath, { recursive: true, force: true });
    }
    return { trashed: true, method: "linux-freedesktop-trash" };
  }
}

export class FileOpsEngine {
  public readonly undoManager: FileUndoManager;
  public readonly passwordVault: FilePasswordVault = new FilePasswordVault();
  private readonly platform: NodeJS.Platform;
  private readonly runCmd: CommandRunner;

  constructor(options: {
    platform: NodeJS.Platform;
    runCmd: CommandRunner;
    backupRoot?: string;
  }) {
    this.platform = options.platform;
    this.runCmd = options.runCmd;
    this.undoManager = new FileUndoManager(options.backupRoot);
  }

  public async execute(
    toolRaw: string,
    payload: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<unknown> {
    checkAborted(signal);
    const tool = toolRaw.trim().toLowerCase();

    if (tool === "fs_list") {
      const check = validateSafeFilePath(String(payload.path ?? "."), { allowHomeRoot: true });
      if (!check.ok) throw new Error(check.reason);
      const entries = await fs.readdir(check.resolved, { withFileTypes: true });
      const results: Array<{ name: string; kind: string; size?: number }> = [];
      for (const entry of entries.slice(0, 150)) {
        checkAborted(signal);
        const full = path.join(check.resolved, entry.name);
        if (!validateSafeFilePath(full, { allowHomeRoot: true }).ok) {
          continue; // Never expose blocked sensitive files/folders
        }
        let size: number | undefined;
        if (entry.isFile()) {
          size = (await fs.stat(full).catch(() => null))?.size;
        }
        results.push({
          name: entry.name,
          kind: entry.isDirectory() ? "directory" : "file",
          ...(size !== undefined ? { size } : {}),
        });
      }
      return { path: check.resolved, entries: results };
    }

    if (tool === "fs_read_document" || tool === "fs_read_preview") {
      const check = validateSafeFilePath(String(payload.path ?? ""), { allowHomeRoot: true });
      if (!check.ok) throw new Error(check.reason);
      const pw = this.passwordVault.consumePassword(
        check.resolved,
        typeof payload.password === "string" ? payload.password : undefined,
      );
      const extDirRaw = typeof payload.extractAttachmentsDir === "string" ? payload.extractAttachmentsDir.trim() : "";
      const extDir = extDirRaw ? validateSafeFilePath(extDirRaw, { allowHomeRoot: false }).resolved : undefined;
      const res = await readDocument(check.resolved, {
        offset: typeof payload.offset === "number" ? payload.offset : undefined,
        maxChars:
          typeof payload.maxChars === "number"
            ? payload.maxChars
            : tool === "fs_read_preview"
              ? 4000
              : undefined,
        sheet: typeof payload.sheet === "string" ? payload.sheet : undefined,
        startPage: typeof payload.startPage === "number" ? payload.startPage : undefined,
        endPage: typeof payload.endPage === "number" ? payload.endPage : undefined,
        password: pw,
        languages: typeof payload.languages === "string" || Array.isArray(payload.languages) ? (payload.languages as string | string[]) : undefined,
        extractAttachmentsDir: extDir,
        signal,
      });
      if (tool === "fs_read_preview") {
        return { ...res, preview: res.content, truncated: res.hasMore };
      }
      return res;
    }

    if (tool === "fs_search" || tool === "fs_search_content") {
      const check = validateSafeFilePath(String(payload.path ?? "."), { allowHomeRoot: true });
      if (!check.ok) throw new Error(check.reason);
      const query = String(payload.query ?? "").trim().toLowerCase();
      if (!query) throw new Error("Missing search query.");
      const includeContent =
        tool === "fs_search_content" || Boolean(payload.includeContent);
      const maxResults = Math.min(50, Math.max(1, Number(payload.limit ?? 25)));
      const matches: string[] = [];
      const contentMatches: Array<{ path: string; format: string; snippet: string }> = [];
      let scannedFiles = 0;
      const MAX_CONTENT_SCAN_FILES = 200;

      const walk = async (dir: string, depth: number): Promise<void> => {
        checkAborted(signal);
        if (depth > 5) return;
        if (matches.length >= maxResults && (!includeContent || contentMatches.length >= maxResults)) return;

        const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
          checkAborted(signal);
          if (entry.name === "node_modules" || entry.name === ".git") continue;
          const full = path.join(dir, entry.name);
          const itemCheck = validateSafeFilePath(full, { allowHomeRoot: true });
          if (!itemCheck.ok) continue;

          if (entry.name.toLowerCase().includes(query) && matches.length < maxResults) {
            matches.push(full);
          }

          if (entry.isDirectory()) {
            await walk(full, depth + 1);
          } else if (
            includeContent &&
            entry.isFile() &&
            scannedFiles < MAX_CONTENT_SCAN_FILES &&
            contentMatches.length < maxResults
          ) {
            scannedFiles++;
            const extracted = await extractSearchableText(full);
            if (extracted) {
              const lower = extracted.text.toLowerCase();
              const idx = lower.indexOf(query);
              if (idx >= 0) {
                const start = Math.max(0, idx - 80);
                const end = Math.min(extracted.text.length, idx + query.length + 140);
                const snippet = extracted.text.slice(start, end).replace(/\s+/g, " ").trim();
                contentMatches.push({ path: full, format: extracted.format, snippet });
              }
            }
          }
        }
      };

      await walk(check.resolved, 0);
      return {
        root: check.resolved,
        query,
        matches,
        ...(includeContent ? { contentMatches, scannedFiles } : {}),
      };
    }

    if (tool === "fs_create_document") {
      const check = validateSafeFilePath(String(payload.path ?? ""), { allowHomeRoot: false });
      if (!check.ok) throw new Error(check.reason);

      const existed = await pathExists(check.resolved);
      const backupPath = existed
        ? await this.undoManager.createBackupCopy(check.resolved)
        : undefined;

      const res = await createDocument(check.resolved, payload as unknown as CreateDocumentPayload);
      const undoEntry = this.undoManager.record(
        "fs_create_document",
        existed ? `Overwrote ${check.resolved}` : `Created ${check.resolved}`,
        existed && backupPath
          ? [{ kind: "modified", targetPath: check.resolved, backupPath }]
          : [{ kind: "created", targetPath: check.resolved }],
      );
      return { ...res, undoId: undoEntry.id };
    }

    if (tool === "fs_edit_document") {
      const check = validateSafeFilePath(String(payload.path ?? ""), { allowHomeRoot: false });
      if (!check.ok) throw new Error(check.reason);
      if (!(await pathExists(check.resolved))) {
        throw new Error(`File does not exist: ${check.resolved}`);
      }

      const backupPath = await this.undoManager.createBackupCopy(check.resolved);
      const res = await editDocument(check.resolved, payload as unknown as EditDocumentPayload);
      const undoEntry = backupPath
        ? this.undoManager.record(
            "fs_edit_document",
            `Edited ${check.resolved} (${String(payload.mode ?? "")})`,
            [{ kind: "modified", targetPath: check.resolved, backupPath }],
          )
        : null;
      return { ...res, ...(undoEntry ? { undoId: undoEntry.id } : {}) };
    }

    if (tool === "fs_rename") {
      const srcCheck = validateSafeFilePath(String(payload.source ?? payload.path ?? ""), {
        allowHomeRoot: false,
      });
      if (!srcCheck.ok) throw new Error(srcCheck.reason);

      const dstRaw =
        typeof payload.newName === "string" && payload.newName.trim()
          ? path.join(path.dirname(srcCheck.resolved), payload.newName.trim())
          : String(payload.destination ?? payload.newPath ?? "").trim();
      const dstCheck = validateSafeFilePath(dstRaw, { allowHomeRoot: false });
      if (!dstCheck.ok) throw new Error(dstCheck.reason);

      const overwrittenBackupPath = (await pathExists(dstCheck.resolved))
        ? await this.undoManager.createBackupCopy(dstCheck.resolved)
        : undefined;

      await fs.mkdir(path.dirname(dstCheck.resolved), { recursive: true });
      await fs.rename(srcCheck.resolved, dstCheck.resolved);

      const undoEntry = this.undoManager.record(
        "fs_rename",
        `Renamed ${srcCheck.resolved} -> ${dstCheck.resolved}`,
        [{ kind: "moved", fromPath: srcCheck.resolved, toPath: dstCheck.resolved, overwrittenBackupPath }],
      );
      return { renamed: true, from: srcCheck.resolved, to: dstCheck.resolved, undoId: undoEntry.id };
    }

    if (tool === "fs_copy") {
      const srcCheck = validateSafeFilePath(String(payload.source ?? payload.from ?? ""), {
        allowHomeRoot: false,
      });
      if (!srcCheck.ok) throw new Error(srcCheck.reason);
      const dstCheck = validateSafeFilePath(String(payload.destination ?? payload.to ?? ""), {
        allowHomeRoot: false,
      });
      if (!dstCheck.ok) throw new Error(dstCheck.reason);

      const stat = await fs.stat(srcCheck.resolved);
      const existed = await pathExists(dstCheck.resolved);
      const backupPath = existed
        ? await this.undoManager.createBackupCopy(dstCheck.resolved)
        : undefined;

      await fs.mkdir(path.dirname(dstCheck.resolved), { recursive: true });
      if (stat.isDirectory()) {
        await fs.cp(srcCheck.resolved, dstCheck.resolved, { recursive: true });
      } else {
        await fs.copyFile(srcCheck.resolved, dstCheck.resolved);
      }

      const undoEntry = this.undoManager.record(
        "fs_copy",
        `Copied ${srcCheck.resolved} -> ${dstCheck.resolved}`,
        existed && backupPath
          ? [{ kind: "modified", targetPath: dstCheck.resolved, backupPath }]
          : [{ kind: "created", targetPath: dstCheck.resolved }],
      );
      return { copied: true, from: srcCheck.resolved, to: dstCheck.resolved, undoId: undoEntry.id };
    }

    if (tool === "fs_move") {
      const items = normalizeMoveItems(payload);
      if (items.length === 0) throw new Error("Missing source and destination for fs_move.");

      const moved: Array<{ from: string; to: string }> = [];
      const records: UndoRecord[] = [];

      for (const item of items) {
        checkAborted(signal);
        const srcCheck = validateSafeFilePath(item.source, { allowHomeRoot: false });
        if (!srcCheck.ok) throw new Error(srcCheck.reason);

        let dstPath = item.destination;
        const rawDstCheck = validateSafeFilePath(dstPath, { allowHomeRoot: false });
        if (!rawDstCheck.ok) throw new Error(rawDstCheck.reason);
        dstPath = rawDstCheck.resolved;

        // If destination is an existing directory, move into it preserving basename
        const dstStat = await fs.stat(dstPath).catch(() => null);
        if (dstStat?.isDirectory()) {
          dstPath = path.join(dstPath, path.basename(srcCheck.resolved));
          const nestedCheck = validateSafeFilePath(dstPath, { allowHomeRoot: false });
          if (!nestedCheck.ok) throw new Error(nestedCheck.reason);
          dstPath = nestedCheck.resolved;
        }

        const overwrittenBackupPath = (await pathExists(dstPath))
          ? await this.undoManager.createBackupCopy(dstPath)
          : undefined;

        await fs.mkdir(path.dirname(dstPath), { recursive: true });
        try {
          await fs.rename(srcCheck.resolved, dstPath);
        } catch {
          await fs.cp(srcCheck.resolved, dstPath, { recursive: true });
          await fs.rm(srcCheck.resolved, { recursive: true, force: true });
        }

        moved.push({ from: srcCheck.resolved, to: dstPath });
        records.push({
          kind: "moved",
          fromPath: srcCheck.resolved,
          toPath: dstPath,
          overwrittenBackupPath,
        });
      }

      const undoEntry = this.undoManager.record(
        "fs_move",
        `Moved ${moved.length} item(s)`,
        records,
      );
      return { movedCount: moved.length, moved, undoId: undoEntry.id };
    }

    if (tool === "fs_mkdir") {
      const rawTargets: string[] = [];
      const basePathRaw = typeof payload.basePath === "string" && payload.basePath.trim() ? payload.basePath.trim() : "";
      if (Array.isArray(payload.folders) && payload.folders.length > 0) {
        const baseResolved = basePathRaw ? validateSafeFilePath(basePathRaw, { allowHomeRoot: false }) : null;
        if (baseResolved && !baseResolved.ok) throw new Error(baseResolved.reason);
        for (const f of payload.folders) {
          if (typeof f === "string" && f.trim()) {
            rawTargets.push(baseResolved ? path.join(baseResolved.resolved, f.trim()) : f.trim());
          }
        }
      } else if (Array.isArray(payload.paths) && payload.paths.length > 0) {
        for (const p of payload.paths) {
          if (typeof p === "string" && p.trim()) rawTargets.push(p.trim());
        }
      } else if (typeof payload.path === "string" && payload.path.trim()) {
        rawTargets.push(payload.path.trim());
      }
      if (rawTargets.length === 0) throw new Error("Missing path, paths, or folders for fs_mkdir.");

      const createdPaths: string[] = [];
      const existingPaths: string[] = [];
      const records: UndoRecord[] = [];

      for (const raw of rawTargets) {
        checkAborted(signal);
        const check = validateSafeFilePath(raw, { allowHomeRoot: false });
        if (!check.ok) throw new Error(check.reason);
        const existed = await pathExists(check.resolved);
        await fs.mkdir(check.resolved, { recursive: true });
        if (existed) {
          existingPaths.push(check.resolved);
        } else {
          createdPaths.push(check.resolved);
          records.push({ kind: "mkdir", targetPath: check.resolved });
        }
      }

      const undoEntry =
        records.length > 0
          ? this.undoManager.record("fs_mkdir", "Created " + createdPaths.length + " folder(s)", records)
          : null;
      return {
        created: createdPaths.length > 0,
        alreadyExisted: createdPaths.length === 0,
        path: createdPaths[0] ?? existingPaths[0],
        createdPaths,
        existingPaths,
        ...(undoEntry ? { undoId: undoEntry.id } : {}),
      };
    }

    if (tool === "fs_open") {
      const check = validateSafeFilePath(String(payload.path ?? ""), { allowHomeRoot: true });
      if (!check.ok) throw new Error(check.reason);
      if (!(await pathExists(check.resolved))) {
        throw new Error(`File or folder does not exist: ${check.resolved}`);
      }

      // On Linux shell.openPath can freeze the whole app until the opened program is closed.
      if (this.platform === "linux") {
        await this.runCmd("xdg-open", [check.resolved]);
        return { opened: true, path: check.resolved, backend: "linux-xdg-open" };
      }

      // Prefer Electron shell.openPath when running inside Electron
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const electron = require("electron") as { shell?: { openPath?: (p: string) => Promise<string> } };
        if (electron?.shell?.openPath) {
          const errStr = await electron.shell.openPath(check.resolved);
          if (errStr) throw new Error(errStr);
          return { opened: true, path: check.resolved, backend: "electron-openPath" };
        }
      } catch (err) {
        if (err instanceof Error && !/Cannot find module/i.test(err.message)) {
          // If require('electron') succeeded but openPath returned an error, fall through or rethrow
        }
      }

      if (this.platform === "darwin") {
        await this.runCmd("open", [check.resolved]);
        return { opened: true, path: check.resolved, backend: "macos-open" };
      }
      if (this.platform === "win32") {
        await this.runCmd("cmd.exe", ["/c", "start", "", check.resolved]);
        return { opened: true, path: check.resolved, backend: "windows-start" };
      }
      await this.runCmd("xdg-open", [check.resolved]);
      return { opened: true, path: check.resolved, backend: "linux-xdg-open" };
    }

    if (tool === "fs_organize") {
      const check = validateSafeFilePath(String(payload.path ?? ""), { allowHomeRoot: false });
      if (!check.ok) throw new Error(check.reason);
      const dryRun = Boolean(payload.dryRun);
      const entries = await fs.readdir(check.resolved, { withFileTypes: true });
      const moved: Array<{ file: string; category: string; from: string; to: string }> = [];
      const records: UndoRecord[] = [];

      for (const entry of entries) {
        checkAborted(signal);
        if (!entry.isFile() || entry.name.startsWith(".")) continue;
        const fromPath = path.join(check.resolved, entry.name);
        if (!validateSafeFilePath(fromPath, { allowHomeRoot: false }).ok) continue;

        const ext = path.extname(entry.name).toLowerCase();
        const category =
          Object.entries(ORGANIZE_CATEGORIES).find(([, exts]) => exts.includes(ext))?.[0] ?? "Other";
        const destDir = path.join(check.resolved, category);
        const destPath = path.join(destDir, entry.name);

        if (!dryRun) {
          const overwrittenBackupPath = (await pathExists(destPath))
            ? await this.undoManager.createBackupCopy(destPath)
            : undefined;
          await fs.mkdir(destDir, { recursive: true });
          await fs.rename(fromPath, destPath);
          records.push({ kind: "moved", fromPath, toPath: destPath, overwrittenBackupPath });
        }
        moved.push({ file: entry.name, category, from: fromPath, to: destPath });
      }

      const undoEntry =
        !dryRun && records.length > 0
          ? this.undoManager.record("fs_organize", `Organized ${moved.length} file(s) in ${check.resolved}`, records)
          : null;

      return {
        path: check.resolved,
        dryRun,
        movedCount: moved.length,
        moved,
        ...(undoEntry ? { undoId: undoEntry.id } : {}),
      };
    }

    if (tool === "fs_delete") {
      const rawPaths = normalizeDeletePaths(payload);
      if (rawPaths.length === 0) throw new Error("Missing path for fs_delete.");

      const deleted: Array<{ path: string; trashed: boolean; method: string }> = [];
      const records: UndoRecord[] = [];

      for (const raw of rawPaths) {
        checkAborted(signal);
        const check = validateSafeFilePath(raw, { allowHomeRoot: false });
        if (!check.ok) throw new Error(check.reason);
        if (!(await pathExists(check.resolved))) {
          throw new Error(`Path does not exist: ${check.resolved}`);
        }

        const backupPath = await this.undoManager.createBackupCopy(check.resolved);
        const trashRes = await moveToSystemTrash(check.resolved, this.platform, this.runCmd);
        deleted.push({ path: check.resolved, ...trashRes });
        records.push({ kind: "trashed", originalPath: check.resolved, backupPath });
      }

      const undoEntry = this.undoManager.record(
        "fs_delete",
        `Moved ${deleted.length} item(s) to trash`,
        records,
      );
      return { deletedCount: deleted.length, deleted, undoId: undoEntry.id };
    }

    if (tool === "fs_convert") {
      const srcCheck = validateSafeFilePath(String(payload.source ?? payload.sourcePath ?? payload.path ?? ""), { allowHomeRoot: false });
      if (!srcCheck.ok) throw new Error(srcCheck.reason);
      const dstCheck = validateSafeFilePath(String(payload.destination ?? payload.destinationPath ?? ""), { allowHomeRoot: false });
      if (!dstCheck.ok) throw new Error(dstCheck.reason);

      const existed = await pathExists(dstCheck.resolved);
      const backupPath = existed ? await this.undoManager.createBackupCopy(dstCheck.resolved) : undefined;
      const pw = this.passwordVault.consumePassword(
        srcCheck.resolved,
        typeof payload.password === "string" ? payload.password : undefined,
      );

      const res = await convertFile({
        sourcePath: srcCheck.resolved,
        destinationPath: dstCheck.resolved,
        sheet: typeof payload.sheet === "string" ? payload.sheet : undefined,
        quality: typeof payload.quality === "number" ? payload.quality : undefined,
        password: pw,
        signal,
        platform: this.platform,
      });

      const undoEntry = this.undoManager.record(
        "fs_convert",
        "Converted " + srcCheck.resolved + " -> " + dstCheck.resolved,
        existed && backupPath
          ? [{ kind: "modified", targetPath: dstCheck.resolved, backupPath }]
          : [{ kind: "created", targetPath: dstCheck.resolved }],
      );
      return { ...res, undoId: undoEntry.id };
    }

    if (tool === "fs_images_to_pdf") {
      const rawImgs = Array.isArray(payload.imagePaths)
        ? payload.imagePaths
        : Array.isArray(payload.paths)
          ? payload.paths
          : [];
      const resolvedImgs = rawImgs.map((p) => {
        const c = validateSafeFilePath(String(p ?? ""), { allowHomeRoot: false });
        if (!c.ok) throw new Error(c.reason);
        return c.resolved;
      });
      const dstCheck = validateSafeFilePath(String(payload.destination ?? payload.destinationPath ?? ""), { allowHomeRoot: false });
      if (!dstCheck.ok) throw new Error(dstCheck.reason);

      const existed = await pathExists(dstCheck.resolved);
      const backupPath = existed ? await this.undoManager.createBackupCopy(dstCheck.resolved) : undefined;
      const res = await imagesToPdf({
        imagePaths: resolvedImgs,
        destinationPath: dstCheck.resolved,
        pageSize: typeof payload.pageSize === "string" ? (payload.pageSize as "A4" | "Letter" | "Legal" | "Fit") : undefined,
        orientation: typeof payload.orientation === "string" ? (payload.orientation as "portrait" | "landscape" | "auto") : undefined,
        marginPt: typeof payload.marginPt === "number" ? payload.marginPt : undefined,
        signal,
      });

      const undoEntry = this.undoManager.record(
        "fs_images_to_pdf",
        "Created PDF from " + resolvedImgs.length + " image(s)",
        existed && backupPath
          ? [{ kind: "modified", targetPath: dstCheck.resolved, backupPath }]
          : [{ kind: "created", targetPath: dstCheck.resolved }],
      );
      return { ...res, undoId: undoEntry.id };
    }

    if (tool === "fs_pdf_to_images") {
      const srcCheck = validateSafeFilePath(String(payload.source ?? payload.sourcePath ?? payload.path ?? ""), { allowHomeRoot: false });
      if (!srcCheck.ok) throw new Error(srcCheck.reason);
      const outDirCheck = validateSafeFilePath(String(payload.outputDir ?? payload.destination ?? ""), { allowHomeRoot: false });
      if (!outDirCheck.ok) throw new Error(outDirCheck.reason);
      const pw = this.passwordVault.consumePassword(
        srcCheck.resolved,
        typeof payload.password === "string" ? payload.password : undefined,
      );
      const res = await pdfToImages({
        sourcePath: srcCheck.resolved,
        outputDir: outDirCheck.resolved,
        format: typeof payload.format === "string" ? (payload.format as "png" | "jpg" | "webp") : "png",
        scale: typeof payload.scale === "number" ? payload.scale : undefined,
        startPage: typeof payload.startPage === "number" ? payload.startPage : undefined,
        endPage: typeof payload.endPage === "number" ? payload.endPage : undefined,
        password: pw,
        signal,
      });
      const undoEntry = this.undoManager.record(
        "fs_pdf_to_images",
        "Rendered " + res.files.length + " PDF page(s) to images",
        res.files.map((f) => ({ kind: "created", targetPath: f })),
      );
      return { ...res, undoId: undoEntry.id };
    }

    if (tool === "fs_pdf_ops") {
      const operation = String(payload.operation ?? "").toLowerCase() as "merge" | "split" | "rotate" | "reorder";
      const srcPath = typeof payload.source === "string" || typeof payload.sourcePath === "string" || typeof payload.path === "string"
        ? validateSafeFilePath(String(payload.source ?? payload.sourcePath ?? payload.path ?? ""), { allowHomeRoot: false })
        : null;
      if (srcPath && !srcPath.ok) throw new Error(srcPath.reason);

      const srcPaths = Array.isArray(payload.sourcePaths)
        ? payload.sourcePaths.map((p) => {
            const c = validateSafeFilePath(String(p ?? ""), { allowHomeRoot: false });
            if (!c.ok) throw new Error(c.reason);
            return c.resolved;
          })
        : undefined;

      const dstCheck = typeof payload.destination === "string" || typeof payload.destinationPath === "string"
        ? validateSafeFilePath(String(payload.destination ?? payload.destinationPath ?? ""), { allowHomeRoot: false })
        : null;
      if (dstCheck && !dstCheck.ok) throw new Error(dstCheck.reason);

      const outDirCheck = typeof payload.outputDir === "string" && payload.outputDir.trim()
        ? validateSafeFilePath(payload.outputDir, { allowHomeRoot: false })
        : null;
      if (outDirCheck && !outDirCheck.ok) throw new Error(outDirCheck.reason);

      const existed = dstCheck ? await pathExists(dstCheck.resolved) : false;
      const backupPath = existed && dstCheck ? await this.undoManager.createBackupCopy(dstCheck.resolved) : undefined;

      const res = await manipulatePdf({
        operation,
        sourcePath: srcPath?.resolved,
        sourcePaths: srcPaths,
        destinationPath: dstCheck?.resolved,
        outputDir: outDirCheck?.resolved,
        ranges: typeof payload.ranges === "string" ? payload.ranges : undefined,
        pagesPerFile: typeof payload.pagesPerFile === "number" ? payload.pagesPerFile : undefined,
        angle: typeof payload.angle === "number" ? payload.angle : undefined,
        pages: Array.isArray(payload.pages) ? (payload.pages as number[]) : undefined,
        order: Array.isArray(payload.order) ? (payload.order as number[]) : undefined,
        signal,
      });

      const undoEntry = this.undoManager.record(
        "fs_pdf_ops",
        "PDF " + operation + " -> " + res.outputs.length + " file(s)",
        existed && backupPath && dstCheck
          ? [{ kind: "modified", targetPath: dstCheck.resolved, backupPath }]
          : res.outputs.map((f) => ({ kind: "created", targetPath: f })),
      );
      return { ...res, undoId: undoEntry.id };
    }

    if (tool === "fs_resize_compress") {
      const srcCheck = validateSafeFilePath(String(payload.source ?? payload.sourcePath ?? payload.path ?? ""), { allowHomeRoot: false });
      if (!srcCheck.ok) throw new Error(srcCheck.reason);
      const dstCheck = validateSafeFilePath(String(payload.destination ?? payload.destinationPath ?? ""), { allowHomeRoot: false });
      if (!dstCheck.ok) throw new Error(dstCheck.reason);

      const existed = await pathExists(dstCheck.resolved);
      const backupPath = existed ? await this.undoManager.createBackupCopy(dstCheck.resolved) : undefined;
      const res = await resizeAndCompress({
        sourcePath: srcCheck.resolved,
        destinationPath: dstCheck.resolved,
        width: typeof payload.width === "number" ? payload.width : undefined,
        height: typeof payload.height === "number" ? payload.height : undefined,
        scale: typeof payload.scale === "number" ? payload.scale : undefined,
        quality: typeof payload.quality === "number" ? payload.quality : undefined,
        maxSizeMb: typeof payload.maxSizeMb === "number" ? payload.maxSizeMb : undefined,
        maxSizeBytes: typeof payload.maxSizeBytes === "number" ? payload.maxSizeBytes : undefined,
        signal,
      });

      const undoEntry = this.undoManager.record(
        "fs_resize_compress",
        "Resized/compressed " + srcCheck.resolved + " -> " + dstCheck.resolved,
        existed && backupPath
          ? [{ kind: "modified", targetPath: dstCheck.resolved, backupPath }]
          : [{ kind: "created", targetPath: dstCheck.resolved }],
      );
      return { ...res, undoId: undoEntry.id };
    }

    if (tool === "fs_ocr") {
      const srcCheck = validateSafeFilePath(String(payload.path ?? payload.source ?? payload.sourcePath ?? ""), { allowHomeRoot: true });
      if (!srcCheck.ok) throw new Error(srcCheck.reason);
      const pw = this.passwordVault.consumePassword(
        srcCheck.resolved,
        typeof payload.password === "string" ? payload.password : undefined,
      );
      return runLocalOcr({
        sourcePath: srcCheck.resolved,
        languages:
          typeof payload.languages === "string" || Array.isArray(payload.languages)
            ? (payload.languages as string | string[])
            : undefined,
        startPage: typeof payload.startPage === "number" ? payload.startPage : undefined,
        endPage: typeof payload.endPage === "number" ? payload.endPage : undefined,
        password: pw,
        cacheDir: typeof payload.cacheDir === "string" ? payload.cacheDir : undefined,
        signal,
      });
    }

    if (tool === "fs_undo") {
      const id = typeof payload.undoId === "string" && payload.undoId.trim() ? payload.undoId.trim() : undefined;
      return this.undoManager.undo(id);
    }

    throw new Error(`Unsupported file tool: ${tool}`);
  }
}
