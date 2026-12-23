import { describe, expect, it, vi } from "vitest";
import { NativeOsEngine } from "../src/main/os/engine";
import { splitByLetters } from "../src/main/os/linuxNativeUiAdapter";
import type { NativeElementTreeResult, NativeUiAdapter, NativeUiElement, NativeWindowInfo } from "../src/main/os/nativeUiAdapter";
import { isDisabled, judge, looksLikeError, pickElement } from "../src/main/os/screenMap";

const window: NativeWindowInfo = { id: "1", title: "Orders", appName: "Orders", bounds: { x: 0, y: 0, width: 800, height: 600 }, scaleFactor: 1, focused: true };
let next = 0;
const el = (name: string, over: Partial<NativeUiElement> = {}): NativeUiElement => ({
  id: `el_${++next}`, name, role: "button", bounds: { x: 10, y: next * 40, width: 100, height: 30 },
  states: ["enabled", "sensitive", "showing", "visible"], isPassword: false, isSensitive: false, actions: [], source: "at-spi", ...over,
});
const map = (elements: NativeUiElement[], win = window): NativeElementTreeResult => ({ window: win, elements, source: "at-spi", atSpiAvailable: true, passwordFieldBounds: [] });

describe("choosing a control", () => {
  it("takes the exact name before longer ones", () => {
    const save = el("Save");
    expect(pickElement([el("Save as"), save, el("Save all")], { name: "save" })).toEqual({ kind: "one", element: save });
  });
  it("does not guess between equal ones, but counts a button and its label once", () => {
    expect(pickElement([el("Open"), el("Open")], { name: "Open" }).kind).toBe("several");
    const button = el("Open");
    expect(pickElement([button, el("Open", { role: "label", bounds: button.bounds })], { name: "Open" })).toEqual({ kind: "one", element: button });
  });
  it("does not trust a number whose control has another name by now", () => {
    const pay = el("Pay now");
    expect(pickElement([pay, el("Next")], { elementId: pay.id, name: "Next" })).toMatchObject({ kind: "one", element: { name: "Next" } });
  });
  it("sees that a control is switched off", () => {
    expect(isDisabled(el("Next", { states: ["showing", "visible"] }))).toBe(true);
    expect(isDisabled(el("Next", { source: "uia", states: ["disabled"] }))).toBe(true);
    expect(isDisabled(el("Next"))).toBe(false);
  });
});

describe("judging what happened", () => {
  const a = el("A"), b = el("B"), c = el("C");
  const run = (before: NativeUiElement[], after: NativeUiElement[], over = {}) =>
    judge({ kind: "click", target: before[0], before: map(before), after: map(after), ...over }).result;

  it("tells an answer, silence and an error apart", () => {
    expect(run([a, b, c], [a, b, c, el("Draft saved", { role: "label" })])).toBe("changed");
    expect(run([a, b, c], [a, b, c])).toBe("no_change");
    expect(run([a, b, c], [a, b, c], { pictureChanged: true })).toBe("unclear");
    expect(run([a, b, c], [a, b, c, el("Не удалось сохранить", { role: "label" })])).toBe("error_on_screen");
  });
  it("does not take a running clock or the focus for an answer", () => {
    const clock = el("12:41", { role: "label" });
    expect(run([a, b, clock], [{ ...a, states: [...a.states, "focused"] }, b, { ...clock, name: "12:42" }])).toBe("no_change");
  });
  it("asks a tick itself", () => {
    const tick = el("Show totals", { role: "checkbox" });
    expect(run([tick, b, c], [{ ...tick, states: [...tick.states, "checked"] }, b, c])).toBe("confirmed");
    expect(run([tick, b, c], [tick, b, c, el("Tip", { role: "label" })])).toBe("no_change");
  });
  it("compares the field with the typed text and keeps the text out of the note", () => {
    const field = el("Code", { role: "text", value: "" });
    const judged = (value: string) => judge({ kind: "type", target: field, typed: "AB-12345", before: map([field, b, c]), after: map([{ ...field, value }, b, c]) });
    expect(judged("AB-12345").result).toBe("confirmed");
    expect(judged("AB-12").result).toBe("no_change");
    expect(judged("AB-12").note).not.toContain("AB-1");
  });
  it("knows errors in several languages", () => {
    for (const t of ["Error: no space", "Ошибка записи", "Fehlgeschlagen", "Échec de l’envoi", "No se pudo guardar"]) expect(looksLikeError(t), t).toBe(true);
    for (const t of ["No errors", "Без ошибок", "Terror films", "Saved"]) expect(looksLikeError(t), t).toBe(false);
  });
});

describe("the engine", () => {
  const engineWith = (elements: NativeUiElement[], over: Partial<NativeUiAdapter> = {}) => {
    const adapter = {
      platform: "linux", backend: "test", isAvailable: async () => ({ available: true, backend: "test", platform: "linux", capabilities: { windowInfo: true, accessibilityTree: true, inputControl: true } }),
      getActiveWindow: async () => window, listWindows: async () => [window], focusWindow: async () => window,
      getElementTree: async () => map(elements), clickElement: vi.fn(), clickPoint: vi.fn(), typeText: vi.fn(), ...over,
    } as unknown as NativeUiAdapter;
    return { adapter, engine: new NativeOsEngine({ platform: "linux", nativeUiAdapter: adapter }) };
  };
  it("clicks nothing when two controls fit or the control is off", async () => {
    for (const elements of [[el("Open"), el("Open")], [el("Open", { states: ["showing", "visible"] })]]) {
      const { adapter, engine } = engineWith(elements);
      const res = await engine.dispatch({ id: "x", tool: "native_click", payload: { name: "Open" } });
      expect(res.status).toBe("error");
      expect(adapter.clickElement).not.toHaveBeenCalled();
    }
  });
  it("does not type when the cursor is in a password field", async () => {
    const { adapter, engine } = engineWith([el("", { role: "password", isPassword: true, isSensitive: true, states: ["focused", "showing"] })]);
    const res = await engine.dispatch({ id: "x", tool: "native_type", payload: { text: "hello" } });
    expect(res.status).not.toBe("executed");
    expect(adapter.typeText).not.toHaveBeenCalled();
  });
});

it("splits a text so that every piece has few enough different letters", () => {
  const text = "Съешь ещё этих булок 🙂 and tea";
  const parts = splitByLetters(text, 5);
  expect(parts.join("")).toBe(text);
  for (const p of parts) expect(new Set([...p].filter((c) => c > "\x7f")).size).toBeLessThanOrEqual(5);
});
