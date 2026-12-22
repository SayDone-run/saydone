import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  BrowserRecorderStore,
  extractParametersFromSteps,
  isSensitiveRecordedField,
  matchStableElement,
  replayBrowserRecording,
} from "../src/main/workflows/recorder";
import { NativeOsEngine } from "../src/main/os/engine";
import type { BrowserSnapshotElement } from "../src/shared/types";

function makeTempPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "saydone-rec-test-"));
  return path.join(dir, "recordings.json");
}

describe("Browser Record & Replay", () => {
  it("extracts {{parameters}} and refuses to record values from sensitive fields or URLs", () => {
    const store = new BrowserRecorderStore(makeTempPath());
    store.startRecording();

    expect(
      store.recordStep({
        action: "navigate",
        url: "http://127.0.0.1/search?q={{query}}",
      }).recorded,
    ).toBe(true);

    // Password field must be blocked
    const pwdStep = store.recordStep({
      action: "type",
      text: "super-secret",
      locator: { tag: "input", type: "password", label: "Password", selector: "#pw", isPassword: true },
    });
    expect(pwdStep.recorded).toBe(false);
    expect(pwdStep.blockedReason).toMatch(/password/i);

    // Banking URL must be blocked
    const bankStep = store.recordStep(
      {
        action: "type",
        text: "100",
        locator: { tag: "input", label: "Amount", selector: "#amt" },
      },
      "https://online.bankofamerica.com/transfer",
    );
    expect(bankStep.recorded).toBe(false);

    // Safe parameterized input succeeds
    expect(
      store.recordStep({
        action: "type",
        text: "{{note}}",
        locator: { tag: "input", role: "textbox", label: "Search box", selector: "#q" },
      }).recorded,
    ).toBe(true);

    const saved = store.stopAndSave("Search & Note");
    expect(saved.ok).toBe(true);
    expect(saved.recording?.parameters).toEqual(["query", "note"]);
    expect(saved.recording?.steps).toHaveLength(2);
    expect(extractParametersFromSteps(saved.recording!.steps)).toEqual(["query", "note"]);
    expect(isSensitiveRecordedField({ locator: { tag: "input", label: "CVV code", selector: "#cvv" } }).sensitive).toBe(true);
  });

  it("matches elements stably by role and label even when selector or index changes", () => {
    const elements: BrowserSnapshotElement[] = [
      {
        id: 12,
        tag: "button",
        role: "button",
        label: "Save Draft",
        selector: "#btn-v2-save",
        bbox: { x: 0, y: 0, width: 100, height: 32 },
        viewportBbox: { x: 0, y: 0, width: 100, height: 32 },
      },
    ];
    const matched = matchStableElement(
      { tag: "button", role: "button", label: "Save Draft", selector: "#old-btn-1" },
      elements,
    );
    expect(matched?.selector).toBe("#btn-v2-save");
  });

  it("pauses replay and requires explicit human confirmation for send/delete/pay buttons", async () => {
    const store = new BrowserRecorderStore(makeTempPath());
    const saved = store.saveRecording({
      name: "Submit Form",
      steps: [
        {
          action: "type",
          text: "{{message}}",
          locator: { tag: "input", role: "textbox", label: "Message", selector: "#msg" },
        },
        {
          action: "click",
          locator: { tag: "button", role: "button", label: "Send message", selector: "#send" },
        },
      ],
    });
    expect(saved.ok).toBe(true);

    const typeSpy = vi.fn(async () => ({ typed: true }));
    const clickSpy = vi.fn(async () => ({ clicked: true }));
    const fakeBrowser = {
      snapshot: vi.fn(async () => ({
        url: "http://127.0.0.1/form",
        title: "Form",
        elements: [
          { id: 1, tag: "input", role: "textbox", label: "Message", selector: "#msg", bbox: { x: 0, y: 0, width: 100, height: 30 }, viewportBbox: { x: 0, y: 0, width: 100, height: 30 } },
          { id: 2, tag: "button", role: "button", label: "Send message", selector: "#send", bbox: { x: 0, y: 40, width: 100, height: 30 }, viewportBbox: { x: 0, y: 40, width: 100, height: 30 } },
        ],
      })),
      inspectTarget: vi.fn(async (target: string | number) =>
        String(target) === "#send"
          ? { found: true, tag: "button", label: "Send message", selector: "#send", type: "submit" }
          : { found: true, tag: "input", label: "Message", selector: "#msg" },
      ),
      type: typeSpy,
      click: clickSpy,
    } as any;

    const engine = new NativeOsEngine({ browserEngine: fakeBrowser });

    // First run executes type with substituted param, then pauses for confirmation on Send
    const first = await replayBrowserRecording({
      recording: saved.recording!,
      params: { message: "Hello team" },
      engine,
      browserEngine: fakeBrowser,
    });
    expect(first.status).toBe("needs_confirm");
    expect(first.nextStepIndex).toBe(1);
    expect(typeSpy).toHaveBeenCalledWith("#msg", "Hello team", false);
    expect(clickSpy).not.toHaveBeenCalled();

    // Resuming with explicit human approval completes the send click
    const resumed = await replayBrowserRecording({
      recording: saved.recording!,
      params: { message: "Hello team" },
      startIndex: first.nextStepIndex,
      approvedCurrentStep: true,
      engine,
      browserEngine: fakeBrowser,
    });
    expect(resumed.status).toBe("completed");
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });
});
