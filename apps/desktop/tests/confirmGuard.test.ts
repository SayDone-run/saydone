import { describe, expect, it } from "vitest";
import {
  DEFAULT_GUARDRAILS,
  evaluateActionRisk,
  evaluateBrowserTargetRisk,
  validateSafeFsPath,
} from "../src/main/os/confirmGuard";

describe("Tier 4 Confirm Policy Guard", () => {
  it("hard-blocks destructive root/system shell commands", () => {
    const res = evaluateActionRisk({
      tool: "shell_exec",
      command: "sudo rm -rf /",
    });
    expect(res.hardBlocked).toBe(true);
    expect(res.risk).toBe("critical");
  });

  it("hard-blocks path traversal and protected OS system paths", () => {
    expect(validateSafeFsPath("../../etc/passwd").ok).toBe(false);
    expect(validateSafeFsPath("/etc/hosts").ok).toBe(false);
    expect(validateSafeFsPath("/").ok).toBe(false);
    expect(validateSafeFsPath("C:\\Windows\\System32").ok).toBe(false);

    const blocked = evaluateActionRisk({
      tool: "fs_organize",
      payload: { path: "/etc" },
    });
    expect(blocked.hardBlocked).toBe(true);
    expect(blocked.risk).toBe("critical");
  });

  it("forces Confirm for external message sends", () => {
    const res = evaluateActionRisk({
      tool: "telegram_send",
      target: "Telegram · Alex",
      payload: { text: "Ready for 8 PM" },
    });
    expect(res.hardBlocked).toBe(false);
    expect(res.requiresConfirm).toBe(true);
    expect(res.category).toBe("send");
    expect(res.risk).toBe("high");
  });

  it("forces Confirm for file deletions in safe user paths", () => {
    const res = evaluateActionRisk({
      tool: "fs_delete",
      target: "~/Downloads/old.zip",
      payload: { path: "~/Downloads/old.zip" },
    });
    expect(res.hardBlocked).toBe(false);
    expect(res.requiresConfirm).toBe(true);
    expect(res.category).toBe("delete");
  });

  it("forces Confirm for payments and form submissions", () => {
    const res = evaluateActionRisk({
      tool: "browser_submit_form",
      target: "Stripe Checkout",
    });
    expect(res.requiresConfirm).toBe(true);
    expect(res.risk).toBe("critical");
  });

  it("allows safe read-only native OS actions without Confirm", () => {
    const res = evaluateActionRisk(
      {
        tool: "fs_list",
        target: "~/Downloads",
        payload: { path: "~/Downloads" },
      },
      DEFAULT_GUARDRAILS,
    );
    expect(res.hardBlocked).toBe(false);
    expect(res.requiresConfirm).toBe(false);
    expect(res.category).toBe("safe");
    expect(res.risk).toBe("low");
  });

  it("gates web submit, send, delete, and purchase buttons in EN and RU", () => {
    expect(evaluateBrowserTargetRisk({ tag: "button", type: "submit", label: "Send message" })?.requiresConfirm).toBe(true);
    expect(evaluateBrowserTargetRisk({ tag: "button", label: "Delete account" })?.requiresConfirm).toBe(true);
    expect(evaluateBrowserTargetRisk({ tag: "button", label: "Buy now" })?.requiresConfirm).toBe(true);
    expect(evaluateBrowserTargetRisk({ tag: "button", label: "Удалить запись" })?.requiresConfirm).toBe(true);
    expect(evaluateBrowserTargetRisk({ tag: "button", label: "Отправить" })?.requiresConfirm).toBe(true);
    expect(evaluateBrowserTargetRisk({ tag: "input", isPassword: true, label: "[Protected]" })?.hardBlocked).toBe(true);
    expect(evaluateBrowserTargetRisk({ tag: "button", label: "Show release notes" })).toBeNull();
  });
});
