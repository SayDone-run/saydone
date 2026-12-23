import React, { useEffect, useState } from "react";
import type { TargetHighlightPayload } from "../../shared/types";
import { computeOutline } from "../../shared/targetGeometry";
import { GlassPointer, pointerTip } from "./GlassPointer";

declare global {
  interface Window {
    __saydoneHighlight?: (payload: TargetHighlightPayload) => void;
    __saydoneClear?: () => void;
  }
}

/** Equal gap between the element edge and the inner edge of the outline (DIP). */
export const OUTLINE_GAP = 4;
const POINTER_SIZE = 30;
const EDGE = 4;
/** How long the pointer takes to reach a new target. */
const ARRIVE_MS = 420;
const GLIDE = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Full-screen transparent click-through overlay. A thin outline fits the active
 * element with an equal gap (live-tracked), and SayDone's own pearl pointer glides to it.
 * The pointer's tip rests a little right of and below the middle, so it does not cover the label.
 */
export const TargetFollowerOverlay: React.FC = () => {
  const [target, setTarget] = useState<TargetHighlightPayload | null>(null);
  const [visible, setVisible] = useState(false);
  const [dpr, setDpr] = useState(() => window.devicePixelRatio || 1);
  /** Grows by one with every new press, so the ring under the tip plays again. */
  const [press, setPress] = useState(0);
  const [still] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    document.body.style.overflow = "hidden";

    const applyHighlight = (payload: TargetHighlightPayload) => {
      setDpr(window.devicePixelRatio || 1);
      setTarget(payload);
      setVisible(true);
      if (payload.state === "acting" && !payload.tracking && !payload.hidden) setPress((n) => n + 1);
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
  const tip = pointerTip(POINTER_SIZE);
  const restX = vw - POINTER_SIZE - 18;
  const restY = vh - POINTER_SIZE - 18;

  const outlineShown = Boolean(visible && target && !target.hidden);
  const box = target
    ? computeOutline(target, target.radius ?? 0, OUTLINE_GAP, dpr, 1)
    : { x: restX, y: restY, width: POINTER_SIZE, height: POINTER_SIZE, radius: 0, line: 1 };

  // Where the tip points: inside the target, a little right of and below its middle.
  let tipX = restX;
  let tipY = restY;
  if (target) {
    tipX = box.x + box.width / 2 + Math.min(box.width * 0.25, 30);
    tipY = box.y + box.height / 2 + Math.min(box.height * 0.2, 8);
    tipX = Math.max(EDGE, Math.min(vw - POINTER_SIZE - EDGE, tipX));
    tipY = Math.max(EDGE, Math.min(vh - POINTER_SIZE - EDGE, tipY));
  }
  const state = visible && target ? target.state : "idle";
  const pointerShown = Boolean(visible && target && !target.hidden);

  const pillAbove = box.y > 30;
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

      {/* A ring opens under the tip at every press. */}
      {pointerShown && press > 0 && !still && (
        <div
          key={press}
          data-testid="pointer-press"
          style={{
            position: "fixed",
            left: tipX - 13,
            top: tipY - 13,
            width: 26,
            height: 26,
            borderRadius: "50%",
            border: "2px solid rgba(222, 200, 255, 1)",
            boxShadow: "0 0 0 1px rgba(14, 15, 20, 0.6), inset 0 0 0 1px rgba(14, 15, 20, 0.35), 0 0 14px rgba(183, 203, 255, 0.85)",
            // The ring waits for the pointer to arrive: it marks the press, not the start of the move.
            animation: "saydone-press 560ms " + GLIDE + " " + ARRIVE_MS + "ms both",
          }}
        />
      )}

      {/* SayDone's own pointer: its tip is the point of the move. */}
      <div
        data-testid="pointer"
        style={{
          position: "fixed",
          left: 0,
          top: 0,
          width: POINTER_SIZE,
          height: POINTER_SIZE,
          transform: "translate3d(" + (tipX - tip.x) + "px, " + (tipY - tip.y) + "px, 0) scale(" + (pointerShown ? 1 : 0.8) + ")",
          transformOrigin: tip.x + "px " + tip.y + "px",
          opacity: pointerShown ? 1 : 0,
          transition: live ? "transform 90ms linear, opacity 200ms ease" : "transform " + ARRIVE_MS + "ms " + GLIDE + ", opacity 240ms ease",
          willChange: "transform, opacity",
        }}
      >
        <div key={press} style={still || press === 0 ? undefined : { animation: "saydone-tap 260ms ease-out " + ARRIVE_MS + "ms both", transformOrigin: tip.x + "px " + tip.y + "px" }}>
          <GlassPointer size={POINTER_SIZE} still={still} fast={state === "thinking" || state === "confirm"} />
        </div>
      </div>
      <style>{
        "@keyframes saydone-press{0%{transform:scale(0.25);opacity:0}12%{opacity:1}100%{transform:scale(1.6);opacity:0}}" +
        "@keyframes saydone-tap{0%{transform:scale(1)}40%{transform:scale(0.86)}100%{transform:scale(1)}}"
      }</style>
    </div>
  );
};
