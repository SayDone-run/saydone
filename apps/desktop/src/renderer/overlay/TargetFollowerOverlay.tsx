import React, { useEffect, useState } from "react";
import type { OrbitState, TargetHighlightPayload } from "../../shared/types";
import { OrbitCoreCanvas } from "../components/OrbitCoreCanvas";

declare global {
  interface Window {
    __saydoneHighlight?: (payload: TargetHighlightPayload) => void;
    __saydoneClear?: () => void;
  }
}

const PAD = 4;
const ORB_SIZE = 28;
const GAP = 7;
const EDGE = 6;

/**
 * Full-screen transparent click-through overlay that glides the pure micro-dot
 * Orbit Core mini-sphere to active browser/OS targets and frames them in
 * monochrome obsidian-and-platinum glass with a crisp action pill.
 */
export const TargetFollowerOverlay: React.FC = () => {
  const [target, setTarget] = useState<TargetHighlightPayload | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Ensure completely transparent document surface for overlay mode
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    document.body.style.overflow = "hidden";

    const applyHighlight = (payload: TargetHighlightPayload) => {
      setTarget(payload);
      setVisible(true);
    };

    const applyClear = () => {
      setVisible(false);
    };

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

  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;

  const restX = vw - ORB_SIZE - 18;
  const restY = vh - ORB_SIZE - 18;

  const frameX = target ? Math.max(4, target.x - PAD) : restX;
  const frameY = target ? Math.max(4, target.y - PAD) : restY;
  const frameW = target ? Math.min(vw - frameX - 4, target.width + PAD * 2) : ORB_SIZE;
  const frameH = target ? Math.min(vh - frameY - 4, target.height + PAD * 2) : ORB_SIZE;

  // Place the companion beside the target (never over it): left, then right, then above/below.
  let orbX = restX;
  let orbY = restY;
  if (visible && target) {
    const midY = Math.max(EDGE, Math.min(vh - ORB_SIZE - EDGE, frameY + frameH / 2 - ORB_SIZE / 2));
    if (frameX - GAP - ORB_SIZE >= EDGE) {
      orbX = frameX - GAP - ORB_SIZE;
      orbY = midY;
    } else if (frameX + frameW + GAP + ORB_SIZE <= vw - EDGE) {
      orbX = frameX + frameW + GAP;
      orbY = midY;
    } else {
      orbX = Math.max(EDGE, Math.min(vw - ORB_SIZE - EDGE, frameX));
      orbY = frameY + frameH + GAP + ORB_SIZE <= vh - EDGE ? frameY + frameH + GAP : Math.max(EDGE, frameY - GAP - ORB_SIZE);
    }
  }

  // Place pill label above the frame unless near top edge
  const pillAbove = frameY > 30;
  const orbitState: OrbitState = visible && target ? target.state : "idle";

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        userSelect: "none",
        overflow: "hidden",
      }}
      aria-hidden="true"
    >
      {/* Monochrome platinum-glass target highlight frame */}
      <div
        style={{
          position: "fixed",
          left: 0,
          top: 0,
          transform: `translate3d(${frameX}px, ${frameY}px, 0)`,
          width: frameW,
          height: frameH,
          opacity: visible && target ? 1 : 0,
          borderRadius: 8,
          border: "1.5px solid rgba(236, 238, 242, 0.84)",
          background:
            "linear-gradient(135deg, rgba(255, 255, 255, 0.08) 0%, rgba(16, 17, 20, 0.04) 100%)",
          boxShadow:
            "0 0 0 1px rgba(10, 10, 12, 0.55), 0 6px 16px rgba(0, 0, 0, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.16)",
          transition:
            "transform 420ms cubic-bezier(0.22, 1, 0.36, 1), width 380ms cubic-bezier(0.22, 1, 0.36, 1), height 380ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease",
          willChange: "transform, width, height, opacity",
        }}
      >
        {/* Brushed platinum precision corner ticks */}
        <span style={cornerStyle("top", "left")} />
        <span style={cornerStyle("top", "right")} />
        <span style={cornerStyle("bottom", "left")} />
        <span style={cornerStyle("bottom", "right")} />

        {/* Crisp monochrome action pill */}
        {target?.actionLabel && (
          <div
            style={{
              position: "absolute",
              left: 0,
              ...(pillAbove ? { bottom: "calc(100% + 6px)" } : { top: "calc(100% + 6px)" }),
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "3px 8px",
              borderRadius: 999,
              background: "rgba(11, 12, 15, 0.90)",
              border: "1px solid rgba(235, 237, 242, 0.24)",
              boxShadow: "0 4px 12px rgba(0, 0, 0, 0.36)",
              backdropFilter: "blur(12px)",
              WebkitBackdropFilter: "blur(12px)",
              color: "#F3F4F6",
              fontFamily:
                "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', system-ui, sans-serif",
              fontSize: 11,
              fontWeight: 500,
              letterSpacing: "0.01em",
              whiteSpace: "nowrap",
            }}
          >
            <span
              style={{
                width: 4,
                height: 4,
                borderRadius: "50%",
                background: "#E8E9EC",
                boxShadow: "0 0 8px rgba(255, 255, 255, 0.65)",
              }}
            />
            <span>{target.actionLabel}</span>
          </div>
        )}
      </div>

      {/* Gliding Orbit Core mini-sphere (pure micro-dot sphere, no ring, no satellite) */}
      <div
        style={{
          position: "fixed",
          left: 0,
          top: 0,
          width: ORB_SIZE,
          height: ORB_SIZE,
          transform: `translate3d(${orbX}px, ${orbY}px, 0) scale(${visible ? 1 : 0.72})`,
          opacity: visible ? 1 : 0,
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(8, 9, 12, 0.78) 46%, rgba(8, 9, 12, 0.26) 76%, rgba(0, 0, 0, 0) 100%)",
          boxShadow: "0 3px 10px rgba(0, 0, 0, 0.42)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transition:
            "transform 480ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease",
          willChange: "transform, opacity",
        }}
      >
        <OrbitCoreCanvas state={orbitState} size={ORB_SIZE} />
      </div>
    </div>
  );
};

function cornerStyle(
  v: "top" | "bottom",
  h: "left" | "right",
): React.CSSProperties {
  const b = "1.5px solid rgba(248, 249, 251, 0.95)";
  return {
    position: "absolute",
    [v]: -2,
    [h]: -2,
    width: 7,
    height: 7,
    borderTop: v === "top" ? b : undefined,
    borderBottom: v === "bottom" ? b : undefined,
    borderLeft: h === "left" ? b : undefined,
    borderRight: h === "right" ? b : undefined,
    borderRadius:
      v === "top" && h === "left"
        ? "4px 0 0 0"
        : v === "top" && h === "right"
          ? "0 4px 0 0"
          : v === "bottom" && h === "left"
            ? "0 0 0 4px"
            : "0 0 4px 0",
  };
}
