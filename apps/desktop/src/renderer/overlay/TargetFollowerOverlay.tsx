import React, { useEffect, useState } from "react";
import type { OrbitState, TargetHighlightPayload } from "../../shared/types";
import { OrbitCoreCanvas } from "../components/OrbitCoreCanvas";

declare global {
  interface Window {
    __saydoneHighlight?: (payload: TargetHighlightPayload) => void;
    __saydoneClear?: () => void;
  }
}

const PAD = 6;
const ORB_SIZE = 54;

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

  const restX = vw - ORB_SIZE - 26;
  const restY = vh - ORB_SIZE - 26;

  const frameX = target ? Math.max(4, target.x - PAD) : restX;
  const frameY = target ? Math.max(4, target.y - PAD) : restY;
  const frameW = target ? Math.min(vw - frameX - 4, target.width + PAD * 2) : ORB_SIZE;
  const frameH = target ? Math.min(vh - frameY - 4, target.height + PAD * 2) : ORB_SIZE;

  // Position Orbit Core mini-sphere cleanly beside the target's top-left or right edge
  let orbX = restX;
  let orbY = restY;
  if (visible && target) {
    const preferLeft = frameX >= ORB_SIZE + 16;
    orbX = preferLeft
      ? frameX - ORB_SIZE - 10
      : Math.min(vw - ORB_SIZE - 10, frameX + frameW + 10);
    orbY = Math.max(10, Math.min(vh - ORB_SIZE - 10, frameY + frameH / 2 - ORB_SIZE / 2));
  }

  // Place pill label above the frame unless near top edge
  const pillAbove = frameY > 42;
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
          borderRadius: 12,
          border: "1.5px solid rgba(236, 238, 242, 0.84)",
          background:
            "linear-gradient(135deg, rgba(255, 255, 255, 0.08) 0%, rgba(16, 17, 20, 0.04) 100%)",
          boxShadow:
            "0 0 0 1px rgba(10, 10, 12, 0.55), 0 12px 32px rgba(0, 0, 0, 0.34), inset 0 0 0 1px rgba(255, 255, 255, 0.16)",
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
              ...(pillAbove ? { bottom: "calc(100% + 9px)" } : { top: "calc(100% + 9px)" }),
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "5px 11px",
              borderRadius: 999,
              background: "rgba(11, 12, 15, 0.90)",
              border: "1px solid rgba(235, 237, 242, 0.24)",
              boxShadow: "0 8px 24px rgba(0, 0, 0, 0.42)",
              backdropFilter: "blur(12px)",
              WebkitBackdropFilter: "blur(12px)",
              color: "#F3F4F6",
              fontFamily:
                "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', system-ui, sans-serif",
              fontSize: 12,
              fontWeight: 500,
              letterSpacing: "0.01em",
              whiteSpace: "nowrap",
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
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
          boxShadow: "0 10px 28px rgba(0, 0, 0, 0.45)",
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
  const b = "2px solid rgba(248, 249, 251, 0.95)";
  return {
    position: "absolute",
    [v]: -2,
    [h]: -2,
    width: 10,
    height: 10,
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
