"use client";

import { useEffect, useRef } from "react";

/**
 * The single signature SayDone Orbit Core: a monochrome sphere of platinum
 * micro-dot wave ribbons around an obsidian core, a thin 24° tilted orbital
 * ring (Dot Orbit) and one brushed-silver satellite with a status pinpoint.
 */
export type OrbitState = "idle" | "listening" | "thinking" | "executing" | "confirm" | "blocked";

export const ORBIT_STATUS_COLORS: Record<OrbitState, string> = {
  idle: "#F4F5F7",
  listening: "#F2B15C",
  thinking: "#FFFFFF",
  executing: "#CFE6F2",
  confirm: "#34D399",
  blocked: "#E88A7A",
};

type Motion = { speed: number; amp: number; orbit: number };
const MOTION: Record<OrbitState, Motion> = {
  idle: { speed: 0.35, amp: 0.06, orbit: 0.25 },
  listening: { speed: 1.1, amp: 0.085, orbit: 0.45 },
  thinking: { speed: 1.7, amp: 0.07, orbit: 0.8 },
  executing: { speed: 2.3, amp: 0.06, orbit: 1.15 },
  confirm: { speed: 0.55, amp: 0.045, orbit: 0.3 },
  blocked: { speed: 0.2, amp: 0.03, orbit: 0.1 },
};

const TILT = (-24 * Math.PI) / 180;

export function OrbitCoreCanvas({
  state = "idle",
  compact = false,
  className,
  label,
}: {
  state?: OrbitState;
  compact?: boolean;
  className?: string;
  label?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<OrbitState>(state);
  stateRef.current = state;

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const N = compact ? 700 : 7000;
    // Fibonacci lattice on the unit sphere
    const bx = new Float32Array(N), by = new Float32Array(N), bz = new Float32Array(N);
    const lat = new Float32Array(N), lon = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - y * y);
      const th = i * 2.399963;
      bx[i] = Math.cos(th) * r; by[i] = y; bz[i] = Math.sin(th) * r;
      lat[i] = Math.asin(y); lon[i] = Math.atan2(bz[i], bx[i]);
    }
    let w = 0, h = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const b = cv.getBoundingClientRect();
      w = b.width; h = b.height;
      cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr));
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(cv);

    const m: Motion = { ...MOTION[stateRef.current] };
    const pin = ORBIT_STATUS_COLORS[stateRef.current];
    let pinRGB = [parseInt(pin.slice(1, 3), 16), parseInt(pin.slice(3, 5), 16), parseInt(pin.slice(5, 7), 16)];
    let t = 0, phase = 0, sat = -0.9, last = performance.now(), raf = 0, visible = true;

    const ringPt = (a: number, cx: number, cy: number, rx: number, ry: number) => {
      const ex = Math.cos(a) * rx, ey = Math.sin(a) * ry;
      return [cx + ex * Math.cos(TILT) - ey * Math.sin(TILT), cy + ex * Math.sin(TILT) + ey * Math.cos(TILT)];
    };
    const drawArc = (front: boolean, cx: number, cy: number, rx: number, ry: number, lw: number) => {
      ctx.beginPath();
      const a0 = front ? 0 : Math.PI, a1 = front ? Math.PI : Math.PI * 2;
      for (let k = 0; k <= 90; k++) {
        const [x, y] = ringPt(a0 + ((a1 - a0) * k) / 90, cx, cy, rx, ry);
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      const g = ctx.createLinearGradient(cx - rx, cy, cx + rx, cy);
      const al = front ? 1 : 0.55;
      g.addColorStop(0, "rgba(150,154,160," + 0.7 * al + ")");
      g.addColorStop(0.5, "rgba(236,238,242," + al + ")");
      g.addColorStop(1, "rgba(160,164,170," + 0.8 * al + ")");
      ctx.strokeStyle = g; ctx.lineWidth = lw; ctx.stroke();
    };
    const drawSat = (x: number, y: number, r: number) => {
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
      g.addColorStop(0, "#ffffff"); g.addColorStop(0.35, "#d9dce1"); g.addColorStop(0.8, "#8b9097"); g.addColorStop(1, "#4b4f55");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
      const c = "rgb(" + (pinRGB[0] | 0) + "," + (pinRGB[1] | 0) + "," + (pinRGB[2] | 0) + ")";
      const pg = ctx.createRadialGradient(x, y, 0, x, y, r * 0.55);
      pg.addColorStop(0, c); pg.addColorStop(0.45, c.replace("rgb", "rgba").replace(")", ",0.55)")); pg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, 6.2832); ctx.fill();
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, Math.max(0.8, r * 0.2), 0, 6.2832); ctx.fill();
    };

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05); last = now;
      const target = MOTION[stateRef.current];
      const f = Math.min(1, dt * 2.5);
      m.speed += (target.speed - m.speed) * f; m.amp += (target.amp - m.amp) * f; m.orbit += (target.orbit - m.orbit) * f;
      const tc = ORBIT_STATUS_COLORS[stateRef.current];
      const tr = [parseInt(tc.slice(1, 3), 16), parseInt(tc.slice(3, 5), 16), parseInt(tc.slice(5, 7), 16)];
      pinRGB = pinRGB.map((v, k) => v + (tr[k] - v) * Math.min(1, dt * 5));
      if (!reduce) { t += dt; phase += dt * m.speed; sat += dt * m.orbit; }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      const R = Math.min(w, h) * (compact ? 0.3 : 0.29);
      const rx = R * 1.62, ry = R * 0.46, lw = Math.max(0.7, R * 0.012);
      const satA = sat % (Math.PI * 2);
      const satFront = Math.sin(satA) > 0;
      const [sx, sy] = ringPt(satA, cx, cy, rx, ry);
      const sr = Math.max(compact ? 2.2 : 4, R * 0.085);

      drawArc(false, cx, cy, rx, ry, lw);
      if (!satFront) drawSat(sx, sy, sr * 0.9);

      // obsidian core
      const cg = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R * 1.05);
      cg.addColorStop(0, "#1a1b1e"); cg.addColorStop(1, "#050506");
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(cx, cy, R * 0.98, 0, 6.2832); ctx.fill();

      // micro-dot wave ribbons
      const rot = t * 0.12;
      const cr = Math.cos(rot), sn = Math.sin(rot);
      const ds = compact ? Math.max(0.7, R * 0.05) : Math.max(0.8, R * 0.0105);
      for (let i = 0; i < N; i++) {
        const wave = Math.sin(lat[i] * 6.5 + lon[i] * 3.0 + Math.sin(lat[i] * 2.0 + phase * 0.4) * 1.6 - phase * 2.0);
        const disp = 1 + m.amp * wave;
        const x0 = bx[i] * disp, y0 = by[i] * disp, z0 = bz[i] * disp;
        const x = x0 * cr + z0 * sn, z = -x0 * sn + z0 * cr;
        if (z < -0.15) continue;
        const light = Math.max(0, (-0.45 * x + 0.55 * y0 + 0.7 * z) / disp);
        const crest = (wave + 1) * 0.5;
        const b = Math.min(1, 0.14 + 0.86 * Math.pow(crest, 1.7) * (0.7 + 0.3 * light) + 0.1 * light);
        const rim = Math.max(0, z);
        const a = Math.min(1, b * (0.6 + 0.4 * rim) * 1.5);
        if (a < 0.04) continue;
        const v = (170 + 85 * b) | 0;
        ctx.fillStyle = "rgba(" + v + "," + v + "," + Math.min(255, v + 4) + "," + a.toFixed(3) + ")";
        const p = 1 / (1.6 - z * 0.35);
        const s = ds * (0.6 + 0.6 * crest) * p * 1.45;
        const qx = x * 0.906 - y0 * 0.423, qy = x * 0.423 + y0 * 0.906;
        ctx.fillRect(cx + qx * R * p * 1.6 - s / 2, cy - qy * R * p * 1.6 - s / 2, s, s);
      }

      drawArc(true, cx, cy, rx, ry, lw);
      if (satFront) drawSat(sx, sy, sr);
      if (visible && !reduce) raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible) { last = performance.now(); raf = requestAnimationFrame(frame); }
    });
    io.observe(cv);
    raf = requestAnimationFrame(frame);
    (cv as unknown as { __redraw?: () => void }).__redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); };
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); };
  }, [compact]);

  useEffect(() => {
    const cv = ref.current as unknown as { __redraw?: () => void } | null;
    if (cv && window.matchMedia("(prefers-reduced-motion: reduce)").matches) cv.__redraw?.();
  }, [state]);

  return (
    <canvas
      ref={ref}
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
