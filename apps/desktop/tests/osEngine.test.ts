import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { NativeOsEngine, resolveActionTier } from "../src/main/os/engine";

describe("4-Tier Native OS Engine (macOS, Windows & Linux)", () => {
  it("routes tools deterministically across Tiers 1, 2, 3, and 4", () => {
    expect(resolveActionTier("app_focus", false)).toBe("tier1_native_api");
    expect(resolveActionTier("fs_organize", false)).toBe("tier2_fs_browser");
    expect(resolveActionTier("screen_vision_inspect", false)).toBe("tier3_screen_vision");
    expect(resolveActionTier("telegram_send", true)).toBe("tier4_confirm_guard");
  });

  it("dispatches real native Tier 1 commands on macOS, Windows, and Linux", async () => {
    const macRunner = vi.fn().mockResolvedValue({ stdout: "Safari\n", stderr: "" });
    const macEngine = new NativeOsEngine({ platform: "darwin", execCommand: macRunner });
    const macUrl = await macEngine.dispatch({
      id: "m1",
      tool: "url_open",
      payload: { url: "https://saydone.run" },
    });
    expect(macUrl.status).toBe("executed");
    expect(macRunner).toHaveBeenCalledWith("open", ["https://saydone.run"]);

    const winRunner = vi.fn().mockResolvedValue({ stdout: "copied", stderr: "" });
    const winEngine = new NativeOsEngine({ platform: "win32", execCommand: winRunner });
    const winClip = await winEngine.dispatch({
      id: "w1",
      tool: "clipboard_write",
      payload: { text: "hello win" },
    });
    expect(winClip.status).toBe("executed");
    expect(winRunner.mock.calls[0][0]).toBe("powershell.exe");

    const linuxRunner = vi.fn().mockResolvedValue({ stdout: "Firefox\n", stderr: "" });
    const linuxEngine = new NativeOsEngine({ platform: "linux", execCommand: linuxRunner });
    const lxUrl = await linuxEngine.dispatch({
      id: "l1",
      tool: "url_open",
      payload: { url: "https://saydone.run" },
    });
    expect(lxUrl.status).toBe("executed");
    expect(linuxRunner).toHaveBeenCalledWith("xdg-open", ["https://saydone.run"]);

    const lxNotify = await linuxEngine.dispatch({
      id: "l2",
      tool: "notify",
      payload: { title: "SayDone", body: "Ready on Linux" },
    });
    expect(lxNotify.status).toBe("executed");
    expect(linuxRunner).toHaveBeenCalledWith("notify-send", ["--", "SayDone", "Ready on Linux"]);

    const lxFocus = await linuxEngine.dispatch({
      id: "l3",
      tool: "app_focus",
      payload: { app: "Firefox" },
    });
    expect(lxFocus.status).toBe("executed");
    expect(linuxRunner).toHaveBeenCalledWith("wmctrl", ["-a", "Firefox"]);
  });

  it("executes real Tier 2 filesystem list, search, read_preview, and organize safely", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "saydone-fs-"));
    try {
      await fs.writeFile(path.join(tmpDir, "notes.txt"), "SayDone Q4 notes", "utf8");
      await fs.writeFile(path.join(tmpDir, "photo.png"), "fake-png", "utf8");
      await fs.writeFile(path.join(tmpDir, "archive.zip"), "fake-zip", "utf8");

      const engine = new NativeOsEngine({ platform: "linux" });

      const listed = await engine.dispatch({
        id: "fs1",
        tool: "fs_list",
        payload: { path: tmpDir },
      });
      expect(listed.status).toBe("executed");

      const searched = await engine.dispatch({
        id: "fs2",
        tool: "fs_search",
        payload: { path: tmpDir, query: "notes" },
      });
      expect(searched.status).toBe("executed");
      expect((searched.output as { matches: string[] }).matches).toHaveLength(1);

      const preview = await engine.dispatch({
        id: "fs3",
        tool: "fs_read_preview",
        payload: { path: path.join(tmpDir, "notes.txt") },
      });
      expect(preview.status).toBe("executed");
      expect((preview.output as { preview: string }).preview).toBe("SayDone Q4 notes");

      const organizeConfirm = await engine.dispatch({
        id: "fs4",
        tool: "fs_organize",
        payload: { path: tmpDir },
      });
      expect(organizeConfirm.status).toBe("needs_confirm");

      const organized = await engine.dispatch(
        {
          id: "fs4",
          tool: "fs_organize",
          payload: { path: tmpDir },
        },
        { approvedByUser: true },
      );
      expect(organized.status).toBe("executed");
      expect((organized.output as { movedCount: number }).movedCount).toBe(3);

      const docExists = await fs.stat(path.join(tmpDir, "Documents", "notes.txt"));
      expect(docExists.isFile()).toBe(true);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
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

  it("invokes Tier 3 Smart Screen Vision adapter when needed", async () => {
    const captureAndAnalyze = vi.fn().mockResolvedValue({
      summary: "Detected Submit button at (640, 420)",
      suggestedPoint: { x: 640, y: 420 },
      maskedFields: 1,
    });

    const engine = new NativeOsEngine({
      platform: "linux",
      visionAdapter: { captureAndAnalyze },
    });

    const tier3 = await engine.dispatch({
      id: "act_vision",
      tool: "screen_vision_inspect",
      payload: { prompt: "Find the export button" },
    });
    expect(tier3.status).toBe("executed");
    expect(tier3.tier).toBe("tier3_screen_vision");
    expect(captureAndAnalyze).toHaveBeenCalledWith("Find the export button", expect.objectContaining({ mode: "inspect" }));
  });
});
