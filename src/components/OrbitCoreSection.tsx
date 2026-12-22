"use client";

import { useEffect, useRef, useState } from "react";

type StateKey = "idle" | "listening" | "thinking" | "acting" | "confirm" | "done";

const STATES: { key: StateKey; name: string; color: string; desc: string }[] = [
  { key: "idle", name: "Idle", color: "#E5E7EB", desc: "Resting quietly, ready the moment you speak." },
  { key: "listening", name: "Listening", color: "#38BDF8", desc: "Hearing you live — interrupt anytime, it stops instantly." },
  { key: "thinking", name: "Thinking", color: "#818CF8", desc: "Planning the next native step on your computer." },
  { key: "acting", name: "Acting", color: "#7DD3FC", desc: "Working through OS APIs without taking your cursor." },
  { key: "confirm", name: "Confirm", color: "#F59E0B", desc: "Pausing for your OK before sending, deleting or paying." },
  { key: "done", name: "Done", color: "#F8FAFC", desc: "Task finished — the result is ready for you." },
];

const N = 1080;
type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const PAL: Record<StateKey, RGB[]> = {
  idle: [hex("#E5E7EB"), hex("#F8FAFC"), hex("#38BDF8"), hex("#818CF8")],
  listening: [hex("#38BDF8"), hex("#7DD3FC"), hex("#0EA5E9")],
  thinking: [hex("#818CF8"), hex("#C084FC"), hex("#A5B4FC")],
  acting: [hex("#E0F2FE"), hex("#38BDF8"), hex("#BAE6FD")],
  confirm: [hex("#F59E0B"), hex("#FCD34D"), hex("#FBBF24")],
  done: [hex("#F8FAFC"), hex("#E5E7EB")],
};

// target: returns [x,y,z, rgb, size] in unit space (~ -1..1)
function target(s: StateKey, i: number, t: number): [number, number, number, RGB, number] {
  const u = i / N;
  const pal = PAL[s];
  if (s === "idle") {
    const y = 1 - 2 * (i + 0.5) / N;
    const r = Math.sqrt(1 - y * y);
    const th = i * 2.39996 + t * 0.25;
    const br = 0.86 + 0.03 * Math.sin(t * 1.3);
    const x = Math.cos(th) * r, z = Math.sin(th) * r;
    const sheen = Math.sin((x + y) * 3 - t * 1.4);
    const c = sheen > 0.75 ? pal[2 + (i % 2)] : pal[i % 2];
    return [x * br, y * br, z * br, c, 1];
  }
  if (s === "listening") {
    const rings = 9;
    const ring = i % rings;
    const a = (Math.floor(i / rings) / (N / rings)) * Math.PI * 2;
    const base = 0.2 + ring * 0.09;
    const amp = 0.04 * Math.sin(t * 5 - ring * 0.8) + 0.02 * Math.sin(a * 6 + t * 3);
    const r = base + amp;
    return [Math.cos(a) * r, Math.sin(a) * r, 0, pal[ring % 3], 0.9];
  }
  if (s === "thinking") {
    const arm = i % 2;
    const k = u;
    const a = k * Math.PI * 7 + arm * Math.PI + t * 1.2;
    const r = 0.08 + Math.sqrt(k) * 0.85;
    const jitter = Math.sin(i * 12.9898) * 0.04;
    return [Math.cos(a) * (r + jitter), Math.sin(a) * (r + jitter) * 0.8, Math.sin(a * 0.5) * 0.15, pal[(i >> 1) % 3], 0.9];
  }
  if (s === "acting") {
    const a = i * 2.39996 + t * 0.6;
    const k = Math.pow(u, 1.6);
    const r = 0.04 + k * 0.85;
    const pulse = 1 + 0.06 * Math.sin(t * 4 - r * 10);
    return [Math.cos(a) * r * pulse, Math.sin(a) * r * pulse, 0, k < 0.08 ? pal[0] : pal[1 + (i % 2)], k < 0.1 ? 1.4 : 0.8];
  }
  if (s === "confirm") {
    const a = u * Math.PI * 2 * 1 + t * 0.15;
    const band = (i % 6) / 5;
    const r = 0.55 + band * 0.25;
    const b = 1 + 0.02 * Math.sin(t * 1.6);
    return [Math.cos(a * 1) * r * b, Math.sin(a) * r * b, 0, pal[i % 3], 0.95];
  }
  // done: checkmark from two thick strokes
  const p1: [number, number] = [-0.55, 0.0], p2: [number, number] = [-0.15, 0.4], p3: [number, number] = [0.6, -0.4];
  const L1 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  const L2 = Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
  const lanes = 6;
  const lane = i % lanes;
  const along = Math.floor(i / lanes) / (N / lanes);
  const d = along * (L1 + L2);
  let x: number, y: number, nx: number, ny: number;
  if (d < L1) {
    const f = d / L1; x = p1[0] + (p2[0] - p1[0]) * f; y = p1[1] + (p2[1] - p1[1]) * f; nx = -(p2[1] - p1[1]) / L1; ny = (p2[0] - p1[0]) / L1;
  } else {
    const f = (d - L1) / L2; x = p2[0] + (p3[0] - p2[0]) * f; y = p2[1] + (p3[1] - p2[1]) * f; nx = -(p3[1] - p2[1]) / L2; ny = (p3[0] - p2[0]) / L2;
  }
  const off = (lane - (lanes - 1) / 2) * 0.035;
  return [x + nx * off, -(y + ny * off) * -1 * -1, 0, pal[i % 2], 0.95];
}

export function OrbitCoreSection() {
  const [active, setActive] = useState<StateKey>("idle");
  const [auto, setAuto] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<StateKey>("idle");
  stateRef.current = active;

  useEffect(() => {
    if (!auto) return;
    const id = window.setInterval(() => {
      setActive((s) => STATES[(STATES.findIndex((x) => x.key === s) + 1) % STATES.length].key);
    }, 4500);
    return () => window.clearInterval(id);
  }, [auto]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const px = new Float32Array(N * 3), pv = new Float32Array(N * 3), col = new Float32Array(N * 3), sz = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const [x, y, z, c, s] = target("idle", i, 0);
      px[i * 3] = x; px[i * 3 + 1] = y; px[i * 3 + 2] = z; col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; sz[i] = s;
    }
    let w = 0, h = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = cv.getBoundingClientRect();
      w = r.width; h = r.height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(cv);
    let visible = true, raf = 0, last = performance.now(), t = 0;
    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05); last = now;
      if (!reduce) t += dt;
      const s = stateRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      const R = Math.min(w, h) * 0.42, cx = w / 2, cy = h / 2;
      const tilt = 0.35, ct = Math.cos(tilt), st = Math.sin(tilt);
      for (let i = 0; i < N; i++) {
        const [tx, ty, tz, c, ts] = target(s, i, t);
        const j = i * 3;
        if (reduce) {
          px[j] = tx; px[j + 1] = ty; px[j + 2] = tz; col[j] = c[0]; col[j + 1] = c[1]; col[j + 2] = c[2]; sz[i] = ts;
        } else {
          for (let k = 0; k < 3; k++) {
            const tv = k === 0 ? tx : k === 1 ? ty : tz;
            pv[j + k] += ((tv - px[j + k]) * 90 - pv[j + k] * 19) * dt;
            px[j + k] += pv[j + k] * dt;
          }
          const f = Math.min(1, 4 * dt);
          col[j] += (c[0] - col[j]) * f; col[j + 1] += (c[1] - col[j + 1]) * f; col[j + 2] += (c[2] - col[j + 2]) * f;
          sz[i] += (ts - sz[i]) * f;
        }
        let x = px[j], y = px[j + 1], z = px[j + 2];
        if (s === "idle") { const y2 = y * ct - z * st; z = y * st + z * ct; y = y2; }
        const persp = 1 / (1.9 - z * 0.6);
        const sx = cx + x * R * persp * 1.9, sy = cy - y * R * persp * 1.9;
        const depth = 0.45 + 0.55 * ((z + 1) / 2);
        const rad = Math.max(0.6, sz[i] * 1.35 * persp * 1.9 * (Math.min(w, h) / 380));
        ctx.fillStyle = "rgba(" + (col[j] | 0) + "," + (col[j + 1] | 0) + "," + (col[j + 2] | 0) + "," + (0.85 * depth).toFixed(3) + ")";
        ctx.beginPath(); ctx.arc(sx, sy, rad, 0, 6.2832); ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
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
  }, []);

  useEffect(() => {
    const cv = canvasRef.current as unknown as { __redraw?: () => void } | null;
    if (cv && window.matchMedia("(prefers-reduced-motion: reduce)").matches) cv.__redraw?.();
  }, [active]);

  const cur = STATES.find((s) => s.key === active)!;
  return (
    <section id="companion" className="orbit-band" aria-labelledby="orbit-title">
      <div className="wrap orbit-grid">
        <div className="orbit-stage">
          <canvas ref={canvasRef} className="orbit-canvas" role="img" aria-label={"Orbit Core companion: " + cur.name} />
          <div className="orbit-status" aria-live="polite">
            <span className="orbit-dot" style={{ background: cur.color, boxShadow: "0 0 10px " + cur.color }} />
            <span>{cur.name}</span>
            {auto && <span className="orbit-auto">· auto preview</span>}
          </div>
        </div>
        <div className="orbit-copy">
          <p className="orbit-kicker">ORBIT CORE · LIVE COMPANION</p>
          <h2 id="orbit-title" className="orbit-title">Always know what SayDone is doing.</h2>
          <p className="orbit-sub">A living sphere of light that shows every step — listening, thinking, acting, or waiting for your OK.</p>
          <ul className="orbit-states">
            {STATES.map((s) => (
              <li key={s.key}>
                <button
                  type="button"
                  className={"orbit-state" + (s.key === active ? " is-active" : "")}
                  aria-pressed={s.key === active}
                  onClick={() => { setAuto(false); setActive(s.key); }}
                >
                  <span className="orbit-dot" style={{ background: s.color, boxShadow: s.key === active ? "0 0 10px " + s.color : "none" }} />
                  <span className="orbit-state-text">
                    <span className="orbit-state-name">{s.name}</span>
                    <span className="orbit-state-desc">{s.desc}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
