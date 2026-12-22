import {
  app,
  BrowserWindow,
  globalShortcut,
  screen,
} from "electron";
import path from "node:path";
import { DesktopIpcBridge } from "./ipc/bridge";
import { TargetOverlayManager } from "./overlay/targetOverlayManager";

let hudWindow: BrowserWindow | null = null;
let overlayManager: TargetOverlayManager | null = null;
let bridge: DesktopIpcBridge | null = null;

function createHudWindow(): BrowserWindow {
  const { workArea } = screen.getPrimaryDisplay();
  const width = 560;
  const height = 420;
  const x = Math.round(workArea.x + (workArea.width - width) / 2);
  const y = Math.round(workArea.y + 42);

  const win = new BrowserWindow({
    width,
    height,
    x,
    y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    hasShadow: false,
    skipTaskbar: false,
    vibrancy: process.platform === "darwin" ? "under-window" : undefined,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    void win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void win.loadFile(path.join(__dirname, "../renderer/index.html"));
  }

  return win;
}

app.whenReady().then(() => {
  hudWindow = createHudWindow();
  overlayManager = new TargetOverlayManager({ enabled: true });
  overlayManager.createWindow();
  bridge = new DesktopIpcBridge(() => hudWindow, overlayManager);
  bridge.register();

  const shortcut = process.platform === "darwin" ? "Alt+Space" : "Alt+Space";
  globalShortcut.register(shortcut, () => {
    if (!hudWindow) return;
    if (hudWindow.isVisible()) {
      hudWindow.focus();
    } else {
      hudWindow.show();
    }
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      hudWindow = createHudWindow();
    }
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  void bridge?.dispose();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
