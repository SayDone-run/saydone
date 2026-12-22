export interface Rect { x: number; y: number; width: number; height: number; }
export interface Size { width: number; height: number; }

export const HUD_SIZE: Size = { width: 660, height: 480 };
export const SETTINGS_MIN: Size = { width: 640, height: 420 };
export const WORK_MARGIN = 16;

const finite = (n: unknown, fallback: number): number =>
  typeof n === "number" && Number.isFinite(n) ? n : fallback;

/** Largest rect allowed inside the work area (work area minus a margin, never negative). */
export function usableArea(work: Rect, margin = WORK_MARGIN): Rect {
  const m = Math.max(0, Math.min(margin, Math.floor(work.width / 4), Math.floor(work.height / 4)));
  return { x: work.x + m, y: work.y + m, width: Math.max(1, work.width - 2 * m), height: Math.max(1, work.height - 2 * m) };
}

/** Clamp a size to [min, usable area]. The work area wins over the minimum on small displays. */
export function clampSize(size: Partial<Size>, work: Rect, min: Size = { width: 1, height: 1 }, margin = WORK_MARGIN): Size {
  const area = usableArea(work, margin);
  const w = Math.round(finite(size.width, min.width));
  const h = Math.round(finite(size.height, min.height));
  return {
    width: Math.min(area.width, Math.max(min.width, w)),
    height: Math.min(area.height, Math.max(min.height, h)),
  };
}

/** Keep a rect fully inside the usable area, shrinking it first if needed. */
export function clampRect(rect: Rect, work: Rect, min?: Size, margin = WORK_MARGIN): Rect {
  const area = usableArea(work, margin);
  const size = clampSize(rect, work, min, margin);
  const x = Math.min(Math.max(Math.round(finite(rect.x, area.x)), area.x), area.x + area.width - size.width);
  const y = Math.min(Math.max(Math.round(finite(rect.y, area.y)), area.y), area.y + area.height - size.height);
  return { x, y, ...size };
}

/**
 * Bounds for the settings window: remembered size (or most of the work area),
 * centred horizontally on the HUD's current centre, top aligned with the HUD, all clamped.
 */
export function settingsBounds(hud: Rect, work: Rect, remembered?: Partial<Size> | null): Rect {
  const area = usableArea(work);
  const wanted: Size = remembered && remembered.width && remembered.height
    ? { width: remembered.width, height: remembered.height }
    : { width: Math.round(area.width * 0.86), height: Math.round(area.height * 0.9) };
  const size = clampSize(wanted, work, SETTINGS_MIN);
  const centre = hud.x + hud.width / 2;
  return clampRect({ x: Math.round(centre - size.width / 2), y: hud.y, ...size }, work, SETTINGS_MIN);
}

/** HUD grows in height for longer content (never below its normal size), keeping x and top. */
export function hudBounds(current: Rect, requestedHeight: number, work: Rect): Rect {
  const height = Math.max(HUD_SIZE.height, Math.round(finite(requestedHeight, HUD_SIZE.height)));
  return clampRect({ x: current.x, y: current.y, width: HUD_SIZE.width, height }, work, HUD_SIZE);
}
