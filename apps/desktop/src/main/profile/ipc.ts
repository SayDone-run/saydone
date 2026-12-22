import { type BrowserWindow, dialog, ipcMain } from "electron";
import type { ProfilePatch } from "../../shared/profile";
import type { ProfileStore } from "./profileStore";

export async function logoFromFile(file: string): Promise<Buffer> {
  const { default: sharp } = await import("sharp");
  return sharp(file, { limitInputPixels: 60_000_000 })
    .rotate()
    .resize({ width: 900, height: 360, fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
}

export function registerProfileIpc(store: ProfileStore, getWindow: () => BrowserWindow | null): void {
  ipcMain.handle("saydone:profile-get", () => store.getSnapshot());
  ipcMain.handle("saydone:profile-update", (_e, patch: ProfilePatch) => store.update(patch ?? {}));
  ipcMain.handle("saydone:profile-clear", () => store.clear());
  ipcMain.handle("saydone:profile-remove-logo", (_e, id: string) => ({ ok: true, snapshot: store.setLogo(id, null) }));
  ipcMain.handle("saydone:profile-pick-logo", async (_e, id: string) => {
    const win = getWindow();
    const opts = {
      title: "Choose a logo",
      properties: ["openFile" as const],
      filters: [{ name: "Pictures", extensions: ["png", "jpg", "jpeg", "webp", "svg"] }],
    };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || !res.filePaths[0]) return { ok: true, snapshot: store.getSnapshot() };
    try {
      return { ok: true, snapshot: store.setLogo(id, await logoFromFile(res.filePaths[0])) };
    } catch {
      return { ok: false, snapshot: store.getSnapshot(), error: "This picture could not be read. Try a PNG or JPG file." };
    }
  });
}
