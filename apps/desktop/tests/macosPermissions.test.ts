import { describe, expect, it } from "vitest";
import { mapDarwinPermissions } from "../src/main/ipc/bridge";

describe("macOS permission state mapping", () => {
  it("maps denied and restricted states to denied and not-determined to prompt", () => {
    const snap = mapDarwinPermissions({
      microphoneStatus: "denied",
      screenStatus: "not-determined",
      accessibilityTrusted: false,
      hotkeyRegistered: false,
      hotkey: "Option+Space",
    });
    expect(snap).toEqual({
      microphone: "denied",
      accessibility: "prompt",
      screenRecording: "prompt",
      hotkeyRegistered: false,
      hotkey: "Option+Space",
    });

    const restricted = mapDarwinPermissions({
      microphoneStatus: "restricted",
      screenStatus: "restricted",
      accessibilityTrusted: false,
      hotkeyRegistered: true,
      hotkey: "Option+Space",
    });
    expect(restricted.microphone).toBe("denied");
    expect(restricted.screenRecording).toBe("denied");
    expect(restricted.accessibility).toBe("prompt");
  });

  it("maps granted states only when macOS reports granted/trusted", () => {
    const granted = mapDarwinPermissions({
      microphoneStatus: "granted",
      screenStatus: "granted",
      accessibilityTrusted: true,
      hotkeyRegistered: true,
      hotkey: "Option+Space",
    });
    expect(granted).toEqual({
      microphone: "granted",
      accessibility: "granted",
      screenRecording: "granted",
      hotkeyRegistered: true,
      hotkey: "Option+Space",
    });
  });
});
