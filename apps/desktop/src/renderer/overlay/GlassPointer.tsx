import React from "react";

/** The pointer is drawn in a 28-unit square; its tip is at this point of it. */
const TIP = { x: 3, y: 2 };
const ARROW =
  "M3 2 L3 22.6 L8.7 17.5 L12.3 25.5 Q12.8 26.5 13.8 26.1 L15.9 25.2 Q16.9 24.7 16.4 23.7 L12.8 15.9 L20.4 15.9 Z";

/** How far the tip sits from the picture's top-left corner at a given size. */
export function pointerTip(size: number): { x: number; y: number } {
  return { x: (TIP.x / 28) * size, y: (TIP.y / 28) * size };
}

/**
 * SayDone's own mouse pointer: a pearl arrow whose colours drift along it, with a dark edge and a
 * light halo so it reads on both light and dark pages. Drawn here, not taken from the system.
 */
export const GlassPointer: React.FC<{ size: number; still?: boolean; fast?: boolean }> = ({ size, still, fast }) => {
  const id = React.useId().replace(/:/g, "");
  const loop = fast ? "1.6s" : "3.4s";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      style={{
        display: "block",
        overflow: "visible",
        filter: "drop-shadow(0 0 0.7px rgba(255,255,255,0.95)) drop-shadow(0 3px 5px rgba(0,0,0,0.45))",
      }}
    >
      <defs>
        {/* The band repeats every 40 units and slides by exactly one band, so the loop has no seam. */}
        <linearGradient id={"pearl" + id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="28" y2="28.6" spreadMethod="repeat">
          <stop offset="0" stopColor="#F6F8FF" />
          <stop offset="0.2" stopColor="#B7CBFF" />
          <stop offset="0.42" stopColor="#D4B8FF" />
          <stop offset="0.62" stopColor="#FFC0E0" />
          <stop offset="0.82" stopColor="#FFE1B8" />
          <stop offset="1" stopColor="#F6F8FF" />
          {!still && (
            <animateTransform attributeName="gradientTransform" type="translate" from="0 0" to="28 28.6" dur={loop} repeatCount="indefinite" />
          )}
        </linearGradient>
        <linearGradient id={"gloss" + id} x1="0" y1="0" x2="1" y2="0.35">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.85" />
          <stop offset="0.45" stopColor="#FFFFFF" stopOpacity="0.12" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <clipPath id={"shape" + id}>
          <path d={ARROW} />
        </clipPath>
      </defs>
      <path d={ARROW} fill={"url(#pearl" + id + ")"} stroke="rgba(14,15,20,0.94)" strokeWidth="1.35" strokeLinejoin="round" />
      {/* Glass highlight along the left edge. */}
      <path d="M3 2 L3 22.6 L6.2 19.7 L6.2 5.4 Z" fill={"url(#gloss" + id + ")"} clipPath={"url(#shape" + id + ")"} />
    </svg>
  );
};
