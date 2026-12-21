"use client";

import { useEffect, useRef } from "react";

export function MottoCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);

    const off = document.createElement("canvas");
    const gw = 128;
    const gh = 68;
    off.width = gw;
    off.height = gh;
    const octx = off.getContext("2d");
    if (!octx) return;

    octx.fillStyle = "#000";
    octx.fillRect(0, 0, gw, gh);
    octx.fillStyle = "#fff";
    octx.font = "700 52px 'Inter Tight', 'Helvetica Neue', sans-serif";
    octx.textAlign = "center";
    octx.textBaseline = "middle";
    octx.fillText("0.15", gw * 0.5, gh * 0.53);

    const data = octx.getImageData(0, 0, gw, gh).data;
    const slices = 16;
    const cx = W * 0.48;
    const cy = H * 0.52;

    for (let s = slices - 1; s >= 0; s--) {
      const t = s / (slices - 1);
      const z = 1.0 + t * 0.85;
      const scale = 1.0 / z;
      const ox = -t * 140;
      const oy = t * 52;

      for (let y = 0; y < gh; y += 1) {
        for (let x = 0; x < gw; x += 1) {
          const idx = (y * gw + x) * 4;
          const on = data[idx] > 120;
          if (!on) continue;

          const left = x > 0 ? data[(y * gw + (x - 1)) * 4] > 120 : false;
          const right = x < gw - 1 ? data[(y * gw + (x + 1)) * 4] > 120 : false;
          const up = y > 0 ? data[((y - 1) * gw + x) * 4] > 120 : false;
          const down = y < gh - 1 ? data[((y + 1) * gw + x) * 4] > 120 : false;
          const isEdge = !(left && right && up && down);

          if (s > 0 && !isEdge && (x + y) % 3 !== 0) continue;

          const nx = (x - gw * 0.5) * 11.4;
          const ny = (y - gh * 0.5) * 11.4;
          const px = cx + nx * scale + ox;
          const py = cy + ny * scale + oy;

          const fade = Math.pow(1 - t, 1.45);
          const alpha = s === 0 ? 0.92 : isEdge ? 0.62 * fade : 0.16 * fade;
          const r = s === 0 ? 2.25 : 1.75 * scale + 0.45;

          if (alpha < 0.03) continue;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(242, 244, 248, ${alpha.toFixed(3)})`;
          ctx.fill();
        }
      }
    }
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={1440}
      height={880}
      className="motto-canvas"
      aria-label="0.15 second barge-in latency 3D halftone visualization"
    />
  );
}
