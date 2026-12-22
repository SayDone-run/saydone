"use client";

import { useEffect, useRef } from "react";

/** Patches of the glass edge that carry stars: place along the edge (0 to 1, clockwise from the top left), spread, stars. */
const PATCHES = [
  { at: 0.03, spread: 0.05, stars: 30 },
  { at: 0.27, spread: 0.035, stars: 20 },
  { at: 0.4, spread: 0.045, stars: 28 },
  { at: 0.6, spread: 0.04, stars: 22 },
  { at: 0.72, spread: 0.03, stars: 16 },
  { at: 0.9, spread: 0.04, stars: 24 },
];
const COLOURS = ["150,190,255", "178,208,255", "240,244,255"];

type Star = { x: number; y: number; r: number; colour: string; peak: number; speed: number; phase: number; patch: number };

/** A point on the edge of a rounded rectangle, moved inwards by `inset`. */
function edgePoint(t: number, w: number, h: number, radius: number, inset: number): [number, number] {
  const r = radius - inset;
  const top = w - 2 * radius;
  const side = h - 2 * radius;
  const arc = (Math.PI * radius) / 2;
  let d = (((t % 1) + 1) % 1) * 2 * (top + side + 2 * arc);
  const corners: [number, number, number][] = [[w - radius, radius, -90], [w - radius, h - radius, 0], [radius, h - radius, 90], [radius, radius, 180]];
  const lines: [number, number, number, number, number][] = [
    [radius, inset, 1, 0, top], [w - inset, radius, 0, 1, side], [w - radius, h - inset, -1, 0, top], [inset, h - radius, 0, -1, side],
  ];
  for (let i = 0; i < 4; i++) {
    const [x, y, dx, dy, length] = lines[i];
    if (d <= length) return [x + dx * d, y + dy * d];
    d -= length;
    if (d <= arc) {
      const [cx, cy, from] = corners[i];
      const angle = ((from + (d / arc) * 90) * Math.PI) / 180;
      return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
    }
    d -= arc;
  }
  return [radius, inset];
}

/** Small stars inside the glass rim. Each one fades in and out in its own rhythm; nothing moves along the edge. */
export function GlassStars() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const plate = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !plate || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let stars: Star[] = [];
    let frame = 0;
    let last = 0;

    const draw = (ms: number) => {
      const s = ms / 1000;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const star of stars) {
        // The patch breathes slowly, so different edges are lit at different times.
        const patch = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(s * 0.45 + star.patch * 2.4)) ** 1.5;
        const own = (0.5 + 0.5 * Math.sin(s * star.speed + star.phase)) ** 3;
        const alpha = star.peak * patch * (0.12 + 0.88 * own);
        if (alpha < 0.02) continue;
        const glow = ctx.createRadialGradient(star.x, star.y, 0, star.x, star.y, star.r * 5);
        glow.addColorStop(0, `rgba(${star.colour},${alpha})`);
        glow.addColorStop(0.2, `rgba(${star.colour},${alpha * 0.75})`);
        glow.addColorStop(0.3, `rgba(${star.colour},${alpha * 0.2})`);
        glow.addColorStop(1, `rgba(${star.colour},0)`);
        ctx.fillStyle = glow;
        ctx.fillRect(star.x - star.r * 5, star.y - star.r * 5, star.r * 10, star.r * 10);
      }
    };

    const place = () => {
      const w = plate.clientWidth;
      const h = plate.clientHeight;
      const k = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = w * k;
      canvas.height = h * k;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      const style = getComputedStyle(plate);
      const radius = parseFloat(style.borderTopLeftRadius) || 34;
      const rim = parseFloat(style.paddingLeft) || 12;
      let seed = 7;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      stars = PATCHES.flatMap(({ at, spread, stars: count }, patch) =>
        Array.from({ length: Math.round(count * (w < 600 ? 0.75 : 1)) }, () => {
          const along = at + ((random() + random() + random()) / 1.5 - 1) * spread;
          const [x, y] = edgePoint(along, w, h, radius, 3 + random() * (rim - 6));
          return { x, y, r: (0.55 + random() ** 2 * 0.85) * (w < 600 ? 1 : 1.25), colour: COLOURS[Math.floor(random() * 3)], peak: 0.35 + random() * 0.3, speed: 0.7 + random() * 1.3, phase: random() * 6.283, patch };
        }),
      );
      draw(still ? 2000 : performance.now());
    };

    const loop = (ms: number) => {
      frame = requestAnimationFrame(loop);
      if (ms - last < 33) return;
      last = ms;
      draw(ms);
    };
    const size = new ResizeObserver(place);
    size.observe(plate);
    const seen = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting && !still) frame = requestAnimationFrame(loop);
    });
    seen.observe(plate);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      seen.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="glass-stars" aria-hidden="true" />;
}
