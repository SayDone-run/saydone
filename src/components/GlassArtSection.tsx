/* eslint-disable @next/next/no-img-element */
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
