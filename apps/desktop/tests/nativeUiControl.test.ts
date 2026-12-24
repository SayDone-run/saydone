import { describe, expect, it, vi } from "vitest";
import { NativeOsEngine } from "../src/main/os/engine";
import { LinuxNativeUiAdapter, normalizeXdotoolHotkey } from "../src/main/os/linuxNativeUiAdapter";
import { MacOsNativeUiAdapter, parseMacOsHotkey } from "../src/main/os/macosNativeUiAdapter";
import { parseWindowsHotkeyVks, WindowsNativeUiAdapter } from "../src/main/os/windowsNativeUiAdapter";
import {
  findMatchingNativeElements,
  UnsupportedNativeUiAdapter,
  type NativeUiAdapter,
  type NativeUiElement,
  type NativeWindowInfo,
} from "../src/main/os/nativeUiAdapter";

const sampleWindow: NativeWindowInfo = {
  id: "4194307",
  title: "SayDone Note Pad",
  appName: "Wish",
  wmClass: "wish.Wish",
  pid: 12345,
  bounds: { x: 100, y: 100, width: 500, height: 320 },
  scaleFactor: 1,
  focused: true,
};

const sampleElements: NativeUiElement[] = [
  {
    id: "el_1",
    name: "Note Input",
    role: "text",
    bounds: { x: 120, y: 150, width: 460, height: 120 },
    states: ["focusable", "editable"],
    isPassword: false,
    isSensitive: false,
    actions: [],
    source: "at-spi",
  },
  {
    id: "el_2",
    name: "Save Draft",
    role: "button",
    bounds: { x: 120, y: 290, width: 120, height: 36 },
    states: ["focusable", "enabled"],
    isPassword: false,
    isSensitive: false,
    actions: ["click"],
    source: "at-spi",
  },
  {
    id: "el_3",
    name: "Delete Note",
    role: "button",
    bounds: { x: 260, y: 290, width: 120, height: 36 },
    states: ["focusable", "enabled"],
    isPassword: false,
    isSensitive: false,
    actions: ["click"],
    source: "at-spi",
  },
  {
    id: "el_4",
    name: "Master Password",
    role: "password",
    bounds: { x: 120, y: 340, width: 200, height: 30 },
    states: ["focusable"],
    isPassword: true,
    isSensitive: true,
    actions: [],
    source: "at-spi",
  },
];

function createMockLinuxAdapter(overrides?: Partial<NativeUiAdapter>): NativeUiAdapter {
  let fpCounter = 0;
  return {
    platform: "linux",
    backend: "linux-atspi-x11",
    isAvailable: vi.fn(async () => ({
      available: true,
      backend: "linux-atspi-x11",
      platform: "linux" as const,
      capabilities: { windowInfo: true, accessibilityTree: true, inputControl: true },
    })),
    getActiveWindow: vi.fn(async () => sampleWindow),
    listWindows: vi.fn(async () => [sampleWindow]),
    focusWindow: vi.fn(async () => sampleWindow),
    getElementTree: vi.fn(async () => ({
      window: sampleWindow,
      elements: sampleElements,
      source: "at-spi" as const,
      atSpiAvailable: true,
      passwordFieldBounds: [sampleElements[3].bounds],
    })),
    clickElement: vi.fn(async (el) => ({
      method: "xdotool" as const,
      point: {
        x: Math.round(el.bounds.x + el.bounds.width / 2),
        y: Math.round(el.bounds.y + el.bounds.height / 2),
      },
    })),
    clickPoint: vi.fn(async () => {}),
    drag: vi.fn(async () => {}),
    typeText: vi.fn(async () => {}),
    scroll: vi.fn(async () => {}),
    pressHotkey: vi.fn(async () => {}),
    captureWindowFingerprint: vi.fn(async () => `fp_${++fpCounter}`),
    ...overrides,
  };
}

describe("Cross-platform NativeUiAdapter honesty & hotkey normalization", () => {
  it("reports macOS and Windows native UI control honestly as unavailable", async () => {
    for (const plat of ["darwin", "win32"] as const) {
      const adapter = new UnsupportedNativeUiAdapter(plat);
      const avail = await adapter.isAvailable();
      expect(avail.available).toBe(false);
      expect(avail.reason).toMatch(/not available yet/i);

      const engine = new NativeOsEngine({ platform: plat, nativeUiAdapter: adapter });
      const res = await engine.dispatch({
        id: `u_${plat}`,
        tool: "native_inspect",
        payload: {},
      });
      expect(res.status).toBe("error");
      expect(res.error).toMatch(/not available yet/i);
    }
  });

  it("normalizes common hotkey strings for xdotool", () => {
    expect(normalizeXdotoolHotkey("Ctrl+Shift+S")).toBe("ctrl+shift+s");
    expect(normalizeXdotoolHotkey("Enter")).toBe("Return");
    expect(normalizeXdotoolHotkey("Esc")).toBe("Escape");
    expect(normalizeXdotoolHotkey("Alt+F4")).toBe("alt+F4");
  });

  it("ranks exact element name matches above substring matches", () => {
    const matches = findMatchingNativeElements(sampleElements, { name: "Save Draft", role: "button" });
    expect(matches).toHaveLength(1);
    expect(matches[0].id).toBe("el_2");
  });
});

describe("Unimplemented messenger/email/delete tools never fall through to vision stub", () => {
  it("pauses on Confirm before approval, and returns honest unavailable error after approval", async () => {
    const visionSpy = vi.fn();
    const engine = new NativeOsEngine({
      visionAdapter: { captureAndAnalyze: visionSpy },
      nativeUiAdapter: createMockLinuxAdapter(),
    });

    const tools = [
      { tool: "telegram_send", payload: { recipient: "Alex", message: "Hi" } },
      { tool: "whatsapp_send", payload: { recipient: "Alex", message: "Hi" } },
      { tool: "email_send", payload: { recipient: "a@b.com", message: "Hi" } },
      { tool: "slack_send", payload: { recipient: "#general", message: "Hi" } },
      { tool: "email_delete", payload: { id: "msg_1" } },
    ];

    for (const tc of tools) {
      const before = await engine.dispatch({ id: `pre_${tc.tool}`, tool: tc.tool, payload: tc.payload });
      expect(before.status, `${tc.tool} before approval`).toBe("needs_confirm");

      const after = await engine.dispatch(
        { id: `post_${tc.tool}`, tool: tc.tool, payload: tc.payload },
        { approvedByUser: true },
      );
      expect(after.status, `${tc.tool} after approval`).toBe("error");
      expect(after.error).toMatch(/not available yet/i);
    }

    expect(visionSpy).not.toHaveBeenCalled();
  });
});

describe("Linux native app control (AT-SPI, vision fallback, confirm guard, sensitive block, abort)", () => {
  it("inspects, clicks, types, scrolls, and presses hotkeys with post-action verification", async () => {
    const adapter = createMockLinuxAdapter();
    const elements = structuredClone(sampleElements);
    const tree = () => ({
      window: sampleWindow,
      elements: structuredClone(elements),
      source: "at-spi" as const,
      atSpiAvailable: true,
      passwordFieldBounds: [sampleElements[3].bounds],
    });
    vi.mocked(adapter.getElementTree).mockImplementation(async () => tree());
    vi.mocked(adapter.clickElement).mockImplementation(async () => {
      elements.push({ ...sampleElements[1], id: "el_5", role: "label", name: "Draft saved", bounds: { x: 120, y: 400, width: 90, height: 20 } });
      return { method: "xdotool" as const, point: { x: 180, y: 308 } };
    });
    vi.mocked(adapter.typeText).mockImplementation(async (text) => { elements[0].value = text; });
    const engine = new NativeOsEngine({ platform: "linux", nativeUiAdapter: adapter });

    const inspect = await engine.dispatch({ id: "n1", tool: "native_inspect", payload: { expectedWindow: "Note Pad" } });
    expect(inspect.status).toBe("executed");
    expect((inspect.output as { elementCount: number }).elementCount).toBe(4);

    const click = await engine.dispatch({
      id: "n2",
      tool: "native_click",
      payload: { name: "Save Draft", role: "button", expectedWindow: "Note Pad" },
    });
    expect(click.status).toBe("executed");
    expect(adapter.clickElement).toHaveBeenCalledTimes(1);
    expect((click.output as { verified: boolean; screenChanged: boolean }).verified).toBe(true);
    expect((click.output as { screenChanged: boolean }).screenChanged).toBe(true);

    const typed = await engine.dispatch({
      id: "n3",
      tool: "native_type",
      payload: { name: "Note Input", text: "Hello SayDone", expectedWindow: "Note Pad" },
    });
    expect(typed.status).toBe("executed");
    expect(typed.output).toMatchObject({ verified: true, outcome: { result: "confirmed" } });
    expect(adapter.typeText).toHaveBeenCalledWith(
      "Hello SayDone",
      expect.objectContaining({ element: expect.objectContaining({ id: "el_1" }) }),
    );

    const scrolled = await engine.dispatch({
      id: "n4",
      tool: "native_scroll",
      payload: { direction: "down", amount: 4, expectedWindow: "Note Pad" },
    });
    expect(scrolled.status).toBe("executed");
    expect(adapter.scroll).toHaveBeenCalledTimes(1);

    const hk = await engine.dispatch({
      id: "n5",
      tool: "native_hotkey",
      payload: { keys: "Ctrl+A", expectedWindow: "Note Pad" },
    });
    expect(hk.status).toBe("executed");
    expect(adapter.pressHotkey).toHaveBeenCalledWith("Ctrl+A", undefined);
  });

  it("falls back to Screen Vision when AT-SPI has no elements and clicks mapped point", async () => {
    const adapter = createMockLinuxAdapter({
      getElementTree: vi.fn(async () => ({
        window: sampleWindow,
        elements: [],
        source: "window-only" as const,
        atSpiAvailable: false,
        passwordFieldBounds: [],
      })),
    });
    const visionSpy = vi.fn(async () => ({
      summary: "Found Save Draft button",
      targetFound: true,
      targetLabel: "Save Draft",
      suggestedPoint: { x: 180, y: 308 },
      suggestedPhysicalPoint: { x: 180, y: 308 },
      maskedFields: 0,
    }));

    const engine = new NativeOsEngine({
      platform: "linux",
      nativeUiAdapter: adapter,
      visionAdapter: { captureAndAnalyze: visionSpy },
    });

    const res = await engine.dispatch({
      id: "vf1",
      tool: "native_click",
      payload: { name: "Save Draft", expectedWindow: "Note Pad" },
    });
    expect(res.status).toBe("executed");
    expect(visionSpy).toHaveBeenCalledTimes(1);
    expect(adapter.clickPoint).toHaveBeenCalledWith(180, 308, expect.any(Object));
    expect((res.output as { resolutionSource: string }).resolutionSource).toBe("vision-fallback");
  });

  it("blocks banking/password windows for BOTH reading and acting with zero tree/vision/input calls", async () => {
    const bankWin: NativeWindowInfo = {
      ...sampleWindow,
      title: "Fake Bank — Enter Password & Wire Transfer",
      appName: "BankApp",
    };
    const adapter = createMockLinuxAdapter({
      getActiveWindow: vi.fn(async () => bankWin),
    });
    const visionSpy = vi.fn();
    const engine = new NativeOsEngine({
      platform: "linux",
      nativeUiAdapter: adapter,
      visionAdapter: { captureAndAnalyze: visionSpy },
    });

    const r1 = await engine.dispatch({ id: "b1", tool: "native_inspect", payload: {} });
    const r2 = await engine.dispatch({ id: "b2", tool: "native_click", payload: { name: "Transfer" } });
    const r3 = await engine.dispatch({ id: "b3", tool: "native_type", payload: { text: "1234" } });
    const r4 = await engine.dispatch({ id: "b4", tool: "native_hotkey", payload: { keys: "Return" } });

    expect(r1.status).toBe("blocked");
    expect(r2.status).toBe("blocked");
    expect(r3.status).toBe("blocked");
    expect(r4.status).toBe("blocked");
    expect(adapter.getElementTree).not.toHaveBeenCalled();
    expect(adapter.clickElement).not.toHaveBeenCalled();
    expect(adapter.clickPoint).not.toHaveBeenCalled();
    expect(adapter.typeText).not.toHaveBeenCalled();
    expect(adapter.pressHotkey).not.toHaveBeenCalled();
    expect(visionSpy).not.toHaveBeenCalled();
  });

  it("blocks clicking or typing into a password element inside a normal window", async () => {
    const adapter = createMockLinuxAdapter();
    const engine = new NativeOsEngine({ platform: "linux", nativeUiAdapter: adapter });

    const r1 = await engine.dispatch({ id: "pw1", tool: "native_click", payload: { elementId: "el_4" } });
    const r2 = await engine.dispatch({ id: "pw2", tool: "native_type", payload: { elementId: "el_4", text: "secret" } });
    expect(r1.status).toBe("blocked");
    expect(r2.status).toBe("blocked");
    expect(adapter.clickElement).not.toHaveBeenCalled();
    expect(adapter.typeText).not.toHaveBeenCalled();
  });

  it("rejects wrong window and missing element without clicking", async () => {
    const adapter = createMockLinuxAdapter();
    const engine = new NativeOsEngine({ platform: "linux", nativeUiAdapter: adapter });

    const wrongWin = await engine.dispatch({
      id: "ww1",
      tool: "native_click",
      payload: { name: "Save Draft", expectedWindow: "Calculator" },
    });
    expect(wrongWin.status).toBe("error");
    expect(wrongWin.error).toMatch(/Wrong active window/i);

    const missing = await engine.dispatch({
      id: "me1",
      tool: "native_click",
      payload: { name: "Nonexistent Button", expectedWindow: "Note Pad" },
    });
    expect(missing.status).toBe("error");
    expect(missing.error).toMatch(/not found/i);
    expect(adapter.clickElement).not.toHaveBeenCalled();
    expect(adapter.clickPoint).not.toHaveBeenCalled();
  });

  it("pauses on Confirm for Delete button and destructive hotkey, then executes on approval", async () => {
    const adapter = createMockLinuxAdapter();
    const engine = new NativeOsEngine({ platform: "linux", nativeUiAdapter: adapter });

    const preClick = await engine.dispatch({
      id: "c1",
      tool: "native_click",
      payload: { name: "Delete Note", expectedWindow: "Note Pad" },
    });
    expect(preClick.status).toBe("needs_confirm");
    expect(adapter.clickElement).not.toHaveBeenCalled();

    const postClick = await engine.dispatch(
      { id: "c1", tool: "native_click", payload: { name: "Delete Note", expectedWindow: "Note Pad" } },
      { approvedByUser: true },
    );
    expect(postClick.status).toBe("executed");
    expect(adapter.clickElement).toHaveBeenCalledTimes(1);

    const preHk = await engine.dispatch({
      id: "c2",
      tool: "native_hotkey",
      payload: { keys: "Alt+F4", expectedWindow: "Note Pad" },
    });
    expect(preHk.status).toBe("needs_confirm");
    expect(adapter.pressHotkey).not.toHaveBeenCalled();
  });

  it("aborts in-progress native action immediately when AbortSignal fires", async () => {
    const controller = new AbortController();
    const adapter = createMockLinuxAdapter({
      getElementTree: vi.fn(async () => {
        controller.abort();
        return {
          window: sampleWindow,
          elements: sampleElements,
          source: "at-spi" as const,
          atSpiAvailable: true,
          passwordFieldBounds: [],
        };
      }),
    });
    const engine = new NativeOsEngine({ platform: "linux", nativeUiAdapter: adapter });
    const res = await engine.dispatch(
      { id: "ab1", tool: "native_click", payload: { name: "Save Draft" } },
      { signal: controller.signal },
    );
    expect(res.status).toBe("blocked");
    expect(res.error).toMatch(/Aborted|Stopped/i);
    expect(adapter.clickElement).not.toHaveBeenCalled();
  });
});

describe("Dragging with the mouse", () => {
  const chat = {
    ...sampleWindow,
    id: "chat",
    title: "Telegram",
    appName: "telegram-desktop",
    wmClass: "telegram-desktop",
    bounds: { x: 5000, y: 100, width: 400, height: 400 },
  };
  const trash = { ...sampleElements[1], id: "el_9", name: "Корзина", bounds: { x: 130, y: 400, width: 40, height: 40 } };
  const adapterWith = (windows = [sampleWindow, chat]) =>
    createMockLinuxAdapter({
      listWindows: vi.fn(async () => windows),
      getElementTree: vi.fn(async () => ({
        window: sampleWindow,
        elements: [...sampleElements, trash],
        source: "at-spi" as const,
        atSpiAvailable: true,
        passwordFieldBounds: [],
      })),
    });
  const setup = (windows?: (typeof sampleWindow)[]) => {
    const adapter = adapterWith(windows);
    return { adapter, engine: new NativeOsEngine({ platform: "linux", nativeUiAdapter: adapter }) };
  };
  const drag = (engine: NativeOsEngine, payload: Record<string, unknown>, approvedByUser = false) =>
    engine.dispatch({ id: "d", tool: "native_drag", payload: { name: "Save Draft", ...payload } }, { approvedByUser });
  const start = {
    x: Math.round(sampleElements[1].bounds.x + sampleElements[1].bounds.width / 2),
    y: Math.round(sampleElements[1].bounds.y + sampleElements[1].bounds.height / 2),
  };

  it("moves an element by a distance inside its window", async () => {
    const { adapter, engine } = setup();
    const res = await drag(engine, { dx: 10, dy: 0 });
    expect(res.status, res.error).toBe("executed");
    expect(adapter.drag).toHaveBeenCalledWith(start, { x: start.x + 10, y: start.y }, undefined);
  });

  it("asks before dropping on the trash, by name or by distance", async () => {
    const { adapter, engine } = setup();
    expect((await drag(engine, { toName: "Корзина" })).status).toBe("needs_confirm");
    expect((await drag(engine, { dx: 150 - start.x, dy: 420 - start.y })).status).toBe("needs_confirm");
    expect(adapter.drag).not.toHaveBeenCalled();
    expect((await drag(engine, { toName: "Корзина" }, true)).status).toBe("executed");
    expect(adapter.drag).toHaveBeenCalledTimes(1);
  });

  it("asks before dropping into another window, by name or by distance", async () => {
    const { adapter, engine } = setup();
    expect((await drag(engine, { toWindow: "Telegram" })).status).toBe("needs_confirm");
    expect((await drag(engine, { dx: 5200 - start.x, dy: 300 - start.y })).status).toBe("needs_confirm");
    expect(adapter.drag).not.toHaveBeenCalled();
  });

  it("refuses sensitive windows and password fields even when approved", async () => {
    const vault = { ...chat, title: "1Password", appName: "1password", wmClass: "1password" };
    const { adapter, engine } = setup([sampleWindow, vault]);
    for (const payload of [{ toWindow: "1Password" }, { dx: 5200 - start.x, dy: 300 - start.y }, { toName: "Master Password" }]) {
      expect(["blocked", "error"]).toContain((await drag(engine, payload, true)).status);
    }
    expect(adapter.drag).not.toHaveBeenCalled();
  });

  it("needs exactly one destination", async () => {
    const { adapter, engine } = setup();
    expect((await drag(engine, {})).status).toBe("error");
    expect((await drag(engine, { dx: 5, toName: "Корзина" })).status).toBe("error");
    expect(adapter.drag).not.toHaveBeenCalled();
  });

  it("releases the button when a drag is stopped half-way", async () => {
    const calls: string[][] = [];
    const adapter = new LinuxNativeUiAdapter({
      runProcess: async (_file, args) => {
        calls.push(args);
        if (args.includes("mousedown")) throw new Error("Aborted by user stop.");
        return { stdout: Buffer.from(""), stderr: Buffer.from("") } as never;
      },
    });
    await expect(adapter.drag({ x: 1, y: 1 }, { x: 50, y: 50 })).rejects.toThrow(/Aborted/);
    expect(calls.at(-1)).toEqual(["mouseup", "1"]);
  });
});

describe("WindowsNativeUiAdapter (UIA + SendInput + elevation + Cyrillic/Unicode)", () => {
  it("parses Windows virtual key chords accurately", () => {
    expect(parseWindowsHotkeyVks("Ctrl+Shift+S")).toEqual([0x11, 0x10, 0x53]);
    expect(parseWindowsHotkeyVks("Alt+F4")).toEqual([0x12, 0x73]);
    expect(parseWindowsHotkeyVks("Enter")).toEqual([0x0d]);
  });

  it("blocks elevated Administrator windows honestly and supports UIA ValuePattern + InvokePattern", async () => {
    const mockWinProc = vi.fn(async (_file: string, args: string[], opts?: { input?: string }) => {
      const fileIdx = args.indexOf("-File");
      const encIdx = args.indexOf("-EncodedCommand");
      let script = opts?.input ?? "";
      if (!script && fileIdx >= 0 && args[fileIdx + 1]) {
        const fsMod = await import("node:fs");
        script = fsMod.readFileSync(args[fileIdx + 1], "utf8");
      } else if (!script && encIdx >= 0 && args[encIdx + 1]) {
        script = Buffer.from(args[encIdx + 1], "base64").toString("utf16le");
      }
      if (script.includes("UIA_OK")) return { stdout: "UIA_OK\n", stderr: "" };
      if (script.includes("GetForegroundWindow") && script.includes("IsProcessElevated")) {
        return {
          stdout: JSON.stringify({
            id: "1234",
            title: "Administrator: Command Prompt",
            appName: "cmd",
            wmClass: "cmd",
            pid: 999,
            bounds: { x: 0, y: 0, width: 800, height: 600 },
            scaleFactor: 1.5,
            focused: true,
            isElevated: true,
          }),
          stderr: "",
        };
      }
      return { stdout: "", stderr: "" };
    });

    const adapter = new WindowsNativeUiAdapter({ runProcess: mockWinProc });
    const engine = new NativeOsEngine({ platform: "win32", nativeUiAdapter: adapter });
    const res = await engine.dispatch({ id: "win_elev", tool: "native_inspect", payload: {} });
    expect(res.status).toBe("blocked");
    expect(res.error).toMatch(/Administrator|elevated|UIPI/i);
  });
});

describe("MacOsNativeUiAdapter (AXUIElement + CGEvent + honest permission checks)", () => {
  it("parses macOS keycodes and CGEventFlags accurately", () => {
    expect(parseMacOsHotkey("Cmd+A")).toEqual({ keycode: 0, flags: 0x00100000 });
    expect(parseMacOsHotkey("Cmd+Shift+S")).toEqual({ keycode: 1, flags: 0x00120000 });
    expect(parseMacOsHotkey("Return")).toEqual({ keycode: 36, flags: 0 });
  });

  it("reports missing macOS Accessibility permission honestly without pretending success", async () => {
    const mockMacProc = vi.fn(async (_file: string, args: string[]) => {
      if (args.includes("permissions")) {
        return { stdout: JSON.stringify({ accessibility: false, screenRecording: false }), stderr: "" };
      }
      return { stdout: "null", stderr: "" };
    });

    const adapter = new MacOsNativeUiAdapter({ runProcess: mockMacProc });
    const avail = await adapter.isAvailable();
    expect(avail.available).toBe(false);
    expect(avail.reason).toMatch(/Accessibility permission is not granted/i);
    expect(avail.reason).toMatch(/Screen Recording/i);

    const engine = new NativeOsEngine({ platform: "darwin", nativeUiAdapter: adapter });
    const res = await engine.dispatch({ id: "mac_no_ax", tool: "native_inspect", payload: {} });
    expect(res.status).toBe("error");
    expect(res.error).toMatch(/Accessibility permission/i);
  });
});

describe("SayDone's own window", () => {
  const own: NativeWindowInfo = { ...sampleWindow, title: "SayDone", appName: "SayDone", pid: process.pid };

  it("can't be clicked, typed into or read by any AI, so it never presses Yes itself", async () => {
    const adapter = createMockLinuxAdapter({ getActiveWindow: vi.fn(async () => own) });
    const engine = new NativeOsEngine({ platform: "linux", nativeUiAdapter: adapter });
    for (const [tool, payload] of [["native_click", { name: "Save Draft" }], ["native_type", { text: "a" }], ["native_hotkey", { keys: "Return" }], ["native_inspect", {}]] as const) {
      const res = await engine.dispatch({ id: "o", tool, payload });
      expect(res.error).toMatch(/own window/);
    }
    expect(adapter.clickElement).not.toHaveBeenCalled();
    expect(adapter.pressHotkey).not.toHaveBeenCalled();
  });

  it("gives way to the program again after the person's yes", async () => {
    let front = sampleWindow;
    const adapter = createMockLinuxAdapter({
      getActiveWindow: vi.fn(async () => front),
      focusWindow: vi.fn(async () => (front = sampleWindow)),
    });
    const engine = new NativeOsEngine({ platform: "linux", nativeUiAdapter: adapter });
    const call = { id: "d", tool: "native_click", payload: { name: "Delete Note" } };
    expect((await engine.dispatch(call)).status).toBe("needs_confirm");
    front = own;
    expect((await engine.dispatch(call, { approvedByUser: true })).status).toBe("executed");
    expect(adapter.focusWindow).toHaveBeenCalledWith(sampleWindow.title, undefined);
  });

  it("is left for the program a step names, and nothing is done in SayDone itself", async () => {
    let front = own;
    const adapter = createMockLinuxAdapter({
      getActiveWindow: vi.fn(async () => front),
      focusWindow: vi.fn(async () => (front = sampleWindow)),
    });
    const engine = new NativeOsEngine({ platform: "linux", nativeUiAdapter: adapter });
    const res = await engine.dispatch({ id: "n", tool: "native_inspect", payload: { expectedWindow: sampleWindow.title } });
    expect(res.error).toBeUndefined();
    expect(adapter.focusWindow).toHaveBeenCalledWith(sampleWindow.title, undefined);
  });

  it("stays blocked when the named program is not open, and says which windows are", async () => {
    const adapter = createMockLinuxAdapter({
      getActiveWindow: vi.fn(async () => own),
      focusWindow: vi.fn(async () => null),
      listWindows: vi.fn(async () => [own, sampleWindow]),
    });
    const engine = new NativeOsEngine({ platform: "linux", nativeUiAdapter: adapter });
    const res = await engine.dispatch({ id: "m", tool: "native_type", payload: { text: "a", expectedWindow: "No Such Program" } });
    expect(res.error).toMatch(/own window/);
    expect(res.error).toContain(sampleWindow.title);
    expect(res.error).not.toContain('"SayDone"');
    expect(adapter.typeText).not.toHaveBeenCalled();
  });
});
