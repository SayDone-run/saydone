import { describe, expect, it, vi } from "vitest";
import { NativeOsEngine, resolveActionTier } from "../src/main/os/engine";

describe("4-Tier Native OS Engine", () => {
  it("routes tools deterministically across Tiers 1, 2, 3, and 4", () => {
    expect(resolveActionTier("app_focus", false)).toBe("tier1_native_api");
    expect(resolveActionTier("browser_group_tabs", false)).toBe("tier2_fs_browser");
    expect(resolveActionTier("screen_vision_inspect", false)).toBe("tier3_screen_vision");
    expect(resolveActionTier("telegram_send", true)).toBe("tier4_confirm_guard");
  });

  it("pauses external sends at Tier 4 Confirm Gate until approved", async () => {
    const engine = new NativeOsEngine({ platform: "linux" });

    const first = await engine.dispatch({
      id: "act_1",
      tool: "telegram_send",
      title: "Send Telegram message",
      target: "Telegram · Alex",
      payload: { recipient: "Alex", message: "On my way" },
    });

    expect(first.status).toBe("needs_confirm");
    expect(first.tier).toBe("tier4_confirm_guard");
    expect(first.proposedAction?.requiresConfirm).toBe(true);

    const afterApproval = await engine.dispatch(
      {
        id: "act_1",
        tool: "telegram_send",
        title: "Send Telegram message",
        target: "Telegram · Alex",
        payload: { recipient: "Alex", message: "On my way" },
      },
      { approvedByUser: true },
    );

    expect(afterApproval.status).toBe("executed");
  });

  it("hard-blocks destructive sudo commands even if approvedByUser is true", async () => {
    const engine = new NativeOsEngine({ platform: "linux" });
    const res = await engine.dispatch(
      {
        id: "act_sudo",
        tool: "shell_exec",
        payload: { command: "sudo rm -rf /" },
      },
      { approvedByUser: true },
    );
    expect(res.status).toBe("blocked");
    expect(res.tier).toBe("tier4_confirm_guard");
  });

  it("executes Tier 2 browser grouping and Tier 3 Smart Screen Vision fallback", async () => {
    const captureAndAnalyze = vi.fn().mockResolvedValue({
      summary: "Detected Submit button at (640, 420)",
      suggestedPoint: { x: 640, y: 420 },
      maskedFields: 1,
    });

    const engine = new NativeOsEngine({
      platform: "linux",
      visionAdapter: { captureAndAnalyze },
    });

    const tier2 = await engine.dispatch({
      id: "act_tabs",
      tool: "browser_group_tabs",
      payload: { keepPinned: 3 },
    });
    expect(tier2.status).toBe("executed");
    expect(tier2.tier).toBe("tier2_fs_browser");

    const tier3 = await engine.dispatch({
      id: "act_vision",
      tool: "screen_vision_inspect",
      payload: { prompt: "Find the export button" },
    });
    expect(tier3.status).toBe("executed");
    expect(tier3.tier).toBe("tier3_screen_vision");
    expect(captureAndAnalyze).toHaveBeenCalledWith("Find the export button");
  });
});
