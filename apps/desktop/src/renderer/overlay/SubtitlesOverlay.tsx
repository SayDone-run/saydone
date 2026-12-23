import React, { useEffect, useState } from "react";
import type { InterpreterEvent, SubtitleLine } from "../../shared/interpreter";

/** A line stays this long after it appeared. */
const STAY_MS = 9_000;

/** Subtitles of a call at the bottom of the screen. Clicks pass through them. */
export const SubtitlesOverlay: React.FC = () => {
  const [lines, setLines] = useState<Array<SubtitleLine & { at: number }>>([]);

  useEffect(() => {
    const off = window.saydone?.interpreter?.onEvent((event: InterpreterEvent) => {
      if (event.type === "line") setLines((old) => [...old, { ...event.line, at: Date.now() }].slice(-2));
      else if (event.type === "status") setLines([]);
    });
    const timer = setInterval(() => setLines((old) => (old.some((l) => Date.now() - l.at > STAY_MS) ? old.filter((l) => Date.now() - l.at <= STAY_MS) : old)), 500);
    return () => { off?.(); clearInterval(timer); };
  }, []);

  if (lines.length === 0) return null;
  return (
    <div
      aria-live="polite"
      style={{
        position: "fixed", left: "50%", bottom: 72, transform: "translateX(-50%)", maxWidth: "min(1100px, 86vw)",
        padding: "12px 20px", borderRadius: 18, background: "rgba(8, 9, 12, 0.82)", color: "#f2f3f5",
        font: "500 24px/1.35 Inter, system-ui, sans-serif", textAlign: "center", pointerEvents: "none",
        boxShadow: "0 10px 40px rgba(0,0,0,0.45)", border: "1px solid rgba(255,255,255,0.08)",
      }}
    >
      {lines.map((l, i) => (
        <div key={l.id} dir="auto" style={{ opacity: i === lines.length - 1 ? 1 : 0.62 }}>
          {l.translated || l.original}
        </div>
      ))}
    </div>
  );
};
