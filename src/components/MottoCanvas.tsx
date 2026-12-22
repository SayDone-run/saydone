"use client";

import { useEffect, useRef } from "react";

type Dot = { x: number; y: number; z: number; r: number; a: number; front: boolean };

const LW = 1440;
const LH = 880;
const BUCKETS = 32;

// Palette along the wave crest: silver -> cyan -> indigo -> violet -> ice-magenta
const STOPS: [number, number, number][] = [
  [229, 231, 235],
  [56, 189, 248],
  [129, 140, 248],
  [192, 132, 252],
  [232, 121, 249],
];

function paletteAt(k: number): [number, number, number] {
  const p = Math.min(0.9999, Math.max(0, k)) * (STOPS.length - 1);
  const i = Math.floor(p);
  const f = p - i;
  const a = STOPS[i];
  const b = STOPS[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

function buildDots(): Dot[] {
  const off = document.createElement("canvas");
  const gw = 128;
  const gh = 68;
  off.width = gw;
  off.height = gh;
  const octx = off.getContext("2d");
  if (!octx) return [];
  octx.fillStyle = "#000";
  octx.fillRect(0, 0, gw, gh);
  octx.fillStyle = "#fff";
  octx.font = "700 52px 'Inter Tight', 'Helvetica Neue', sans-serif";
  octx.textAlign = "center";
  octx.textBaseline = "middle";
  octx.fillText("0.15", gw * 0.5, gh * 0.53);
  const data = octx.getImageData(0, 0, gw, gh).data;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < gw && y < gh && data[(y * gw + x) * 4] > 120;

  const dots: Dot[] = [];
  const slices = 16;
  const cx = LW * 0.48;
  const cy = LH * 0.52;
  for (let s = slices - 1; s >= 0; s--) {
    const t = s / (slices - 1);
    const scale = 1 / (1 + t * 0.85);
    const ox = -t * 140;
    const oy = t * 52;
    const fade = Math.pow(1 - t, 1.45);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        if (!on(x, y)) continue;
        const isEdge = !(on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1));
        if (s > 0 && !isEdge && (x + y) % 3 !== 0) continue;
        const alpha = s === 0 ? 0.92 : isEdge ? 0.62 * fade : 0.16 * fade;
        if (alpha < 0.03) continue;
        const nx = (x - gw * 0.5) * 11.4;
        const ny = (y - gh * 0.5) * 11.4;
        dots.push({
          x: cx + nx * scale + ox,
          y: cy + ny * scale + oy,
          z: t,
          r: s === 0 ? 2.25 : 1.75 * scale + 0.45,
          a: alpha,
          front: s === 0,
        });
      }
    }
  }
  return dots;
}

export function MottoCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dots = buildDots();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || LW;
      const bw = Math.round(Math.min(w * dpr, LW * 2));
      const bh = Math.round((bw * LH) / LW);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      ctx.setTransform(bw / LW, 0, 0, bh / LH, 0, 0);
    };

    // Per-bucket batched paths keep this to ~2*BUCKETS fills per frame.
    const paths: Path2D[] = new Array(BUCKETS * 2);
    const render = (time: number) => {
      const T = time * 0.001;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, LW, LH);
      for (let i = 0; i < paths.length; i++) paths[i] = new Path2D();
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        // Primary diagonal travelling wave through (x, y, z) + organic shimmer harmonic.
        const phase = (d.x * 0.0042 + d.y * 0.0029 - d.z * 2.4) - T * 1.15;
        const w1 = 0.5 + 0.5 * Math.sin(phase);
        const w2 = 0.5 + 0.5 * Math.sin(d.x * 0.011 - d.y * 0.007 + d.z * 3.1 + T * 1.9);
        const crest = Math.pow(w1, 3.2) * 0.82 + w2 * w1 * 0.18;
        const b = Math.min(BUCKETS - 1, Math.floor(crest * BUCKETS));
        const pulse = 1 + crest * (d.front ? 0.28 : 0.2);
        const p = paths[b * 2 + (d.front ? 1 : 0)];
        const r = d.r * pulse;
        p.moveTo(d.x + r, d.y);
        p.arc(d.x, d.y, r, 0, Math.PI * 2);
      }
      ctx.globalCompositeOperation = "lighter";
      for (let b = 0; b < BUCKETS; b++) {
        const k = b / (BUCKETS - 1);
        const [cr, cg, cb] = paletteAt(k);
        // Back slices: faint; front face: bright with a luminance lift on the crest.
        ctx.fillStyle = "rgba(" + cr.toFixed(0) + "," + cg.toFixed(0) + "," + cb.toFixed(0) + "," + (0.34 + k * 0.22).toFixed(3) + ")";
        ctx.fill(paths[b * 2]);
        ctx.fillStyle = "rgba(" + cr.toFixed(0) + "," + cg.toFixed(0) + "," + cb.toFixed(0) + "," + Math.min(1, 0.9 + k * 0.1).toFixed(3) + ")";
        ctx.fill(paths[b * 2 + 1]);
      }
      ctx.globalCompositeOperation = "source-over";
    };

    // Back-slice alpha is folded in via a per-dot fade baked into bucket alpha above;
    // keep the original depth falloff by thinning far dots.
    for (let i = dots.length - 1; i >= 0; i--) {
      const d = dots[i];
      if (!d.front && d.a < 0.08 && i % 2 === 1) dots.splice(i, 1);
    }
    dots.forEach((d) => { if (!d.front) d.r *= 0.55 + d.a * 0.75; });

    fit();
    let raf = 0;
    let visible = true;
    const loop = (t: number) => {
      render(t);
      raf = visible ? requestAnimationFrame(loop) : 0;
    };
    if (reduce) {
      render(2600);
    } else {
      raf = requestAnimationFrame(loop);
    }

    const io = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
      if (visible && !reduce && !raf) raf = requestAnimationFrame(loop);
    });
    io.observe(canvas);
    const onResize = () => { fit(); if (reduce) render(2600); };
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={LW}
      height={LH}
      className="motto-canvas"
      aria-label="0.15 second barge-in latency 3D halftone visualization"
    />
  );
}
