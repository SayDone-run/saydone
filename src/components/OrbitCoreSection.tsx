"use client";

import { useEffect, useState } from "react";
import { OrbitCoreCanvas, ORBIT_STATUS_COLORS, type OrbitState } from "./OrbitCoreCanvas";

type StateKey = OrbitState;

const STATES: { key: StateKey; name: string; color: string; desc: string }[] = [
  { key: "idle", name: "Idle", color: ORBIT_STATUS_COLORS.idle, desc: "Resting quietly, ready the moment you speak." },
  { key: "listening", name: "Listening", color: ORBIT_STATUS_COLORS.listening, desc: "Hearing you live — interrupt anytime, it stops instantly." },
  { key: "thinking", name: "Thinking", color: ORBIT_STATUS_COLORS.thinking, desc: "Planning the next native step on your computer." },
  { key: "executing", name: "Executing", color: ORBIT_STATUS_COLORS.executing, desc: "Working through OS APIs without taking your cursor." },
  { key: "confirm", name: "Confirm · Done", color: ORBIT_STATUS_COLORS.confirm, desc: "Pausing for your OK before sending, deleting or paying — then done." },
  { key: "blocked", name: "Blocked", color: ORBIT_STATUS_COLORS.blocked, desc: "Something needs you — SayDone stops and tells you why." },
];

export function OrbitCoreSection() {
  const [active, setActive] = useState<StateKey>("idle");
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!auto) return;
    const id = window.setInterval(() => {
      setActive((s) => STATES[(STATES.findIndex((x) => x.key === s) + 1) % STATES.length].key);
    }, 4500);
    return () => window.clearInterval(id);
  }, [auto]);

  const cur = STATES.find((s) => s.key === active)!;
  return (
    <section id="companion" className="orbit-band" aria-labelledby="orbit-title">
      <div className="wrap orbit-grid">
        <div className="orbit-stage">
          <OrbitCoreCanvas state={active} className="orbit-canvas" label={"Orbit Core companion: " + cur.name} />
          <div className="orbit-status" aria-live="polite">
            <span className="orbit-dot" style={{ background: cur.color, boxShadow: "0 0 6px " + cur.color }} />
            <span>{cur.name}</span>
            {auto && <span className="orbit-auto">· auto preview</span>}
          </div>
        </div>
        <div className="orbit-copy">
          <p className="orbit-kicker">Orbit Core, your live companion</p>
          <h2 id="orbit-title" className="orbit-title">Always know what SayDone is doing.</h2>
          <p className="orbit-sub">One quiet sphere of platinum micro-dots with subtle under-glass metallic glints that reflect every step — listening, thinking, acting, or waiting for your OK.</p>
          <ul className="orbit-states">
            {STATES.map((s) => (
              <li key={s.key}>
                <button
                  type="button"
                  className={"orbit-state" + (s.key === active ? " is-active" : "")}
                  aria-pressed={s.key === active}
                  onClick={() => { setAuto(false); setActive(s.key); }}
                >
                  <span className="orbit-dot" style={{ background: s.color, boxShadow: s.key === active ? "0 0 6px " + s.color : "none" }} />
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
