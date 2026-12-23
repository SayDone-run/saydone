import type { Dict } from "@/i18n/en";

export function HowItWorksSection({ dict }: { dict: Dict }) {
  const t = dict.home.howItWorks;
  return (
    <section id="how-it-works" className="hiw-band" aria-labelledby="hiw-heading">
      <div className="wrap">
        <div className="hiw-head">
          <span className="eyebrow">{t.eyebrow}</span>
          <h2 id="hiw-heading" className="hiw-title">
            {t.title}
          </h2>
          <p className="hiw-sub">{t.sub}</p>
        </div>

        <ol className="hiw-grid">
          {t.steps.map((step, i) => (
            <li key={i} className="hiw-card">
              <div className="hiw-top">
                <span className="hiw-num">{String(i + 1).padStart(2, "0")}</span>
                <span className="hiw-line" aria-hidden="true" />
              </div>
              <h3 className="hiw-card-title">{step.title}</h3>
              <p className="hiw-card-desc">{step.desc}</p>
              <div className="hiw-foot">
                <span className="hiw-tag">{step.tag}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
