import React, { useEffect, useRef } from "react";
import type { OrbitState } from "../../shared/types";

/**
 * Unified SayDone Orbit Core (Desktop HUD & Target Follower):
 * - Sculpted 3D obsidian-and-platinum micro-dot wave sphere (no ring, no satellite)
 * - Living two-tone anodized metallic subsurface bloom & rotating sheen under smoked glass
 * - Selective anodized metallic micro-glints (~24-28% of particles along wave crests)
 */

type RGB = [number, number, number];
type Palette = { primary: RGB; secondary: RGB; bloom: RGB; bloomAlpha: number; glint: number };

const PALETTE_BY_STATE: Record<OrbitState, Palette> = {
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
  acting: {
    primary: [250, 206, 116],    // brushed champagne-gold
    secondary: [192, 226, 252],  // cool platinum-ice
    bloom: [238, 194, 114],
    bloomAlpha: 0.54,
    glint: 0.92,
  },
  confirm: {
    primary: [244, 146, 128],    // anodized rose-bronze
    secondary: [236, 212, 186],  // brushed champagne-silver
    bloom: [232, 138, 124],
    bloomAlpha: 0.52,
    glint: 0.88,
  },
  done: {
    primary: [138, 240, 172],    // metallic mint-sage
    secondary: [196, 162, 252],  // pearlescent violet-silver
    bloom: [148, 226, 188],
    bloomAlpha: 0.52,
    glint: 0.88,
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

function buildSphereDots(latSteps = 28, ringMax = 54): SphereDot[] {
  const dots: SphereDot[] = [];
  let idx = 0;
  for (let i = 1; i < latSteps; i++) {
    const phi = (i / latSteps) * Math.PI;
    const ringCount = Math.max(8, Math.round(Math.sin(phi) * ringMax));
    for (let j = 0; j < ringCount; j++) {
      const theta = (j / ringCount) * Math.PI * 2;
      const seed = ((Math.sin(++idx * 12.9898) * 43758.5453) % 1 + 1) % 1;
      dots.push({ theta, phi, seed });
    }
  }
  return dots;
}

const SPHERE_DOTS = buildSphereDots();
// Compact sphere for small companions (<40px): fewer, larger dots so it stays crisp.
const SPHERE_DOTS_SMALL = buildSphereDots(16, 30);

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

    const dpr = Math.max(2, window.devicePixelRatio || 1);
    const small = size < 40;
    const dotsSrc = small ? SPHERE_DOTS_SMALL : SPHERE_DOTS;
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
      const sphereR = size * 0.42;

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
      coreGrad.addColorStop(0, "#1c1d22");
      coreGrad.addColorStop(0.6, "#0d0e12");
      coreGrad.addColorStop(1, "#040406");
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, sphereR, 0, Math.PI * 2);
      ctx.fill();

      // 2. Living two-tone anodized metallic subsurface bloom + rotating sheen
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, sphereR * 0.985, 0, Math.PI * 2);
      ctx.clip();

      const b1x = cx + Math.cos(phase * 0.48) * sphereR * 0.28;
      const b1y = cy + Math.sin(phase * 0.41) * sphereR * 0.24;
      const g1 = ctx.createRadialGradient(b1x, b1y, sphereR * 0.04, b1x, b1y, sphereR * 0.88);
      g1.addColorStop(0, `rgba(${p1[0] | 0},${p1[1] | 0},${p1[2] | 0},${blAlpha.toFixed(3)})`);
      g1.addColorStop(0.52, `rgba(${p1[0] | 0},${p1[1] | 0},${p1[2] | 0},${(blAlpha * 0.42).toFixed(3)})`);
      g1.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g1;
      ctx.fillRect(cx - sphereR, cy - sphereR, sphereR * 2, sphereR * 2);

      const b2x = cx - Math.cos(phase * 0.37 + 0.9) * sphereR * 0.3;
      const b2y = cy - Math.sin(phase * 0.44 + 0.6) * sphereR * 0.26;
      const g2 = ctx.createRadialGradient(b2x, b2y, sphereR * 0.04, b2x, b2y, sphereR * 0.82);
      g2.addColorStop(0, `rgba(${p2[0] | 0},${p2[1] | 0},${p2[2] | 0},${(blAlpha * 0.78).toFixed(3)})`);
      g2.addColorStop(0.55, `rgba(${p2[0] | 0},${p2[1] | 0},${p2[2] | 0},${(blAlpha * 0.30).toFixed(3)})`);
      g2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g2;
      ctx.fillRect(cx - sphereR, cy - sphereR, sphereR * 2, sphereR * 2);

      const ang = phase * 0.32;
      const sheen = ctx.createLinearGradient(
        cx + Math.cos(ang) * sphereR,
        cy + Math.sin(ang) * sphereR,
        cx - Math.cos(ang) * sphereR,
        cy - Math.sin(ang) * sphereR,
      );
      sheen.addColorStop(0, "rgba(0,0,0,0)");
      sheen.addColorStop(0.38, `rgba(${bl[0] | 0},${bl[1] | 0},${bl[2] | 0},${(blAlpha * 0.24).toFixed(3)})`);
      sheen.addColorStop(0.5, `rgba(${p1[0] | 0},${p1[1] | 0},${p1[2] | 0},${(blAlpha * 0.34).toFixed(3)})`);
      sheen.addColorStop(0.62, `rgba(${p2[0] | 0},${p2[1] | 0},${p2[2] | 0},${(blAlpha * 0.24).toFixed(3)})`);
      sheen.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sheen;
      ctx.fillRect(cx - sphereR, cy - sphereR, sphereR * 2, sphereR * 2);

      const vig = ctx.createRadialGradient(cx, cy, sphereR * 0.56, cx, cy, sphereR);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(0.84, "rgba(4,4,6,0.34)");
      vig.addColorStop(1, "rgba(2,2,4,0.68)");
      ctx.fillStyle = vig;
      ctx.fillRect(cx - sphereR, cy - sphereR, sphereR * 2, sphereR * 2);
      ctx.restore();

      // 3. Sculpted platinum micro-dot wave ribbons + richer selective anodized metallic glints (~26%)
      const rotY = phase * 0.28;
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);

      for (let i = 0; i < dotsSrc.length; i++) {
        const { theta, phi, seed } = dotsSrc[i];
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
        let rCol = 104 + crest * 150;
        let gCol = rCol;
        let bCol = Math.min(255, rCol + 4);
        let sizeBoost = 1;

        const pocket =
          0.5 + 0.5 * Math.sin(phi * 2.6 - phase * 0.78 + Math.cos(theta * 2.1 + phase * 0.52) * 1.35);
        if (crest > 0.48 && ((pocket > 0.58 && seed > 0.24) || (seed > 0.80 && pocket > 0.40))) {
          const tint = seed > 0.62 ? p2 : p1;
          const mix = glintLvl * Math.min(1, (crest - 0.44) * 1.85);
          rCol = rCol * (1 - mix) + tint[0] * mix;
          gCol = gCol * (1 - mix) + tint[1] * mix;
          bCol = bCol * (1 - mix) + tint[2] * mix;
          sizeBoost = 1.14;
        }

        const alpha = Math.min(0.98, frontShade * (0.28 + crest * 0.72) * (sizeBoost > 1 ? 1.12 : 1));
        const dotSize = small
          ? Math.max(0.9, (size / 30) * (0.7 + crest * 0.55) * sizeBoost)
          : Math.max(0.65, (size / 64) * (0.62 + crest * 0.58) * sizeBoost);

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
