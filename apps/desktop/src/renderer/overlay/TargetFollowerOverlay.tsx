import React, { useEffect, useState } from "react";
import type { OrbitState, TargetHighlightPayload } from "../../shared/types";
import { computeOutline } from "../../shared/targetGeometry";
import { OrbitCoreCanvas } from "../components/OrbitCoreCanvas";

declare global {
  interface Window {
    __saydoneHighlight?: (payload: TargetHighlightPayload) => void;
    __saydoneClear?: () => void;
  }
}

/** Equal gap between the element edge and the inner edge of the outline (DIP). */
export const OUTLINE_GAP = 4;
const ORB_SIZE = 28;
const GAP = 7;
const EDGE = 6;
const GLIDE = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Full-screen transparent click-through overlay. A thin outline fits the active
 * element with an equal gap (live-tracked), and the small Orbit Core sits beside it.
 */
export const TargetFollowerOverlay: React.FC = () => {
  const [target, setTarget] = useState<TargetHighlightPayload | null>(null);
  const [visible, setVisible] = useState(false);
  const [dpr, setDpr] = useState(() => window.devicePixelRatio || 1);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    document.body.style.overflow = "hidden";

    const applyHighlight = (payload: TargetHighlightPayload) => {
      setDpr(window.devicePixelRatio || 1);
      setTarget(payload);
      setVisible(true);
    };
    const applyClear = () => setVisible(false);

    window.__saydoneHighlight = applyHighlight;
    window.__saydoneClear = applyClear;
    const unsubHighlight = window.saydone?.onTargetHighlight?.(applyHighlight);
    const unsubClear = window.saydone?.onTargetClear?.(applyClear);
    return () => {
      unsubHighlight?.();
      unsubClear?.();
      delete window.__saydoneHighlight;
      delete window.__saydoneClear;
    };
  }, []);

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const restX = vw - ORB_SIZE - 18;
  const restY = vh - ORB_SIZE - 18;

  const outlineShown = Boolean(visible && target && !target.hidden);
  const box = target
    ? computeOutline(target, target.radius ?? 0, OUTLINE_GAP, dpr, 1)
    : { x: restX, y: restY, width: ORB_SIZE, height: ORB_SIZE, radius: 0, line: 1 };

  // Companion beside the target (never over it): left, then right, then below/above.
  let orbX = restX;
  let orbY = restY;
  if (visible && target) {
    const midY = Math.max(EDGE, Math.min(vh - ORB_SIZE - EDGE, box.y + box.height / 2 - ORB_SIZE / 2));
    if (box.x - GAP - ORB_SIZE >= EDGE) {
      orbX = box.x - GAP - ORB_SIZE;
      orbY = midY;
    } else if (box.x + box.width + GAP + ORB_SIZE <= vw - EDGE) {
      orbX = box.x + box.width + GAP;
      orbY = midY;
    } else {
      orbX = Math.max(EDGE, Math.min(vw - ORB_SIZE - EDGE, box.x));
      orbY = box.y + box.height + GAP + ORB_SIZE <= vh - EDGE ? box.y + box.height + GAP : Math.max(EDGE, box.y - GAP - ORB_SIZE);
    }
  }

  const pillAbove = box.y > 30;
  const orbitState: OrbitState = visible && target ? target.state : "idle";
  // Live tracking updates follow instantly; only a new target glides.
  const live = Boolean(target?.tracking);
  const moveTransition = live ? "opacity 120ms ease" : "transform 380ms " + GLIDE + ", width 340ms " + GLIDE + ", height 340ms " + GLIDE + ", opacity 200ms ease";

  return (
    <div style={{ position: "fixed", inset: 0, pointerEvents: "none", userSelect: "none", overflow: "hidden" }} aria-hidden="true">
      {/* Outline only: one thin line (dark core + light halo so it reads on light and dark pages). No fill, no lens. */}
      <div
        data-testid="target-outline"
        style={{
          position: "fixed",
          left: 0,
          top: 0,
          boxSizing: "border-box",
          transform: "translate(" + box.x + "px, " + box.y + "px)",
          width: box.width,
          height: box.height,
          borderRadius: box.radius,
          border: box.line + "px solid rgba(22, 24, 28, 0.92)",
          boxShadow: "0 0 0 " + box.line + "px rgba(255, 255, 255, 0.78)",
          background: "transparent",
          opacity: outlineShown ? 1 : 0,
          transition: moveTransition,
          willChange: "transform, width, height, opacity",
        }}
      >
        {target?.actionLabel && (
          <div
            style={{
              position: "absolute",
              left: 0,
              ...(pillAbove ? { bottom: "calc(100% + 6px)" } : { top: "calc(100% + 6px)" }),
              display: "inline-flex",
              alignItems: "center",
              padding: "3px 8px",
              borderRadius: 999,
              background: "rgba(11, 12, 15, 0.78)",
              backdropFilter: "blur(10px)",
              WebkitBackdropFilter: "blur(10px)",
              color: "#E4E6EA",
              fontFamily: "'Inter Tight', -apple-system, BlinkMacSystemFont, system-ui, sans-serif",
              fontSize: 12,
              fontWeight: 400,
              letterSpacing: "-0.015em",
              whiteSpace: "nowrap",
            }}
          >
            {target.actionLabel}
          </div>
        )}
      </div>

      {/* Small Orbit Core companion (pure micro-dot sphere, no ring, no satellite) */}
      <div
        style={{
          position: "fixed",
          left: 0,
          top: 0,
          width: ORB_SIZE,
          height: ORB_SIZE,
          transform: "translate3d(" + orbX + "px, " + orbY + "px, 0) scale(" + (visible ? 1 : 0.72) + ")",
          opacity: visible ? 1 : 0,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(8, 9, 12, 0.78) 46%, rgba(8, 9, 12, 0.26) 76%, rgba(0, 0, 0, 0) 100%)",
          boxShadow: "0 3px 10px rgba(0, 0, 0, 0.42)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transition: live ? "transform 90ms linear, opacity 200ms ease" : "transform 440ms " + GLIDE + ", opacity 260ms ease",
          willChange: "transform, opacity",
        }}
      >
        <OrbitCoreCanvas state={orbitState} size={ORB_SIZE} />
      </div>
    </div>
  );
};
