import { execFile, spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { promisify } from "node:util";
import type { EmergencyStopEvent, EmergencyStopSource, EmergencyStopStatus } from "../../shared/types";

const execFileAsync = promisify(execFile);

export const DEFAULT_DOUBLE_ESC_WINDOW_MS = 1000;

/**
 * Pure detector for two non-repeat Escape key presses within windowMs (default 1000ms).
 * Never consumes or prevents ordinary single Escape presses.
 */
export class DoubleEscDetector {
  private lastEscAt: number | null = null;
  private readonly windowMs: number;

  constructor(windowMs = DEFAULT_DOUBLE_ESC_WINDOW_MS) {
    this.windowMs = windowMs;
  }

  public recordEsc(now = Date.now(), isAutoRepeat = false): boolean {
    if (isAutoRepeat) return false;
    if (this.lastEscAt !== null && now - this.lastEscAt <= this.windowMs) {
      this.lastEscAt = null;
      return true;
    }
    this.lastEscAt = now;
    return false;
  }

  public reset(): void {
    this.lastEscAt = null;
  }
}

export interface GlobalEscProbeDeps {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  hasXinput?: boolean;
}

export function detectEmergencyStopCapability(
  deps: GlobalEscProbeDeps = {},
): EmergencyStopStatus {
  const platform = deps.platform ?? process.platform;
  const env = deps.env ?? process.env;

  if (platform === "linux") {
    const isWayland = Boolean(env.WAYLAND_DISPLAY);
    const hasDisplay = Boolean(env.DISPLAY);
    if (!isWayland && hasDisplay && deps.hasXinput) {
      return {
        globalDoubleEscSupported: true,
        mode: "global-passive",
        note: "Double Esc within 1s stops SayDone globally without stealing Esc from other apps.",
        stopCount: 0,
        lastStop: null,
      };
    }
    return {
      globalDoubleEscSupported: false,
      mode: "window-only",
      note: isWayland
        ? "Double Esc works when SayDone is focused. Wayland blocks passive global key monitoring — use the Stop button."
        : "Double Esc works when SayDone is focused. Global double Esc requires xinput on X11 — use the Stop button.",
      stopCount: 0,
      lastStop: null,
    };
  }

  if (platform === "darwin") {
    return {
      globalDoubleEscSupported: false,
      mode: "window-only",
      note: "Double Esc works when SayDone is focused. Global double Esc is not enabled on macOS without a passive event tap — use the Stop button.",
      stopCount: 0,
      lastStop: null,
    };
  }

  if (platform === "win32") {
    return {
      globalDoubleEscSupported: false,
      mode: "window-only",
      note: "Double Esc works when SayDone is focused. Global double Esc is not enabled on Windows without a passive hook — use the Stop button.",
      stopCount: 0,
      lastStop: null,
    };
  }

  return {
    globalDoubleEscSupported: false,
    mode: "window-only",
    note: "Double Esc works when SayDone is focused. Use the Stop button to halt at any time.",
    stopCount: 0,
    lastStop: null,
  };
}

export async function probeHasXinput(): Promise<boolean> {
  if (process.platform !== "linux") return false;
  try {
    await execFileAsync("which", ["xinput"], { timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

export async function releaseLinuxModifierKeys(): Promise<string[]> {
  if (process.platform !== "linux" || !process.env.DISPLAY) return [];
  const keys = [
    "Shift_L",
    "Shift_R",
    "Control_L",
    "Control_R",
    "Alt_L",
    "Alt_R",
    "Super_L",
  ];
  try {
    await execFileAsync("xdotool", ["keyup", ...keys], { timeout: 1500 });
    return keys;
  } catch {
    return [];
  }
}

export interface EmergencyStopHooks {
  abortPipeline: (reason: string) => void;
  clearPendingConfirm: () => void;
  abortBrowserActions?: () => Promise<void> | void;
  releaseBrowserKeys?: () => Promise<string[]> | string[];
  releaseOsKeys?: () => Promise<string[]> | string[];
  now?: () => number;
}

/**
 * Coordinates emergency stop across model calls, browser actions, OS child processes,
 * speech playback, pending confirmations, and held modifier keys.
 */
export class EmergencyStopController extends EventEmitter {
  private readonly detector: DoubleEscDetector;
  private readonly hooks: EmergencyStopHooks;
  private readonly now: () => number;
  private stopEpoch = 0;
  private status: EmergencyStopStatus;
  private activeAbortCallbacks = new Set<() => void>();
  private activeChildren = new Set<ChildProcess>();
  private xinputChild: ChildProcess | null = null;

  constructor(
    hooks: EmergencyStopHooks,
    initialStatus?: EmergencyStopStatus,
    windowMs = DEFAULT_DOUBLE_ESC_WINDOW_MS,
  ) {
    super();
    this.hooks = hooks;
    this.now = hooks.now ?? (() => Date.now());
    this.detector = new DoubleEscDetector(windowMs);
    this.status =
      initialStatus ??
      detectEmergencyStopCapability({
        platform: process.platform,
        env: process.env,
        hasXinput: false,
      });
  }

  public getEpoch(): number {
    return this.stopEpoch;
  }

  public isEpochCurrent(epoch: number): boolean {
    return epoch === this.stopEpoch;
  }

  public getStatus(): EmergencyStopStatus {
    return { ...this.status };
  }

  public registerAbortCallback(cb: () => void): () => void {
    this.activeAbortCallbacks.add(cb);
    return () => {
      this.activeAbortCallbacks.delete(cb);
    };
  }

  public trackChildProcess(child: ChildProcess): () => void {
    this.activeChildren.add(child);
    const cleanup = () => {
      this.activeChildren.delete(child);
    };
    child.once("exit", cleanup);
    child.once("close", cleanup);
    return cleanup;
  }

  /**
   * Initialize optional passive global Escape listener on Linux X11 when xinput is installed.
   * Never uses globalShortcut so ordinary Esc is never stolen from other apps.
   */
  public async initGlobalListener(): Promise<EmergencyStopStatus> {
    if (process.platform === "linux" && process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
      const hasXinput = await probeHasXinput();
      this.status = {
        ...detectEmergencyStopCapability({
          platform: process.platform,
          env: process.env,
          hasXinput,
        }),
        stopCount: this.status.stopCount,
        lastStop: this.status.lastStop,
      };
      if (hasXinput && !this.xinputChild) {
        try {
          const proc = spawn("xinput", ["test-xi2", "--root"], {
            stdio: ["ignore", "pipe", "ignore"],
          });
          this.xinputChild = proc;
          let expectingDetail = false;
          let buf = "";
          proc.stdout?.on("data", (chunk: Buffer) => {
            buf += chunk.toString("utf8");
            const lines = buf.split("\n");
            buf = lines.pop() ?? "";
            for (const line of lines) {
              if (line.includes("EVENT type 13 (RawKeyPress)")) {
                expectingDetail = true;
              } else if (expectingDetail && line.includes("detail:")) {
                expectingDetail = false;
                const match = /detail:\s*(\d+)/.exec(line);
                // X11 standard Escape keycode is 9
                if (match && Number(match[1]) === 9) {
                  void this.handleEscPress(false);
                }
              }
            }
          });
          proc.once("exit", () => {
            if (this.xinputChild === proc) this.xinputChild = null;
          });
          proc.once("error", () => {
            if (this.xinputChild === proc) this.xinputChild = null;
          });
        } catch {
          this.status = {
            ...detectEmergencyStopCapability({
              platform: process.platform,
              env: process.env,
              hasXinput: false,
            }),
            stopCount: this.status.stopCount,
            lastStop: this.status.lastStop,
          };
        }
      }
    }
    return this.getStatus();
  }

  public async handleEscPress(isAutoRepeat = false): Promise<boolean> {
    if (this.detector.recordEsc(this.now(), isAutoRepeat)) {
      await this.trigger("double_esc");
      return true;
    }
    return false;
  }

  public async trigger(source: EmergencyStopSource): Promise<EmergencyStopEvent> {
    this.stopEpoch += 1;
    const epoch = this.stopEpoch;
    this.detector.reset();

    // 1. Clear pending confirmations immediately so nothing can resume
    try {
      this.hooks.clearPendingConfirm();
    } catch {
      // keep stopping everything else
    }

    // 2. Abort active model stream, TTS, and pipeline state
    const reason =
      source === "double_esc"
        ? "Stopped (double Esc)."
        : source === "instant_command"
          ? "Stopped."
          : "Stopped.";
    try {
      this.hooks.abortPipeline(reason);
    } catch {
      // continue cleanup
    }

    // 3. Fire all registered abort callbacks (e.g. replays, active tool loops)
    let abortedHandles = 0;
    for (const cb of Array.from(this.activeAbortCallbacks)) {
      try {
        cb();
        abortedHandles += 1;
      } catch {
        // ignore callback errors during stop
      }
    }

    // 4. Terminate any tracked OS child processes
    let killedProcesses = 0;
    for (const child of Array.from(this.activeChildren)) {
      try {
        if (!child.killed) {
          child.kill("SIGTERM");
          killedProcesses += 1;
        }
      } catch {
        // ignore
      }
      this.activeChildren.delete(child);
    }

    // 5. Abort in-flight browser actions & release held modifier keys
    try {
      await this.hooks.abortBrowserActions?.();
    } catch {
      // ignore
    }

    const releasedKeys: string[] = [];
    try {
      const browserKeys = (await this.hooks.releaseBrowserKeys?.()) ?? [];
      releasedKeys.push(...browserKeys);
    } catch {
      // ignore
    }
    try {
      const osKeys = (await this.hooks.releaseOsKeys?.()) ?? [];
      releasedKeys.push(...osKeys);
    } catch {
      // ignore
    }

    const event: EmergencyStopEvent = {
      source,
      epoch,
      timestamp: this.now(),
      abortedHandles,
      killedProcesses,
      releasedKeys: Array.from(new Set(releasedKeys)),
    };

    this.status = {
      ...this.status,
      stopCount: this.status.stopCount + 1,
      lastStop: event,
    };

    this.emit("stop", event);
    return event;
  }

  public dispose(): void {
    if (this.xinputChild) {
      try {
        this.xinputChild.kill("SIGTERM");
      } catch {
        // ignore
      }
      this.xinputChild = null;
    }
    this.activeAbortCallbacks.clear();
    this.activeChildren.clear();
  }
}
