import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export type UndoRecord =
  | { kind: "modified"; targetPath: string; backupPath: string }
  | { kind: "created"; targetPath: string }
  | { kind: "moved"; fromPath: string; toPath: string; overwrittenBackupPath?: string }
  | { kind: "trashed"; originalPath: string; backupPath?: string }
  | { kind: "mkdir"; targetPath: string };

export interface UndoEntry {
  id: string;
  createdAt: number;
  tool: string;
  description: string;
  records: UndoRecord[];
}

export interface UndoResult {
  undone: boolean;
  entryId: string;
  tool: string;
  description: string;
  restored: string[];
  warnings: string[];
}

const MAX_BACKUP_FILE_BYTES = 25 * 1024 * 1024; // 25 MB safety cap for automatic backups
const MAX_HISTORY_ENTRIES = 50;

export class FileUndoManager {
  private readonly backupRoot: string;
  private readonly history: UndoEntry[] = [];

  constructor(backupRoot?: string) {
    this.backupRoot =
      backupRoot ?? path.join(os.tmpdir(), "saydone-file-backups");
  }

  public async createBackupCopy(sourcePath: string): Promise<string | undefined> {
    try {
      const stat = await fs.stat(sourcePath);
      if (!stat.isFile() || stat.size > MAX_BACKUP_FILE_BYTES) {
        return undefined;
      }
      await fs.mkdir(this.backupRoot, { recursive: true, mode: 0o700 });
      const id = crypto.randomBytes(8).toString("hex");
      const safeName = path.basename(sourcePath).replace(/[^a-zA-Z0-9._-]/g, "_");
      const backupPath = path.join(this.backupRoot, `${Date.now()}-${id}-${safeName}`);
      await fs.copyFile(sourcePath, backupPath);
      return backupPath;
    } catch {
      return undefined;
    }
  }

  public record(tool: string, description: string, records: UndoRecord[]): UndoEntry {
    const entry: UndoEntry = {
      id: `undo-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
      createdAt: Date.now(),
      tool,
      description,
      records,
    };
    this.history.push(entry);
    if (this.history.length > MAX_HISTORY_ENTRIES) {
      this.history.shift();
    }
    return entry;
  }

  public listHistory(): Array<Pick<UndoEntry, "id" | "createdAt" | "tool" | "description">> {
    return this.history
      .slice()
      .reverse()
      .map(({ id, createdAt, tool, description }) => ({
        id,
        createdAt,
        tool,
        description,
      }));
  }

  public async undo(entryId?: string): Promise<UndoResult> {
    if (this.history.length === 0) {
      throw new Error("Nothing to undo: no recent file changes recorded in this session.");
    }

    const idx = entryId
      ? this.history.findIndex((e) => e.id === entryId)
      : this.history.length - 1;

    if (idx < 0) {
      throw new Error(`Undo entry not found: ${entryId}`);
    }

    const [entry] = this.history.splice(idx, 1);
    const restored: string[] = [];
    const warnings: string[] = [];

    // Reverse order so multi-step operations unwind cleanly
    for (const rec of entry.records.slice().reverse()) {
      try {
        if (rec.kind === "modified") {
          await fs.mkdir(path.dirname(rec.targetPath), { recursive: true });
          await fs.copyFile(rec.backupPath, rec.targetPath);
          restored.push(`Restored ${rec.targetPath}`);
        } else if (rec.kind === "created") {
          await fs.rm(rec.targetPath, { force: true });
          restored.push(`Removed created file ${rec.targetPath}`);
        } else if (rec.kind === "mkdir") {
          await fs.rmdir(rec.targetPath);
          restored.push(`Removed empty folder ${rec.targetPath}`);
        } else if (rec.kind === "moved") {
          await fs.mkdir(path.dirname(rec.fromPath), { recursive: true });
          await fs.rename(rec.toPath, rec.fromPath);
          restored.push(`Moved back ${rec.toPath} -> ${rec.fromPath}`);
          if (rec.overwrittenBackupPath) {
            await fs.copyFile(rec.overwrittenBackupPath, rec.toPath);
            restored.push(`Restored overwritten file ${rec.toPath}`);
          }
        } else if (rec.kind === "trashed") {
          if (rec.backupPath) {
            await fs.mkdir(path.dirname(rec.originalPath), { recursive: true });
            await fs.copyFile(rec.backupPath, rec.originalPath);
            restored.push(`Restored trashed file ${rec.originalPath}`);
          } else {
            warnings.push(
              `File ${rec.originalPath} was moved to system trash without a local backup copy (exceeded 25 MB limit or was a folder); restore it from system Trash.`,
            );
          }
        }
      } catch (err) {
        warnings.push(
          `Could not fully undo ${rec.kind}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    return {
      undone: restored.length > 0,
      entryId: entry.id,
      tool: entry.tool,
      description: entry.description,
      restored,
      warnings,
    };
  }
}
