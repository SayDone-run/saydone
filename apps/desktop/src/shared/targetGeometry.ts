/**
 * Pure geometry for the Orbit Core target outline.
 * Units: CSS px of the page (rect), DIP of the screen (output). Page zoom and
 * display scale are derived from devicePixelRatio and the display scale factor.
 */
export interface Rect { x: number; y: number; width: number; height: number; }

export interface PageMetrics {
  screenX: number;
  screenY: number;
  outerWidth: number;
  outerHeight: number;
  innerWidth: number;
  innerHeight: number;
  /** window.devicePixelRatio inside the page (display scale x page zoom). */
  devicePixelRatio?: number;
}

export function pageZoom(m: PageMetrics, displayScale = 1): number {
  const dpr = m.devicePixelRatio ?? displayScale;
  const z = dpr / (displayScale || 1);
  return Number.isFinite(z) && z > 0 ? z : 1;
}

/** Screen DIP position of the page viewport's top-left corner. */
export function viewportOrigin(m: PageMetrics, displayScale = 1): { x: number; y: number } {
  const z = pageZoom(m, displayScale);
  const sideChrome = Math.max(0, (m.outerWidth - m.innerWidth * z) / 2);
  const topChrome = Math.max(0, m.outerHeight - m.innerHeight * z - sideChrome);
  return { x: m.screenX + sideChrome, y: m.screenY + topChrome };
}

/** CSS viewport rect -> screen DIP rect (no rounding; snap at draw time). */
export function toScreenRect(r: Rect, m: PageMetrics, displayScale = 1): Rect {
  const z = pageZoom(m, displayScale);
  const o = viewportOrigin(m, displayScale);
  return { x: o.x + r.x * z, y: o.y + r.y * z, width: r.width * z, height: r.height * z };
}

export type HideReason = "missing" | "invalid" | "detached" | "offscreen" | "clipped" | "stale" | "blocked";

export interface VisibilityInput {
  rect: Rect | null | undefined;
  viewport: { width: number; height: number };
  connected: boolean;
  /** Visible part of the element after clipping by scroll containers/iframes (CSS px). */
  visibleRect?: Rect | null;
  ageMs?: number;
  staleAfterMs?: number;
  blocked?: boolean;
}

/** Decide whether the outline may be drawn. Hide whenever bounds cannot be trusted. */
export function outlineVisibility(i: VisibilityInput): { show: true } | { show: false; reason: HideReason } {
  if (i.blocked) return { show: false, reason: "blocked" };
  if (!i.connected) return { show: false, reason: "detached" };
  const r = i.rect;
  if (!r) return { show: false, reason: "missing" };
  const vals = [r.x, r.y, r.width, r.height];
  if (vals.some((v) => !Number.isFinite(v)) || r.width < 2 || r.height < 2) return { show: false, reason: "invalid" };
  if ((i.ageMs ?? 0) > (i.staleAfterMs ?? 600)) return { show: false, reason: "stale" };
  const vw = i.viewport.width, vh = i.viewport.height;
  if (r.x + r.width <= 0 || r.y + r.height <= 0 || r.x >= vw || r.y >= vh) return { show: false, reason: "offscreen" };
  const tol = 0.5;
  if (r.x < -tol || r.y < -tol || r.x + r.width > vw + tol || r.y + r.height > vh + tol) return { show: false, reason: "clipped" };
  const v = i.visibleRect;
  if (v && (Math.abs(v.width - r.width) > tol || Math.abs(v.height - r.height) > tol)) return { show: false, reason: "clipped" };
  return { show: true };
}

export interface OutlineBox { x: number; y: number; width: number; height: number; radius: number; line: number; }

/**
 * Outline box (border-box) around a screen DIP rect: equal gap on all sides,
 * one line of `line` DIP, outer edges snapped to device pixels, radius = element radius + gap + line.
 */
export function computeOutline(r: Rect, elementRadius: number, gap: number, devicePixelRatio = 1, line = 1): OutlineBox {
  const d = devicePixelRatio > 0 ? devicePixelRatio : 1;
  const snap = (v: number) => Math.round(v * d) / d;
  const lw = Math.max(1 / d, snap(line));
  const x0 = snap(r.x - gap - lw), y0 = snap(r.y - gap - lw);
  const x1 = snap(r.x + r.width + gap + lw), y1 = snap(r.y + r.height + gap + lw);
  const maxR = Math.min(x1 - x0, y1 - y0) / 2;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0, radius: Math.min(maxR, Math.max(0, elementRadius) + gap + lw), line: lw };
}
