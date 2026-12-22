import { describe, expect, it } from "vitest";
import { clampRect, clampSize, hudBounds, settingsBounds, SETTINGS_MIN } from "../src/main/windowGeometry";

const work = (w: number, h: number, x = 0, y = 0) => ({ x, y, width: w, height: h });
const inside = (r: { x: number; y: number; width: number; height: number }, a: ReturnType<typeof work>) =>
  r.x >= a.x && r.y >= a.y && r.x + r.width <= a.x + a.width && r.y + r.height <= a.y + a.height;
const hud = (wa: ReturnType<typeof work>) => ({ x: Math.round(wa.x + (wa.width - 660) / 2), y: wa.y + 42, width: 660, height: 480 });

describe("window geometry", () => {
  for (const [w, h] of [[1280, 720], [1440, 900], [1920, 1080], [2560, 1440], [1024, 640]]) {
    it(`settings fits and is centred on ${w}x${h}`, () => {
      const wa = work(w, h - 25, 0, 25);
      const b = settingsBounds(hud(wa), wa);
      expect(inside(b, wa)).toBe(true);
      expect(b.width).toBeGreaterThan(w * 0.8);
      expect(Math.abs(b.x + b.width / 2 - w / 2)).toBeLessThanOrEqual(1);
    });
  }
  it("has no fixed width cap on huge displays", () => {
    const wa = work(5120, 2880);
    expect(settingsBounds(hud(wa), wa).width).toBeGreaterThan(4000);
  });
  it("clamps a remembered size that is larger than the current display", () => {
    const wa = work(1280, 720);
    const b = settingsBounds(hud(wa), wa, { width: 2400, height: 1400 });
    expect(inside(b, wa)).toBe(true);
  });
  it("uses the remembered size when it fits and honours the minimum", () => {
    const wa = work(1920, 1080);
    expect(settingsBounds(hud(wa), wa, { width: 1000, height: 700 })).toMatchObject({ width: 1000, height: 700 });
    expect(settingsBounds(hud(wa), wa, { width: 10, height: 10 })).toMatchObject(SETTINGS_MIN);
  });
  it("ignores garbage sizes from the renderer", () => {
    const wa = work(1440, 900);
    const s = clampSize({ width: Number.NaN, height: Infinity }, wa, { width: 300, height: 200 });
    expect(s).toEqual({ width: 300, height: 200 });
    expect(inside(clampRect({ x: -9999, y: 99999, width: 99999, height: -5 }, wa), wa)).toBe(true);
  });
  it("respects work areas on a second display with an offset", () => {
    const wa = work(1280, 720, 1920, 100);
    const b = settingsBounds({ x: 2000, y: 150, width: 660, height: 480 }, wa);
    expect(inside(b, wa)).toBe(true);
  });
  it("grows the HUD for long content but stays in the work area", () => {
    const wa = work(1440, 900);
    expect(hudBounds(hud(wa), 300, wa).height).toBe(480);
    expect(hudBounds(hud(wa), 700, wa).height).toBe(700);
    const big = hudBounds(hud(wa), 5000, wa);
    expect(inside(big, wa)).toBe(true);
    expect(big.width).toBe(660);
  });
});
