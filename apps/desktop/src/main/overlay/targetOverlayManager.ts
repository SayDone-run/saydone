import { BrowserWindow, screen } from "electron";
import path from "node:path";
import type { TargetHighlightPayload } from "../../shared/types";

export interface OverlayStateSnapshot {
  enabled: boolean;
  activeTarget: TargetHighlightPayload | null;
}

export interface DisplayBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Translates global screen DIP highlight coordinates into coordinates local
 * to the display currently hosting the full-screen overlay window.
 */
export function toDisplayLocalPayload(
  payload: TargetHighlightPayload,
  displayBounds: DisplayBounds,
): TargetHighlightPayload {
  return {
    ...payload,
    x: payload.x - displayBounds.x,
    y: payload.y - displayBounds.y,
  };
}

type OverlayListener = (
  event: "highlight" | "clear",
  payload?: TargetHighlightPayload,
) => void;

/**
 * Pure, Electron-free state controller for the Orbit Core Target Follower overlay.
 * Handles enable/disable gating, auto-clear timeouts, and subscriber dispatch.
 */
export class OverlayStateStore {
  private enabled: boolean;
  private activeTarget: TargetHighlightPayload | null = null;
  private autoClearMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<OverlayListener>();

  constructor(options?: { enabled?: boolean; autoClearMs?: number }) {
    this.enabled = options?.enabled ?? true;
    this.autoClearMs = options?.autoClearMs ?? 4500;
  }

  public getState(): OverlayStateSnapshot {
    return {
      enabled: this.enabled,
      activeTarget: this.activeTarget ? { ...this.activeTarget } : null,
    };
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clear();
    }
  }

  public highlight(payload: TargetHighlightPayload): boolean {
    if (!this.enabled) return false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const normalized: TargetHighlightPayload = {
      ...payload,
      timestamp: payload.timestamp ?? Date.now(),
    };
    this.activeTarget = normalized;
    for (const cb of this.listeners) {
      cb("highlight", normalized);
    }
    if (this.autoClearMs > 0) {
      this.timer = setTimeout(() => this.clear(), this.autoClearMs);
    }
    return true;
  }

  public clear(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.activeTarget === null) return;
    this.activeTarget = null;
    for (const cb of this.listeners) {
      cb("clear");
    }
  }

  public subscribe(listener: OverlayListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/**
 * Manages the transparent, click-through, non-focusable, always-on-top
 * BrowserWindow spanning the active display for the Orbit Target Follower.
 */
export class TargetOverlayManager {
  private window: BrowserWindow | null = null;
  private currentBounds: DisplayBounds = { x: 0, y: 0, width: 1280, height: 800 };
  public readonly store: OverlayStateStore;

  constructor(options?: { enabled?: boolean; autoClearMs?: number }) {
    this.store = new OverlayStateStore(options);
    this.store.subscribe((event, payload) => {
      if (!this.window || this.window.isDestroyed()) return;
      if (event === "highlight" && payload) {
        this.syncDisplayForTarget(payload);
        const localPayload = toDisplayLocalPayload(payload, this.currentBounds);
        this.window.webContents.send("saydone:target-highlight", localPayload);
      } else if (event === "clear") {
        this.window.webContents.send("saydone:target-clear");
      }
    });
  }

  private syncDisplayForTarget(payload: TargetHighlightPayload): void {
    if (!this.window || this.window.isDestroyed() || payload.hidden) return;
    const cx = Math.round(payload.x + payload.width / 2);
    const cy = Math.round(payload.y + payload.height / 2);
    const display = screen.getDisplayNearestPoint({ x: cx, y: cy });
    const b = display.bounds;
    if (
      b.x !== this.currentBounds.x ||
      b.y !== this.currentBounds.y ||
      b.width !== this.currentBounds.width ||
      b.height !== this.currentBounds.height
    ) {
      this.currentBounds = { ...b };
      this.window.setBounds(b, false);
    }
  }

  public getCurrentBounds(): DisplayBounds {
    return { ...this.currentBounds };
  }

  public createWindow(): BrowserWindow {
    if (this.window && !this.window.isDestroyed()) {
      return this.window;
    }

    const display = screen.getPrimaryDisplay();
    const { x, y, width, height } = display.bounds;
    this.currentBounds = { x, y, width, height };

    const win = new BrowserWindow({
      x,
      y,
      width,
      height,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      resizable: false,
      movable: false,
      enableLargerThanScreen: true,
      backgroundColor: "#00000000",
      webPreferences: {
        preload: path.join(__dirname, "../preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    win.setIgnoreMouseEvents(true, { forward: true });
    win.setAlwaysOnTop(true, "screen-saver");
    if (process.platform === "darwin") {
      win.setVisibleOnAllWorkspaces?.(true, {
        visibleOnFullScreen: true,
        skipTransformProcessType: true,
      });
    } else {
      win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
    }

    if (process.env.VITE_DEV_SERVER_URL) {
      const url = new URL(process.env.VITE_DEV_SERVER_URL);
      url.searchParams.set("mode", "overlay");
      void win.loadURL(url.toString());
    } else {
      void win.loadFile(path.join(__dirname, "../../renderer/index.html"), {
        query: { mode: "overlay" },
      });
    }

    this.window = win;
    return win;
  }

  public setEnabled(enabled: boolean): void {
    this.store.setEnabled(enabled);
  }

  public highlight(payload: TargetHighlightPayload): boolean {
    if (!this.store.getState().enabled) return false;
    if (!this.window || this.window.isDestroyed()) {
      this.createWindow();
    }
    return this.store.highlight(payload);
  }

  public clear(): void {
    this.store.clear();
  }

  /** Subtitles of a call, drawn at the bottom of the screen. They show even when the outline is switched off. */
  public sendSubtitles(event: unknown): void {
    if (!this.window || this.window.isDestroyed()) this.createWindow();
    const win = this.window;
    if (!win || win.isDestroyed()) return;
    const send = () => { if (!win.isDestroyed()) win.webContents.send("saydone:interpreter-event", event); };
    if (win.webContents.isLoading()) win.webContents.once("did-finish-load", send);
    else send();
  }

  public destroy(): void {
    this.store.clear();
    if (this.window && !this.window.isDestroyed()) {
      this.window.close();
    }
    this.window = null;
  }
}
