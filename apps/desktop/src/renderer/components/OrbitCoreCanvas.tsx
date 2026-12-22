import React, { useEffect, useRef } from "react";
import type { OrbitState } from "../../shared/types";

const N = 1080;
type RGB = [number, number, number];
const hex = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

const PAL: Record<OrbitState, RGB[]> = {
  idle: [hex("#E5E7EB"), hex("#F8FAFC"), hex("#38BDF8"), hex("#818CF8")],
  listening: [hex("#38BDF8"), hex("#7DD3FC"), hex("#0EA5E9")],
  thinking: [hex("#818CF8"), hex("#C084FC"), hex("#A5B4FC")],
  acting: [hex("#E0F2FE"), hex("#38BDF8"), hex("#BAE6FD")],
  confirm: [hex("#F59E0B"), hex("#FCD34D"), hex("#FBBF24")],
  done: [hex("#F8FAFC"), hex("#E5E7EB")],
};

function target(s: OrbitState, i: number, t: number): [number, number, number, RGB, number] {
  const u = i / N;
  const pal = PAL[s];
  if (s === "idle") {
    const y = 1 - (2 * (i + 0.5)) / N;
    const r = Math.sqrt(1 - y * y);
    const th = i * 2.39996 + t * 0.25;
    const br = 0.86 + 0.03 * Math.sin(t * 1.3);
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    const sheen = Math.sin((x + y) * 3 - t * 1.4);
    const c = sheen > 0.75 ? pal[2 + (i % 2)] : pal[i % 2];
    return [x * br, y * br, z * br, c, 1];
  }
  if (s === "listening") {
    const rings = 9;
    const ring = i % rings;
    const a = (Math.floor(i / rings) / (N / rings)) * Math.PI * 2;
    const base = 0.2 + ring * 0.09;
    const amp = 0.04 * Math.sin(t * 5 - ring * 0.8) + 0.02 * Math.sin(a * 6 + t * 3);
    const r = base + amp;
    return [Math.cos(a) * r, Math.sin(a) * r, 0, pal[ring % 3], 0.9];
  }
  if (s === "thinking") {
    const arm = i % 2;
    const a = u * Math.PI * 7 + arm * Math.PI + t * 1.2;
    const r = 0.08 + Math.sqrt(u) * 0.85;
    const jitter = Math.sin(i * 12.9898) * 0.04;
    return [
      Math.cos(a) * (r + jitter),
      Math.sin(a) * (r + jitter) * 0.8,
      Math.sin(a * 0.5) * 0.15,
      pal[(i >> 1) % 3],
      0.9,
    ];
  }
  if (s === "acting") {
    const a = i * 2.39996 + t * 0.6;
    const k = Math.pow(u, 1.6);
    const r = 0.04 + k * 0.85;
    const pulse = 1 + 0.06 * Math.sin(t * 4 - r * 10);
    return [
      Math.cos(a) * r * pulse,
      Math.sin(a) * r * pulse,
      0,
      k < 0.08 ? pal[0] : pal[1 + (i % 2)],
      k < 0.1 ? 1.4 : 0.8,
    ];
  }
  if (s === "confirm") {
    const a = u * Math.PI * 2 + t * 0.15;
    const band = (i % 6) / 5;
    const r = 0.55 + band * 0.25;
    const b = 1 + 0.02 * Math.sin(t * 1.6);
    return [Math.cos(a) * r * b, Math.sin(a) * r * b, 0, pal[i % 3], 0.95];
  }
  // done checkmark
  const p1: [number, number] = [-0.55, 0.0];
  const p2: [number, number] = [-0.15, 0.4];
  const p3: [number, number] = [0.6, -0.4];
  const L1 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  const L2 = Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
  const lanes = 6;
  const lane = i % lanes;
  const along = Math.floor(i / lanes) / (N / lanes);
  const d = along * (L1 + L2);
  let x: number, y: number, nx: number, ny: number;
  if (d < L1) {
    const f = d / L1;
    x = p1[0] + (p2[0] - p1[0]) * f;
    y = p1[1] + (p2[1] - p1[1]) * f;
    nx = -(p2[1] - p1[1]) / L1;
    ny = (p2[0] - p1[0]) / L1;
  } else {
    const f = (d - L1) / L2;
    x = p2[0] + (p3[0] - p2[0]) * f;
    y = p2[1] + (p3[1] - p2[1]) * f;
    nx = -(p3[1] - p2[1]) / L2;
    ny = (p3[0] - p2[0]) / L2;
  }
  const off = (lane / (lanes - 1) - 0.5) * 0.14;
  return [x + nx * off, y + ny * off, 0, pal[i % 2], 1.1];
}

export const OrbitCoreCanvas: React.FC<{ state: OrbitState; size?: number }> = ({
  state,
  size = 56,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<OrbitState>(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 2;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const px = new Float32Array(N);
    const py = new Float32Array(N);
    const pz = new Float32Array(N);
    const cr = new Float32Array(N);
    const cg = new Float32Array(N);
    const cb = new Float32Array(N);

    for (let i = 0; i < N; i++) {
      const [x, y, z, rgb] = target(stateRef.current, i, 0);
      px[i] = x;
      py[i] = y;
      pz[i] = z;
      cr[i] = rgb[0];
      cg[i] = rgb[1];
      cb[i] = rgb[2];
    }

    let raf = 0;
    const start = performance.now();
    const render = (now: number) => {
      const t = (now - start) / 1000;
      const cur = stateRef.current;
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const rad = size * 0.42;

      for (let i = 0; i < N; i++) {
        const [tx, ty, tz, rgb, sz] = target(cur, i, t);
        px[i] += (tx - px[i]) * 0.14;
        py[i] += (ty - py[i]) * 0.14;
        pz[i] += (tz - pz[i]) * 0.14;
        cr[i] += (rgb[0] - cr[i]) * 0.14;
        cg[i] += (rgb[1] - cg[i]) * 0.14;
        cb[i] += (rgb[2] - cb[i]) * 0.14;

        const depth = (pz[i] + 1.2) / 2.2;
        const alpha = Math.max(0.22, Math.min(0.95, depth));
        const dotR = (size / 56) * 0.68 * sz;

        ctx.fillStyle = `rgba(${cr[i] | 0},${cg[i] | 0},${cb[i] | 0},${alpha.toFixed(2)})`;
        ctx.fillRect(cx + px[i] * rad, cy + py[i] * rad, dotR * 1.6, dotR * 1.6);
      }
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size, display: "block" }}
      aria-label={`Orbit Core: ${state}`}
    />
  );
};
