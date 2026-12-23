"use client";

import { useEffect, useState } from "react";
import type { Dict } from "@/i18n/en";
import { fmt } from "@/i18n/format";
import { OrbitCoreCanvas, type OrbitState } from "./OrbitCoreCanvas";

type StateKey = OrbitState;

const STATE_KEYS: StateKey[] = ["idle", "listening", "thinking", "executing", "confirm", "blocked"];

/** `t` is the `home.orbit` part of the dictionary, handed over by the page. */
export function OrbitCoreSection({ t }: { t: Dict["home"]["orbit"] }) {
  const [active, setActive] = useState<StateKey>("idle");
  const [auto, setAuto] = useState(true);
  const STATES = STATE_KEYS.map((key) => ({ key, name: t.states[key].name, desc: t.states[key].desc }));

  useEffect(() => {
    if (!auto) return;
    const id = window.setInterval(() => {
      setActive((s) => STATE_KEYS[(STATE_KEYS.indexOf(s) + 1) % STATE_KEYS.length]);
    }, 4500);
    return () => window.clearInterval(id);
  }, [auto]);

  const cur = STATES.find((s) => s.key === active)!;
  return (
    <section id="companion" className="orbit-band" aria-labelledby="orbit-title">
      <div className="wrap orbit-grid">
        <div className="orbit-stage">
          <OrbitCoreCanvas state={active} className="orbit-canvas" label={fmt(t.canvasLabel, { state: cur.name })} />
          <div className="orbit-status" aria-live="polite">
            <span className="orbit-status-word">{cur.name}</span>
            {auto && <span className="orbit-auto">{t.autoPreview}</span>}
          </div>
        </div>
        <div className="orbit-copy">
          <p className="orbit-kicker">{t.kicker}</p>
          <h2 id="orbit-title" className="orbit-title">{t.title}</h2>
          <p className="orbit-sub">{t.sub}</p>
          <ul className="orbit-states">
            {STATES.map((s) => (
              <li key={s.key}>
                <button
                  type="button"
                  className={"orbit-state" + (s.key === active ? " is-active" : "")}
                  aria-pressed={s.key === active}
                  onClick={() => { setAuto(false); setActive(s.key); }}
                >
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
