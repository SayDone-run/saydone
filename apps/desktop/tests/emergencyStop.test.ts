import { describe, expect, it, vi } from "vitest";
import {
  detectEmergencyStopCapability,
  DoubleEscDetector,
  EmergencyStopController,
} from "../src/main/control/emergencyStop";

describe("EmergencyStop (double Esc + Stop controller)", () => {
  it("triggers on double Esc within 1000ms and ignores single Esc or slow double Esc", () => {
    const detector = new DoubleEscDetector(1000);
    expect(detector.recordEsc(1000, false)).toBe(false);
    expect(detector.recordEsc(1450, false)).toBe(true);
    // Resets after firing so a 3rd Esc doesn't immediately re-trigger
    expect(detector.recordEsc(1600, false)).toBe(false);
    // > 1000ms later does not trigger
    expect(detector.recordEsc(2700, false)).toBe(false);
    // Within 1000ms of 2700 triggers
    expect(detector.recordEsc(3700, false)).toBe(true);
  });

  it("ignores key auto-repeat so holding Esc does not trigger false stop", () => {
    const detector = new DoubleEscDetector(1000);
    expect(detector.recordEsc(1000, false)).toBe(false);
    expect(detector.recordEsc(1050, true)).toBe(false);
    expect(detector.recordEsc(1100, true)).toBe(false);
    expect(detector.recordEsc(1200, false)).toBe(true);
  });

  it("aborts pipeline, clears pending confirm, aborts handles, releases keys, and advances epoch", async () => {
    const abortPipeline = vi.fn();
    const clearPendingConfirm = vi.fn();
    const abortBrowserActions = vi.fn();
    const releaseBrowserKeys = vi.fn(async () => ["Shift", "Control"]);
    const releaseOsKeys = vi.fn(async () => ["Shift_L"]);
    const activeWorkAbort = vi.fn();

    let now = 5000;
    const ctrl = new EmergencyStopController({
      abortPipeline,
      clearPendingConfirm,
      abortBrowserActions,
      releaseBrowserKeys,
      releaseOsKeys,
      now: () => now,
    });

    const unregister = ctrl.registerAbortCallback(activeWorkAbort);
    const epochBefore = ctrl.getEpoch();
    expect(ctrl.isEpochCurrent(epochBefore)).toBe(true);

    expect(await ctrl.handleEscPress(false)).toBe(false);
    now += 350;
    expect(await ctrl.handleEscPress(false)).toBe(true);

    expect(ctrl.isEpochCurrent(epochBefore)).toBe(false);
    expect(ctrl.getEpoch()).toBe(epochBefore + 1);
    expect(abortPipeline).toHaveBeenCalledTimes(1);
    expect(clearPendingConfirm).toHaveBeenCalledTimes(1);
    expect(abortBrowserActions).toHaveBeenCalledTimes(1);
    expect(activeWorkAbort).toHaveBeenCalledTimes(1);
    expect(ctrl.getStatus().stopCount).toBe(1);
    expect(ctrl.getStatus().lastStop?.source).toBe("double_esc");
    expect(ctrl.getStatus().lastStop?.releasedKeys).toEqual(["Shift", "Control", "Shift_L"]);

    unregister();
  });

  it("reports platform capability honestly without pretending global Esc works when unavailable", () => {
    const mac = detectEmergencyStopCapability({ platform: "darwin", env: {} });
    expect(mac.globalDoubleEscSupported).toBe(false);
    expect(mac.mode).toBe("window-only");
    expect(mac.note).toMatch(/Stop button/i);

    const win = detectEmergencyStopCapability({ platform: "win32", env: {} });
    expect(win.globalDoubleEscSupported).toBe(false);
    expect(win.mode).toBe("window-only");

    const wayland = detectEmergencyStopCapability({
      platform: "linux",
      env: { WAYLAND_DISPLAY: "wayland-0", DISPLAY: ":0" },
      hasXinput: true,
    });
    expect(wayland.globalDoubleEscSupported).toBe(false);
    expect(wayland.mode).toBe("window-only");

    const x11NoXinput = detectEmergencyStopCapability({
      platform: "linux",
      env: { DISPLAY: ":99" },
      hasXinput: false,
    });
    expect(x11NoXinput.globalDoubleEscSupported).toBe(false);
    expect(x11NoXinput.mode).toBe("window-only");

    const x11WithXinput = detectEmergencyStopCapability({
      platform: "linux",
      env: { DISPLAY: ":99" },
      hasXinput: true,
    });
    expect(x11WithXinput.globalDoubleEscSupported).toBe(true);
    expect(x11WithXinput.mode).toBe("global-passive");
  });
});
