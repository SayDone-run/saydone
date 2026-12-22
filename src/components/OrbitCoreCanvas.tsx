"use client";

import { useEffect, useRef } from "react";

/**
 * The unified SayDone Orbit Core: a sculpted 3D obsidian-and-platinum
 * micro-dot wave sphere with selective anodized metallic particle glints
 * (~24-28% along wave crests and drifting pockets) and a living two-tone
 * subsurface metallic sheen flowing beneath smoked glass.
 */
export type OrbitState = "idle" | "listening" | "thinking" | "executing" | "confirm" | "blocked";

export const ORBIT_STATUS_COLORS: Record<OrbitState, string> = {
  idle: "#E6C994",
  listening: "#A4F276",
  thinking: "#C486FF",
  executing: "#FACD74",
  confirm: "#8AF0AC",
  blocked: "#F49280",
};

type RGB = [number, number, number];
type Palette = { primary: RGB; secondary: RGB; bloom: RGB; bloomAlpha: number; glint: number };

const PALETTE: Record<OrbitState, Palette> = {
  idle: {
    primary: [242, 210, 148],    // brushed champagne-titanium
    secondary: [192, 154, 248],  // anodized twilight-violet
    bloom: [216, 186, 232],
    bloomAlpha: 0.42,
    glint: 0.82,
  },
  listening: {
    primary: [164, 242, 118],    // anodized sage-lime
    secondary: [180, 234, 244],  // liquid silver-ice
    bloom: [152, 228, 128],
    bloomAlpha: 0.54,
    glint: 0.90,
  },
  thinking: {
    primary: [196, 134, 255],    // anodized amethyst-violet
    secondary: [136, 178, 252],  // brushed indigo-silver
    bloom: [176, 128, 248],
    bloomAlpha: 0.56,
    glint: 0.92,
  },
  executing: {
    primary: [250, 206, 116],    // brushed champagne-gold
    secondary: [192, 226, 252],  // cool platinum-ice
    bloom: [238, 194, 114],
    bloomAlpha: 0.54,
    glint: 0.92,
  },
  confirm: {
    primary: [138, 240, 172],    // metallic mint-sage
    secondary: [196, 162, 252],  // pearlescent violet-silver
    bloom: [148, 226, 188],
    bloomAlpha: 0.52,
    glint: 0.88,
  },
  blocked: {
    primary: [244, 146, 128],    // anodized rose-bronze
    secondary: [236, 212, 186],  // brushed champagne-silver
    bloom: [232, 138, 124],
    bloomAlpha: 0.52,
    glint: 0.88,
  },
};

const SPEED: Record<OrbitState, number> = {
  idle: 0.45,
  listening: 1.35,
  thinking: 1.85,
  executing: 1.55,
  confirm: 0.85,
  blocked: 0.35,
};

const WAVE_AMP: Record<OrbitState, number> = {
  idle: 0.14,
  listening: 0.24,
  thinking: 0.21,
  executing: 0.26,
  confirm: 0.18,
  blocked: 0.1,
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
  className = "w-full h-full",
  compact = false,
  label,
}: {
  state?: OrbitState;
  className?: string;
  compact?: boolean;
  label?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<OrbitState>(state);
  stateRef.current = state;

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const N = compact ? 900 : 1850;
    const ga = Math.PI * (3 - Math.sqrt(5));
    const lat = new Float32Array(N);
    const lon = new Float32Array(N);
    const seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      lat[i] = Math.asin(Math.max(-1, Math.min(1, y)));
      lon[i] = ga * i;
      seed[i] = ((Math.sin((i + 1) * 12.9898) * 43758.5453) % 1 + 1) % 1;
    }

    let W = 0, H = 0, R = 0;
    const resize = () => {
      const b = cv.getBoundingClientRect();
      W = b.width; H = b.height;
      if (!W || !H) return;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      R = Math.min(W, H) * 0.42;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);

    let phase = 0, rot = 0, last = performance.now(), raf = 0, visible = true;
    const initPal = PALETTE[stateRef.current];
    let p1: RGB = [...initPal.primary];
    let p2: RGB = [...initPal.secondary];
    let bl: RGB = [...initPal.bloom];
    let blAlpha = initPal.bloomAlpha;
    let glintLvl = initPal.glint;

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!W || !H) { raf = requestAnimationFrame(frame); return; }

      const st = stateRef.current;
      const spd = SPEED[st];
      const amp = WAVE_AMP[st];
      if (!reduce) {
        phase += dt * 1.45 * spd;
        rot += dt * 0.24 * (0.6 + spd * 0.35);
      }

      const tp = PALETTE[st];
      const cf = Math.min(1, dt * 3.8);
      p1 = lerpRgb(p1, tp.primary, cf);
      p2 = lerpRgb(p2, tp.secondary, cf);
      bl = lerpRgb(bl, tp.bloom, cf);
      blAlpha += (tp.bloomAlpha - blAlpha) * cf;
      glintLvl += (tp.glint - glintLvl) * cf;

      const cx = W / 2, cy = H / 2;
      ctx.clearRect(0, 0, W, H);

      // 1. Dark smoked-glass obsidian sphere body
      const core = ctx.createRadialGradient(cx - R * 0.26, cy - R * 0.26, R * 0.08, cx, cy, R);
      core.addColorStop(0, "#1c1d22");
      core.addColorStop(0.55, "#0d0e12");
      core.addColorStop(1, "#040406");
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();

      // 2. Living two-tone metallic subsurface bloom + rotating sheen inside smoked glass
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.985, 0, Math.PI * 2);
      ctx.clip();

      const b1x = cx + Math.cos(phase * 0.48) * R * 0.28;
      const b1y = cy + Math.sin(phase * 0.41) * R * 0.24;
      const g1 = ctx.createRadialGradient(b1x, b1y, R * 0.04, b1x, b1y, R * 0.88);
      g1.addColorStop(0, `rgba(${p1[0] | 0},${p1[1] | 0},${p1[2] | 0},${blAlpha.toFixed(3)})`);
      g1.addColorStop(0.52, `rgba(${p1[0] | 0},${p1[1] | 0},${p1[2] | 0},${(blAlpha * 0.42).toFixed(3)})`);
      g1.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g1;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

      const b2x = cx - Math.cos(phase * 0.37 + 0.9) * R * 0.3;
      const b2y = cy - Math.sin(phase * 0.44 + 0.6) * R * 0.26;
      const g2 = ctx.createRadialGradient(b2x, b2y, R * 0.04, b2x, b2y, R * 0.82);
      g2.addColorStop(0, `rgba(${p2[0] | 0},${p2[1] | 0},${p2[2] | 0},${(blAlpha * 0.78).toFixed(3)})`);
      g2.addColorStop(0.55, `rgba(${p2[0] | 0},${p2[1] | 0},${p2[2] | 0},${(blAlpha * 0.30).toFixed(3)})`);
      g2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g2;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

      // Slow rotating anodized gradient sheen band inside the glass core
      const ang = phase * 0.32;
      const sheen = ctx.createLinearGradient(
        cx + Math.cos(ang) * R,
        cy + Math.sin(ang) * R,
        cx - Math.cos(ang) * R,
        cy - Math.sin(ang) * R,
      );
      sheen.addColorStop(0, "rgba(0,0,0,0)");
      sheen.addColorStop(0.38, `rgba(${bl[0] | 0},${bl[1] | 0},${bl[2] | 0},${(blAlpha * 0.24).toFixed(3)})`);
      sheen.addColorStop(0.5, `rgba(${p1[0] | 0},${p1[1] | 0},${p1[2] | 0},${(blAlpha * 0.34).toFixed(3)})`);
      sheen.addColorStop(0.62, `rgba(${p2[0] | 0},${p2[1] | 0},${p2[2] | 0},${(blAlpha * 0.24).toFixed(3)})`);
      sheen.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sheen;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

      // Smoked-glass depth vignette so colors stay strictly under glass
      const vig = ctx.createRadialGradient(cx, cy, R * 0.56, cx, cy, R);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(0.84, "rgba(4,4,6,0.34)");
      vig.addColorStop(1, "rgba(2,2,4,0.68)");
      ctx.fillStyle = vig;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      ctx.restore();

      // 3. Sculpted micro-dot wave ribbons + richer selective anodized metallic glints (~26%)
      const ds = Math.max(0.85, R * (compact ? 0.019 : 0.0145));
      for (let i = 0; i < N; i++) {
        const la = lat[i], lo = lon[i] + rot;
        const cl = Math.cos(la);
        const x0 = cl * Math.cos(lo), y0 = Math.sin(la), z0 = cl * Math.sin(lo);
        const z = z0 * 0.96 - y0 * 0.28;
        if (z < -0.15) continue;

        const w = Math.sin((x0 * 3.8 + y0 * 3.2) * 1.45 + Math.sin(y0 * 3.0) * 1.15 - phase * 0.85);
        const crest = 0.5 + 0.5 * w;
        const x = x0 * (1 + amp * 0.45 * w);
        const depth = (z + 0.15) / 1.15;
        let a = (0.12 + 0.86 * crest * crest) * (0.28 + 0.72 * depth);

        let rCol = 158 + 94 * crest;
        let gCol = rCol;
        let bCol = Math.min(255, rCol + 4);
        let sizeBoost = 1;

        // Selective drifting metallic pockets on wave crests (~25-28% of visible particles)
        const pocket =
          0.5 + 0.5 * Math.sin(lat[i] * 2.6 - phase * 0.78 + Math.cos(lon[i] * 2.1 + phase * 0.52) * 1.35);
        if (crest > 0.48 && ((pocket > 0.58 && seed[i] > 0.24) || (seed[i] > 0.80 && pocket > 0.40))) {
          const useSecondary = seed[i] > 0.62;
          const tint = useSecondary ? p2 : p1;
          const mix = glintLvl * Math.min(1, (crest - 0.44) * 1.85);
          rCol = rCol * (1 - mix) + tint[0] * mix;
          gCol = gCol * (1 - mix) + tint[1] * mix;
          bCol = bCol * (1 - mix) + tint[2] * mix;
          a = Math.min(0.98, a * 1.16);
          sizeBoost = 1.14;
        }

        ctx.fillStyle = `rgba(${rCol | 0},${gCol | 0},${bCol | 0},${a.toFixed(3)})`;
        const p = 1 / (1.6 - z * 0.35);
        const s = ds * (0.6 + 0.6 * crest) * p * 1.45 * sizeBoost;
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

export default OrbitCoreCanvas;
