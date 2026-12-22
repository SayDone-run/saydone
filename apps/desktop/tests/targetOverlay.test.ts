import { describe, expect, it, vi } from "vitest";
import { OverlayStateStore, toDisplayLocalPayload } from "../src/main/overlay/targetOverlayManager";

describe("Orbit Core Target Follower Overlay State", () => {
  it("emits highlight and clear events when enabled", () => {
    const store = new OverlayStateStore({ enabled: true, autoClearMs: 0 });
    const events: Array<{ event: string; label?: string }> = [];
    store.subscribe((event, payload) => {
      events.push({ event, label: payload?.actionLabel });
    });

    const ok = store.highlight({
      x: 120.6,
      y: 240.2,
      width: 300.4,
      height: 44.8,
      actionLabel: 'Clicking "Search"',
      state: "acting",
    });

    expect(ok).toBe(true);
    expect(store.getState().activeTarget).toMatchObject({
      x: 120.6,
      y: 240.2,
      width: 300.4,
      height: 44.8,
      actionLabel: 'Clicking "Search"',
      state: "acting",
    });

    store.clear();
    expect(store.getState().activeTarget).toBeNull();
    expect(events).toEqual([
      { event: "highlight", label: 'Clicking "Search"' },
      { event: "clear", label: undefined },
    ]);
  });

  it("ignores highlights when Follow active target is disabled and clears immediately on toggle off", () => {
    const store = new OverlayStateStore({ enabled: true, autoClearMs: 0 });
    const events: string[] = [];
    store.subscribe((e) => events.push(e));

    store.highlight({
      x: 10,
      y: 20,
      width: 100,
      height: 36,
      actionLabel: 'Typing into "Search"',
      state: "acting",
    });
    expect(store.getState().activeTarget).not.toBeNull();

    store.setEnabled(false);
    expect(store.getState().enabled).toBe(false);
    expect(store.getState().activeTarget).toBeNull();

    const accepted = store.highlight({
      x: 50,
      y: 50,
      width: 80,
      height: 30,
      actionLabel: "Should be ignored",
      state: "acting",
    });
    expect(accepted).toBe(false);
    expect(events).toEqual(["highlight", "clear"]);
  });

  it("auto-clears active highlight after configured timeout", () => {
    vi.useFakeTimers();
    const store = new OverlayStateStore({ enabled: true, autoClearMs: 1200 });
    store.highlight({
      x: 100,
      y: 100,
      width: 200,
      height: 40,
      actionLabel: "Reading page",
      state: "thinking",
    });
    expect(store.getState().activeTarget).not.toBeNull();

    vi.advanceTimersByTime(1250);
    expect(store.getState().activeTarget).toBeNull();
    vi.useRealTimers();
  });

  it("translates global screen DIP coordinates to secondary display local bounds", () => {
    const local = toDisplayLocalPayload(
      {
        x: -1200,
        y: 340,
        width: 180,
        height: 40,
        actionLabel: 'Clicking "Submit"',
        state: "acting",
      },
      { x: -1440, y: 100, width: 1440, height: 900 },
    );
    expect(local.x).toBe(240);
    expect(local.y).toBe(240);
    expect(local.width).toBe(180);
    expect(local.height).toBe(40);
  });
});
