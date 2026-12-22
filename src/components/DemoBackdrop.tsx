"use client";

import { useEffect, useRef } from "react";

/**
 * Quiet platinum dot field behind the live demos.
 * Static sunflower-spiral dots; two soft light arms sweep slowly over them,
 * plus an occasional faint ripple from the centre. One canvas, no DOM dots.
 */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const TURN_MS = 9000;
const RIPPLE_MS = 7000;

export function DemoBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let w = 0, h = 0, dpr = 1, cx = 0, cy = 0, R = 0, n = 0;
    let X = new Float32Array(0), Y = new Float32Array(0), S = new Float32Array(0);
    let A = new Float32Array(0), ANG = new Float32Array(0), RAD = new Float32Array(0);
    const LEVELS = 24;
    let buckets: Int32Array[] = [];
    const counts = new Int32Array(LEVELS + 1);
    let raf = 0, onScreen = false;
    const start = performance.now();

    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };

    function build() {
      const rect = canvas!.getBoundingClientRect();
      w = Math.max(1, Math.round(rect.width));
      h = Math.max(1, Math.round(rect.height));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      cx = w / 2;
      cy = Math.min(h * 0.42, 520);
      R = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
      const small = w < 600;
      const step = small ? 9 : 10;
      const gain = small ? 0.62 : 1;
      const total = Math.min(14000, Math.floor((Math.PI * R * R) / (step * step)));
      const c = step / Math.sqrt(Math.PI);
      const edge = Math.min(140, h * 0.14);
      const xs: number[] = [], ys: number[] = [], ss: number[] = [], as: number[] = [], an: number[] = [], rd: number[] = [];
      for (let i = 1; i < total; i++) {
        const r = c * Math.sqrt(i);
        const a = i * GOLDEN;
        const x = cx + r * Math.cos(a);
        const y = cy + r * Math.sin(a);
        if (x < -2 || y < -2 || x > w + 2 || y > h + 2) continue;
        const fade = (1 - smooth(R * 0.25, R * 0.78, r)) *
          smooth(0, edge, y) * smooth(0, edge, h - y) * smooth(0, 48, x) * smooth(0, 48, w - x);
        if (fade < 0.03) continue;
        const v = 0.6 + 0.4 * ((((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1);
        const s = ((small ? 0.85 : 1.0) + (small ? 0.45 : 0.8) * v * (1 - (r / R) * 0.5)) * dpr;
        xs.push(Math.round(x * dpr - s / 2)); ys.push(Math.round(y * dpr - s / 2)); ss.push(Math.max(1, Math.round(s)));
        as.push(fade * v * gain); an.push(((Math.atan2(y - cy, x - cx) % Math.PI) + Math.PI) % Math.PI); rd.push(r);
      }
      n = xs.length;
      X = Float32Array.from(xs); Y = Float32Array.from(ys); S = Float32Array.from(ss);
      A = Float32Array.from(as); ANG = Float32Array.from(an); RAD = Float32Array.from(rd);
      buckets = Array.from({ length: LEVELS + 1 }, () => new Int32Array(n));
    }

    function frame(now: number) {
      const t = reduce.matches ? 0.18 * TURN_MS : now - start;
      const c = ctx!;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas!.width, canvas!.height);
      // two opposite arms: brightest at the leading edge, long soft tail behind (clockwise)
      const sweep = (((t % TURN_MS) / TURN_MS) * Math.PI * 2) % Math.PI;
      const p = (t % RIPPLE_MS) / RIPPLE_MS;
      const rr = p * R * 0.8;
      const amp = reduce.matches ? 0 : 0.22 * Math.sin(Math.PI * p);
      counts.fill(0);
      for (let i = 0; i < n; i++) {
        let d = sweep - ANG[i];
        if (d < 0) d += Math.PI;
        const arm = 0.8 * Math.exp(-d / 0.5) + 0.8 * Math.exp(-(Math.PI - d) / 0.05);
        const dr = (RAD[i] - rr) / 70;
        const rip = amp > 0.005 ? amp * Math.exp(-dr * dr) : 0;
        const val = A[i] * Math.min(1, 0.16 + arm + rip);
        const k = Math.round(val * LEVELS);
        if (k > 0) buckets[k][counts[k]++] = i;
      }
      for (let k = 1; k <= LEVELS; k++) {
        const m = counts[k];
        if (!m) continue;
        c.fillStyle = "rgba(236,238,242," + (k / LEVELS).toFixed(3) + ")";
        const b = buckets[k];
        for (let j = 0; j < m; j++) { const i = b[j]; c.fillRect(X[i], Y[i], S[i], S[i]); }
      }
    }

    function loop(now: number) {
      frame(now);
      raf = onScreen && !document.hidden && !reduce.matches ? requestAnimationFrame(loop) : 0;
    }
    function kick() {
      if (!raf && onScreen && !document.hidden) raf = requestAnimationFrame(loop);
    }

    build();
    frame(performance.now());
    const ro = new ResizeObserver(() => { build(); frame(performance.now()); });
    ro.observe(canvas);
    const io = new IntersectionObserver((e) => {
      onScreen = e[0]?.isIntersecting ?? false;
      if (onScreen) kick(); else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    });
    io.observe(canvas);
    const onVis = () => { if (!document.hidden) kick(); };
    const onMotion = () => { frame(performance.now()); kick(); };
    document.addEventListener("visibilitychange", onVis);
    reduce.addEventListener?.("change", onMotion);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      reduce.removeEventListener?.("change", onMotion);
    };
  }, []);

  return <canvas ref={ref} className="demos-backdrop" aria-hidden="true" />;
}
