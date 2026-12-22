"use client";

import { useEffect, useRef } from "react";

/**
 * One shared, viewport-sized canvas behind the lower home page (demos → footer).
 * Static platinum sunflower-spiral dots; two soft light arms sweep clockwise,
 * a faint ripple drifts outward. The spiral centre glides with scroll so each
 * section gets its own composition. Only visible dots are drawn.
 */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const TURN_MS = 9000;
const RIPPLE_MS = 7000;
const LEVELS = 24;

export function OrbitField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const region = canvas?.parentElement;
    if (!canvas || !region) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

    let w = 0, h = 0, dpr = 1, n = 0, small = false, gain = 1, quality = 0;
    let DX = new Float32Array(0), DY = new Float32Array(0), RAD = new Float32Array(0);
    let ANG = new Float32Array(0), V = new Float32Array(0), S = new Float32Array(0);
    let buckets: Int32Array[] = [];
    let PX = new Float32Array(0), PY = new Float32Array(0);
    const counts = new Int32Array(LEVELS + 1);
    let raf = 0, onScreen = false, costAvg = 0, costN = 0, skip = false, frameNo = 0;
    const start = performance.now();
    let Rmax = 1;

    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };

    function build() {
      w = Math.max(1, canvas!.clientWidth);
      h = Math.max(1, canvas!.clientHeight);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      small = w < 600;
      gain = small ? 0.82 : 1;
      const step = (small ? 9.5 : 10) * [1, 1.22, 1.45][quality];
      Rmax = Math.max(w, h) * 0.85;
      const total = Math.floor((Math.PI * Rmax * Rmax) / (step * step));
      const c = step / Math.sqrt(Math.PI);
      DX = new Float32Array(total); DY = new Float32Array(total); RAD = new Float32Array(total);
      ANG = new Float32Array(total); V = new Float32Array(total); S = new Float32Array(total);
      for (let i = 1; i < total; i++) {
        const r = c * Math.sqrt(i);
        const a = i * GOLDEN;
        DX[i] = r * Math.cos(a); DY[i] = r * Math.sin(a); RAD[i] = r;
        ANG[i] = ((a % Math.PI) + Math.PI) % Math.PI;
        const v = 0.6 + 0.4 * ((((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1);
        V[i] = v;
        S[i] = Math.max(1, Math.round(((small ? 0.9 : 1.0) + (small ? 0.5 : 0.8) * v * (1 - (r / Rmax) * 0.5)) * dpr));
      }
      n = total;
      buckets = Array.from({ length: LEVELS + 1 }, () => new Int32Array(Math.min(n, 30000)));
      PX = new Float32Array(n); PY = new Float32Array(n);
    }

    function frame(now: number) {
      const t0 = performance.now();
      const t = reduce.matches ? 0.18 * TURN_MS : now - start;
      const c = ctx!;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas!.width, canvas!.height);
      const rect = region!.getBoundingClientRect();
      const top = rect.top, bottom = rect.bottom;
      if (bottom <= 0 || top >= h) return;
      // composition glides with scroll: a different centre for every stretch of the page
      const p = -top / h;
      const cx = w * (0.5 + (small ? 0.22 : 0.3) * Math.sin(p * 1.25 + 0.2));
      const cy = h * (0.46 + 0.1 * Math.sin(p * 0.9 + 1.3));
      const R = Rmax * 0.92;
      const sweep = (((t % TURN_MS) / TURN_MS) * Math.PI * 2) % Math.PI;
      const q = (t % RIPPLE_MS) / RIPPLE_MS;
      const rr = q * R * 0.8;
      const amp = reduce.matches ? 0 : 0.22 * Math.sin(Math.PI * q);
      const y0 = Math.max(0, top), y1 = Math.min(h, bottom);
      const fadeTop = Math.min(160, h * 0.2);
      const fadeBottom = small ? 110 : 150;
      counts.fill(0);
      for (let i = 1; i < n; i++) {
        const y = cy + DY[i];
        if (y < y0 - 2 || y > y1 + 2) continue;
        const x = cx + DX[i];
        if (x < -2 || x > w + 2) continue;
        const r = RAD[i];
        let fade = 1 - smooth(R * 0.3, R, r);
        if (fade < 0.03) continue;
        if (y - top < fadeTop) fade *= smooth(0, fadeTop, y - top);
        if (bottom - y < fadeBottom) fade *= smooth(0, fadeBottom, bottom - y);
        fade *= smooth(0, 40, x) * smooth(0, 40, w - x);
        let d = sweep - ANG[i];
        if (d < 0) d += Math.PI;
        const arm = 0.8 * Math.exp(-d / 0.5) + 0.8 * Math.exp(-(Math.PI - d) / 0.05);
        let rip = 0;
        if (amp > 0.005) { const dr = (r - rr) / 70; rip = amp * Math.exp(-dr * dr); }
        const val = fade * V[i] * gain * Math.min(1, 0.17 + arm + rip);
        const k = Math.round(val * LEVELS);
        if (k > 0) { buckets[k][counts[k]++] = i; PX[i] = x; PY[i] = y; }
      }
      for (let k = 1; k <= LEVELS; k++) {
        const m = counts[k];
        if (!m) continue;
        c.fillStyle = "rgba(236,238,242," + (k / LEVELS).toFixed(3) + ")";
        const b = buckets[k];
        for (let j = 0; j < m; j++) {
          const i = b[j];
          const s = S[i];
          c.fillRect(Math.round(PX[i] * dpr - s / 2), Math.round(PY[i] * dpr - s / 2), s, s);
        }
      }
      // adapt: thinner field, then half frame rate, if a frame costs too much
      const cost = performance.now() - t0;
      costAvg += cost; costN++;
      if (costN === 30) {
        const avg = costAvg / costN;
        costAvg = 0; costN = 0;
        if (avg > 7 && quality < 2) { quality++; build(); }
        else if (avg > 7) skip = true;
        else if (avg < 2.5) skip = false;
      }
    }

    function loop(now: number) {
      raf = 0;
      frameNo++;
      if (!(skip && frameNo % 2)) frame(now);
      if (onScreen && !document.hidden && !reduce.matches) raf = requestAnimationFrame(loop);
    }
    function kick() {
      if (!raf && onScreen && !document.hidden) raf = requestAnimationFrame(loop);
    }
    function still() {
      if (!raf) raf = requestAnimationFrame((n) => { raf = 0; frame(n); });
    }

    build();
    const onResize = () => {
      if (canvas!.clientWidth === w && canvas!.clientHeight === h) return;
      build(); frame(performance.now());
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(canvas);
    const io = new IntersectionObserver((e) => {
      onScreen = e[0]?.isIntersecting ?? false;
      if (onScreen) { if (reduce.matches) still(); else kick(); }
      else { if (raf) cancelAnimationFrame(raf); raf = 0; ctx.clearRect(0, 0, canvas.width, canvas.height); }
    });
    io.observe(region);
    const onScroll = () => { if (onScreen && reduce.matches) still(); };
    const onVis = () => { if (!document.hidden) kick(); };
    const onMotion = () => { still(); kick(); };
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    reduce.addEventListener?.("change", onMotion);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVis);
      reduce.removeEventListener?.("change", onMotion);
    };
  }, []);

  return <canvas ref={ref} className="orbit-field-canvas" aria-hidden="true" />;
}
