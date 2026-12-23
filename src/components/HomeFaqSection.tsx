import Link from "next/link";
import { localePath, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/en";

export function HomeFaqSection({ locale, dict }: { locale: Locale; dict: Dict }) {
  const t = dict.home.faq;
  return (
    <section className="section home-faq" aria-labelledby="home-faq-title">
      <div className="wrap">
        <span className="eyebrow">{t.eyebrow}</span>
        <h2 id="home-faq-title" className="section-h2">{t.title}</h2>
        <div className="hfaq-list">
          {t.items.map((it, i) => (
            <details key={i} className="hfaq-item">
              <summary>
                <span>{it.q}</span>
                <span className="hfaq-icon" aria-hidden="true" />
              </summary>
              <p>{it.a}</p>
            </details>
          ))}
        </div>
        <Link href={localePath(locale, "faq")} className="hfaq-more">{t.more}</Link>
      </div>
    </section>
  );
}
