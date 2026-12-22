import React, { useEffect, useRef } from "react";
import type { OrbitState } from "../../shared/types";

/**
 * Unified SayDone Orbit Core (Desktop HUD):
 * - Sculpted 3D obsidian-and-platinum micro-dot wave sphere
 * - Soft subsurface internal bloom radiating through smoked glass
 * - Selective anodized metallic micro-glints (~12-18% of particles along wave crests)
 */

type RGB = [number, number, number];
type Palette = { primary: RGB; secondary: RGB; bloom: RGB; bloomAlpha: number; glint: number };

const PALETTE_BY_STATE: Record<OrbitState, Palette> = {
  idle: {
    primary: [218, 206, 184],    // champagne-titanium
    secondary: [190, 178, 214],  // pale violet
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
  acting: {
    primary: [224, 204, 162],    // brushed champagne-gold
    secondary: [218, 226, 236],  // cool platinum-ice
    bloom: [214, 196, 158],
    bloomAlpha: 0.22,
    glint: 0.66,
  },
  confirm: {
    primary: [214, 172, 162],    // warm anodized rose-bronze
    secondary: [218, 218, 224],  // brushed silver
    bloom: [198, 158, 150],
    bloomAlpha: 0.20,
    glint: 0.58,
  },
  done: {
    primary: [174, 214, 186],    // metallic mint-sage
    secondary: [200, 188, 222],  // pearlescent violet-silver
    bloom: [178, 208, 196],
    bloomAlpha: 0.22,
    glint: 0.60,
  },
};

const SPEED_BY_STATE: Record<OrbitState, number> = {
  idle: 0.45,
  listening: 1.35,
  thinking: 1.85,
  acting: 1.55,
  confirm: 0.65,
  done: 0.45,
};

interface SphereDot {
  theta: number;
  phi: number;
  seed: number;
}

function buildSphereDots(): SphereDot[] {
  const dots: SphereDot[] = [];
  const latSteps = 28;
  let idx = 0;
  for (let i = 1; i < latSteps; i++) {
    const phi = (i / latSteps) * Math.PI;
    const ringCount = Math.max(8, Math.round(Math.sin(phi) * 54));
    for (let j = 0; j < ringCount; j++) {
      const theta = (j / ringCount) * Math.PI * 2;
      const seed = ((Math.sin(++idx * 12.9898) * 43758.5453) % 1 + 1) % 1;
      dots.push({ theta, phi, seed });
    }
  }
  return dots;
}

const SPHERE_DOTS = buildSphereDots();

function lerpRgb(cur: RGB, tgt: RGB, k: number): RGB {
  return [
    cur[0] + (tgt[0] - cur[0]) * k,
    cur[1] + (tgt[1] - cur[1]) * k,
    cur[2] + (tgt[2] - cur[2]) * k,
  ];
}

export const OrbitCoreCanvas: React.FC<{ state: OrbitState; size?: number }> = ({
  state,
  size = 64,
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

    let raf = 0;
    let phase = 0;
    let lastNow = performance.now();

    const initPal = PALETTE_BY_STATE[stateRef.current];
    let p1: RGB = [...initPal.primary];
    let p2: RGB = [...initPal.secondary];
    let bl: RGB = [...initPal.bloom];
    let blAlpha = initPal.bloomAlpha;
    let glintLvl = initPal.glint;

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      const cur = stateRef.current;
      phase += dt * SPEED_BY_STATE[cur];

      const tp = PALETTE_BY_STATE[cur];
      const cf = Math.min(1, dt * 3.8);
      p1 = lerpRgb(p1, tp.primary, cf);
      p2 = lerpRgb(p2, tp.secondary, cf);
      bl = lerpRgb(bl, tp.bloom, cf);
      blAlpha += (tp.bloomAlpha - blAlpha) * cf;
      glintLvl += (tp.glint - glintLvl) * cf;

      const cx = size / 2;
      const cy = size / 2;
      const sphereR = size * 0.4;

      ctx.clearRect(0, 0, size, size);

      // 1. Obsidian glass core
      const coreGrad = ctx.createRadialGradient(
        cx - sphereR * 0.28,
        cy - sphereR * 0.28,
        sphereR * 0.08,
        cx,
        cy,
        sphereR * 1.04,
      );
      coreGrad.addColorStop(0, "#191a1e");
      coreGrad.addColorStop(0.65, "#0b0b0e");
      coreGrad.addColorStop(1, "#040405");
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, sphereR, 0, Math.PI * 2);
      ctx.fill();

      // 2. Soft subsurface internal bloom
      const bxOff = cx + Math.cos(phase * 0.45) * sphereR * 0.18;
      const byOff = cy + Math.sin(phase * 0.38) * sphereR * 0.16;
      const br = bl[0] | 0, bg = bl[1] | 0, bb = bl[2] | 0;
      const subGrad = ctx.createRadialGradient(bxOff, byOff, sphereR * 0.04, cx, cy, sphereR * 0.96);
      subGrad.addColorStop(0, `rgba(${br},${bg},${bb},${blAlpha.toFixed(3)})`);
      subGrad.addColorStop(0.55, `rgba(${br},${bg},${bb},${(blAlpha * 0.38).toFixed(3)})`);
      subGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = subGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, sphereR * 0.99, 0, Math.PI * 2);
      ctx.fill();

      // 3. Sculpted platinum micro-dot wave ribbons + selective anodized metallic glints
      const rotY = phase * 0.28;
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);

      for (let i = 0; i < SPHERE_DOTS.length; i++) {
        const { theta, phi, seed } = SPHERE_DOTS[i];
        const sinPhi = Math.sin(phi);
        const x0 = sinPhi * Math.cos(theta);
        const y0 = Math.cos(phi);
        const z0 = sinPhi * Math.sin(theta);

        const x = x0 * cosR + z0 * sinR;
        const z = -x0 * sinR + z0 * cosR;
        const y = y0;

        if (z < -0.15) continue;

        const wave = Math.sin((x * 3.8 + y * 3.2) * 1.45 + Math.sin(y * 3.0) * 1.15 - phase * 0.85);
        const crest = 0.5 + 0.5 * wave;
        const disp = 1 + (crest - 0.5) * 0.11;

        const px = cx + x * sphereR * disp;
        const py = cy + y * sphereR * disp;

        const frontShade = Math.max(0.18, (z + 0.15) / 1.15);
        let rCol = 96 + crest * 159;
        let gCol = rCol;
        let bCol = Math.min(255, rCol + 3);

        const pocket =
          0.5 + 0.5 * Math.sin(phi * 2.8 - phase * 0.75 + Math.cos(theta * 2.2 + phase * 0.5) * 1.35);
        if (crest > 0.62 && ((pocket > 0.74 && seed > 0.35) || (seed > 0.90 && pocket > 0.52))) {
          const tint = seed > 0.68 ? p2 : p1;
          const mix = glintLvl * Math.min(1, (crest - 0.58) * 2.2);
          rCol = rCol * (1 - mix) + tint[0] * mix;
          gCol = gCol * (1 - mix) + tint[1] * mix;
          bCol = bCol * (1 - mix) + tint[2] * mix;
        }

        const alpha = Math.min(0.96, frontShade * (0.28 + crest * 0.72));
        const dotSize = Math.max(0.65, (size / 64) * (0.62 + crest * 0.58));

        ctx.fillStyle = `rgba(${rCol | 0},${gCol | 0},${bCol | 0},${alpha.toFixed(2)})`;
        ctx.fillRect(px - dotSize * 0.5, py - dotSize * 0.5, dotSize, dotSize);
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
