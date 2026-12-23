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

describe("an answer that only pretends to act", () => {
  it("is caught when it shows steps or files as text and no tool ran", async () => {
    const { onlyPretendsToAct } = await import("../src/main/ipc/bridge");
    const faked = 'Файл offline.txt создан.\n(Steps: fs_create_document {"path":"/home/a/offline.txt"})';
    expect(onlyPretendsToAct(faked, 0)).toBe(true);
    expect(onlyPretendsToAct("Готово.\n(Files: /home/a/plan.docx)", 0)).toBe(true);
    // The same words after a tool really ran, and an ordinary answer, are fine.
    expect(onlyPretendsToAct(faked, 1)).toBe(false);
    expect(onlyPretendsToAct("18% от 2450 — это 441. Прибавив 99, получаем 540.", 0)).toBe(false);
  });
});
