"use client";

import { useEffect, useRef } from "react";

export type OrbitState = "idle" | "listening" | "thinking" | "ready" | "confirm" | "blocked";

interface OrbitSphereProps {
  size?: number;
  state?: OrbitState;
}

interface Dot {
  phi: number;
  theta: number;
  seed: number;
}

function buildSphereDots(latSteps = 18, ringMax = 34): Dot[] {
  const dots: Dot[] = [];
  let idx = 0;
  for (let i = 1; i < latSteps; i++) {
    const phi = (i / latSteps) * Math.PI;
    const ringCount = Math.max(8, Math.round(Math.sin(phi) * ringMax));
    for (let j = 0; j < ringCount; j++) {
      const theta = (j / ringCount) * Math.PI * 2;
      const seed = (((Math.sin(++idx * 12.9898) * 43758.5453) % 1) + 1) % 1;
      dots.push({ phi, theta, seed });
    }
  }
  return dots;
}

const SPEED: Record<OrbitState, number> = {
  idle: 0.38,
  listening: 1.25,
  thinking: 1.65,
  ready: 0.55,
  confirm: 0.5,
  blocked: 0.2,
};

/**
 * Pure micro-dot Orbit Core sphere (obsidian / platinum / silver).
 * No ring, no satellite, no neon. Respects prefers-reduced-motion.
 */
export function OrbitSphere({ size = 72, state = "idle" }: OrbitSphereProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<OrbitState>(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const dots = buildSphereDots();
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let angle = 0;
    let lastTs = performance.now();

    const draw = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      const st = stateRef.current;
      if (!reducedMotion) {
        angle += dt * SPEED[st];
      }

      const cx = size / 2;
      const cy = size / 2;
      const r = size * 0.43;

      ctx.clearRect(0, 0, size, size);

      // Subtle smoked obsidian core glow (strictly platinum/silver, no neon)
      const bgGrad = ctx.createRadialGradient(cx - r * 0.22, cy - r * 0.22, r * 0.08, cx, cy, r * 1.05);
      bgGrad.addColorStop(0, "rgba(245, 246, 248, 0.16)");
      bgGrad.addColorStop(0.65, "rgba(152, 157, 166, 0.06)");
      bgGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.05, 0, Math.PI * 2);
      ctx.fill();

      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      const tilt = 0.24;
      const sinT = Math.sin(tilt);
      const cosT = Math.cos(tilt);
      const pulse = st === "listening" && !reducedMotion ? 1 + Math.sin(ts * 0.008) * 0.05 : 1;

      const projected: { x: number; y: number; z: number; seed: number }[] = [];
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        const sx = Math.sin(d.phi) * Math.cos(d.theta);
        const sy = Math.cos(d.phi);
        const sz = Math.sin(d.phi) * Math.sin(d.theta);

        // Rotate Y then slight X tilt
        const rx = sx * cosA - sz * sinA;
        const rz1 = sx * sinA + sz * cosA;
        const ry = sy * cosT - rz1 * sinT;
        const rz = sy * sinT + rz1 * cosT;

        projected.push({
          x: cx + rx * r * pulse,
          y: cy + ry * r * pulse,
          z: rz,
          seed: d.seed,
        });
      }

      projected.sort((a, b) => a.z - b.z);

      for (let i = 0; i < projected.length; i++) {
        const p = projected[i];
        const depth = (p.z + 1) * 0.5; // 0..1
        const alpha = 0.14 + depth * 0.82;
        const dotR = (0.55 + depth * 0.85) * (size / 72);
        const shade = Math.round(145 + depth * 110);
        ctx.fillStyle = `rgba(${shade}, ${Math.min(255, shade + 2)}, ${Math.min(255, shade + 6)}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      style={{ width: size, height: size, display: "block" }}
      aria-hidden="true"
    />
  );
}
