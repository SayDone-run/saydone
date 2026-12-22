"use client";

import { useEffect, useRef } from "react";

/**
 * The unified SayDone Orbit Core: a sculpted 3D obsidian-and-platinum
 * micro-dot wave sphere with selective anodized metallic particle glints
 * (~12-18% along wave crests and drifting pockets) and a soft subsurface
 * internal bloom radiating through smoked glass.
 */
export type OrbitState = "idle" | "listening" | "thinking" | "executing" | "confirm" | "blocked";

export const ORBIT_STATUS_COLORS: Record<OrbitState, string> = {
  idle: "#DAD2C2",
  listening: "#B6D698",
  thinking: "#BAA2DE",
  executing: "#E0CCA2",
  confirm: "#AED4BC",
  blocked: "#CEA4A0",
};

type RGB = [number, number, number];
type Palette = { primary: RGB; secondary: RGB; bloom: RGB; bloomAlpha: number; glint: number };

const PALETTE: Record<OrbitState, Palette> = {
  idle: {
    primary: [218, 206, 184],    // champagne-titanium
    secondary: [190, 178, 214],  // pale amethyst-violet
    bloom: [198, 190, 210],
    bloomAlpha: 0.14,
    glint: 0.42,
  },
  listening: {
    primary: [182, 214, 152],    // anodized sage-lime
    secondary: [214, 226, 222],  // liquid silver-ice
    bloom: [168, 202, 148],
    bloomAlpha: 0.21,
    glint: 0.62,
  },
  thinking: {
    primary: [186, 162, 222],    // anodized amethyst-violet
    secondary: [170, 182, 218],  // brushed silver-indigo
    bloom: [166, 146, 212],
    bloomAlpha: 0.23,
    glint: 0.64,
  },
  executing: {
    primary: [224, 204, 162],    // brushed champagne-gold
    secondary: [218, 226, 236],  // cool platinum-ice
    bloom: [214, 196, 158],
    bloomAlpha: 0.22,
    glint: 0.66,
  },
  confirm: {
    primary: [174, 214, 186],    // metallic mint-sage
    secondary: [200, 188, 222],  // pearlescent violet-silver
    bloom: [178, 208, 196],
    bloomAlpha: 0.21,
    glint: 0.58,
  },
  blocked: {
    primary: [206, 164, 160],    // anodized rose-bronze
    secondary: [182, 176, 184],  // smoked silver
    bloom: [184, 146, 144],
    bloomAlpha: 0.17,
    glint: 0.50,
  },
};

type Motion = { speed: number; amp: number };
const MOTION: Record<OrbitState, Motion> = {
  idle: { speed: 0.35, amp: 0.06 },
  listening: { speed: 1.1, amp: 0.085 },
  thinking: { speed: 1.7, amp: 0.07 },
  executing: { speed: 2.3, amp: 0.065 },
  confirm: { speed: 0.55, amp: 0.05 },
  blocked: { speed: 0.22, amp: 0.032 },
};

function lerpRgb(cur: RGB, tgt: RGB, k: number): RGB {
  return [
    cur[0] + (tgt[0] - cur[0]) * k,
    cur[1] + (tgt[1] - cur[1]) * k,
    cur[2] + (tgt[2] - cur[2]) * k,
  ];
}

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
    const N = compact ? 760 : 7000;
    // Fibonacci lattice on the unit sphere
    const bx = new Float32Array(N), by = new Float32Array(N), bz = new Float32Array(N);
    const lat = new Float32Array(N), lon = new Float32Array(N), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - y * y);
      const th = i * 2.399963;
      bx[i] = Math.cos(th) * r; by[i] = y; bz[i] = Math.sin(th) * r;
      lat[i] = Math.asin(y); lon[i] = Math.atan2(bz[i], bx[i]);
      seed[i] = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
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
    const initPal = PALETTE[stateRef.current];
    let p1: RGB = [...initPal.primary];
    let p2: RGB = [...initPal.secondary];
    let bl: RGB = [...initPal.bloom];
    let blAlpha = initPal.bloomAlpha;
    let glintLvl = initPal.glint;
    let t = 0, phase = 0, last = performance.now(), raf = 0, visible = true;

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05); last = now;
      const target = MOTION[stateRef.current];
      const f = Math.min(1, dt * 2.5);
      m.speed += (target.speed - m.speed) * f;
      m.amp += (target.amp - m.amp) * f;

      const tp = PALETTE[stateRef.current];
      const cf = Math.min(1, dt * 3.8);
      p1 = lerpRgb(p1, tp.primary, cf);
      p2 = lerpRgb(p2, tp.secondary, cf);
      bl = lerpRgb(bl, tp.bloom, cf);
      blAlpha += (tp.bloomAlpha - blAlpha) * cf;
      glintLvl += (tp.glint - glintLvl) * cf;

      if (!reduce) { t += dt; phase += dt * m.speed; }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      const R = Math.min(w, h) * (compact ? 0.39 : 0.36);

      // 1. Obsidian glass core
      const cg = ctx.createRadialGradient(cx - R * 0.28, cy - R * 0.28, R * 0.08, cx, cy, R * 1.04);
      cg.addColorStop(0, "#191a1e");
      cg.addColorStop(0.65, "#0b0b0e");
      cg.addColorStop(1, "#040405");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.99, 0, 6.2832);
      ctx.fill();

      // 2. Soft subsurface internal bloom radiating through smoked glass
      const bxOff = cx + Math.cos(phase * 0.45) * R * 0.18;
      const byOff = cy + Math.sin(phase * 0.38) * R * 0.16;
      const br = bl[0] | 0, bg = bl[1] | 0, bb = bl[2] | 0;
      const sg = ctx.createRadialGradient(bxOff, byOff, R * 0.04, cx, cy, R * 0.95);
      sg.addColorStop(0, `rgba(${br},${bg},${bb},${blAlpha.toFixed(3)})`);
      sg.addColorStop(0.5, `rgba(${br},${bg},${bb},${(blAlpha * 0.38).toFixed(3)})`);
      sg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.98, 0, 6.2832);
      ctx.fill();

      // 3. Sculpted platinum micro-dot wave ribbons + selective anodized metallic glints (~15%)
      const rot = t * 0.12;
      const cr = Math.cos(rot), sn = Math.sin(rot);
      const ds = compact ? Math.max(0.75, R * 0.046) : Math.max(0.82, R * 0.0102);

      for (let i = 0; i < N; i++) {
        const wave = Math.sin(
          lat[i] * 6.5 + lon[i] * 3.0 + Math.sin(lat[i] * 2.0 + phase * 0.4) * 1.6 - phase * 2.0,
        );
        const disp = 1 + m.amp * wave;
        const x0 = bx[i] * disp, y0 = by[i] * disp, z0 = bz[i] * disp;
        const x = x0 * cr + z0 * sn, z = -x0 * sn + z0 * cr;
        if (z < -0.15) continue;

        const light = Math.max(0, (-0.45 * x + 0.55 * y0 + 0.7 * z) / disp);
        const crest = (wave + 1) * 0.5;
        const b = Math.min(1, 0.14 + 0.86 * Math.pow(crest, 1.7) * (0.7 + 0.3 * light) + 0.1 * light);
        const rim = Math.max(0, z);
        const a = Math.min(1, b * (0.6 + 0.4 * rim) * 1.48);
        if (a < 0.04) continue;

        let rCol = 170 + 85 * b;
        let gCol = rCol;
        let bCol = Math.min(255, rCol + 4);

        // Selective drifting metallic pocket on wave crests (~14% of visible particles)
        const pocket =
          0.5 + 0.5 * Math.sin(lat[i] * 2.8 - phase * 0.75 + Math.cos(lon[i] * 2.2 + phase * 0.5) * 1.35);
        if (crest > 0.62 && ((pocket > 0.74 && seed[i] > 0.35) || (seed[i] > 0.90 && pocket > 0.52))) {
          const useSecondary = seed[i] > 0.68;
          const tint = useSecondary ? p2 : p1;
          const mix = glintLvl * Math.min(1, (crest - 0.58) * 2.2);
          rCol = rCol * (1 - mix) + tint[0] * mix;
          gCol = gCol * (1 - mix) + tint[1] * mix;
          bCol = bCol * (1 - mix) + tint[2] * mix;
        }

        ctx.fillStyle = `rgba(${rCol | 0},${gCol | 0},${bCol | 0},${a.toFixed(3)})`;
        const p = 1 / (1.6 - z * 0.35);
        const s = ds * (0.6 + 0.6 * crest) * p * 1.45;
        const qx = x * 0.906 - y0 * 0.423, qy = x * 0.423 + y0 * 0.906;
        ctx.fillRect(cx + qx * R * p * 1.6 - s / 2, cy - qy * R * p * 1.6 - s / 2, s, s);
      }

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
