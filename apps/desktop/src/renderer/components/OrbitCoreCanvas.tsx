import React, { useEffect, useRef } from "react";
import type { OrbitState } from "../../shared/types";

/**
 * Unified Signature SayDone Orbit Core:
 * - Sculpted 3D monochrome platinum/silver/pearl-white micro-dot wave ribbons
 *   wrapping an obsidian core sphere
 * - Razor-thin tilted platinum-silver orbital ring (~24° tilt) with true 3D
 *   front/back occlusion around the sphere
 * - One crisp brushed-silver satellite sphere orbiting smoothly along the ring,
 *   carrying a tiny pinpoint status glint in its center
 */

const GLINT_BY_STATE: Record<OrbitState, string> = {
  idle: "#E5E7EB",      // platinum
  listening: "#F59E0B", // warm amber
  thinking: "#FFFFFF",  // crisp white
  acting: "#FFFFFF",    // crisp white
  confirm: "#34D399",   // clean emerald-mint
  done: "#34D399",      // clean emerald-mint
};

const SPEED_BY_STATE: Record<OrbitState, number> = {
  idle: 0.45,
  listening: 1.35,
  thinking: 1.85,
  acting: 1.55,
  confirm: 0.65,
  done: 0.4,
};

interface SphereDot {
  theta: number;
  phi: number;
}

function buildSphereDots(): SphereDot[] {
  const dots: SphereDot[] = [];
  const latSteps = 26;
  for (let i = 1; i < latSteps; i++) {
    const phi = (i / latSteps) * Math.PI;
    const ringCount = Math.max(8, Math.round(Math.sin(phi) * 52));
    for (let j = 0; j < ringCount; j++) {
      const theta = (j / ringCount) * Math.PI * 2;
      dots.push({ theta, phi });
    }
  }
  return dots;
}

const SPHERE_DOTS = buildSphereDots();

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
    let angle = 0.72; // starts with satellite visible in upper-right quadrant like signature logo
    let lastNow = performance.now();

    const tilt = -24 * (Math.PI / 180);
    const cosTilt = Math.cos(tilt);
    const sinTilt = Math.sin(tilt);

    const drawRingArc = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      frontHalf: boolean,
    ) => {
      const steps = 96;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const zDepth = Math.sin(a); // > 0 is front, <= 0 is back
        const isFront = zDepth >= 0;
        if (isFront !== frontHalf) {
          started = false;
          continue;
        }
        const lx = Math.cos(a) * rx;
        const ly = Math.sin(a) * ry;
        const x = cx + lx * cosTilt - ly * sinTilt;
        const y = cy + lx * sinTilt + ly * cosTilt;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      const grad = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
      grad.addColorStop(0, "rgba(210, 214, 222, 0.45)");
      grad.addColorStop(0.5, "rgba(248, 250, 252, 0.92)");
      grad.addColorStop(1, "rgba(156, 163, 175, 0.5)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(1.0, size * 0.017);
      ctx.stroke();
    };

    const drawSatellite = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      satAngle: number,
      glintHex: string,
    ) => {
      const lx = Math.cos(satAngle) * rx;
      const ly = Math.sin(satAngle) * ry;
      const sx = cx + lx * cosTilt - ly * sinTilt;
      const sy = cy + lx * sinTilt + ly * cosTilt;
      const satR = Math.max(3.2, size * 0.068);

      // Brushed-silver metallic sphere
      const bodyGrad = ctx.createRadialGradient(
        sx - satR * 0.35,
        sy - satR * 0.35,
        satR * 0.1,
        sx,
        sy,
        satR,
      );
      bodyGrad.addColorStop(0, "#FFFFFF");
      bodyGrad.addColorStop(0.52, "#C8CDD6");
      bodyGrad.addColorStop(1, "#4B505A");

      ctx.beginPath();
      ctx.arc(sx, sy, satR, 0, Math.PI * 2);
      ctx.fillStyle = bodyGrad;
      ctx.fill();

      // Dark center bezel + pinpoint status glint
      ctx.beginPath();
      ctx.arc(sx, sy, satR * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = "#0B0B0D";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(sx, sy, satR * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = glintHex;
      ctx.fill();
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      const cur = stateRef.current;
      angle += dt * SPEED_BY_STATE[cur];

      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const sphereR = size * 0.285;
      const ringRx = size * 0.455;
      const ringRy = size * 0.195;

      const satInFront = Math.sin(angle) >= 0;

      // 1. Back half of tilted orbital ring (+ satellite if behind sphere)
      drawRingArc(cx, cy, ringRx, ringRy, false);
      if (!satInFront) {
        drawSatellite(cx, cy, ringRx, ringRy, angle, GLINT_BY_STATE[cur]);
      }

      // 2. Obsidian core sphere base (occludes back ring cleanly)
      const coreGrad = ctx.createRadialGradient(
        cx - sphereR * 0.25,
        cy - sphereR * 0.25,
        sphereR * 0.1,
        cx,
        cy,
        sphereR,
      );
      coreGrad.addColorStop(0, "#1A1B20");
      coreGrad.addColorStop(0.75, "#0B0B0E");
      coreGrad.addColorStop(1, "#050507");
      ctx.beginPath();
      ctx.arc(cx, cy, sphereR, 0, Math.PI * 2);
      ctx.fillStyle = coreGrad;
      ctx.fill();

      // 3. Sculpted monochrome platinum/silver micro-dot wave ribbons
      const t = now / 1000;
      const rotY = t * (cur === "thinking" ? 0.65 : 0.26);
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);

      for (let i = 0; i < SPHERE_DOTS.length; i++) {
        const { theta, phi } = SPHERE_DOTS[i];
        const sinPhi = Math.sin(phi);
        const x0 = sinPhi * Math.cos(theta);
        const y0 = Math.cos(phi);
        const z0 = sinPhi * Math.sin(theta);

        // Rotate slowly around Y
        const x = x0 * cosR + z0 * sinR;
        const z = -x0 * sinR + z0 * cosR;
        const y = y0;

        if (z < -0.15) continue; // cull back hemisphere

        // Diagonal sculpted S-wave ribbon displacement (matches reference sculpture)
        const wave = Math.sin((x * 3.8 + y * 3.2) * 1.45 + Math.sin(y * 3.0) * 1.15 - t * 0.7);
        const crest = 0.5 + 0.5 * wave; // 0 in valley, 1 on silver crest
        const disp = 1 + (crest - 0.5) * 0.11;

        const px = cx + x * sphereR * disp;
        const py = cy + y * sphereR * disp;

        // Lighting: directional pearl-white specular on crests + front facing depth
        const frontShade = Math.max(0.18, (z + 0.15) / 1.15);
        const lum = Math.round(92 + crest * 163);
        const alpha = Math.min(0.96, frontShade * (0.28 + crest * 0.72));
        const dotSize = Math.max(0.65, (size / 64) * (0.62 + crest * 0.58));

        ctx.fillStyle = `rgba(${lum},${lum},${Math.min(255, lum + 3)},${alpha.toFixed(2)})`;
        ctx.fillRect(px - dotSize * 0.5, py - dotSize * 0.5, dotSize, dotSize);
      }

      // 4. Front half of tilted orbital ring (+ satellite if in front of sphere)
      drawRingArc(cx, cy, ringRx, ringRy, true);
      if (satInFront) {
        drawSatellite(cx, cy, ringRx, ringRy, angle, GLINT_BY_STATE[cur]);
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
