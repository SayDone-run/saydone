import { describe, expect, it } from "vitest";
import { computeOutline, outlineVisibility, pageZoom, toScreenRect, viewportOrigin } from "../src/shared/targetGeometry";
import { CdpBrowserEngine } from "../src/main/browser/cdpEngine";

const M = { screenX: 0, screenY: 0, outerWidth: 1280, outerHeight: 720, innerWidth: 1280, innerHeight: 633, devicePixelRatio: 1 };

describe("coordinate conversion", () => {
  it("maps CSS viewport px to screen DIP at 100% zoom, scale 1", () => {
    expect(viewportOrigin(M)).toEqual({ x: 0, y: 87 });
    expect(toScreenRect({ x: 266, y: 24, width: 404, height: 32 }, M)).toEqual({ x: 266, y: 111, width: 404, height: 32 });
  });
  it("accounts for 125% page zoom (innerWidth shrinks, dpr grows)", () => {
    const z = { ...M, innerWidth: 1024, innerHeight: 506.4, devicePixelRatio: 1.25 };
    expect(pageZoom(z)).toBeCloseTo(1.25);
    const r = toScreenRect({ x: 100, y: 40, width: 200, height: 20 }, z);
    expect(r.x).toBeCloseTo(125); expect(r.y).toBeCloseTo(87 + 50); expect(r.width).toBeCloseTo(250); expect(r.height).toBeCloseTo(25);
  });
  it("separates display scale 2 from page zoom", () => {
    const hi = { ...M, devicePixelRatio: 2 };
    expect(pageZoom(hi, 2)).toBe(1);
    expect(toScreenRect({ x: 10, y: 10, width: 50, height: 20 }, hi, 2)).toEqual({ x: 10, y: 97, width: 50, height: 20 });
    expect(pageZoom({ ...M, devicePixelRatio: 2.5 }, 2)).toBeCloseTo(1.25);
  });
  it("follows window moves via screenX/screenY", () => {
    expect(toScreenRect({ x: 0, y: 0, width: 10, height: 10 }, { ...M, screenX: 300, screenY: 120 })).toMatchObject({ x: 300, y: 207 });
  });
});

describe("outline box", () => {
  it("keeps an equal gap on every side and adds the gap to the element radius", () => {
    const b = computeOutline({ x: 100, y: 50, width: 200, height: 30 }, 6, 4, 1, 1);
    expect(b).toEqual({ x: 95, y: 45, width: 210, height: 40, radius: 11, line: 1 });
  });
  it("snaps edges to device pixels at fractional positions", () => {
    const b = computeOutline({ x: 100.3, y: 50.6, width: 199.5, height: 30.2 }, 0, 4, 2, 1);
    for (const v of [b.x, b.y, b.x + b.width, b.y + b.height]) expect((v * 2) % 1).toBe(0);
  });
  it("caps radius for pill-shaped fields", () => {
    expect(computeOutline({ x: 0, y: 0, width: 300, height: 36 }, 999, 4, 1).radius).toBe(23);
  });
});

describe("hide rules", () => {
  const vp = { width: 1280, height: 633 };
  const ok = { x: 10, y: 10, width: 100, height: 30 };
  it("shows a fully visible, connected element", () => {
    expect(outlineVisibility({ rect: ok, viewport: vp, connected: true, visibleRect: ok })).toEqual({ show: true });
  });
  it.each([
    ["missing", { rect: null, viewport: vp, connected: true }],
    ["detached", { rect: ok, viewport: vp, connected: false }],
    ["invalid", { rect: { ...ok, width: Number.NaN }, viewport: vp, connected: true }],
    ["invalid", { rect: { ...ok, width: 0 }, viewport: vp, connected: true }],
    ["offscreen", { rect: { ...ok, y: 900 }, viewport: vp, connected: true }],
    ["clipped", { rect: { ...ok, y: 620 }, viewport: vp, connected: true }],
    ["clipped", { rect: ok, viewport: vp, connected: true, visibleRect: { ...ok, height: 12 } }],
    ["stale", { rect: ok, viewport: vp, connected: true, ageMs: 900 }],
    ["blocked", { rect: ok, viewport: vp, connected: true, blocked: true }],
  ] as const)("hides when %s", (reason, input) => {
    expect(outlineVisibility(input)).toEqual({ show: false, reason });
  });
});

describe("live tracking samples", () => {
  it("emits a hidden update when the element is removed and stops on a sensitive URL", () => {
    const events: unknown[] = [];
    let cleared = 0;
    const eng = new CdpBrowserEngine({ onTargetHighlight: (p) => events.push(p), onTargetClear: () => cleared++ });
    eng.beginTrackingForTest('Typing into "Search"');
    const live = eng.handleTrackSample({ connected: true, href: "https://example.com/", rect: { x: 10, y: 10, width: 100, height: 30 }, visibleRect: { x: 10, y: 10, width: 100, height: 30 }, radius: 4, metrics: M });
    expect(live).toMatchObject({ hidden: false, tracking: true, x: 10, y: 97, radius: 4 });
    const gone = eng.handleTrackSample({ connected: false, href: "https://example.com/", rect: null, visibleRect: null, radius: 0, metrics: M });
    expect(gone).toMatchObject({ hidden: true, hideReason: "detached" });
    const bank = eng.handleTrackSample({ connected: true, href: "https://my.1password.com/vaults", rect: { x: 10, y: 10, width: 100, height: 30 }, visibleRect: null, radius: 0, metrics: M });
    expect(bank).toBeNull();
    expect(cleared).toBe(1);
    expect(eng.handleTrackSample({ connected: true, href: "https://example.com/", rect: null, visibleRect: null, radius: 0, metrics: M })).toBeNull();
  });
});
