/* eslint-disable @next/next/no-img-element */
export function OrbitGlassBand() {
  return (
    <section className="glass-art-band" aria-label="Orbit Core">
      <div className="wrap glass-art-grid">
        <div className="glass-art-copy">
          <span className="glass-art-kicker">ORBIT CORE</span>
          <h2 className="glass-art-title">A living core of glass and light.</h2>
          <p className="glass-art-text">
            Every state — listening, thinking, acting, confirming — is drawn by a
            constellation of micro-points inside one sphere. No noise, no neon:
            just a quiet signal that SayDone is with you.
          </p>
        </div>
        <figure className="glass-art-figure orb">
          <img src="/images/saydone-liquid-orbit-core.webp" alt="Liquid glass sphere with a constellation of micro-points" width={720} height={720} loading="lazy" decoding="async" />
        </figure>
      </div>
    </section>
  );
}

export function TierGlassBand() {
  const tiers = [
    ["01", "Accessibility · UI Automation"],
    ["02", "Background browser control"],
    ["03", "Local shell"],
    ["04", "Smart Vision fallback"],
  ];
  return (
    <section className="glass-art-band" aria-label="4-Tier Native OS Layer">
      <div className="wrap glass-art-grid reverse">
        <figure className="glass-art-figure">
          <img src="/images/saydone-4tier-glass-stack.webp" alt="Four stacked layers of optical glass" width={1280} height={720} loading="lazy" decoding="async" />
        </figure>
        <div className="glass-art-copy">
          <span className="glass-art-kicker">4-TIER NATIVE OS LAYER</span>
          <h2 className="glass-art-title">Four layers. One voice.</h2>
          <ol className="glass-art-tiers">
            {tiers.map(([n, t]) => (
              <li key={n}><span>{n}</span>{t}</li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
