import "./sharpForLinux";
import {
  app,
  BrowserWindow,
  desktopCapturer,
  globalShortcut,
  Menu,
  nativeImage,
  screen,
  session,
  Tray,
} from "electron";
import http from "node:http";
import path from "node:path";
import { DesktopIpcBridge } from "./ipc/bridge";
import { TargetOverlayManager } from "./overlay/targetOverlayManager";

let hudWindow: BrowserWindow | null = null;
let overlayManager: TargetOverlayManager | null = null;
let bridge: DesktopIpcBridge | null = null;
let tray: Tray | null = null;
let hotkeyRegistered = false;
let isQuitting = false;
let e2eServer: http.Server | null = null;

// 18x18 monochrome template PNG (minimal ring mark) for macOS menu bar tray.
const TRAY_ICON_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABIAAAASCAYAAABWzo5XAAAAdElEQVR4nGNgGAWjgP7gPyMjIzMjI6MgAwMDAwMjI2M1AwMDNyMjoywjI2M6AwODGgMDgwwjIyMnIyOjFCMjoxYDA4MuIyOjGSMjoxIjI6MCAwODBiMjowQjI6MYIyOjFCMjoxMjI2MVAwMDIyMjIz8DAwM7AwMDFQAAe5EICc0S08EAAAAASUVORK5CYII=";

function createHudWindow(): BrowserWindow {
  const { workArea } = screen.getPrimaryDisplay();
  const width = 660;
  const height = 480;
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
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Listening measures loudness thirty times a second. A window the system counts as hidden or covered
      // gets one tick a second instead, and then pauses and the end of a phrase are misheard.
      backgroundThrottling: false,
    },
  });

  if (process.platform === "darwin") {
    win.setAlwaysOnTop(true, "floating");
    win.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
  }

  win.on("close", (event) => {
    if (process.platform === "darwin" && !isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    void win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void win.loadFile(path.join(__dirname, "../renderer/index.html"));
  }

  return win;
}

function toggleHudWindow(): void {
  if (!hudWindow || hudWindow.isDestroyed()) {
    hudWindow = createHudWindow();
    return;
  }
  if (hudWindow.isVisible() && hudWindow.isFocused()) {
    hudWindow.hide();
  } else {
    hudWindow.show();
    hudWindow.focus();
  }
}

function createTray(): void {
  if (tray) return;
  try {
    const icon = nativeImage.createFromDataURL(TRAY_ICON_DATA_URL);
    if (process.platform === "darwin") {
      icon.setTemplateImage(true);
    }
    tray = new Tray(icon);
    tray.setToolTip("SayDone");
    const menu = Menu.buildFromTemplate([
      {
        label: "Show / Hide SayDone",
        accelerator: process.platform === "darwin" ? "Option+Space" : "Alt+Space",
        click: () => toggleHudWindow(),
      },
      { type: "separator" },
      {
        label: "Quit SayDone",
        accelerator: process.platform === "darwin" ? "Command+Q" : "Ctrl+Q",
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
  } catch {
    // Tray may be unavailable in headless environments
  }
}

function maybeStartE2eHarness(ipcBridge: DesktopIpcBridge): void {
  if (process.env.SAYDONE_E2E_HARNESS !== "1") return;
  const port = Number(process.env.SAYDONE_E2E_CONTROL_PORT);
  if (!Number.isFinite(port) || port <= 0) return;

  const api = ipcBridge.getE2eApi();
  e2eServer = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", async () => {
      try {
        const body = chunks.length > 0 ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
        let out: unknown = { ok: true };
        if (req.url === "/health") {
          out = { ok: true, platform: process.platform, arch: process.arch, version: app.getVersion() };
        } else if (req.url === "/permissions") {
          out = api.getPermissions();
        } else if (req.url === "/settings" && req.method === "POST") {
          out = api.updateSettings(body);
        } else if (req.url === "/save-key" && req.method === "POST") {
          const saved = api.saveApiKey(body.provider, body.apiKey);
          const roundtrip = api.decryptApiKey(body.provider);
          out = { ...saved, roundtripMatched: roundtrip === body.apiKey };
        } else if (req.url === "/session") {
          out = api.getSession();
        } else if (req.url === "/overlay") {
          out = api.getOverlayState();
        } else if (req.url === "/command" && req.method === "POST") {
          out = await api.submitCommand(String(body.text ?? ""));
        } else if (req.url === "/point-here" && req.method === "POST") {
          out = { found: await api.pointHere(), session: api.getSession() };
        } else if (req.url === "/command-async" && req.method === "POST") {
          void api.submitCommand(String(body.text ?? ""));
          out = { started: true };
        } else if (req.url === "/barge-in" && req.method === "POST") {
          out = api.triggerBargeIn();
        } else if (req.url === "/emergency-stop" && req.method === "POST") {
          out = await api.emergencyStop(body.source ?? "api");
        } else if (req.url === "/emergency-stop-status") {
          out = api.getEmergencyStopStatus();
        } else if (req.url === "/dry-run-plan") {
          out = api.getDryRunPlan();
        } else if (req.url === "/last-instant") {
          out = api.getLastInstantResult();
        } else if (req.url === "/memory" && req.method === "GET") {
          out = api.memory.get();
        } else if (req.url === "/memory/enabled" && req.method === "POST") {
          out = api.memory.setEnabled(Boolean(body.enabled));
        } else if (req.url === "/memory/add" && req.method === "POST") {
          out = api.memory.add(body);
        } else if (req.url === "/memory/update" && req.method === "POST") {
          out = api.memory.update(String(body.id ?? ""), body.patch ?? {});
        } else if (req.url === "/memory/delete" && req.method === "POST") {
          out = api.memory.delete(String(body.id ?? ""));
        } else if (req.url === "/memory/clear" && req.method === "POST") {
          out = api.memory.clear();
        } else if (req.url === "/profile" && req.method === "GET") {
          out = api.profile.get();
        } else if (req.url === "/profile" && req.method === "POST") {
          out = api.profile.update(body);
        } else if (req.url === "/recordings" && req.method === "GET") {
          out = api.recordings.get();
        } else if (req.url === "/recordings/start" && req.method === "POST") {
          out = api.recordings.start();
        } else if (req.url === "/recordings/step" && req.method === "POST") {
          out = api.recordings.recordStep(body.step, body.currentUrl);
        } else if (req.url === "/recordings/stop" && req.method === "POST") {
          out = api.recordings.stopAndSave(String(body.name ?? ""), body.description);
        } else if (req.url === "/recordings/save" && req.method === "POST") {
          out = api.recordings.save(body);
        } else if (req.url === "/recordings/delete" && req.method === "POST") {
          out = api.recordings.delete(String(body.id ?? ""));
        } else if (req.url === "/recordings/replay" && req.method === "POST") {
          out = await api.recordings.replay(String(body.id ?? ""), body.params ?? {});
        } else if (req.url === "/schedules" && req.method === "GET") {
          out = api.schedules.get();
        } else if (req.url === "/schedules/create" && req.method === "POST") {
          out = api.schedules.create(body);
        } else if (req.url === "/schedules/pause" && req.method === "POST") {
          out = api.schedules.setPaused(String(body.id ?? ""), Boolean(body.paused));
        } else if (req.url === "/schedules/delete" && req.method === "POST") {
          out = api.schedules.delete(String(body.id ?? ""));
        } else if (req.url === "/schedules/run-now" && req.method === "POST") {
          out = await api.schedules.runNow(String(body.id ?? ""));
        } else if (req.url === "/schedules/tick" && req.method === "POST") {
          out = await api.schedules.tick();
        } else if (req.url === "/esc-press" && req.method === "POST") {
          out = { triggered: await api.handleEscPress(Boolean(body.isAutoRepeat)) };
        } else if (req.url === "/resolve-confirm" && req.method === "POST") {
          out = await api.resolveConfirm(String(body.id ?? ""), Boolean(body.approved));
        } else if (req.url === "/submit-audio" && req.method === "POST") {
          out = await api.submitAudio(String(body.audioBase64 ?? ""), String(body.mimeType ?? "audio/wav"), body.language);
        } else if (req.url === "/test-tts" && req.method === "POST") {
          out = await api.testTts(String(body.text ?? ""), body.abortAfterMs);
        } else if (req.url === "/dispatch-tool" && req.method === "POST") {
          out = await api.dispatchTool(body.tool, body.opts);
        } else if (req.url === "/quit" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          isQuitting = true;
          setTimeout(() => app.quit(), 100);
          return;
        } else {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "not_found" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(out));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
      }
    });
  });

  e2eServer.listen(port, "127.0.0.1");
}

app.whenReady().then(() => {
  hudWindow = createHudWindow();
  overlayManager = new TargetOverlayManager({ enabled: true });
  overlayManager.createWindow();
  createTray();

  const shortcut = "Alt+Space";
  hotkeyRegistered = globalShortcut.register(shortcut, () => {
    toggleHudWindow();
  });

  // Point at anything, press the keys and say what to do with it.
  globalShortcut.register("Control+Alt+Space", () => {
    void bridge?.pointHere().then((found) => {
      if (!hudWindow || hudWindow.isDestroyed()) return;
      hudWindow.showInactive();
      if (found) hudWindow.webContents.send("saydone:begin-voice");
    });
  });

  // Live translation listens to the computer's own sound. Only the app's own window may ask for it,
  // and it gets sound alone: the picture that comes with it is dropped at once.
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    const own = hudWindow && !hudWindow.isDestroyed() && request.frame === hudWindow.webContents.mainFrame;
    if (!own || process.platform !== "win32") return callback({});
    void desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } }).then(
      (sources) => callback(sources[0] ? { video: sources[0], audio: "loopback" } : {}),
      () => callback({}),
    );
  });

  bridge = new DesktopIpcBridge(
    () => hudWindow,
    overlayManager,
    () => hotkeyRegistered,
  );
  bridge.register();
  hudWindow.webContents.on("before-input-event", (_event, input) => {
    // Observe Escape passively without calling preventDefault so ordinary Esc is never stolen
    if (input.type === "keyDown" && input.key === "Escape") {
      void bridge?.handleWindowEscPress(Boolean(input.isAutoRepeat));
    }
  });
  maybeStartE2eHarness(bridge);

  app.on("activate", () => {
    if (!hudWindow || hudWindow.isDestroyed()) {
      hudWindow = createHudWindow();
    } else {
      hudWindow.show();
      hudWindow.focus();
    }
  });
});

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  e2eServer?.close();
  tray?.destroy();
  void bridge?.dispose();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
