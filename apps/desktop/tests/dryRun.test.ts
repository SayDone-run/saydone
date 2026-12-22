import { describe, expect, it, vi } from "vitest";
import { DryRunController, isReadOnlyTool } from "../src/main/control/dryRun";
import { NativeOsEngine } from "../src/main/os/engine";

describe("Dry Run mode", () => {
  it("classifies read-only vs mutating tools strictly", () => {
    expect(isReadOnlyTool("browser_snapshot")).toBe(true);
    expect(isReadOnlyTool("browser_read_page")).toBe(true);
    expect(isReadOnlyTool("fs_list")).toBe(true);

    expect(isReadOnlyTool("browser_click")).toBe(false);
    expect(isReadOnlyTool("browser_type")).toBe(false);
    expect(isReadOnlyTool("browser_navigate")).toBe(false);
    expect(isReadOnlyTool("fs_organize")).toBe(false);
    expect(isReadOnlyTool("mail_send")).toBe(false);
    expect(isReadOnlyTool("shell_exec")).toBe(false);
  });

  it("highlights browser targets without clicking or typing and records the plan", async () => {
    const clickSpy = vi.fn();
    const typeSpy = vi.fn();
    const highlightTargetOnly = vi.fn(async (target: string | number) => ({
      label: `Button ${target}`,
      highlighted: true,
      bbox: { x: 100, y: 200, width: 120, height: 36 },
    }));
    const fakeBrowser = {
      click: clickSpy,
      type: typeSpy,
      highlightTargetOnly,
      inspectTarget: vi.fn(async () => ({ label: "Submit", selector: "#submit", tag: "button" })),
      snapshot: vi.fn(async () => ({ url: "http://127.0.0.1/test", title: "Test", elements: [] })),
    } as any;

    const dryRun = new DryRunController();
    dryRun.setEnabled(true);

    const engine = new NativeOsEngine({
      browserEngine: fakeBrowser,
      dryRunController: dryRun,
    });

    // Read-only snapshot still executes
    const snapRes = await engine.dispatch({ id: "1", tool: "browser_snapshot", payload: {} });
    expect(snapRes.status).toBe("executed");
    expect(fakeBrowser.snapshot).toHaveBeenCalledTimes(1);

    // Mutating click is simulated and highlighted, never clicked
    const clickRes = await engine.dispatch({
      id: "2",
      tool: "browser_click",
      payload: { target: "#go" },
    });
    expect(clickRes.status).toBe("executed");
    expect((clickRes.output as any).dryRun).toBe(true);
    expect((clickRes.output as any).executed).toBe(false);
    expect(clickSpy).not.toHaveBeenCalled();
    expect(highlightTargetOnly).toHaveBeenCalledTimes(1);

    // Mutating type is simulated and highlighted, never typed
    const typeRes = await engine.dispatch({
      id: "3",
      tool: "browser_type",
      payload: { target: "#name", text: "Hello" },
    });
    expect((typeRes.output as any).dryRun).toBe(true);
    expect((typeRes.output as any).executed).toBe(false);
    expect(typeSpy).not.toHaveBeenCalled();

    // Mutating navigate is never executed
    const navRes = await engine.dispatch({
      id: "4",
      tool: "browser_navigate",
      payload: { url: "https://example.com" },
    });
    expect((navRes.output as any).dryRun).toBe(true);
    expect((navRes.output as any).executed).toBe(false);

    expect(dryRun.getPlan()).toHaveLength(3);
    expect(dryRun.getPlan()[0].highlighted).toBe(true);
  });

  it("blocks file organization and sends in dry run without mutating anything", async () => {
    const dryRun = new DryRunController();
    dryRun.setEnabled(true);
    const engine = new NativeOsEngine({ dryRunController: dryRun });

    const res = await engine.dispatch({
      id: "5",
      tool: "fs_organize",
      payload: { path: "/tmp/nonexistent-dryrun-test" },
    });
    expect(res.status).toBe("executed");
    expect((res.output as any).dryRun).toBe(true);
    expect((res.output as any).executed).toBe(false);
    expect(dryRun.getPlan()).toHaveLength(1);
  });
});
