import { dialog, ipcMain, type BrowserWindow } from "electron";
import type { PhotoSearchQuery } from "../../shared/photoTypes";
import type { PhotoEngine } from "./photoIndex";

export function registerPhotoIpc(options: {
  engine: PhotoEngine;
  getWindow: () => BrowserWindow | null;
}): void {
  const { engine, getWindow } = options;

  ipcMain.handle("saydone:photos-get-snapshot", () => engine.getSnapshot());

  ipcMain.handle("saydone:photos-pick-folder", async () => {
    const win = getWindow();
    const res = win
      ? await dialog.showOpenDialog(win, {
          title: "Choose a photo folder to index locally",
          properties: ["openDirectory"],
        })
      : await dialog.showOpenDialog({
          title: "Choose a photo folder to index locally",
          properties: ["openDirectory"],
        });
    if (res.canceled || res.filePaths.length === 0) {
      return { canceled: true };
    }
    return { canceled: false, path: res.filePaths[0] };
  });

  ipcMain.handle("saydone:photos-add-folder", (_e, folderPath: string) =>
    engine.addFolder(folderPath),
  );

  ipcMain.handle("saydone:photos-remove-folder", (_e, folderPath: string) =>
    engine.removeFolder(folderPath),
  );

  ipcMain.handle("saydone:photos-start-indexing", async (_e, folderPath?: string) => {
    try {
      void engine.indexFolders(folderPath);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle("saydone:photos-pause-indexing", () => engine.pauseIndexing());
  ipcMain.handle("saydone:photos-resume-indexing", () => engine.resumeIndexing());
  ipcMain.handle("saydone:photos-stop-indexing", () => engine.stopIndexing());

  ipcMain.handle("saydone:photos-search", (_e, query: PhotoSearchQuery) =>
    engine.search(query),
  );
}
